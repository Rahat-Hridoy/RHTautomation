# RHT Automation: Phase 1 (Device firmware bring-up and test tooling)

## 0. How to work
- Read this whole brief first. Then reply with a SHORT plan (files to create, libraries, any blocking questions). Proceed after the plan unless you have a genuine blocking question.
- Implement ONLY what is in scope for Phase 1 (section 3). Do not add extra features, and do not scaffold the mobile app, backend or database yet.
- Never put real credentials in any file you generate. Create `secrets.example.h` and `.env.example` with placeholders. Real files must be git-ignored.
- You cannot test the hardware. After writing code, run `pio run` to verify it compiles and fix errors. Then list the manual tests I must do on the bench (these go into docs/TEST_PLAN.md).
- Write code comments and docs in English. Keep code simple and readable, and comment all safety-related logic.
- Do NOT create a Blink example or any standalone toolchain-test sketch. The real firmware is the test.

## 1. Product context
RHT Automation is a real-life IoT home automation product. Users control home devices (light, fan, water motor, etc.) from a mobile app from anywhere in the world, see emergency alerts (gas leakage) in the app, and receive push notifications.

The "RHT device" is a module containing:
- NodeMCU ESP8266 (the controller)
- MQ-5 gas sensor (analog)
- Contactless water level sensor (single detection point: tank FULL or NOT FULL)
- Buzzer module
- 5V 4-channel relay module

The device connects to the user's home WiFi and talks to the cloud over MQTT. The device itself is the source of truth for safety logic (gas alarm, motor protection) and must keep working with no internet.

## 2. Target architecture (context only, for later phases)
Device <-> MQTT broker (HiveMQ Cloud, TLS, port 8883) <-> NestJS backend <-> Supabase (Postgres, Auth, Realtime) <-> React Native app.
The device never talks to Supabase and never holds database keys. Every design choice in Phase 1 (topic names, payload shape, device_id) must stay compatible with this.

## 3. Phase scope
IN SCOPE (Phase 1):
1. ESP8266 firmware (PlatformIO, Arduino framework).
2. The MQTT contract in section 7.
3. A small Node.js test tool in tools/mqtt-test to control and verify the device from a PC.
4. Documentation: README, PINOUT, MQTT_CONTRACT, TEST_PLAN, ROADMAP.

OUT OF SCOPE (do not build now): mobile app, NestJS backend, Supabase schema, SoftAP/WiFi provisioning, OTA updates, push notifications, PCB, Docker, product-key claiming, user accounts.
WiFi and MQTT credentials are hard-coded in a git-ignored secrets.h for this phase only.

## 4. Hardware and pins (authoritative, matches my wiring)
Board: NodeMCU v1.0 (ESP-12E), PlatformIO board `nodemcuv2`.

Put these in include/pins.h. Never use raw D-numbers anywhere else in the code; always use the PIN_ names, so a future ESP32 port only touches pins.h (use #if defined(ESP8266) / defined(ESP32) sections, only the ESP8266 section needs to be filled now).

  RELAY_1      D0  (GPIO16)
  RELAY_2      D1  (GPIO5)
  RELAY_3      D2  (GPIO4)   <- MOTOR relay (index 2)  
  RELAY_4      D6  (GPIO12)  <- normal GPIO, no boot constraints
  BUZZER       D5  (GPIO14)
  WATER_SENSOR D7  (GPIO13)
  GAS_SENSOR   A0
  STATUS LED   LED_BUILTIN (GPIO2/D4, active LOW)

Configurable constants in pins.h or config.h (with comments explaining each):
- RELAY_ACTIVE_LOW (default true)
- BUZZER_ACTIVE_LEVEL (default HIGH)
- WATER_FULL_LEVEL (the logic level the sensor outputs when water is detected; default HIGH, I will verify with the datasheet)
- MOTOR_RELAY_INDEX = 2
- GAS_WARMUP_MS (default 180000), GAS_THRESHOLD (default 500), GAS_HYSTERESIS (default 50), GAS_CONFIRM_COUNT (default 5)
- MOTOR_MAX_RUN_MS (default 30 minutes)
- TELEMETRY_INTERVAL_MS (default 30000 for testing)

Hardware notes to document in docs/PINOUT.md:
- All four relay pins (GPIO16, GPIO5, GPIO4, GPIO12) are free of boot-strapping constraints. Still drive every relay pin to its inactive level as early as possible in setup(), before pinMode OUTPUT, to avoid glitches.
- Free pins reserved for future use: D3 (GPIO0, boot-strap, HIGH at boot, e.g. a factory-reset button to GND) and D8 (GPIO15, boot-strap, LOW at boot, e.g. a PIR motion sensor). Do not assign them to anything in Phase 1.
- ESP8266 logic is 3.3V. The MQ-5 analog output and any 5V sensor output need a voltage divider before reaching A0 or a GPIO. Measure with a multimeter first.
- All relay coils, the MQ-5 heater and the ESP together need a stable 5V supply of at least 1A (2A recommended). Share a common GND. Add a 470-1000uF capacitor near the ESP.
- Phase 1 testing uses LOW-VOLTAGE loads only (LED or 12V bulb). Never connect mains voltage to a breadboard. Motors need a contactor, not a bare relay.

## 5. Repository structure
  rht-automation/
    firmware/
      platformio.ini
      include/ (pins.h, config.h, secrets.example.h)   // secrets.h is git-ignored
      src/ (main.cpp plus small modules such as relays, gas, water, motor_guard, mqtt_link, status_led)
    tools/mqtt-test/ (Node.js 20+, mqtt.js, package.json, .env.example, scripts)
    docs/ (PINOUT.md, MQTT_CONTRACT.md, TEST_PLAN.md, ROADMAP.md)
    README.md
    .gitignore
Split firmware into small modules (not one giant main.cpp). Pin library versions in platformio.ini (PubSubClient, ArduinoJson v7). Use LittleFS (built into the ESP8266 core) only if needed for persisting the gas threshold.

## 6. Firmware requirements
General:
- Non-blocking: no delay() in the main loop; use millis() timers. Keep yield() friendly for the ESP8266 watchdog.
- WiFi STA mode with automatic reconnect. MQTT reconnect with backoff (5s growing to 60s).
- TLS to the broker on 8883. For development only, allow insecure TLS through a flag MQTT_TLS_INSECURE=true in config.h, with a loud TODO comment that production must validate the CA certificate (needs NTP time). Increase TLS buffer sizes if needed.
- Client ID: "rht-<DEVICE_ID>". DEVICE_ID, WiFi and MQTT credentials come from secrets.h.
- Serial log at 115200 with simple log levels. Print a one-line status summary every 30 seconds (wifi, mqtt, gas, tank, relays, heap).
- Status LED (LED_BUILTIN, active LOW): fast blink when WiFi or MQTT is not connected, slow blink when MQTT is connected.

Relays:
- At boot, ALL relays are OFF (safe default). Write the inactive level before setting pinMode OUTPUT to avoid glitches. No relay state is restored after power loss in Phase 1.
- GPIO16 (RELAY_1, D0) does not support interrupts or PWM; that is fine for plain relay on/off. Do not use it for anything else.
- Commands arrive over MQTT (section 7). Validate everything (channel 1-4, boolean on). Ignore or reject malformed input safely, never crash.

Water sensor (single point, FULL or NOT FULL only):
- Read with a 100 ms poll and a 2 second debounce before accepting a state change.
- It cannot report a percentage and cannot detect "empty". Do not pretend otherwise.

Motor protection (relay 3, index 2), runs locally even if offline:
- Refuse a motor ON command while the tank is FULL (publish event motor_blocked_full).
- If the tank becomes FULL while the motor is ON, turn the motor OFF immediately (event motor_off_full).
- Maximum continuous run time (MOTOR_MAX_RUN_MS). When exceeded, turn the motor OFF (event motor_off_timeout). This is the failsafe if the water sensor fails.
- Motor never starts automatically after boot.

Gas alarm (MQ-5), runs locally even if offline:
- Sample A0 at 1 Hz, moving average over 8 samples.
- No alarm during GAS_WARMUP_MS after boot (report gas_ready=false meanwhile).
- Alarm only after GAS_CONFIRM_COUNT consecutive over-threshold samples. Clear only when the average drops below (threshold - hysteresis).
- On alarm: buzzer beeps in an intermittent non-blocking pattern, publish event gas_alert, set gas_alert=true in state. While the alarm persists, re-publish gas_alert every 5 minutes. On clear: buzzer off, publish gas_clear.
- IMPORTANT SAFETY RULE: a gas alarm must NEVER switch any relay (sparks near gas are dangerous). Alarm = buzzer + notification only.
- Allow silencing the buzzer for N seconds (max 1800) via cmd {"mute_s": N}. The alarm event/state is still published while muted, and the buzzer resumes after the mute ends if gas is still high.
- Gas threshold must be changeable at runtime via the cfg topic (validated range), and persisted in LittleFS so it survives reboot. Add a calibration aid: on cfg {"gas_calibrate": true} publish raw readings to telemetry every 2 seconds for 5 minutes.

## 7. MQTT contract (all payloads JSON, include "v":1 schema version)
Base topic: rht/<DEVICE_ID>/...

  cmd        (backend -> device, QoS 1, NEVER retained)
             {"v":1,"ch":2,"on":true}            relay control, ch is 1-4
             {"v":1,"mute_s":600}                silence buzzer
  cfg        (backend -> device, QoS 1, NEVER retained)
             {"v":1,"gas_threshold":520}
             {"v":1,"gas_calibrate":true}
  state      (device -> backend, QoS 1, RETAINED, published only on change and after (re)connect)
             {"v":1,"relays":[0,0,0,0],"tank_full":false,"gas_alert":false,"gas_ready":true,"muted":false,"gas_threshold":500,"fw":"0.1.0","hw":"esp8266-nodemcu-v1"}
  telemetry  (device -> backend, QoS 0, not retained, every TELEMETRY_INTERVAL_MS)
             {"v":1,"gas":212,"rssi":-61,"uptime_s":3600,"heap":31000}
  event      (device -> backend, QoS 1, not retained)
             {"v":1,"type":"gas_alert","gas":640}
             types: boot, gas_alert, gas_clear, motor_off_full, motor_off_timeout, motor_blocked_full, cmd_rejected (with a "reason" field), cfg_applied
  status     (device -> backend, RETAINED, plain text, set via MQTT Last Will and Testament)
             "online" / "offline"

Rules: commands and config are never retained (a retained command would replay after every reboot). The device publishes "online" after connecting, and LWT publishes "offline" automatically. Document this in docs/MQTT_CONTRACT.md including an example for every message.

## 8. Test tooling (tools/mqtt-test)
Node.js 20+, mqtt.js, config from .env (MQTT_URL like mqtts://host:8883, MQTT_USER, MQTT_PASS, DEVICE_ID). Provide npm scripts:
- `npm run listen`: subscribe to rht/<DEVICE_ID>/# and pretty-print every message with a timestamp.
- `npm run relay -- 2 on`: send a relay command.
- `npm run cfg -- gas_threshold 520`: send config.
- `npm run mute -- 600`
- `npm run scenario`: automated check that (1) status is "online", (2) for each relay 1-4: send ON, assert state echoes it within 3 s, send OFF, assert again, (3) print a clear PASS/FAIL report. Skip relay 3 (motor) by default unless a flag --include-motor is given, and warn that the motor relay must only drive a test load.
Use a Client ID different from the device's, e.g. "rht-tester-<random>". Windows-friendly. Never commit .env.

## 9. Documentation to produce
- README.md: Windows setup (VS Code + PlatformIO, USB driver CH340/CP2102, data cable, Node.js), how to create secrets.h from the example, how to flash, how to run the test tool, how to get HiveMQ Cloud credentials (free cluster, port 8883, create a device user).
- docs/PINOUT.md: pin table, wiring list, voltage-divider notes, power budget, boot-pin warnings.
- docs/MQTT_CONTRACT.md: section 7 with examples.
- docs/TEST_PLAN.md: a checkbox bench checklist: (a) first boot, WiFi + MQTT online, LED pattern; (b) each relay via test tool with low-voltage load; (c) water sensor polarity check with a bottle of water; (d) motor protections: blocked when full, auto-off when full, timeout (temporarily set a short timeout to test); (e) gas sensor burn-in (24-48h), baseline reading in clean air, threshold calibration procedure done safely with NO flame or spark source, alarm, clear, mute; (f) reconnect tests: reboot router, drop internet, restart broker connection, device must recover by itself; (g) power-cycle: all relays OFF after boot;   Also confirm no relay clicks at boot or reset on any of the 4 channels (watch the relay LEDs), and that uploading firmware works without disconnecting any wire. (h) 24-hour soak test.
- docs/ROADMAP.md: the future phases below, marked NOT STARTED.

## 10. Acceptance criteria for Phase 1
- `pio run` compiles with no errors.
- Device connects to HiveMQ over TLS, publishes retained "online", and shows "offline" automatically when powered off.
- All 4 relays controllable via MQTT, boot state is always OFF, and state topic reflects reality.
- Motor protections work as specified, and gas alarm never switches a relay.
- Gas alarm with warm-up, averaging, confirmation, hysteresis, mute and runtime threshold works.
- Device recovers automatically from WiFi and broker outages.
- No secrets in the repo. Raw D-numbers appear only in pins.h.
- Test tool `scenario` produces a PASS report against a working device.

## 11. Future phases (context only, DO NOT implement now)
Phase 2: Supabase schema + RLS, NestJS backend (MQTT bridge, device claim with product key, command API, push), Phase 3: React Native (Expo) app with EAS Build APK distribution, Phase 4: SoftAP WiFi provisioning, per-device MQTT credentials + ACL, TLS CA validation, OTA, Phase 5: custom PCB with HV/LV isolation and enclosure, Phase 6: pilot. Phase 1 must pass its full test plan before Phase 2 starts.