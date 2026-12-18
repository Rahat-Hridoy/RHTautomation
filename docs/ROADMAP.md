# RHT Automation — Project Roadmap

## Phase 1: Device Firmware Bring-up & Test Tooling — **DONE (Bring-up Verified)**
- ESP8266 NodeMCU firmware (PlatformIO / Arduino) with local safety logic (motor guard, MQ-5 gas alarm + buzzer mute + LittleFS threshold persistence).
- TLS MQTT contract (`cmd`, `cfg`, `state`, `telemetry`, `event`, `status` LWT) running live on EMQX Cloud (`8883`).
- Node.js CLI test suite (`tools/mqtt-test`) and documentation (`docs/PINOUT.md`, `docs/MQTT_CONTRACT.md`, `docs/TEST_PLAN.md`).

---

## Phase 2: Backend & Database — **IN PROGRESS**
- Supabase Postgres schema (`devices`, `device_states`, `device_channels`, `device_telemetry`, `device_events`, `push_tokens`) + Row-Level Security (RLS) + Realtime (`supabase/migrations/`).
- NestJS backend (`backend/`): MQTT bridge, device claim with SHA-256 product key verification, REST command/config API, and Expo push notifications.

## Phase 3: Mobile Application — **NOT STARTED**
- React Native (Expo) mobile app with real-time device status, relay controls, emergency gas alerts, and EAS Build APK distribution.

## Phase 4: Provisioning, Security & Fleet Readiness — **NOT STARTED**
- SoftAP WiFi provisioning flow.
- Per-device MQTT credentials and broker ACLs.
- Strict TLS CA certificate validation with NTP time sync (`MQTT_TLS_INSECURE = false`).
- Over-the-Air (OTA) firmware updates.

## Phase 5: Custom Hardware & Enclosure — **NOT STARTED**
- Custom PCB design with proper high-voltage / low-voltage creepage and clearance isolation, onboard regulated PSU, and protective enclosure.

## Phase 6: Field Pilot — **NOT STARTED**
- Real-world pilot deployment, reliability monitoring, and safety validation.
