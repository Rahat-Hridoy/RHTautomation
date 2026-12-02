# RHT Automation — Phase 1 (Firmware & MQTT Test Tooling)

Phase 1 delivers the **ESP8266 NodeMCU v1.0** firmware and a **Node.js MQTT test CLI** to bring up and bench-verify the RHT Automation hardware over HiveMQ Cloud (TLS port `8883`).

> **Scope note:** Phase 1 covers device firmware, MQTT contract, test tooling, and documentation only. Mobile app, NestJS backend, Supabase, SoftAP provisioning, and OTA belong to later phases (see [docs/ROADMAP.md](docs/ROADMAP.md)).

## Repository Structure

```text
.
├── firmware/
│   ├── platformio.ini
│   ├── include/
│   │   ├── pins.h              # Authoritative pin definitions (raw D-numbers live ONLY here)
│   │   ├── config.h            # Polarity, timings, safety thresholds, TLS flag
│   │   └── secrets.example.h   # Copy to secrets.h (git-ignored)
│   └── src/
│       ├── main.cpp            # Non-blocking loop, telemetry, 30s status summary
│       ├── relays.cpp/.h       # Glitch-free relay output driver
│       ├── water.cpp/.h        # 100ms poll / 2s debounce single-point water sensor
│       ├── motor_guard.cpp/.h  # Local pump protection (full block, full auto-off, timeout)
│       ├── gas.cpp/.h          # 1Hz MQ-5 moving avg, warm-up, hysteresis, buzzer, LittleFS
│       ├── mqtt_link.cpp/.h    # WiFi STA + BearSSL TLS MQTT + backoff + JSON dispatch
│       ├── status_led.cpp/.h   # Fast/slow LED_BUILTIN status indicator
│       ├── events.cpp/.h       # Fixed-size offline-safe event queue
│       └── log.h               # 115200 baud serial logging macros
├── tools/
│   └── mqtt-test/              # Node.js 20+ CLI tools (listen, relay, cfg, mute, scenario)
└── docs/
    ├── PINOUT.md
    ├── MQTT_CONTRACT.md
    ├── TEST_PLAN.md
    └── ROADMAP.md
```

---

## 1. Windows PC Setup

1. **VS Code + PlatformIO IDE:**
   - Install [Visual Studio Code](https://code.visualstudio.com/) and the **PlatformIO IDE** extension (`platformio.platformio-ide`).
   - Optionally add `%USERPROFILE%\.platformio\penv\Scripts` to your Windows `PATH` so `pio` works in any terminal.
2. **USB-to-Serial Driver (CH340 or CP2102):**
   - Check the small rectangular USB-UART chip near the NodeMCU micro-USB port:
     - **CH340 / CH340G:** Install the WCH `CH341SER.EXE` Windows driver.
     - **CP2102:** Install the Silicon Labs CP210x Universal Windows Driver.
   - Use a **data-capable micro-USB cable** (many cheap phone cables are charge-only and will not create a `COM` port in Device Manager).
3. **Node.js 20+:**
   - Install Node.js LTS (v20 or newer).
   - *Windows PowerShell note:* If PowerShell blocks `npm` (`running scripts is disabled on this system`), use `npm.cmd` (e.g., `npm.cmd run listen`), Command Prompt (`cmd.exe`), or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once in PowerShell.

---

## 2. HiveMQ Cloud Setup (Free Cluster)

1. Sign up / log in to [HiveMQ Cloud](https://console.hivemq.cloud/) and create a **Free Serverless** cluster.
2. Note your cluster **Host URL** (e.g., `xxxxxxxx.s1.eu.hivemq.cloud`) and TLS **Port `8883`**.
3. Go to **Access Management -> Credentials** and create a username and password for your device (e.g., `rht_device`) and optionally a separate credential for the PC test tool.

---

## 3. Configure & Flash Firmware

1. Copy `firmware/include/secrets.example.h` to `firmware/include/secrets.h`:
   ```powershell
   Copy-Item firmware\include\secrets.example.h firmware\include\secrets.h
   ```
2. Edit `firmware/include/secrets.h` with your WiFi SSID/password, HiveMQ Cloud host/credentials, and `DEVICE_ID` (never commit `secrets.h`).
3. Build and upload to the NodeMCU:
   ```powershell
   cd firmware
   pio run
   pio run -t upload
   pio device monitor -b 115200
   ```
   *(If `pio` is not in PATH, run `C:\Users\<YourUser>\.platformio\penv\Scripts\pio.exe`.)*

---

## 4. Run the MQTT Test Tool (`tools/mqtt-test`)

1. Install dependencies:
   ```powershell
   cd tools\mqtt-test
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in `MQTT_URL` (`mqtts://<host>:8883`), `MQTT_USER`, `MQTT_PASS`, and `DEVICE_ID` (matching `secrets.h`):
   ```powershell
   Copy-Item .env.example .env
   ```
3. Available commands:
   ```powershell
   # Watch all messages for your device with timestamps
   npm run listen

   # Toggle relay channel 1..4
   npm run relay -- 2 on
   npm run relay -- 2 off

   # Update gas threshold (persisted in LittleFS) or start 5-min 2s calibration telemetry
   npm run cfg -- gas_threshold 520
   npm run cfg -- gas_calibrate true

   # Silence gas alarm buzzer for 600 seconds (max 1800)
   npm run mute -- 600

   # Automated pass/fail relay & online check (skips motor relay 3 by default)
   npm run scenario
   # Include motor relay 3 ONLY when connected to a low-voltage test load:
   npm run scenario -- --include-motor
   ```

---

## 5. Next Steps

Follow the bench checklist in [docs/TEST_PLAN.md](docs/TEST_PLAN.md) and hardware wiring notes in [docs/PINOUT.md](docs/PINOUT.md).
