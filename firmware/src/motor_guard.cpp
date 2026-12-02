#include "motor_guard.h"
#include "config.h"
#include "relays.h"
#include "water.h"
#include "events.h"
#include "log.h"

namespace {
unsigned long motorStartedMs = 0;
}  // namespace

void motorGuardInit() {
  // SAFETY: Motor must never start automatically after boot.
  relaysSet(MOTOR_RELAY_INDEX, false);
  motorStartedMs = 0;
}

bool motorGuardSet(bool on, unsigned long nowMs) {
  if (on) {
    // SAFETY: Refuse to start the motor when the tank is already FULL.
    if (waterIsFull()) {
      LOG_WARN("Motor ON blocked: tank is FULL");
      eventsPushSimple("motor_blocked_full");
      return false;
    }

    const bool wasOn = relaysGet(MOTOR_RELAY_INDEX);
    const bool changed = relaysSet(MOTOR_RELAY_INDEX, true);
    if (!wasOn && changed) {
      motorStartedMs = nowMs;
      LOG_INFO("Motor started (failsafe max run: %lu ms)", MOTOR_MAX_RUN_MS);
    }
    return changed;
  }

  motorStartedMs = 0;
  return relaysSet(MOTOR_RELAY_INDEX, false);
}

bool motorGuardUpdate(unsigned long nowMs) {
  if (!relaysGet(MOTOR_RELAY_INDEX)) {
    return false;
  }

  // SAFETY: Immediately stop motor when tank reaches FULL.
  if (waterIsFull()) {
    LOG_WARN("Motor auto-OFF: tank became FULL");
    relaysSet(MOTOR_RELAY_INDEX, false);
    motorStartedMs = 0;
    eventsPushSimple("motor_off_full");
    return true;
  }

  // SAFETY: Failsafe maximum continuous run time in case water sensor fails.
  if (nowMs - motorStartedMs >= MOTOR_MAX_RUN_MS) {
    LOG_WARN("Motor auto-OFF: max runtime (%lu ms) exceeded", MOTOR_MAX_RUN_MS);
    relaysSet(MOTOR_RELAY_INDEX, false);
    motorStartedMs = 0;
    eventsPushSimple("motor_off_timeout");
    return true;
  }

  return false;
}
