#pragma once

#include <Arduino.h>

// Single-point contactless water level sensor (FULL or NOT FULL only).
void waterInit();

// Non-blocking poll (100 ms) and debounce (2000 ms).
// Returns true if the debounced tank_full state changed.
bool waterUpdate(unsigned long nowMs);

// Current debounced tank state (true = FULL, false = NOT FULL).
bool waterIsFull();
