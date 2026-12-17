/*
 * Climbing Dyno MVP Firmware (ESP32 30Pin CH340C + CS1237)
 * --------------------------------------------------------
 * - Zero external library dependencies (only official ESP32 Arduino Core required)
 * - Compatible with Tindeq Progressor BLE API -> works directly with Frez App & Tindeq App
 * - Configured for CS1237 External 2.5V Reference SKU (REFO_OFF = 1, 640Hz, 128x PGA)
 * - 3x boxcar averaging: 640 Hz raw -> ~213 Hz clean output (tunable via AVG_SAMPLES)
 * - Built-in Serial calibration saved permanently to ESP32 NVS (Preferences)
 *
 * Wiring (ESP32 30Pin Right Side <-> CS1237 External 2.5V Ref Module):
 *   D4 (GPIO 4) <-> SCLK
 *   D5 (GPIO 5) <-> DOUT
 *   3V3         <-> VCC
 *   GND         <-> GND
 *
 * Load Cell (300kg S-type, tension-positive) -> CS1237 Sensor Side:
 *   Red   (E+) -> ESP32 3V3 (leave module E+ open)
 *   Black (E-) -> ESP32 GND (shared with ADC)
 *   White (S+) -> AIN+
 *   Green (S-) -> AIN-
 *   Yellow     -> Shield (tape off or connect to GND; NEVER touch 3.3V)
 */

#include <Arduino.h>
#include <Preferences.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ===================== Pin Configuration =====================
static const int PIN_SCLK = 4;
static const int PIN_DOUT = 5;

// ===================== CS1237 Config Register =====================
// Bit 6: REFO_OFF  = 1 (Disable internal ref -> use on-board TL431 2.5V external ref)
//                    * Change to 0x2C if using Internal Reference SKU *
// Bit 5:4: SPEED   = 10 (640 Hz)  [00=10Hz, 01=40Hz, 10=640Hz, 11=1280Hz]
// Bit 3:2: PGA     = 11 (128x)    [00=1x, 01=2x, 10=64x, 11=128x]
// Bit 1:0: CHANNEL = 00 (Channel A: AIN+ / AIN-)
static const uint8_t CS1237_CONFIG_BYTE = 0x6C;

// Boxcar averaging on 640 Hz raw stream:
//   2 -> 320 Hz | 3 -> ~213 Hz (recommended) | 4 -> 160 Hz (ultra-smooth)
static const int AVG_SAMPLES = 3;

// Pack up to 15 samples per BLE notification (2 + 15*8 = 122 bytes <= 125 bytes at MTU=128).
// Runtime target defaults to 6 samples (~34.1 notify/s at 205 Hz) and auto-caps to (peerMtu - 5) / 8,
// falling back to 2 samples (18 bytes) when peer MTU is 23.
static const uint8_t MAX_SAMPLES_PER_PACKET = 15;
static const uint8_t DEFAULT_SAMPLES_PER_PACKET = 6;
static const uint16_t SAMPLE_RING_CAP = 128; // ~625 ms at 205 Hz

// Tindeq Response Codes
static const uint8_t RES_CMD_RESPONSE   = 0x00;
static const uint8_t RES_WEIGHT_MEAS    = 0x01;
// Opt-in diagnostic telemetry opcode (OFF by default, toggled via Serial 'diag')
static const uint8_t RES_DIAG_TELEMETRY = 0x7F;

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

// ===================== Global State =====================
Preferences prefs;

BLEServer*         pBleServer      = nullptr;
BLECharacteristic* pDataChar       = nullptr;
volatile bool deviceConnected      = false;
volatile bool isMeasuring          = false;
volatile bool pendingStart         = false;
volatile bool pendingStop          = false;
volatile bool pendingTare          = false;
volatile bool pendingBattery       = false;
volatile bool pendingVersion       = false;
volatile bool pendingConnUpdate    = false;
volatile uint32_t connectMs        = 0;
bool sendingWeightPkt              = false;

#if defined(CONFIG_BLUEDROID_ENABLED)
esp_bd_addr_t peerBda              = {0};
volatile bool hasPeerBda           = false;
#endif

enum ConnParamMode : uint8_t { CI_OFF = 0, CI_FAST = 1, CI_MIN = 2 };
uint8_t       targetSamplesPerPacket = DEFAULT_SAMPLES_PER_PACKET;
ConnParamMode connParamMode          = CI_FAST;
bool          flowControlEnabled     = true;
bool          diagModeEnabled        = false; // OFF by default (pure Tindeq protocol)
uint32_t      lastDiagTxMs           = 0;

int32_t  tareOffset      = 0;
float    scaleFactor     = 10000.0f; // Raw counts per 1.0 kg (update via Serial calibration)
uint32_t measStartUs     = 0;
bool     serialPrintLive = false;
bool     rawMonitor      = false; // 1x raw/mV stream for wire-tug checks
uint32_t lastPrintMs     = 0;

// 1x, external 2.5 V ref: ±2^23 counts = ±0.5 * 2.5 V = ±1250 mV
static const uint8_t CS1237_RAW_MONITOR_CFG = 0x60;
static const float RAW_1X_MV_PER_COUNT = 1250.0f / 8388608.0f;

// Averaging accumulator
int64_t avgAccum = 0;
int     avgCount = 0;

// Bounded sample ring buffer (decouples CS1237 polling from BLE TX congestion)
struct SampleItem {
  float weightKg;
  uint32_t tsUs;
};
SampleItem sampleRing[SAMPLE_RING_CAP];
uint16_t ringHead = 0;
uint16_t ringTail = 0;
uint16_t ringCount = 0;

// BLE Packet Buffer: [0x01, len, (float kg, uint32 us) * N]
uint8_t packetBuf[2 + MAX_SAMPLES_PER_PACKET * 8];
#include "BleTiming.h"
BleTiming timing;

inline void ringClear() {
  ringHead = ringTail = ringCount = 0;
}

inline void ringPush(float weightKg, uint32_t tsUs) {
  if (ringCount >= SAMPLE_RING_CAP) {
    // Bounded buffer overflow: drop oldest sample to preserve real-time freshness and record drop.
    ringTail = (ringTail + 1) % SAMPLE_RING_CAP;
    ringCount--;
    timing.onRingDrop();
  }
  sampleRing[ringHead].weightKg = weightKg;
  sampleRing[ringHead].tsUs = tsUs;
  ringHead = (ringHead + 1) % SAMPLE_RING_CAP;
  ringCount++;
}

inline SampleItem ringPop() {
  SampleItem item = sampleRing[ringTail];
  ringTail = (ringTail + 1) % SAMPLE_RING_CAP;
  ringCount--;
  return item;
}

inline uint8_t maxSamplesForPeerMtu() {
  uint16_t mtu = timing.peerMtu;
  if (mtu < 23) mtu = 23;
  uint16_t maxPayload = mtu - 3; // ATT notification header = 3 bytes
  uint16_t maxN = (maxPayload >= 2) ? ((maxPayload - 2) / 8) : 2;
  if (maxN < 2) maxN = 2;
  if (maxN > MAX_SAMPLES_PER_PACKET) maxN = MAX_SAMPLES_PER_PACKET;
  return (uint8_t)maxN;
}

inline uint8_t effectiveTargetPack() {
  uint8_t cap = maxSamplesForPeerMtu();
  return (targetSamplesPerPacket < cap) ? targetSamplesPerPacket : cap;
}

// ===================== CS1237 2-Wire Driver =====================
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
    Serial.println("[CS1237] Timeout waiting for DRDY before writeConfig!");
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
    Serial.println("[CS1237] Timeout waiting for DRDY before readConfig!");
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
  // Power-down reset CS1237 (>100us HIGH) then wake up cleanly so EN resets never desync
  digitalWrite(PIN_SCLK, HIGH);
  delayMicroseconds(300);
  digitalWrite(PIN_SCLK, LOW);
  pinMode(PIN_DOUT, INPUT);
  delay(150);

  uint8_t readback = 0xFF;
  for (int attempt = 1; attempt <= 5; attempt++) {
    csWriteConfig(CS1237_CONFIG_BYTE);
    delay(30);
    readback = csReadConfig();
    if (readback == CS1237_CONFIG_BYTE) break;
    delay(50);
  }
  Serial.printf("[CS1237] Config readback = 0x%02X (expected 0x%02X)\n",
                readback, CS1237_CONFIG_BYTE);
  if (readback != CS1237_CONFIG_BYTE) {
    Serial.println("[CS1237] WARNING: Config mismatch! Check SCLK/DOUT/VCC/GND wiring.");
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
  Serial.println("\n--- CS1237 Built-in Diagnostics ---");
  const struct { const char* name; uint8_t cfg; } tests[] = {
    {"Internal Short (ExtRef, 128x)", 0x6F}, // CH=11 (internal short), PGA=128
    {"Sensor ChA (ExtRef, 1x gain) ", 0x60}, // CH=00, PGA=1 (+/-1.25V range!)
    {"Sensor ChA (ExtRef, 128x)    ", 0x6C}, // CH=00, PGA=128
    {"Sensor ChA (IntRef, 128x)    ", 0x2C}, // REFO_OFF=0, CH=00, PGA=128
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
  csWriteConfig(CS1237_CONFIG_BYTE);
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
  csWriteConfig(CS1237_CONFIG_BYTE);
  delay(20);
  Serial.println("[RAW] Stream OFF. Restored 128x config.");
}

void startRawMonitor() {
  serialPrintLive = false;
  csWriteConfig(CS1237_RAW_MONITOR_CFG);
  delay(30);
  uint8_t rb = csReadConfig();
  avgAccum = 0;
  avgCount = 0;
  ringClear();
  rawMonitor = true;
  lastPrintMs = 0;
  Serial.printf("[RAW] 1x stream ON (readback 0x%02X). Type 'r' to stop.\n", rb);
  Serial.println("[RAW] |mV| < 2 => OK. A loose lead sits near -220 mV (FAULT).");
  if (rb != CS1237_RAW_MONITOR_CFG) {
    Serial.println("[RAW] WARNING: config mismatch. Check SCLK/DOUT.");
  }
}

// ===================== BLE Callbacks & Stack Telemetry =====================
#if defined(CONFIG_BLUEDROID_ENABLED)
void onCustomGattsEvent(esp_gatts_cb_event_t event, esp_gatt_if_t gatts_if, esp_ble_gatts_cb_param_t* param) {
  (void)gatts_if;
  switch (event) {
    case ESP_GATTS_CONNECT_EVT:
      memcpy(peerBda, param->connect.remote_bda, sizeof(esp_bd_addr_t));
      hasPeerBda = true;
      timing.resetLink();
      timing.connIntUnits = param->connect.conn_params.interval;
      timing.connLatency = param->connect.conn_params.latency;
      timing.connTimeoutUnits = param->connect.conn_params.timeout;
      connectMs = millis();
      pendingConnUpdate = (connParamMode != CI_OFF);
      break;
    case ESP_GATTS_DISCONNECT_EVT:
      hasPeerBda = false;
      pendingConnUpdate = false;
      timing.resetLink();
      break;
    case ESP_GATTS_MTU_EVT:
      timing.peerMtu = param->mtu.mtu;
      break;
    case ESP_GATTS_CONGEST_EVT:
      timing.congested = param->congest.congested;
      if (param->congest.congested) {
        timing.cbCongest = timing.cbCongest + 1;
      }
      break;
    case ESP_GATTS_CONF_EVT:
      if (pDataChar != nullptr && param->conf.handle == pDataChar->getHandle()) {
        if (param->conf.status == ESP_GATT_OK) {
          timing.cbConfOk = timing.cbConfOk + 1;
        } else {
          timing.cbConfErr = timing.cbConfErr + 1;
          timing.cbLastErr = (uint32_t)param->conf.status;
        }
      }
      break;
    default:
      break;
  }
}

void onCustomGapEvent(esp_gap_ble_cb_event_t event, esp_ble_gap_cb_param_t* param) {
  switch (event) {
    case ESP_GAP_BLE_UPDATE_CONN_PARAMS_EVT:
      timing.connIntUnits = param->update_conn_params.conn_int;
      timing.connLatency = param->update_conn_params.latency;
      timing.connTimeoutUnits = param->update_conn_params.timeout;
      timing.connParamStatus = (int16_t)param->update_conn_params.status;
      break;
    case ESP_GAP_BLE_SET_PKT_LENGTH_COMPLETE_EVT:
      if (param->pkt_data_length_cmpl.status == ESP_BT_STATUS_SUCCESS) {
        timing.dleTxLen = param->pkt_data_length_cmpl.params.tx_len;
        timing.dleRxLen = param->pkt_data_length_cmpl.params.rx_len;
      }
      break;
    default:
      break;
  }
}

void applyConnParamsIfConnected() {
  if (!deviceConnected || !hasPeerBda || pBleServer == nullptr) return;
  if (connParamMode == CI_OFF) return;

  uint16_t minInt = (connParamMode == CI_MIN) ? 0x0006 : 0x000C; // 7.5 ms or 15 ms
  uint16_t maxInt = (connParamMode == CI_MIN) ? 0x000C : 0x0018; // 15 ms or 30 ms
  pBleServer->requestConnParams(peerBda, minInt, maxInt, 0, 400);
  esp_ble_gap_set_pkt_data_len(peerBda, 251);
}
#endif

class DataCharCallbacks : public BLECharacteristicCallbacks {
  void onStatus(BLECharacteristic* pCharacteristic, Status s, uint32_t code) override {
    (void)pCharacteristic;
    if (!sendingWeightPkt) return;
    if (s == SUCCESS_NOTIFY) {
      timing.cbApiOk = timing.cbApiOk + 1;
    } else {
      timing.cbApiErr = timing.cbApiErr + 1;
      timing.cbLastErr = (code != 0) ? code : (uint32_t)s;
    }
  }
};

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* pServer) override {
    (void)pServer;
    deviceConnected = true;
    Serial.println("[BLE] Client connected");
  }

  void onDisconnect(BLEServer* pServer) override {
    deviceConnected = false;
    pendingStop = true;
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
        pendingStop = false;
        pendingStart = true;
        break;
      case CMD_STOP_WEIGHT:
      case CMD_SHUTDOWN:
        pendingStart = false;
        pendingStop = true;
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
#if defined(CONFIG_BLUEDROID_ENABLED)
  BLEDevice::setCustomGattsHandler(onCustomGattsEvent);
  BLEDevice::setCustomGapHandler(onCustomGapEvent);
#endif

  pBleServer = BLEDevice::createServer();
  pBleServer->setCallbacks(new ServerCallbacks());

  BLEService* pService = pBleServer->createService(SERVICE_UUID);

  pDataChar = pService->createCharacteristic(
      DATA_CHAR_UUID,
      BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_READ
  );
  pDataChar->addDescriptor(new BLE2902());
  pDataChar->setCallbacks(new DataCharCallbacks());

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
  Serial.printf("[BLE] Advertising as %s (stack=%s, pack=%u, ci=%s, flow=%s)...\n",
                DEVICE_NAME,
                BLEDevice::getBLEStackString().c_str(),
                (unsigned)targetSamplesPerPacket,
                connParamMode == CI_OFF ? "off" : (connParamMode == CI_MIN ? "min" : "fast"),
                flowControlEnabled ? "on" : "off");
}

void sendDiagTelemetry() {
  // Opt-in 1 Hz diagnostic telemetry on opcode 0x7F (20 bytes <= min MTU 23).
  // Payload: [0x7F, 18, uint32 pktSeq, uint32 samplesTotal, uint32 txConfOk,
  //           uint16 txErrTotal, uint16 congestCnt, uint16 connIntUnits]
  if (!deviceConnected || !diagModeEnabled || timing.congested) return;
  uint8_t buf[20];
  buf[0] = RES_DIAG_TELEMETRY;
  buf[1] = 18;
  uint32_t pktSeq = timing.sessionPkts;
  uint32_t samplesTotal = timing.sessionSamples;
  uint32_t confOk = timing.cbConfOk;
  uint32_t errSum = timing.cbApiErr + timing.cbConfErr + timing.sessionRingDrop;
  uint16_t err16 = (errSum > 65535) ? 65535 : (uint16_t)errSum;
  uint32_t congSum = timing.cbCongest;
  uint16_t cong16 = (congSum > 65535) ? 65535 : (uint16_t)congSum;
  uint16_t ciUnits = timing.connIntUnits;

  memcpy(&buf[2],  &pktSeq, 4);
  memcpy(&buf[6],  &samplesTotal, 4);
  memcpy(&buf[10], &confOk, 4);
  memcpy(&buf[14], &err16, 2);
  memcpy(&buf[16], &cong16, 2);
  memcpy(&buf[18], &ciUnits, 2);

  sendingWeightPkt = false;
  pDataChar->setValue(buf, sizeof(buf));
  pDataChar->notify();
}

void sendBatteryResponse() {
  // USB-powered MVP: report a healthy 3950 mV so Apps don't show low-battery warnings
  uint32_t mv = 3950;
  uint8_t buf[6];
  buf[0] = RES_CMD_RESPONSE;
  buf[1] = 4;
  memcpy(&buf[2], &mv, 4);
  pDataChar->setValue(buf, sizeof(buf));
  pDataChar->notify();
}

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

// ===================== Serial Calibration & Diagnostic CLI =====================
void printBleInfo() {
  const char* ciStr = (connParamMode == CI_OFF) ? "off" : (connParamMode == CI_MIN ? "min(7.5-15ms)" : "fast(15-30ms)");
  Serial.printf(
    "[BLE] stack=%s conn=%d meas=%d | mtu=%u (maxPack=%u) | ci=%.2fms lat=%u to=%ums st=%d | dle=%u/%u | cong=%d\n",
    BLEDevice::getBLEStackString().c_str(),
    (int)deviceConnected,
    (int)isMeasuring,
    (unsigned)timing.peerMtu,
    (unsigned)maxSamplesForPeerMtu(),
    timing.connIntUnits * 1.25f,
    (unsigned)timing.connLatency,
    (unsigned)(timing.connTimeoutUnits * 10),
    (int)timing.connParamStatus,
    (unsigned)timing.dleTxLen,
    (unsigned)timing.dleRxLen,
    (int)timing.congested
  );
  Serial.printf(
    "[CFG] pack=%u (eff=%u) ci_req=%s flow=%s diag=%s stats=%s | sess: s=%lu tx=%lu apiOk=%lu apiErr=%lu confOk=%lu confErr=%lu cong=%lu rDrop=%lu lastErr=%lu\n",
    (unsigned)targetSamplesPerPacket,
    (unsigned)effectiveTargetPack(),
    ciStr,
    flowControlEnabled ? "on" : "off",
    diagModeEnabled ? "on" : "off",
    timing.enabled ? "on" : "off",
    (unsigned long)timing.sessionSamples,
    (unsigned long)timing.sessionPkts,
    (unsigned long)timing.cbApiOk,
    (unsigned long)timing.cbApiErr,
    (unsigned long)timing.cbConfOk,
    (unsigned long)timing.cbConfErr,
    (unsigned long)timing.cbCongest,
    (unsigned long)timing.sessionRingDrop,
    (unsigned long)timing.cbLastErr
  );
}

void processSerialLine(String line) {
  line.trim();
  if (line.length() == 0) return;

  if (line == "stats") {
    timing.enabled = !timing.enabled;
    Serial.printf("[timing] %s\n", timing.enabled ? "ON" : "OFF");
  } else if (line == "info") {
    printBleInfo();
  } else if (line == "diag") {
    diagModeEnabled = !diagModeEnabled;
    lastDiagTxMs = millis();
    Serial.printf("[diag] 1Hz 0x7F telemetry: %s\n", diagModeEnabled ? "ON" : "OFF");
  } else if (line.startsWith("pack ")) {
    int n = line.substring(5).toInt();
    if (n < 2 || n > MAX_SAMPLES_PER_PACKET) {
      Serial.printf("[cfg] pack range is 2..%u\n", (unsigned)MAX_SAMPLES_PER_PACKET);
    } else {
      targetSamplesPerPacket = (uint8_t)n;
      Serial.printf("[cfg] target pack=%u (effective=%u at mtu=%u)\n",
                    (unsigned)targetSamplesPerPacket, (unsigned)effectiveTargetPack(), (unsigned)timing.peerMtu);
    }
  } else if (line == "ci off") {
    connParamMode = CI_OFF;
    Serial.println("[cfg] ci=off (reconnect to test default host CI)");
  } else if (line == "ci fast") {
    connParamMode = CI_FAST;
    Serial.println("[cfg] ci=fast (15-30ms + DLE)");
#if defined(CONFIG_BLUEDROID_ENABLED)
    applyConnParamsIfConnected();
#endif
  } else if (line == "ci min") {
    connParamMode = CI_MIN;
    Serial.println("[cfg] ci=min (7.5-15ms + DLE)");
#if defined(CONFIG_BLUEDROID_ENABLED)
    applyConnParamsIfConnected();
#endif
  } else if (line == "flow on") {
    flowControlEnabled = true;
    Serial.println("[cfg] flow=on (ring buffer + congestion gate)");
  } else if (line == "flow off") {
    flowControlEnabled = false;
    Serial.println("[cfg] flow=off (direct notify)");
  } else if (line == "preset baseline") {
    targetSamplesPerPacket = 2;
    connParamMode = CI_OFF;
    flowControlEnabled = false;
    Serial.println("[cfg] preset=baseline (pack=2, ci=off, flow=off; reconnect to reset CI)");
  } else if (line == "preset fix") {
    targetSamplesPerPacket = DEFAULT_SAMPLES_PER_PACKET;
    connParamMode = CI_FAST;
    flowControlEnabled = true;
    Serial.printf("[cfg] preset=fix (pack=%u, ci=fast, flow=on)\n", (unsigned)targetSamplesPerPacket);
#if defined(CONFIG_BLUEDROID_ENABLED)
    applyConnParamsIfConnected();
#endif
  } else if (line == "t" || line == "T") {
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
    Serial.println("Commands: r | t | c <kg> | p | d | info | stats | diag | pack <2..15> | ci <off|fast|min> | flow <on|off> | preset <baseline|fix>");
  }
}

void handleSerialCommands() {
  static char lineBuf[64];
  static size_t lineLen = 0;

  while (Serial.available()) {
    char ch = (char)Serial.read();
    if (ch == '\r') continue;
    if (ch == '\n') {
      lineBuf[lineLen] = '\0';
      lineLen = 0;
      processSerialLine(String(lineBuf));
    } else if (lineLen < sizeof(lineBuf) - 1) {
      lineBuf[lineLen++] = ch;
    }
  }
}

void flushWeightPackets(uint32_t session) {
  if (!deviceConnected || !isMeasuring || ringCount == 0) return;

  const uint8_t targetN = effectiveTargetPack();
  const uint8_t maxN = maxSamplesForPeerMtu();

  if (flowControlEnabled) {
    if (timing.congested) return;
    if (ringCount < targetN) return;

    // Drain up to 2 packets per loop iteration so ADC polling stays responsive.
    // If backlog grew during a brief RF hiccup, pack up to maxN to catch up quickly.
    for (int burst = 0; burst < 2 && !timing.congested && ringCount >= targetN; burst++) {
      uint8_t n = (ringCount > targetN) ? (uint8_t)((ringCount < maxN) ? ringCount : maxN) : targetN;
      packetBuf[0] = RES_WEIGHT_MEAS;
      packetBuf[1] = (uint8_t)(n * 8);
      for (uint8_t i = 0; i < n; i++) {
        SampleItem item = ringPop();
        int offset = 2 + i * 8;
        memcpy(&packetBuf[offset],     &item.weightKg, 4);
        memcpy(&packetBuf[offset + 4], &item.tsUs,     4);
      }
      const uint32_t txStart = micros();
      sendingWeightPkt = true;
      pDataChar->setValue(packetBuf, 2 + n * 8);
      pDataChar->notify();
      sendingWeightPkt = false;
      timing.onTxAttempt(txStart - session, micros() - txStart);
    }
  } else {
    // Direct baseline-style send (no congestion gating, fixed targetN)
    if (ringCount < targetN) return;
    packetBuf[0] = RES_WEIGHT_MEAS;
    packetBuf[1] = (uint8_t)(targetN * 8);
    for (uint8_t i = 0; i < targetN; i++) {
      SampleItem item = ringPop();
      int offset = 2 + i * 8;
      memcpy(&packetBuf[offset],     &item.weightKg, 4);
      memcpy(&packetBuf[offset + 4], &item.tsUs,     4);
    }
    const uint32_t txStart = micros();
    sendingWeightPkt = true;
    pDataChar->setValue(packetBuf, 2 + targetN * 8);
    pDataChar->notify();
    sendingWeightPkt = false;
    timing.onTxAttempt(txStart - session, micros() - txStart);
  }
}

// ===================== Setup & Main Loop =====================
void setup() {
  Serial.begin(115200);
  delay(800);
  Serial.println("\n=== Climbing Dyno MVP (ESP32-C3 + CS1237) ===");

  prefs.begin("dyno", false);
  scaleFactor = prefs.getFloat("scale", 10000.0f);
  Serial.printf("[Init] Loaded scaleFactor = %.2f\n", scaleFactor);

  csInit();
  doTare();
  bleInit();

  Serial.println("Commands: 'r' = Raw mV stream | 't' = Tare | 'c <kg>' = Calibrate | 'p' = Live kg | 'd' = Diagnostics");
}

void loop() {
  handleSerialCommands();

#if defined(CONFIG_BLUEDROID_ENABLED)
  if (pendingConnUpdate && deviceConnected && (millis() - connectMs >= 300)) {
    pendingConnUpdate = false;
    applyConnParamsIfConnected();
  }
#endif

  if (pendingStop) {
    pendingStop = false;
    isMeasuring = false;
    ringClear();
    Serial.println("[BLE] Stop weight stream");
  }
  if (pendingStart) {
    pendingStart = false;
    measStartUs = micros();
    ringClear();
    avgAccum = 0;
    avgCount = 0;
    timing.resetSession(measStartUs);
    lastDiagTxMs = millis();
    isMeasuring = true;
    Serial.println("[BLE] Start weight stream");
  }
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

  // Poll CS1237 DOUT (LOW = new 24-bit sample ready at 640 Hz)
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
        const uint32_t session = measStartUs;
        const uint32_t tsUs = micros() - session;
        ringPush(weightKg, tsUs);
        timing.onSample(session, tsUs, ringCount);
      }

      if (serialPrintLive && (millis() - lastPrintMs >= 100)) {
        lastPrintMs = millis();
        Serial.printf("Weight: %.2f kg (raw: %ld)\n", weightKg, (long)raw);
      }
    }
  }

  // Drain bounded TX ring buffer (decoupled from ADC polling)
  if (deviceConnected && isMeasuring) {
    flushWeightPackets(measStartUs);
    if (diagModeEnabled && (millis() - lastDiagTxMs >= 1000)) {
      lastDiagTxMs = millis();
      sendDiagTelemetry();
    }
  }
}
