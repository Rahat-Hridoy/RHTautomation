#include "status_led.h"
#include "pins.h"

namespace {
constexpr unsigned long FAST_BLINK_MS = 150UL;
constexpr unsigned long SLOW_BLINK_MS = 1000UL;

bool ledOn = false;
unsigned long lastToggleMs = 0;

void writeLed(bool on) {
  ledOn = on;
  // LED_BUILTIN on NodeMCU ESP8266 is active LOW.
  digitalWrite(PIN_STATUS_LED, on ? LOW : HIGH);
}
}  // namespace

void statusLedInit() {
  pinMode(PIN_STATUS_LED, OUTPUT);
  writeLed(false);
  lastToggleMs = millis();
}

void statusLedUpdate(unsigned long nowMs, bool mqttConnected) {
  const unsigned long interval = mqttConnected ? SLOW_BLINK_MS : FAST_BLINK_MS;
  if (nowMs - lastToggleMs >= interval) {
    lastToggleMs = nowMs;
    writeLed(!ledOn);
  }
}
