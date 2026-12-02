#pragma once

#include <Arduino.h>

// Status LED (LED_BUILTIN, active LOW):
// - Fast blink when WiFi or MQTT is disconnected.
// - Slow blink when MQTT is connected.
void statusLedInit();
void statusLedUpdate(unsigned long nowMs, bool mqttConnected);
