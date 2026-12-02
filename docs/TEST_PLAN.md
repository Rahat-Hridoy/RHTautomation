# RHT Automation — Phase 1 Bench Test Plan

Complete every item below on the bench before starting Phase 2.
**Safety reminder:** Use only low-voltage test loads (LEDs or a 12V bulb) on the relay outputs. Never connect AC mains to a breadboard.

---

## (a) First Boot, WiFi + MQTT Online & LED Pattern
- [ ] Verify all wiring and voltage dividers with a multimeter before powering on (A0 <= 3.3V, water sensor <= 3.3V).
- [ ] Create `firmware/include/secrets.h` and `tools/mqtt-test/.env` with your WiFi and HiveMQ Cloud credentials.
- [ ] Flash the firmware (`pio run -t upload`) with all wires connected and confirm uploading works without disconnecting any wire.
- [ ] Open serial monitor at `115200` baud and confirm boot log + 30-second one-line `SUMMARY` logs.
- [ ] Start `npm run listen` in `tools/mqtt-test`.
- [ ] Observe `LED_BUILTIN`: fast blink while WiFi/MQTT are connecting, switching to slow blink once MQTT is connected.
- [ ] Confirm `rht/<DEVICE_ID>/status` receives retained `"online"`, `event` receives `boot`, and `state` receives initial state (`relays: [0,0,0,0]`, `gas_ready: false` during warm-up).

## (b) Relay Control via Test Tool (Low-Voltage Load)
- [ ] Connect a low-voltage test load (e.g., LED + resistor or 12V DC bulb) to the relay outputs.
- [ ] Run `npm run scenario` (tests relays 1, 2, 4) and confirm all checks report `PASS`.
- [ ] Run `npm run scenario -- --include-motor` with a low-voltage load on relay 3 (ensure tank is NOT FULL) and confirm `PASS`.
- [ ] Send invalid commands (e.g., malformed JSON or `ch: 5`) via HiveMQ web client/CLI and verify `cmd_rejected` event is emitted without crashing.

## (c) Water Sensor Polarity Check
- [ ] Ensure `npm run listen` is running.
- [ ] With the contactless water sensor dry (or outside a bottle of water), wait > 2 seconds and verify `state.tank_full` is `false`.
- [ ] Hold the sensor against a bottle filled with water for > 2 seconds (debounce window) and verify `state.tank_full` becomes `true`.
- [ ] If `tank_full` is inverted (`true` when dry, `false` when wet), flip `WATER_FULL_LEVEL` (`HIGH` <-> `LOW`) in `firmware/include/config.h`, re-flash, and re-verify.
- [ ] Confirm transient < 2 second touches do NOT flip `tank_full` (2s debounce works).

## (d) Motor Protections (Relay 3, Index 2)
- [ ] **Blocked when FULL:** With sensor detecting water (`tank_full: true`), run `npm run relay -- 3 on`. Confirm relay 3 stays OFF and event `motor_blocked_full` is published.
- [ ] **Auto-OFF when FULL:** With sensor dry (`tank_full: false`), run `npm run relay -- 3 on`. Confirm relay 3 turns ON. Then place sensor on water bottle (> 2s) and confirm relay 3 turns OFF immediately and event `motor_off_full` is published.
- [ ] **Max-runtime timeout failsafe:** Temporarily set `MOTOR_MAX_RUN_MS` in `config.h` to `15000UL` (15 seconds), re-flash, keep tank NOT FULL, turn relay 3 ON, and verify it automatically turns OFF after 15 seconds with event `motor_off_timeout`. Restore `MOTOR_MAX_RUN_MS` to `30UL * 60UL * 1000UL` afterwards and re-flash!
- [ ] **Offline safety:** Disconnect WiFi router/hotspot and repeat the tank-full motor auto-OFF test; confirm relay 3 still turns OFF locally without internet.

## (e) MQ-5 Gas Sensor Burn-in, Calibration & Alarm Safety
- [ ] **Burn-in:** Power the MQ-5 sensor continuously for **24–48 hours** before final calibration so readings stabilize.
- [ ] **Warm-up:** After reboot, confirm `state.gas_ready` is `false` for `GAS_WARMUP_MS` (3 minutes) and then flips to `true`.
- [ ] **Baseline & Calibration (NO flame or spark source!):**
  - Run `npm run cfg -- gas_calibrate true` in clean air and observe 2-second raw readings in `npm run listen`.
  - Record clean-air baseline (e.g., ~150–250 ADC).
  - Safely test sensor response using an **unlit** gas source (e.g., brief burst from an unlit lighter valve or bottled LPG calibration gas in a ventilated area — **NEVER ignite a flame or create sparks near the sensor**).
  - Choose an appropriate threshold above clean-air baseline and update via `npm run cfg -- gas_threshold <value>`.
  - Reboot the NodeMCU and confirm `state.gas_threshold` retains the persisted LittleFS value.
- [ ] **Alarm + Relay Isolation:** Trigger gas above threshold for 5 consecutive 1 Hz samples (`GAS_CONFIRM_COUNT = 5`). Confirm:
  - Buzzer beeps in an intermittent non-blocking pattern.
  - Event `gas_alert` is published and `state.gas_alert` is `true`.
  - **CRITICAL:** None of the 4 relays change state when gas alarm triggers (verify relays stay as they were; no switching sparks).
- [ ] **Mute:** Run `npm run mute -- 10`. Confirm buzzer silences immediately (`state.muted: true`), `gas_alert` remains `true`, and buzzer resumes after 10 seconds if gas is still above clear threshold.
- [ ] **Hysteresis & Clear:** Return sensor to clean air; confirm alarm clears only once average drops below `gas_threshold - GAS_HYSTERESIS`, buzzer stops, and `gas_clear` event is published.

## (f) Reconnect & Recovery Tests
- [ ] Power off / reboot WiFi router while device is running; wait 30–60s, restore WiFi, and confirm `LED_BUILTIN` returns to slow blink and `status` returns to `"online"` automatically.
- [ ] Temporarily block or drop broker connection (or change credentials/firewall); restore and confirm backoff reconnect succeeds and `state` is republished.
- [ ] Power off the NodeMCU abruptly (unplug USB) and confirm HiveMQ LWT automatically updates `rht/<DEVICE_ID>/status` to `"offline"` within ~45 seconds (1.5x keepalive).

## (g) Power-Cycle & Boot-Glitch Verification
- [ ] Turn one or more relays ON via `npm run relay`, then power-cycle the NodeMCU.
- [ ] Watch the 4 relay module indicator LEDs closely during power-up and reset (`RST` button): confirm **zero relay clicks or momentary flashes** on all 4 channels.
- [ ] Confirm all 4 relays remain OFF (`relays: [0,0,0,0]`) after boot (motor never auto-starts).

## (h) 24-Hour Soak Test
- [ ] Leave the device powered and connected for 24 continuous hours with `npm run listen` logging.
- [ ] Verify free `heap` in `telemetry` remains stable (no memory leak), `uptime_s` increments continuously without unexpected reboots (`boot` event only once), and `scenario` still passes at the end of 24 hours.
