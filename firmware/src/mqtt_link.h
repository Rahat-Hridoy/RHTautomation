#pragma once

#include <Arduino.h>

// WiFi STA + TLS MQTT link manager (HiveMQ Cloud on port 8883).
void mqttLinkInit();

// Non-blocking WiFi/MQTT maintenance, reconnect backoff, event draining,
// and incoming cmd/cfg dispatch.
void mqttLinkUpdate(unsigned long nowMs);

bool mqttLinkIsWifiConnected();
bool mqttLinkIsConnected();

// Mark device state dirty so it is published at the next opportunity.
void mqttLinkRequestStatePublish();

// Publish periodic telemetry (uses raw gas ADC during calibration mode).
void mqttLinkPublishTelemetry(int gasValue, unsigned long nowMs);
