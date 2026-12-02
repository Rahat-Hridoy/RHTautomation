#include <Arduino.h>
#include <ESP8266WiFi.h>

#include "pins.h"
#include "config.h"
#include "log.h"
#include "events.h"
#include "relays.h"
#include "water.h"
#include "motor_guard.h"
#include "gas.h"
#include "status_led.h"
#include "mqtt_link.h"

namespace {
unsigned long lastTelemetryMs = 0;
unsigned long lastStatusLogMs = 0;

void logStatusSummary() {
  uint8_t r[RELAY_COUNT] = {0};
  relaysGetArray(r);
  LOG_INFO(
      "SUMMARY wifi=%s mqtt=%s gas=%d(ready=%d,alert=%d,muted=%d,thr=%d) "
      "tank=%s relays=[%u,%u,%u,%u] heap=%lu",
      mqttLinkIsWifiConnected() ? "up" : "down",
      mqttLinkIsConnected() ? "up" : "down",
      gasGetAvgReading(),
      gasIsReady() ? 1 : 0,
      gasIsAlert() ? 1 : 0,
      gasIsMuted() ? 1 : 0,
      gasGetThreshold(),
      waterIsFull() ? "FULL" : "NOT_FULL",
      r[0], r[1], r[2], r[3],
      static_cast<unsigned long>(ESP.getFreeHeap()));
}
}  // namespace

void setup() {
  // 1. Drive all relay pins inactive FIRST before Serial or any other init.
  relaysInit();

  Serial.begin(115200);
  Serial.println();
  LOG_INFO("RHT Automation booting (fw=%s hw=%s)", FW_VERSION, HW_MODEL);

  eventsInit();
  statusLedInit();
  waterInit();
  motorGuardInit();
  gasInit();
  mqttLinkInit();

  // Queued and published as soon as MQTT connects.
  eventsPushSimple("boot");

  const unsigned long nowMs = millis();
  lastTelemetryMs = nowMs;
  lastStatusLogMs = nowMs;
}

void loop() {
  const unsigned long nowMs = millis();

  // 1. Local safety sensors & guards (always active even when offline)
  if (waterUpdate(nowMs)) {
    mqttLinkRequestStatePublish();
  }

  if (motorGuardUpdate(nowMs)) {
    mqttLinkRequestStatePublish();
  }

  if (gasUpdate(nowMs)) {
    mqttLinkRequestStatePublish();
  }

  // 2. Connectivity & MQTT sync
  mqttLinkUpdate(nowMs);

  // 3. Status LED reflects WiFi + MQTT health
  statusLedUpdate(nowMs, mqttLinkIsConnected());

  // 4. Periodic telemetry (2s raw readings during calibration, else TELEMETRY_INTERVAL_MS)
  const unsigned long telemetryInterval =
      gasIsCalibrating() ? GAS_CALIBRATE_INTERVAL_MS : TELEMETRY_INTERVAL_MS;
  if (nowMs - lastTelemetryMs >= telemetryInterval) {
    lastTelemetryMs = nowMs;
    const int gasVal = gasIsCalibrating() ? gasGetRawReading() : gasGetAvgReading();
    mqttLinkPublishTelemetry(gasVal, nowMs);
  }

  // 5. Periodic one-line serial health summary (every 30s)
  if (nowMs - lastStatusLogMs >= STATUS_LOG_INTERVAL_MS) {
    lastStatusLogMs = nowMs;
    logStatusSummary();
  }

  yield();
}
