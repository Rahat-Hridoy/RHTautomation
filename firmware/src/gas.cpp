#include "gas.h"
#include "pins.h"
#include "config.h"
#include "events.h"
#include "log.h"

#include <ArduinoJson.h>
#include <LittleFS.h>

namespace {
const char* GAS_CFG_PATH = "/gas_cfg.json";

bool fsReady = false;
int threshold = GAS_THRESHOLD;

// Moving average buffer (8 samples at 1 Hz)
int samples[GAS_AVG_WINDOW] = {0};
uint8_t sampleIdx = 0;
uint8_t sampleCount = 0;
long sampleSum = 0;
int lastRaw = 0;
int lastAvg = 0;

// Timing & state flags
unsigned long bootMs = 0;
unsigned long lastSampleMs = 0;
unsigned long lastAlertRepeatMs = 0;

bool ready = false;
bool alertActive = false;
uint8_t confirmCounter = 0;

// Mute state (duration-based for millis() wrap safety)
bool muted = false;
unsigned long muteStartMs = 0;
unsigned long muteDurationMs = 0;

// Calibration state (duration-based for millis() wrap safety)
bool calibrating = false;
unsigned long calibStartMs = 0;

// Non-blocking buzzer double-beep pattern: ON 200ms, OFF 150ms, ON 200ms, OFF 950ms
constexpr uint8_t BUZZER_STEPS = 4;
constexpr unsigned long BUZZER_DURATIONS_MS[BUZZER_STEPS] = {200UL, 150UL, 200UL, 950UL};
constexpr bool BUZZER_ON_STEP[BUZZER_STEPS] = {true, false, true, false};
uint8_t buzzerStep = 0;
unsigned long buzzerStepStartMs = 0;
bool buzzerPinState = false;

void writeBuzzer(bool on) {
  if (buzzerPinState == on) {
    return;
  }
  buzzerPinState = on;
  const uint8_t offLevel = (BUZZER_ACTIVE_LEVEL == HIGH) ? LOW : HIGH;
  digitalWrite(PIN_BUZZER, on ? BUZZER_ACTIVE_LEVEL : offLevel);
}

void updateBuzzerPattern(unsigned long nowMs) {
  if (!alertActive || muted) {
    writeBuzzer(false);
    buzzerStep = 0;
    return;
  }

  if (nowMs - buzzerStepStartMs >= BUZZER_DURATIONS_MS[buzzerStep]) {
    buzzerStep = (buzzerStep + 1) % BUZZER_STEPS;
    buzzerStepStartMs = nowMs;
  }
  writeBuzzer(BUZZER_ON_STEP[buzzerStep]);
}

void loadThresholdFromFs() {
  if (!fsReady || !LittleFS.exists(GAS_CFG_PATH)) {
    return;
  }
  File f = LittleFS.open(GAS_CFG_PATH, "r");
  if (!f) {
    LOG_WARN("Failed to open %s for reading", GAS_CFG_PATH);
    return;
  }

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err) {
    LOG_WARN("Corrupt %s (%s), using default threshold", GAS_CFG_PATH, err.c_str());
    return;
  }

  if (doc["gas_threshold"].is<int>()) {
    const int saved = doc["gas_threshold"].as<int>();
    if (saved >= GAS_THRESHOLD_MIN && saved <= GAS_THRESHOLD_MAX) {
      threshold = saved;
      LOG_INFO("Loaded persisted gas_threshold=%d", threshold);
    }
  }
}

void saveThresholdToFs() {
  if (!fsReady) {
    LOG_WARN("LittleFS unavailable; threshold change not persisted");
    return;
  }
  File f = LittleFS.open(GAS_CFG_PATH, "w");
  if (!f) {
    LOG_ERROR("Failed to open %s for writing", GAS_CFG_PATH);
    return;
  }

  JsonDocument doc;
  doc["gas_threshold"] = threshold;
  serializeJson(doc, f);
  f.close();
  LOG_INFO("Persisted gas_threshold=%d to LittleFS", threshold);
}
}  // namespace

void gasInit() {
  // Ensure buzzer starts OFF before setting OUTPUT mode
  const uint8_t offLevel = (BUZZER_ACTIVE_LEVEL == HIGH) ? LOW : HIGH;
  digitalWrite(PIN_BUZZER, offLevel);
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, offLevel);
  buzzerPinState = false;

  fsReady = LittleFS.begin();
  if (!fsReady) {
    LOG_WARN("LittleFS mount failed; using default gas_threshold=%d", threshold);
  } else {
    loadThresholdFromFs();
  }

  bootMs = millis();
  lastSampleMs = bootMs;
  lastRaw = analogRead(PIN_GAS_SENSOR);
  lastAvg = lastRaw;
  LOG_INFO("Gas monitor init: threshold=%d warmup=%lu ms", threshold, GAS_WARMUP_MS);
}

bool gasUpdate(unsigned long nowMs) {
  bool stateChanged = false;

  // Check warm-up completion
  if (!ready && (nowMs - bootMs >= GAS_WARMUP_MS)) {
    ready = true;
    stateChanged = true;
    LOG_INFO("MQ-5 warm-up complete (gas_ready=true)");
  }

  // Check mute expiration
  if (muted && (nowMs - muteStartMs >= muteDurationMs)) {
    muted = false;
    stateChanged = true;
    LOG_INFO("Buzzer mute expired");
    if (alertActive) {
      buzzerStep = 0;
      buzzerStepStartMs = nowMs;
    }
  }

  // Check calibration window expiration (5 minutes)
  if (calibrating && (nowMs - calibStartMs >= GAS_CALIBRATE_DURATION_MS)) {
    calibrating = false;
    LOG_INFO("Gas calibration mode ended");
  }

  // 1 Hz sampling and moving average
  if (nowMs - lastSampleMs >= GAS_SAMPLE_INTERVAL_MS) {
    lastSampleMs = nowMs;
    lastRaw = analogRead(PIN_GAS_SENSOR);

    if (sampleCount == GAS_AVG_WINDOW) {
      sampleSum -= samples[sampleIdx];
    } else {
      ++sampleCount;
    }
    samples[sampleIdx] = lastRaw;
    sampleSum += lastRaw;
    sampleIdx = (sampleIdx + 1) % GAS_AVG_WINDOW;
    lastAvg = static_cast<int>(sampleSum / sampleCount);

    // SAFETY: Never trigger gas alarm during sensor warm-up period.
    // SAFETY: Gas alarm NEVER switches any relay (sparks near gas are dangerous).
    if (ready) {
      if (!alertActive) {
        if (lastAvg >= threshold) {
          ++confirmCounter;
          if (confirmCounter >= GAS_CONFIRM_COUNT) {
            alertActive = true;
            confirmCounter = GAS_CONFIRM_COUNT;
            lastAlertRepeatMs = nowMs;
            buzzerStep = 0;
            buzzerStepStartMs = nowMs;
            stateChanged = true;
            LOG_ERROR("GAS ALERT! avg=%d threshold=%d", lastAvg, threshold);
            eventsPushGas("gas_alert", lastAvg);
          }
        } else {
          confirmCounter = 0;
        }
      } else {
        // Hysteresis: clear only when average drops strictly below (threshold - GAS_HYSTERESIS)
        const int clearLevel = threshold - GAS_HYSTERESIS;
        if (lastAvg < clearLevel) {
          alertActive = false;
          confirmCounter = 0;
          stateChanged = true;
          LOG_INFO("Gas alert cleared: avg=%d < clear=%d", lastAvg, clearLevel);
          eventsPushGas("gas_clear", lastAvg);
        } else if (nowMs - lastAlertRepeatMs >= GAS_ALERT_REPEAT_MS) {
          lastAlertRepeatMs = nowMs;
          LOG_WARN("Gas alert persists: avg=%d", lastAvg);
          eventsPushGas("gas_alert", lastAvg);
        }
      }
    }
  }

  updateBuzzerPattern(nowMs);
  return stateChanged;
}

bool gasSetThreshold(int newThreshold) {
  if (newThreshold < GAS_THRESHOLD_MIN || newThreshold > GAS_THRESHOLD_MAX) {
    return false;
  }
  if (threshold == newThreshold) {
    return true;
  }
  threshold = newThreshold;
  saveThresholdToFs();
  return true;
}

bool gasMute(uint32_t seconds, unsigned long nowMs) {
  if (seconds > GAS_MUTE_MAX_S) {
    return false;
  }
  if (seconds == 0) {
    if (muted) {
      muted = false;
      buzzerStep = 0;
      buzzerStepStartMs = nowMs;
      LOG_INFO("Buzzer unmuted");
    }
    return true;
  }
  muted = true;
  muteStartMs = nowMs;
  muteDurationMs = static_cast<unsigned long>(seconds) * 1000UL;
  writeBuzzer(false);
  LOG_INFO("Buzzer muted for %lu s", static_cast<unsigned long>(seconds));
  return true;
}

void gasSetCalibrate(bool enable, unsigned long nowMs) {
  calibrating = enable;
  if (enable) {
    calibStartMs = nowMs;
    LOG_INFO("Gas calibration mode started (2s raw telemetry for 5 min)");
  } else {
    LOG_INFO("Gas calibration mode stopped");
  }
}

bool gasIsReady() { return ready; }
bool gasIsAlert() { return alertActive; }
bool gasIsMuted() { return muted; }
bool gasIsCalibrating() { return calibrating; }
int gasGetThreshold() { return threshold; }
int gasGetAvgReading() { return lastAvg; }
int gasGetRawReading() { return lastRaw; }
