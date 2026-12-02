# RHT Automation — MQTT Contract (Phase 1)

- **Transport:** MQTT over TLS (`mqtts://`), port `8883` (HiveMQ Cloud).
- **Client ID:** `rht-<DEVICE_ID>` (e.g. `rht-rht-dev-001`). Test tools use `rht-tester-<random>`.
- **Base Topic:** `rht/<DEVICE_ID>/...`
- **Payload Format:** JSON with `"v": 1` schema version on all JSON topics (`cmd`, `cfg`, `state`, `telemetry`, `event`). `status` is plain text.

## Retention & QoS Rules

| Topic | Direction | QoS | Retained | Notes |
|---|---|---|---|---|
| `rht/<DEVICE_ID>/cmd` | Backend -> Device | 1 | **NEVER** | A retained command would replay on every reboot! |
| `rht/<DEVICE_ID>/cfg` | Backend -> Device | 1 | **NEVER** | A retained config would replay on every reboot! |
| `rht/<DEVICE_ID>/state` | Device -> Backend | 1* | **YES** | Published on state change and immediately after (re)connect. |
| `rht/<DEVICE_ID>/telemetry` | Device -> Backend | 0 | **NO** | Published every `TELEMETRY_INTERVAL_MS` (30s default, 2s during calibration). |
| `rht/<DEVICE_ID>/event` | Device -> Backend | 1* | **NO** | Discrete safety, lifecycle, and validation events. |
| `rht/<DEVICE_ID>/status` | Device -> Backend | 1 | **YES** | `"online"` published on connect; `"offline"` set via LWT. |

*\*Note on ESP8266 `PubSubClient` v2.8: `subscribe()` and the MQTT Last Will (`connect`) use QoS 1; `PubSubClient::publish()` transmits QoS 0 frames over the TLS socket while respecting the `retained` flag.*

---

## 1. `cmd` (`rht/<DEVICE_ID>/cmd`)

Backend / tester -> device. Never retained.

### Relay control (`ch` 1–4, `on` boolean)
```json
{"v":1,"ch":2,"on":true}
```
- `ch = 3` (`MOTOR_RELAY_INDEX = 2`) is guarded by `motor_guard`: if the tank is FULL, `on: true` is refused and emits `motor_blocked_full`.

### Silence buzzer (`mute_s` 0–1800)
```json
{"v":1,"mute_s":600}
```
- Silences the gas alarm buzzer for `N` seconds (max `1800`; `0` unmutes immediately).
- Gas alarm state and `gas_alert` events continue to be published while muted.

---

## 2. `cfg` (`rht/<DEVICE_ID>/cfg`)

Backend / tester -> device. Never retained.

### Update gas threshold (persisted to LittleFS)
```json
{"v":1,"gas_threshold":520}
```
- Valid integer range: `100`–`1000`. Triggers a `cfg_applied` event and `state` update.

### Start/stop gas calibration telemetry
```json
{"v":1,"gas_calibrate":true}
```
- Publishes raw `A0` ADC readings to `telemetry` every **2 seconds for 5 minutes**. Triggers `cfg_applied`.

---

## 3. `state` (`rht/<DEVICE_ID>/state`)

Device -> backend. Retained. Published on any state change and upon (re)connect.

```json
{
  "v": 1,
  "relays": [0, 0, 0, 0],
  "tank_full": false,
  "gas_alert": false,
  "gas_ready": true,
  "muted": false,
  "gas_threshold": 500,
  "fw": "0.1.0",
  "hw": "esp8266-nodemcu-v1"
}
```

---

## 4. `telemetry` (`rht/<DEVICE_ID>/telemetry`)

Device -> backend. Not retained. Published every `TELEMETRY_INTERVAL_MS` (default `30000` ms), or every `2000` ms while `gas_calibrate` is active.

```json
{
  "v": 1,
  "gas": 212,
  "rssi": -61,
  "uptime_s": 3600,
  "heap": 31000
}
```

---

## 5. `event` (`rht/<DEVICE_ID>/event`)

Device -> backend. Not retained.

### `boot`
```json
{"v":1,"type":"boot"}
```

### `gas_alert` (on alarm trigger, and repeated every 5 minutes while active)
```json
{"v":1,"type":"gas_alert","gas":640}
```

### `gas_clear`
```json
{"v":1,"type":"gas_clear","gas":310}
```

### `motor_off_full` (tank reached FULL while motor was ON)
```json
{"v":1,"type":"motor_off_full"}
```

### `motor_off_timeout` (`MOTOR_MAX_RUN_MS` exceeded)
```json
{"v":1,"type":"motor_off_timeout"}
```

### `motor_blocked_full` (`ch: 3, on: true` rejected because tank is FULL)
```json
{"v":1,"type":"motor_blocked_full"}
```

### `cmd_rejected` (malformed JSON, unsupported `"v"`, out-of-range args)
```json
{"v":1,"type":"cmd_rejected","reason":"invalid_channel"}
```

### `cfg_applied`
```json
{"v":1,"type":"cfg_applied"}
```

---

## 6. `status` (`rht/<DEVICE_ID>/status`)

Device -> backend. **Retained**, plain text (not JSON).

- Published by the device immediately upon MQTT connect:
  ```text
  online
  ```
- Registered as MQTT **Last Will and Testament (LWT)** (`willQoS=1`, `willRetain=true`): published automatically by the broker if the device loses power or disconnects ungracefully:
  ```text
  offline
  ```
