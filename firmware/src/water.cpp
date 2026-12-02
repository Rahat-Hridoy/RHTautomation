#include "water.h"
#include "pins.h"
#include "config.h"
#include "log.h"

namespace {
bool tankFull = false;
bool candidateFull = false;
unsigned long candidateSinceMs = 0;
unsigned long lastPollMs = 0;

bool readRawFull() {
  return digitalRead(PIN_WATER_SENSOR) == WATER_FULL_LEVEL;
}
}  // namespace

void waterInit() {
  pinMode(PIN_WATER_SENSOR, WATER_USE_INPUT_PULLUP ? INPUT_PULLUP : INPUT);

  // Sample initial level at boot so an already-full tank blocks motor start
  // immediately without waiting through the first debounce window.
  const bool initial = readRawFull();
  tankFull = initial;
  candidateFull = initial;
  candidateSinceMs = millis();
  lastPollMs = candidateSinceMs;
  LOG_INFO("Water sensor init: %s", tankFull ? "FULL" : "NOT FULL");
}

bool waterUpdate(unsigned long nowMs) {
  if (nowMs - lastPollMs < WATER_POLL_MS) {
    return false;
  }
  lastPollMs = nowMs;

  const bool rawFull = readRawFull();
  if (rawFull != candidateFull) {
    // Reading flipped; restart the 2-second stability timer.
    candidateFull = rawFull;
    candidateSinceMs = nowMs;
    return false;
  }

  if (candidateFull != tankFull && (nowMs - candidateSinceMs >= WATER_DEBOUNCE_MS)) {
    tankFull = candidateFull;
    LOG_INFO("Tank state changed -> %s", tankFull ? "FULL" : "NOT FULL");
    return true;
  }
  return false;
}

bool waterIsFull() {
  return tankFull;
}
