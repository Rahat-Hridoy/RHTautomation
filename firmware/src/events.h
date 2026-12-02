#pragma once

#include <Arduino.h>

// Lightweight fixed-size event queue so safety modules (gas, motor_guard)
// stay decoupled from MQTT and never allocate dynamic memory.
struct DeviceEvent {
  char type[24];
  bool hasGas;
  int gas;
  bool hasReason;
  char reason[32];
};

void eventsInit();
void eventsPushSimple(const char* type);
void eventsPushGas(const char* type, int gasValue);
void eventsPushRejected(const char* reason);
bool eventsPop(DeviceEvent& out);
