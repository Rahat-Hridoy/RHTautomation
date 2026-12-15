#pragma once

#include <Arduino.h>

// ============================================================================
// Firmware & Hardware Identifiers
// ============================================================================
#define FW_VERSION "0.1.0"
#define HW_MODEL   "esp8266-nodemcu-v1"

// ============================================================================
// Hardware Logic Levels & Polarity
// ============================================================================
// Most 5V 4-channel relay modules are active-LOW (LOW = energized/ON, HIGH = OFF).
// Driven to inactive level BEFORE pinMode(..., OUTPUT) at boot to avoid glitches.
constexpr bool RELAY_ACTIVE_LOW = true;

// Logic level that turns the buzzer ON (HIGH for active-high buzzer modules).
constexpr uint8_t BUZZER_ACTIVE_LEVEL = HIGH;

// Logic level output by the contactless water sensor when the tank is FULL.
// Default HIGH; verify with your specific sensor datasheet on the bench.
constexpr uint8_t WATER_FULL_LEVEL = HIGH;

// Enable internal pull-up on PIN_WATER_SENSOR if using an open-collector sensor.
// Keep false for push-pull 3.3V-divided outputs.
constexpr bool WATER_USE_INPUT_PULLUP = false;

// ============================================================================
// Relay Channel Assignments
// ============================================================================
// Zero-based index of the water motor relay (index 2 = Relay 3 = MQTT ch 3).
constexpr uint8_t MOTOR_RELAY_INDEX = 2;

// ============================================================================
// Water Sensor & Motor Protection Timings
// ============================================================================
// Poll interval for reading the water level sensor (ms).
constexpr unsigned long WATER_POLL_MS = 100UL;

// Debounce window before accepting a FULL / NOT FULL transition (ms).
constexpr unsigned long WATER_DEBOUNCE_MS = 2000UL;

// Failsafe maximum continuous motor run duration (default 30 minutes).
// Protects the pump and tank if the water level sensor fails or disconnects.
constexpr unsigned long MOTOR_MAX_RUN_MS = 30UL * 60UL * 1000UL;

// ============================================================================
// MQ-5 Gas Sensor & Safety Alarm Configuration
// ============================================================================
// Warm-up delay after boot before gas alarm can trigger (default 3 minutes).
// Note: MQ-5 physical burn-in requires 24-48h on first power-up; GAS_WARMUP_MS
// covers heater stabilization on every boot.
constexpr unsigned long GAS_WARMUP_MS = 180000UL;

// Sample A0 at 1 Hz and compute a moving average over 8 samples.
constexpr unsigned long GAS_SAMPLE_INTERVAL_MS = 1000UL;
constexpr uint8_t GAS_AVG_WINDOW = 8;

// Default ADC threshold (0..1023) for gas alarm; persisted in LittleFS once
// changed via MQTT cfg.
constexpr int GAS_THRESHOLD = 800;

// Allowed runtime range for gas_threshold updates via MQTT cfg.
constexpr int GAS_THRESHOLD_MIN = 100;
constexpr int GAS_THRESHOLD_MAX = 1000;

// Hysteresis band below threshold before an active alarm clears:
// alarm clears only when moving average < (threshold - GAS_HYSTERESIS).
constexpr int GAS_HYSTERESIS = 50;

// Number of consecutive 1 Hz moving-average samples >= threshold required to
// confirm a gas alarm (prevents false triggers from single ADC spikes).
constexpr uint8_t GAS_CONFIRM_COUNT = 5;

// Re-publish gas_alert event every 5 minutes while alarm remains active.
constexpr unsigned long GAS_ALERT_REPEAT_MS = 5UL * 60UL * 1000UL;

// Maximum buzzer mute duration accepted via MQTT cmd {"mute_s": N}.
constexpr uint32_t GAS_MUTE_MAX_S = 1800UL;

// Calibration mode: publish raw A0 readings every 2 seconds for 5 minutes.
constexpr unsigned long GAS_CALIBRATE_INTERVAL_MS = 2000UL;
constexpr unsigned long GAS_CALIBRATE_DURATION_MS = 5UL * 60UL * 1000UL;

// ============================================================================
// Telemetry, Logging & Connectivity
// ============================================================================
// Telemetry publish interval in normal operation (default 30s for Phase 1 testing).
constexpr unsigned long TELEMETRY_INTERVAL_MS = 30000UL;

// Serial one-line status summary interval (ms).
constexpr unsigned long STATUS_LOG_INTERVAL_MS = 30000UL;

// WiFi reconnect fallback interval (ms) if auto-reconnect stalls.
constexpr unsigned long WIFI_RECONNECT_INTERVAL_MS = 20000UL;

// MQTT reconnect exponential backoff bounds (ms): starts at 5s, caps at 60s.
constexpr unsigned long MQTT_RECONNECT_MIN_MS = 5000UL;
constexpr unsigned long MQTT_RECONNECT_MAX_MS = 60000UL;

// MQTT keepalive and TLS socket timeout (seconds).
constexpr uint16_t MQTT_KEEPALIVE_S = 60;
constexpr uint16_t MQTT_SOCKET_TIMEOUT_S = 15;

// PubSubClient packet buffer size (bytes). Must fit state & event JSON payloads.
constexpr uint16_t MQTT_BUFFER_SIZE = 512;

// BearSSL RX/TX buffer sizes (bytes) to keep heap usage safe on ESP8266.
// 2048 RX avoids TLS record truncation on larger broker frames/session tickets.
constexpr uint16_t TLS_RX_BUF_SIZE = 2048;
constexpr uint16_t TLS_TX_BUF_SIZE = 1024;

// TODO(PRODUCTION SECURITY): MQTT_TLS_INSECURE is enabled for Phase 1
// development ONLY! Production firmware MUST set MQTT_TLS_INSECURE = false,
// sync system clock via NTP, and validate the broker CA certificate using
// BearSSL::X509List before connecting.
constexpr bool MQTT_TLS_INSECURE = true;
