#pragma once

#include <Arduino.h>
#include "pins.h"

// Must be called as early as possible in setup() before any other hardware init.
// Drives all relay pins to their inactive level BEFORE setting pinMode OUTPUT
// so active-low relay boards do not click/glitch on boot.
void relaysInit();

// Set relay state by 0-based index (0..RELAY_COUNT-1).
// Returns true if state changed.
bool relaysSet(uint8_t index, bool on);

// Read current logical relay state (true = ON, false = OFF).
bool relaysGet(uint8_t index);

// Copy current relay states as 0/1 ints into out[RELAY_COUNT].
void relaysGetArray(uint8_t out[RELAY_COUNT]);
