#pragma once

#include <Arduino.h>

// Local motor safety controller (Relay 3 / index MOTOR_RELAY_INDEX).
// Runs independently of WiFi/MQTT so pump protection always works offline.
void motorGuardInit();

// Handle an explicit ON/OFF request for the motor relay.
// Returns true if state changed; refuses ON if tank is FULL (emits motor_blocked_full).
bool motorGuardSet(bool on, unsigned long nowMs);

// Periodic safety checks:
// - Turn motor OFF immediately if tank becomes FULL (emits motor_off_full).
// - Turn motor OFF if MOTOR_MAX_RUN_MS is exceeded (emits motor_off_timeout).
// Returns true if relay state changed.
bool motorGuardUpdate(unsigned long nowMs);
