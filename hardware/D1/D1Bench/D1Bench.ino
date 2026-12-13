/*
 * Climbing Dyno MVP Firmware (XIAO ESP32C3 bench + CS1238)
 * --------------------------------------------------------
 * - Zero external library dependencies (only official ESP32 Arduino Core required)
 * - Compatible with Tindeq Progressor BLE API -> works directly with Frez App & Tindeq App
 * - Configured for CS1238 External 2.5V Reference SKU (REFO_OFF = 1, 640Hz, 128x PGA)
 * - 3x boxcar averaging: 640 Hz raw -> ~213 Hz clean output (tunable via AVG_SAMPLES)
 * - Built-in Serial calibration saved permanently to ESP32 NVS (Preferences)
 *
 * Wiring (XIAO ESP32C3 <-> CS1238 External 2.5V Ref Module):
 *   D2 (GPIO 4) <-> SCLK
 *   D3 (GPIO 5) <-> DOUT
 *   3V3         <-> VCC
 *   GND         <-> GND
 *
 * Load Cell (300kg S-type, tension-positive) -> CS1238 Sensor Side:
 *   Red   (E+) -> ESP32 3V3 (leave module E+ open)
 *   Black (E-) -> ESP32 GND (shared with ADC)
 *   White (S+) -> AINP1
 *   Green (S-) -> AINN1
 *   Yellow     -> Shield (tape off or connect to GND; NEVER touch 3.3V)
 */

#include <Arduino.h>
#include "IMU.h"
#include <Preferences.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ===================== Pin Configuration =====================
static const int PIN_SCLK = 4;
static const int PIN_DOUT = 5;

// ===================== CS1238 Config Register =====================
// Bit 6: REFO_OFF  = 1 (Disable internal ref -> use verified 2.5V external ref)
//                    * Change to 0x2C if using Internal Reference SKU *
// Bit 5:4: SPEED   = 10 (640 Hz)  [00=10Hz, 01=40Hz, 10=640Hz, 11=1280Hz]
// Bit 3:2: PGA     = 11 (128x)    [00=1x, 01=2x, 10=64x, 11=128x]
// Bit 1:0: CHANNEL = 00 (Channel A: AINP1 / AINN1)
static const uint8_t CS1238_CONFIG_BYTE = 0x6C;

// Boxcar averaging on 640 Hz raw stream:
//   2 -> 320 Hz | 3 -> ~213 Hz (recommended) | 4 -> 160 Hz (ultra-smooth)
static const int AVG_SAMPLES = 3;

// Pack 2 samples per BLE notification (2 + 2*8 = 18 bytes <= 20-byte minimum BLE MTU)
static const int SAMPLES_PER_PACKET = 2;

// ===================== Tindeq Progressor BLE UUIDs =====================
static const char* DEVICE_NAME       = "Progressor_DIY";
static const char* SERVICE_UUID      = "7e4e1701-1ea6-40c9-9dcc-13d34ffead57";
static const char* DATA_CHAR_UUID    = "7e4e1702-1ea6-40c9-9dcc-13d34ffead57";
static const char* CONTROL_CHAR_UUID = "7e4e1703-1ea6-40c9-9dcc-13d34ffead57";

// Tindeq Control Opcodes
static const uint8_t CMD_TARE_SCALE      = 0x64;
static const uint8_t CMD_START_WEIGHT    = 0x65;
static const uint8_t CMD_STOP_WEIGHT     = 0x66;
static const uint8_t CMD_GET_APP_VERSION = 0x6B;
static const uint8_t CMD_SHUTDOWN        = 0x6E;
static const uint8_t CMD_SAMPLE_BATTERY  = 0x6F;

// Tindeq Response Codes
static const uint8_t RES_CMD_RESPONSE = 0x00;
static const uint8_t RES_WEIGHT_MEAS  = 0x01;

// ===================== Global State =====================
Preferences prefs;

BLECharacteristic* pDataChar = nullptr;
volatile bool deviceConnected = false;
volatile bool isMeasuring     = false;
volatile bool pendingTare     = false;
volatile bool pendingBattery  = false;
volatile bool pendingVersion  = false;

int32_t  tareOffset      = 0;
float    scaleFactor     = 10000.0f; // Raw counts per 1.0 kg (update via Serial calibration)
uint32_t measStartUs     = 0;
bool     serialPrintLive = false;
bool     rawMonitor      = false; // 1x raw/mV stream for wire-tug checks
uint32_t lastPrintMs     = 0;

// 1x, external 2.5 V ref: ±2^23 counts = ±0.5 * 2.5 V = ±1250 mV
static const uint8_t CS1238_RAW_MONITOR_CFG = 0x60;
static const float RAW_1X_MV_PER_COUNT = 1250.0f / 8388608.0f;

// Averaging accumulator
int64_t avgAccum = 0;
int     avgCount = 0;

// BLE Packet Buffer: [0x01, len, (float kg, uint32 us) * SAMPLES_PER_PACKET]
uint8_t packetBuf[2 + SAMPLES_PER_PACKET * 8];
int sampleCountInBuf = 0;

// ===================== CS1238 2-Wire Driver =====================
static portMUX_TYPE csMux = portMUX_INITIALIZER_UNLOCKED;

inline void csPulseClock() {
  digitalWrite(PIN_SCLK, HIGH);
  delayMicroseconds(2);
  digitalWrite(PIN_SCLK, LOW);
  delayMicroseconds(2);
}

bool csWaitReady(uint32_t timeoutMs = 200) {
  pinMode(PIN_DOUT, INPUT);
  uint32_t start = millis();
  while (digitalRead(PIN_DOUT) == HIGH) {
    if (millis() - start >= timeoutMs) return false;
  }
  return true;
}

int32_t csReadRaw24() {
  pinMode(PIN_DOUT, INPUT);
  int32_t raw = 0;
  portENTER_CRITICAL(&csMux);
  for (int i = 0; i < 24; i++) {
    digitalWrite(PIN_SCLK, HIGH);
    delayMicroseconds(2);
    raw = (raw << 1) | (digitalRead(PIN_DOUT) ? 1 : 0);
    digitalWrite(PIN_SCLK, LOW);
    delayMicroseconds(2);
  }
  // Clocks 25..27: pull DOUT back HIGH to finish conversion frame
  for (int i = 0; i < 3; i++) {
    csPulseClock();
  }
  portEXIT_CRITICAL(&csMux);
  // Sign-extend 24-bit two's complement to 32-bit
  if (raw & 0x800000) {
    raw |= 0xFF000000;
  }
  return raw;
}

void csWriteConfig(uint8_t cfg) {
  if (!csWaitReady(500)) {
    Serial.println("[CS1238] Timeout waiting for DRDY before writeConfig!");
    return;
  }
  portENTER_CRITICAL(&csMux);
  // Clocks 1..27: flush conversion data
  for (int i = 0; i < 27; i++) csPulseClock();
  // Clocks 28..29: switch DOUT to command input
  csPulseClock();
  csPulseClock();

  // Clocks 30..36: 7-bit Write Command = 0x65 (1100101), MSB first
  pinMode(PIN_DOUT, OUTPUT);
  uint8_t cmd = 0x65;
  for (int i = 6; i >= 0; i--) {
    digitalWrite(PIN_DOUT, (cmd >> i) & 0x01);
    csPulseClock();
  }
  // Clock 37
  csPulseClock();

  // Clocks 38..45: 8-bit Config Byte, MSB first
  for (int i = 7; i >= 0; i--) {
    digitalWrite(PIN_DOUT, (cfg >> i) & 0x01);
    csPulseClock();
  }
  // Clock 46: release DOUT back to input
  pinMode(PIN_DOUT, INPUT);
  csPulseClock();
  portEXIT_CRITICAL(&csMux);
}

uint8_t csReadConfig() {
  if (!csWaitReady(500)) {
    Serial.println("[CS1238] Timeout waiting for DRDY before readConfig!");
    return 0xFF;
  }
  uint8_t val = 0;
  portENTER_CRITICAL(&csMux);
  // Clocks 1..27
  for (int i = 0; i < 27; i++) csPulseClock();
  // Clocks 28..29
  csPulseClock();
  csPulseClock();

  // Clocks 30..36: 7-bit Read Command = 0x56 (1010110), MSB first
  pinMode(PIN_DOUT, OUTPUT);
  uint8_t cmd = 0x56;
  for (int i = 6; i >= 0; i--) {
    digitalWrite(PIN_DOUT, (cmd >> i) & 0x01);
    csPulseClock();
  }
  // Switch DOUT to INPUT before Clock 37
  pinMode(PIN_DOUT, INPUT);
  csPulseClock();

  // Clocks 38..45: read 8-bit Config Byte
  for (int i = 0; i < 8; i++) {
    digitalWrite(PIN_SCLK, HIGH);
    delayMicroseconds(2);
    val = (val << 1) | (digitalRead(PIN_DOUT) ? 1 : 0);
    digitalWrite(PIN_SCLK, LOW);
    delayMicroseconds(2);
  }
  // Clock 46
  csPulseClock();
  portEXIT_CRITICAL(&csMux);
  return val;
}

void csInit() {
  pinMode(PIN_SCLK, OUTPUT);
  // Power-down reset CS1238 (>100us HIGH) then wake up cleanly so EN resets never desync
  digitalWrite(PIN_SCLK, HIGH);
  delayMicroseconds(300);
  digitalWrite(PIN_SCLK, LOW);
  pinMode(PIN_DOUT, INPUT);
  delay(150);

  uint8_t readback = 0xFF;
  for (int attempt = 1; attempt <= 5; attempt++) {
    csWriteConfig(CS1238_CONFIG_BYTE);
    delay(30);
    readback = csReadConfig();
    if (readback == CS1238_CONFIG_BYTE) break;
    delay(50);
  }
  Serial.printf("[CS1238] Config readback = 0x%02X (expected 0x%02X)\n",
                readback, CS1238_CONFIG_BYTE);
  if (readback != CS1238_CONFIG_BYTE) {
    Serial.println("[CS1238] WARNING: Config mismatch! Check SCLK/DOUT/VCC/GND wiring.");
  }
}

int32_t readAveragedRaw(int samples = 64) {
  int64_t sum = 0;
  int collected = 0;
  uint32_t start = millis();
  while (collected < samples && (millis() - start < 2000)) {
    if (digitalRead(PIN_DOUT) == LOW) {
      sum += csReadRaw24();
      collected++;
    }
  }
  return (collected > 0) ? (int32_t)(sum / collected) : tareOffset;
}

void runDiagnostics() {
  Serial.println("\n--- CS1238 Built-in Diagnostics ---");
  const struct { const char* name; uint8_t cfg; } tests[] = {
    {"Internal Short (ExtRef, 128x)", 0x6F}, // CH=11 (internal short), PGA=128
    {"Sensor ChA (ExtRef, 1x gain) ", 0x60}, // CH=00, PGA=1 (+/-1.25V range!)
    {"Sensor ChA (ExtRef, 128x)    ", 0x6C}, // CH=00, PGA=128
  };
  for (auto& t : tests) {
    csWriteConfig(t.cfg);
    delay(30);
    uint8_t rb = csReadConfig();
    delay(20);
    int32_t avg = readAveragedRaw(16);
    Serial.printf("  %s | cfg=0x%02X (rb=0x%02X) | raw=%ld\n", t.name, t.cfg, rb, (long)avg);
  }
  // Restore normal config
  csWriteConfig(CS1238_CONFIG_BYTE);
  delay(20);
  Serial.println("--- End Diagnostics ---\n");
}

void doTare() {
  tareOffset = readAveragedRaw(64);
  avgAccum = 0;
  avgCount = 0;
  Serial.printf("[Tare] New zero offset = %ld\n", (long)tareOffset);
}

void stopRawMonitor() {
  rawMonitor = false;
  avgAccum = 0;
  avgCount = 0;
  csWriteConfig(CS1238_CONFIG_BYTE);
  delay(20);
  Serial.println("[RAW] Stream OFF. Restored 128x config.");
}

void startRawMonitor() {
  serialPrintLive = false;
  csWriteConfig(CS1238_RAW_MONITOR_CFG);
  delay(30);
  uint8_t rb = csReadConfig();
  avgAccum = 0;
  avgCount = 0;
  sampleCountInBuf = 0;
  rawMonitor = true;
  lastPrintMs = 0;
  Serial.printf("[RAW] 1x stream ON (readback 0x%02X). Type 'r' to stop.\n", rb);
  Serial.println("[RAW] |mV| < 2 => OK. A loose lead sits near -220 mV (FAULT).");
  if (rb != CS1238_RAW_MONITOR_CFG) {
    Serial.println("[RAW] WARNING: config mismatch. Check SCLK/DOUT.");
  }
}

// ===================== BLE Callbacks =====================
class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* pServer) override {
    deviceConnected = true;
    Serial.println("[BLE] Client connected");
  }

  void onDisconnect(BLEServer* pServer) override {
    deviceConnected = false;
    isMeasuring = false;
    sampleCountInBuf = 0;
    Serial.println("[BLE] Client disconnected -> restarting advertising");
    pServer->startAdvertising();
  }
};

class ControlCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    String val = pCharacteristic->getValue();
    if (val.length() == 0) return;

    uint8_t cmd = (uint8_t)val[0];
    switch (cmd) {
      case CMD_TARE_SCALE:
        pendingTare = true;
        break;
      case CMD_START_WEIGHT:
        measStartUs = micros();
        sampleCountInBuf = 0;
        avgAccum = 0;
        avgCount = 0;
        isMeasuring = true;
        Serial.println("[BLE] Start weight stream");
        break;
      case CMD_STOP_WEIGHT:
      case CMD_SHUTDOWN:
        isMeasuring = false;
        sampleCountInBuf = 0;
        Serial.println("[BLE] Stop weight stream");
        break;
      case CMD_SAMPLE_BATTERY:
        pendingBattery = true;
        break;
      case CMD_GET_APP_VERSION:
        pendingVersion = true;
        break;
      default:
        Serial.printf("[BLE] Unknown opcode: 0x%02X\n", cmd);
        break;
    }
  }
};

void bleInit() {
  BLEDevice::init(DEVICE_NAME);
  BLEDevice::setMTU(128);

  BLEServer* pServer = BLEDevice::createServer();
  pServer->setCallbacks(new ServerCallbacks());

  BLEService* pService = pServer->createService(SERVICE_UUID);

  pDataChar = pService->createCharacteristic(
      DATA_CHAR_UUID,
      BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_READ
  );
#if !defined(CONFIG_BT_NIMBLE_ENABLED) || !CONFIG_BT_NIMBLE_ENABLED
  pDataChar->addDescriptor(new BLE2902());
#endif

  BLECharacteristic* pCtrlChar = pService->createCharacteristic(
      CONTROL_CHAR_UUID,
      BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  pCtrlChar->setCallbacks(new ControlCallbacks());

  pService->start();

  BLEAdvertising* pAdv = BLEDevice::getAdvertising();
  pAdv->addServiceUUID(SERVICE_UUID);
  pAdv->setScanResponse(true);
  pAdv->setMinPreferred(0x06); // Helps iOS BLE connection stability
  BLEDevice::startAdvertising();
  Serial.println("[BLE] Advertising as Progressor_DIY...");
}

void sendBatteryResponse() { Serial.println("BAT voltage unavailable"); }

void sendVersionResponse() {
  const char* ver = "1.0.0";
  uint8_t len = strlen(ver);
  uint8_t buf[16];
  buf[0] = RES_CMD_RESPONSE;
  buf[1] = len;
  memcpy(&buf[2], ver, len);
  pDataChar->setValue(buf, 2 + len);
  pDataChar->notify();
}

// ===================== Serial Calibration CLI =====================
void handleSerialCommands() {
  if (!Serial.available()) return;

  String line = Serial.readStringUntil('\n');
  line.trim();
  if (line.length() == 0) return;

  if (line == "t" || line == "T") {
    if (rawMonitor) stopRawMonitor();
    doTare();
  } else if (line == "d" || line == "D") {
    if (rawMonitor) stopRawMonitor();
    runDiagnostics();
  } else if (line == "r" || line == "R") {
    if (rawMonitor) stopRawMonitor();
    else startRawMonitor();
  } else if (line == "p" || line == "P") {
    if (rawMonitor) stopRawMonitor();
    else {
      serialPrintLive = !serialPrintLive;
      Serial.printf("[CLI] Live print: %s\n", serialPrintLive ? "ON" : "OFF");
    }
  } else if (line.startsWith("c ") || line.startsWith("C ")) {
    if (rawMonitor) stopRawMonitor();
    float knownKg = line.substring(2).toFloat();
    if (knownKg <= 0.01f) {
      Serial.println("[Cal] Error: weight must be > 0 (e.g. 'c 10.2')");
      return;
    }
    int32_t rawNow = readAveragedRaw(64);
    int32_t delta = rawNow - tareOffset;
    if (abs(delta) < 100) {
      Serial.println("[Cal] Error: signal change too small! Check load cell wiring.");
      return;
    }
    scaleFactor = (float)delta / knownKg;
    prefs.putFloat("scale", scaleFactor);
    Serial.printf("[Cal] Saved! delta=%ld, known=%.2f kg -> scaleFactor=%.2f\n",
                  (long)delta, knownKg, scaleFactor);
  } else {
    Serial.println("Commands: 'r' = Raw mV stream | 't' = Tare | 'c <kg>' = Calibrate | 'p' = Live kg | 'd' = Diagnostics");
  }
}

// ===================== Setup & Main Loop =====================
// Set true only for confirmed 3.3 V logic, external 2.5 V reference and channel A.
static constexpr bool MODULE_CONFIRMED = false;
void setup() {
  Serial.begin(115200);
  delay(800);
  while (!MODULE_CONFIRMED) { Serial.println("CS1238: verify external 2.5V reference, 3.3V logic and channel A first"); delay(2500); }
  Serial.println("\n=== Climbing Dyno MVP (ESP32-C3 + CS1238) ===");

  prefs.begin("cq05-ext25", false);
  scaleFactor = prefs.getFloat("scale", 10000.0f);
  Serial.printf("[Init] Loaded scaleFactor = %.2f\n", scaleFactor);

  csInit();
  if (csReadConfig()!=CS1238_CONFIG_BYTE) { Serial.println("ADC readback failed"); while(true) delay(1000); }
  doTare();
  initMotion();
  bleInit();

  Serial.println("Commands: 'r' = Raw mV stream | 't' = Tare | 'c <kg>' = Calibrate | 'p' = Live kg | 'd' = Diagnostics");
}

void loop() {
  sampleMotion();
  handleSerialCommands();

  if (pendingTare) {
    pendingTare = false;
    if (rawMonitor) stopRawMonitor();
    doTare();
  }
  if (pendingBattery) {
    pendingBattery = false;
    if (deviceConnected) sendBatteryResponse();
  }
  if (pendingVersion) {
    pendingVersion = false;
    if (deviceConnected) sendVersionResponse();
  }

  // Poll CS1238 DOUT (LOW = new 24-bit sample ready at 640 Hz)
  if (digitalRead(PIN_DOUT) == LOW) {
    avgAccum += csReadRaw24();
    avgCount++;

    if (avgCount >= AVG_SAMPLES) {
      int32_t raw = (int32_t)(avgAccum / avgCount);
      avgAccum = 0;
      avgCount = 0;

      if (rawMonitor) {
        if (millis() - lastPrintMs >= 100) {
          lastPrintMs = millis();
          float mV = (float)raw * RAW_1X_MV_PER_COUNT;
          const char* state = (mV > -2.0f && mV < 2.0f) ? "OK" : "FAULT";
          Serial.printf("raw=%8ld  %+7.1f mV  %s\n", (long)raw, mV, state);
        }
        return;
      }

      float weightKg = (float)(raw - tareOffset) / scaleFactor;

      if (deviceConnected && isMeasuring) {
        uint32_t tsUs = micros() - measStartUs;
        int offset = 2 + sampleCountInBuf * 8;
        memcpy(&packetBuf[offset],     &weightKg, 4);
        memcpy(&packetBuf[offset + 4], &tsUs,     4);
        sampleCountInBuf++;

        if (sampleCountInBuf >= SAMPLES_PER_PACKET) {
          packetBuf[0] = RES_WEIGHT_MEAS;
          packetBuf[1] = (uint8_t)(sampleCountInBuf * 8);
          pDataChar->setValue(packetBuf, 2 + sampleCountInBuf * 8);
          pDataChar->notify();
          sampleCountInBuf = 0;
        }
      }

      if (serialPrintLive && (millis() - lastPrintMs >= 100)) {
        lastPrintMs = millis();
        Serial.printf("Weight: %.2f kg (raw: %ld)\n", weightKg, (long)raw);
      }
    }
  }
}
