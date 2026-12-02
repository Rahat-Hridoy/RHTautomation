#pragma once

#include <Arduino.h>

// ============================================================================
// Hardware Pin Definitions (Authoritative)
// ============================================================================
// Never use raw D-numbers anywhere else in the firmware; always use PIN_*
// constants so a future ESP32 port only needs changes in this file.

#if defined(ESP8266)

  // 4-Channel 5V Relay Module outputs (all free of boot-strapping constraints)
  // Note: GPIO16 (D0) does not support interrupts or PWM; plain digital on/off only.
  #define PIN_RELAY_1       D0   // GPIO16
  #define PIN_RELAY_2       D1   // GPIO5
  #define PIN_RELAY_3       D2   // GPIO4  <- MOTOR relay (index 2)
  #define PIN_RELAY_4       D6   // GPIO12 <- normal GPIO, no boot constraints

  // Active buzzer module
  #define PIN_BUZZER        D5   // GPIO14

  // Contactless water level sensor (single point: FULL or NOT FULL)
  #define PIN_WATER_SENSOR  D7   // GPIO13

  // MQ-5 gas sensor analog output (must pass through voltage divider to <= 3.3V)
  #define PIN_GAS_SENSOR    A0

  // Onboard status LED (GPIO2 / D4, active LOW)
  #define PIN_STATUS_LED    LED_BUILTIN

  // Reserved for future phases (DO NOT assign in Phase 1):
  // - D3 (GPIO0): boot-strap HIGH at boot (e.g., factory-reset button to GND)
  // - D8 (GPIO15): boot-strap LOW at boot (e.g., PIR motion sensor)

#elif defined(ESP32)

  // Placeholder section for future ESP32 port.
  #error "ESP32 pin mapping is not yet defined for Phase 1."

#else
  #error "Unsupported target MCU. Define pin mappings in include/pins.h."
#endif

// Number of relay channels on the RHT device
constexpr uint8_t RELAY_COUNT = 4;

// Ordered relay pin lookup table (index 0..3 maps to MQTT channel 1..4)
constexpr uint8_t RELAY_PINS[RELAY_COUNT] = {
  PIN_RELAY_1,
  PIN_RELAY_2,
  PIN_RELAY_3,
  PIN_RELAY_4
};
