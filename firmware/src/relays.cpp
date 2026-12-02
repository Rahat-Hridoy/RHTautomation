#include "relays.h"
#include "config.h"
#include "log.h"

namespace {
bool relayStates[RELAY_COUNT] = {false, false, false, false};

uint8_t relayLogicLevel(bool on) {
  if (RELAY_ACTIVE_LOW) {
    return on ? LOW : HIGH;
  }
  return on ? HIGH : LOW;
}
}  // namespace

void relaysInit() {
  const uint8_t offLevel = relayLogicLevel(false);

  // SAFETY: Write inactive level to output latch BEFORE enabling OUTPUT mode
  // to prevent momentary relay energization during MCU pin initialization.
  for (uint8_t i = 0; i < RELAY_COUNT; ++i) {
    relayStates[i] = false;
    digitalWrite(RELAY_PINS[i], offLevel);
    pinMode(RELAY_PINS[i], OUTPUT);
    digitalWrite(RELAY_PINS[i], offLevel);
  }
} 

bool relaysSet(uint8_t index, bool on) {
  if (index >= RELAY_COUNT) {
    return false;
  }
  if (relayStates[index] == on) {
    return false;
  }
  relayStates[index] = on;
  digitalWrite(RELAY_PINS[index], relayLogicLevel(on));
  LOG_INFO("Relay %u -> %s", static_cast<unsigned>(index + 1), on ? "ON" : "OFF");
  return true;
}

bool relaysGet(uint8_t index) {
  if (index >= RELAY_COUNT) {
    return false;
  }
  return relayStates[index];
}

void relaysGetArray(uint8_t out[RELAY_COUNT]) {
  for (uint8_t i = 0; i < RELAY_COUNT; ++i) {
    out[i] = relayStates[i] ? 1 : 0;
  }
}
