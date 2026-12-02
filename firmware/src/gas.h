#pragma once

#include <Arduino.h>

// MQ-5 Gas Sensor, local safety alarm, buzzer pattern, and LittleFS threshold storage.
// SAFETY RULE: Gas alarm NEVER switches any relay (sparks near gas are dangerous).
void gasInit();

// Non-blocking 1 Hz sampling, warm-up, confirmation, hysteresis, mute expiry,
// and buzzer pattern update. Returns true if any reported state field changed
// (gas_alert, gas_ready, muted, gas_threshold).
bool gasUpdate(unsigned long nowMs);

// Set and persist gas threshold in LittleFS. Returns false if out of valid range.
bool gasSetThreshold(int newThreshold);

// Silence the buzzer for `seconds` (0..GAS_MUTE_MAX_S). 0 clears active mute.
// Returns false if out of range.
bool gasMute(uint32_t seconds, unsigned long nowMs);

// Enable/disable 2-second raw telemetry calibration mode (auto-expires after 5 min).
void gasSetCalibrate(bool enable, unsigned long nowMs);

bool gasIsReady();
bool gasIsAlert();
bool gasIsMuted();
bool gasIsCalibrating();
int gasGetThreshold();
int gasGetAvgReading();
int gasGetRawReading();
