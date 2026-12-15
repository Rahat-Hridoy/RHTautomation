#include "mqtt_link.h"
#include "config.h"
#include "pins.h"
#include "relays.h"
#include "water.h"
#include "motor_guard.h"
#include "gas.h"
#include "events.h"
#include "log.h"

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #warning "secrets.h not found - compiling with placeholder secrets.example.h"
  #include "secrets.example.h"
#endif

#include <ESP8266WiFi.h>
#include <WiFiClientSecureBearSSL.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

namespace {
BearSSL::WiFiClientSecure tlsClient;
PubSubClient mqtt(tlsClient);

char clientId[48];
char topicCmd[64];
char topicCfg[64];
char topicState[64];
char topicTelemetry[64];
char topicEvent[64];
char topicStatus[64];

bool stateDirty = true;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastMqttAttemptMs = 0;
unsigned long mqttBackoffMs = MQTT_RECONNECT_MIN_MS;
bool wifiWasConnected = false;
bool mqttWasConnected = false;

void buildTopics() {
  snprintf(clientId, sizeof(clientId), "rht-%s", DEVICE_ID);
  snprintf(topicCmd, sizeof(topicCmd), "rht/%s/cmd", DEVICE_ID);
  snprintf(topicCfg, sizeof(topicCfg), "rht/%s/cfg", DEVICE_ID);
  snprintf(topicState, sizeof(topicState), "rht/%s/state", DEVICE_ID);
  snprintf(topicTelemetry, sizeof(topicTelemetry), "rht/%s/telemetry", DEVICE_ID);
  snprintf(topicEvent, sizeof(topicEvent), "rht/%s/event", DEVICE_ID);
  snprintf(topicStatus, sizeof(topicStatus), "rht/%s/status", DEVICE_ID);
}

void publishState() {
  if (!mqtt.connected()) {
    return;
  }

  JsonDocument doc;
  doc["v"] = 1;

  uint8_t relayArr[RELAY_COUNT] = {0};
  relaysGetArray(relayArr);
  JsonArray relaysJson = doc["relays"].to<JsonArray>();
  for (uint8_t i = 0; i < RELAY_COUNT; ++i) {
    relaysJson.add(relayArr[i]);
  }

  doc["tank_full"] = waterIsFull();
  doc["gas_alert"] = gasIsAlert();
  doc["gas_ready"] = gasIsReady();
  doc["muted"] = gasIsMuted();
  doc["gas_threshold"] = gasGetThreshold();
  doc["fw"] = FW_VERSION;
  doc["hw"] = HW_MODEL;

  char payload[MQTT_BUFFER_SIZE];
  const size_t len = serializeJson(doc, payload, sizeof(payload));
  if (len == 0 || len >= sizeof(payload)) {
    LOG_ERROR("State JSON overflow");
    return;
  }

  // Retained so backend/app immediately sees latest device state
  if (mqtt.publish(topicState, payload, true)) {
    stateDirty = false;
    LOG_INFO("Published state (%u B)", static_cast<unsigned>(len));
  } else {
    LOG_WARN("Failed to publish state");
  }
}

void publishEvent(const DeviceEvent& ev) {
  if (!mqtt.connected()) {
    return;
  }

  JsonDocument doc;
  doc["v"] = 1;
  doc["type"] = ev.type;
  if (ev.hasGas) {
    doc["gas"] = ev.gas;
  }
  if (ev.hasReason) {
    doc["reason"] = ev.reason;
  }

  char payload[MQTT_BUFFER_SIZE];
  const size_t len = serializeJson(doc, payload, sizeof(payload));
  if (len == 0 || len >= sizeof(payload)) {
    LOG_ERROR("Event JSON overflow");
    return;
  }

  if (mqtt.publish(topicEvent, payload, false)) {
    LOG_INFO("Published event: %s", payload);
  } else {
    LOG_WARN("Failed to publish event: %s", ev.type);
  }
}

void handleCmd(const JsonDocument& doc, unsigned long nowMs) {
  // Relay command: {"v":1,"ch":2,"on":true}
  if (doc["ch"].is<JsonVariantConst>() || doc["on"].is<JsonVariantConst>()) {
    if (!doc["ch"].is<int>() || !doc["on"].is<bool>()) {
      eventsPushRejected("invalid_relay_types");
      return;
    }
    const int ch = doc["ch"].as<int>();
    const bool on = doc["on"].as<bool>();
    if (ch < 1 || ch > static_cast<int>(RELAY_COUNT)) {
      eventsPushRejected("invalid_channel");
      return;
    }

    const uint8_t idx = static_cast<uint8_t>(ch - 1);
    bool changed = false;
    if (idx == MOTOR_RELAY_INDEX) {
      changed = motorGuardSet(on, nowMs);
    } else {
      changed = relaysSet(idx, on);
    }
    if (changed) {
      stateDirty = true;
    }
    return;
  }

  // Mute command: {"v":1,"mute_s":600}
  if (doc["mute_s"].is<JsonVariantConst>()) {
    if (!doc["mute_s"].is<long>()) {
      eventsPushRejected("invalid_mute_type");
      return;
    }
    const long muteSec = doc["mute_s"].as<long>();
    if (muteSec < 0 || muteSec > static_cast<long>(GAS_MUTE_MAX_S)) {
      eventsPushRejected("mute_out_of_range");
      return;
    }
    const bool wasMuted = gasIsMuted();
    gasMute(static_cast<uint32_t>(muteSec), nowMs);
    if (wasMuted != gasIsMuted()) {
      stateDirty = true;
    }
    return;
  }

  eventsPushRejected("unknown_cmd");
}

void handleCfg(const JsonDocument& doc, unsigned long nowMs) {
  bool anyApplied = false;

  if (doc["gas_threshold"].is<JsonVariantConst>()) {
    if (!doc["gas_threshold"].is<int>()) {
      eventsPushRejected("invalid_gas_threshold_type");
      return;
    }
    const int newThresh = doc["gas_threshold"].as<int>();
    const int prevThresh = gasGetThreshold();
    if (!gasSetThreshold(newThresh)) {
      eventsPushRejected("gas_threshold_out_of_range");
      return;
    }
    if (prevThresh != gasGetThreshold()) {
      stateDirty = true;
    }
    anyApplied = true;
  }

  if (doc["gas_calibrate"].is<JsonVariantConst>()) {
    if (!doc["gas_calibrate"].is<bool>()) {
      eventsPushRejected("invalid_gas_calibrate_type");
      return;
    }
    gasSetCalibrate(doc["gas_calibrate"].as<bool>(), nowMs);
    anyApplied = true;
  }

  if (anyApplied) {
    eventsPushSimple("cfg_applied");
  } else {
    eventsPushRejected("unknown_cfg");
  }
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  LOG_DEBUG("MQTT RX [%s] (%u B)", topic, length);

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    LOG_WARN("Rejected malformed JSON on %s: %s", topic, err.c_str());
    eventsPushRejected("invalid_json");
    return;
  }

  if (!doc["v"].is<int>() || doc["v"].as<int>() != 1) {
    LOG_WARN("Rejected unsupported payload version on %s", topic);
    eventsPushRejected("unsupported_version");
    return;
  }

  const unsigned long nowMs = millis();
  if (strcmp(topic, topicCmd) == 0) {
    handleCmd(doc, nowMs);
  } else if (strcmp(topic, topicCfg) == 0) {
    handleCfg(doc, nowMs);
  }
}

void maintainWifi(unsigned long nowMs) {
  const wl_status_t st = WiFi.status();
  if (st == WL_CONNECTED) {
    if (!wifiWasConnected) {
      wifiWasConnected = true;
      LOG_INFO("WiFi connected, IP=%s RSSI=%d",
               WiFi.localIP().toString().c_str(), WiFi.RSSI());
    }
    return;
  }

  if (wifiWasConnected) {
    wifiWasConnected = false;
    LOG_WARN("WiFi disconnected");
  }

  if (nowMs - lastWifiAttemptMs >= WIFI_RECONNECT_INTERVAL_MS) {
    lastWifiAttemptMs = nowMs;
    LOG_INFO("Connecting to WiFi SSID=%s...", WIFI_SSID);
    WiFi.disconnect(false);
    WiFi.begin(WIFI_SSID, WIFI_PASS);
  }
}

void maintainMqtt(unsigned long nowMs) {
  if (WiFi.status() != WL_CONNECTED) {
    if (mqttWasConnected) {
      mqttWasConnected = false;
      mqtt.disconnect();
      tlsClient.stop();
    }
    return;
  }

  if (mqtt.connected()) {
    mqtt.loop();
    if (!mqtt.connected()) {
      mqttWasConnected = false;
      LOG_WARN("MQTT connection lost (rc=%d); closing TLS socket", mqtt.state());
      tlsClient.stop();
      lastMqttAttemptMs = nowMs;
    }
    return;
  }

  if (mqttWasConnected) {
    mqttWasConnected = false;
    LOG_WARN("MQTT disconnected (rc=%d); closing TLS socket", mqtt.state());
    tlsClient.stop();
    lastMqttAttemptMs = nowMs;
  }

  if (lastMqttAttemptMs != 0 && (nowMs - lastMqttAttemptMs < mqttBackoffMs)) {
    return;
  }
  lastMqttAttemptMs = nowMs;

  // Ensure any stale BearSSL session state is cleared before a fresh connect.
  tlsClient.stop();

  LOG_INFO("Connecting to MQTT %s:%u as %s...", MQTT_HOST, MQTT_PORT, clientId);
  // LWT: broker publishes "offline" (retained, QoS 1) if device drops ungracefully.
  const bool ok = mqtt.connect(
      clientId,
      MQTT_USER,
      MQTT_PASS,
      topicStatus,
      1,
      true,
      "offline");

  if (ok) {
    LOG_INFO("MQTT connected!");
    mqttWasConnected = true;
    mqttBackoffMs = MQTT_RECONNECT_MIN_MS;

    // Publish retained "online" immediately after connecting
    mqtt.publish(topicStatus, "online", true);

    // Subscribe to command and config topics at QoS 1
    mqtt.subscribe(topicCmd, 1);
    mqtt.subscribe(topicCfg, 1);

    // Publish current state immediately after (re)connect
    stateDirty = true;
    publishState();
  } else {
    LOG_WARN("MQTT connect failed (rc=%d). Next retry in %lu ms",
             mqtt.state(), mqttBackoffMs);
    mqttBackoffMs = min(mqttBackoffMs * 2UL, MQTT_RECONNECT_MAX_MS);
  }
}
}  // namespace

void mqttLinkInit() {
  buildTopics();

  WiFi.mode(WIFI_STA);
  // Disable WiFi modem sleep so TLS keepalive/PINGRESP packets are not dropped.
  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);

  // Size BearSSL buffers safely while fitting comfortably in ESP8266 heap.
  tlsClient.setBufferSizes(TLS_RX_BUF_SIZE, TLS_TX_BUF_SIZE);
  tlsClient.setTimeout(MQTT_SOCKET_TIMEOUT_S * 1000UL);
  if (MQTT_TLS_INSECURE) {
    // TODO(PRODUCTION): Replace setInsecure() with CA cert validation + NTP!
    tlsClient.setInsecure();
    LOG_WARN("TLS certificate validation DISABLED (MQTT_TLS_INSECURE=true)");
  }

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(MQTT_BUFFER_SIZE);
  mqtt.setKeepAlive(MQTT_KEEPALIVE_S);
  mqtt.setSocketTimeout(MQTT_SOCKET_TIMEOUT_S);

  lastWifiAttemptMs = millis() - WIFI_RECONNECT_INTERVAL_MS;
  maintainWifi(millis());
}

void mqttLinkUpdate(unsigned long nowMs) {
  maintainWifi(nowMs);
  maintainMqtt(nowMs);

  if (!mqtt.connected()) {
    return;
  }

  if (stateDirty) {
    publishState();
  }

  DeviceEvent ev{};
  while (eventsPop(ev)) {
    publishEvent(ev);
    yield();
  }
}

bool mqttLinkIsWifiConnected() {
  return WiFi.status() == WL_CONNECTED;
}

bool mqttLinkIsConnected() {
  return mqtt.connected();
}

void mqttLinkRequestStatePublish() {
  stateDirty = true;
}

void mqttLinkPublishTelemetry(int gasValue, unsigned long nowMs) {
  if (!mqtt.connected()) {
    return;
  }

  JsonDocument doc;
  doc["v"] = 1;
  doc["gas"] = gasValue;
  doc["rssi"] = WiFi.RSSI();
  doc["uptime_s"] = nowMs / 1000UL;
  doc["heap"] = ESP.getFreeHeap();

  char payload[MQTT_BUFFER_SIZE];
  const size_t len = serializeJson(doc, payload, sizeof(payload));
  if (len == 0 || len >= sizeof(payload)) {
    LOG_ERROR("Telemetry JSON overflow");
    return;
  }

  mqtt.publish(topicTelemetry, payload, false);
  LOG_DEBUG("Telemetry: %s", payload);
}
