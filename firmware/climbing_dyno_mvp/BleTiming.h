#pragma once
#include <stdint.h>
#include <Arduino.h>

// Diagnostics & BLE link telemetry.
// Clearly separates:
//   Layer 1 (txAttempt): app attempted to send a 0x01 notification
//   Layer 2 (txApiOk / txApiErr): esp_ble_gatts_send_indicate accepted by BTC vs error
//   Layer 3 (txConfOk / txConfErr): Bluedroid ESP_GATTS_CONF_EVT (stack dispatch, NOT client ATT ACK)
//   Congestion (congestCnt): Bluedroid ESP_GATTS_CONGEST_EVT transitions to congested=true
//   Ring drops (ringDrop): samples dropped because bounded TX ring buffer overflowed
struct BleTiming {
  bool enabled = false;
  bool started = false;

  // Windowed counters (loop-owned, Core 1)
  uint32_t epoch = 0;
  uint32_t startUs = 0;
  uint32_t lastSampleUs = 0;
  uint32_t lastTxUs = 0;
  uint32_t samples = 0;
  uint32_t txAttempt = 0;
  uint32_t maxGapUs = 0;
  uint32_t gapAtUs = 0;
  uint32_t maxTxGapUs = 0;
  uint32_t maxCostUs = 0;
  uint32_t slow10ms = 0;
  uint32_t gaps250ms = 0;
  uint32_t ringDrop = 0;
  uint16_t maxQueueDepth = 0;

  // Session-cumulative counters (reset on CMD_START_WEIGHT)
  uint32_t sessionSamples = 0;
  uint32_t sessionPkts = 0;
  uint32_t sessionRingDrop = 0;

  // Callback-updated counters (written from Core 0 Bluedroid task, read from Core 1)
  volatile uint32_t cbApiOk = 0;
  volatile uint32_t cbApiErr = 0;
  volatile uint32_t cbConfOk = 0;
  volatile uint32_t cbConfErr = 0;
  volatile uint32_t cbCongest = 0;
  volatile uint32_t cbLastErr = 0;

  // Snapshots of callback counters at window start (Core 1)
  uint32_t winApiOk = 0;
  uint32_t winApiErr = 0;
  uint32_t winConfOk = 0;
  uint32_t winConfErr = 0;
  uint32_t winCongest = 0;

  // Actual negotiated BLE link state (Core 0 writes, Core 1 reads)
  volatile uint16_t connIntUnits = 0;    // * 1.25 ms
  volatile uint16_t connLatency = 0;
  volatile uint16_t connTimeoutUnits = 0; // * 10 ms
  volatile uint16_t peerMtu = 23;
  volatile uint16_t dleTxLen = 27;
  volatile uint16_t dleRxLen = 27;
  volatile int16_t  connParamStatus = -1;
  volatile bool     congested = false;

  void resetLink() {
    connIntUnits = 0;
    connLatency = 0;
    connTimeoutUnits = 0;
    peerMtu = 23;
    dleTxLen = 27;
    dleRxLen = 27;
    connParamStatus = -1;
    congested = false;
  }

  void resetSession(uint32_t sessionEpoch) {
    started = true;
    epoch = sessionEpoch;
    startUs = 0;
    lastSampleUs = 0;
    lastTxUs = 0;
    samples = txAttempt = maxGapUs = gapAtUs = maxTxGapUs = maxCostUs = slow10ms = gaps250ms = ringDrop = 0;
    maxQueueDepth = 0;
    sessionSamples = sessionPkts = sessionRingDrop = 0;
    cbApiOk = cbApiErr = cbConfOk = cbConfErr = cbCongest = cbLastErr = 0;
    winApiOk = winApiErr = winConfOk = winConfErr = winCongest = 0;
  }

  void onSample(uint32_t sessionEpoch, uint32_t tUs, uint16_t queueDepth) {
    if (!started || sessionEpoch != epoch) {
      resetSession(sessionEpoch);
      startUs = lastSampleUs = lastTxUs = tUs;
    }
    if (sessionSamples > 0) {
      uint32_t gap = tUs - lastSampleUs;
      if (gap > maxGapUs) { maxGapUs = gap; gapAtUs = tUs; }
      if (gap > 250000) ++gaps250ms;
    }
    lastSampleUs = tUs;
    ++samples;
    ++sessionSamples;
    if (queueDepth > maxQueueDepth) maxQueueDepth = queueDepth;
  }

  void onRingDrop() {
    ++ringDrop;
    ++sessionRingDrop;
  }

  void onTxAttempt(uint32_t tUs, uint32_t costUs) {
    if (sessionPkts > 0) {
      uint32_t txGap = tUs - lastTxUs;
      if (txGap > maxTxGapUs) maxTxGapUs = txGap;
    }
    lastTxUs = tUs;
    ++txAttempt;
    ++sessionPkts;
    if (costUs > maxCostUs) maxCostUs = costUs;
    if (costUs >= 10000) ++slow10ms;

    if (!enabled) return;
    if (tUs - startUs < 5000000) return;

    const uint32_t dtUs = tUs - startUs;
    const double factor = 1e6 / (double)dtUs;
    const uint32_t apiOk = cbApiOk;
    const uint32_t apiErr = cbApiErr;
    const uint32_t confOk = cbConfOk;
    const uint32_t confErr = cbConfErr;
    const uint32_t cong = cbCongest;

    // Keep line <= 115 bytes so it fits inside the 128-byte UART TX FIFO without blocking ADC polling.
    Serial.printf(
      "[t] Hz=%.1f tx=%lu ok=%lu cf=%lu er=%lu cg=%lu rd=%lu q=%u gMax=%lu cMax=%lu\n",
      samples * factor,
      (unsigned long)txAttempt,
      (unsigned long)(apiOk - winApiOk),
      (unsigned long)(confOk - winConfOk),
      (unsigned long)((apiErr - winApiErr) + (confErr - winConfErr)),
      (unsigned long)(cong - winCongest),
      (unsigned long)ringDrop,
      (unsigned)maxQueueDepth,
      (unsigned long)maxGapUs,
      (unsigned long)maxCostUs
    );

    startUs = tUs;
    winApiOk = apiOk;
    winApiErr = apiErr;
    winConfOk = confOk;
    winConfErr = confErr;
    winCongest = cong;
    samples = txAttempt = maxGapUs = gapAtUs = maxTxGapUs = maxCostUs = slow10ms = gaps250ms = ringDrop = 0;
    maxQueueDepth = 0;
  }
};
