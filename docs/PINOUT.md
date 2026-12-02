# RHT Automation — Hardware Pinout & Wiring Guide (Phase 1)

Target Board: **NodeMCU v1.0 (ESP-12E)** (`nodemcuv2` in PlatformIO).
All pin definitions live in [pins.h](../firmware/include/pins.h). Raw `D*` pin names are never used outside `pins.h`.

## 1. Pin Assignment Table

| Firmware Symbol | NodeMCU Pin | ESP8266 GPIO | Connected Module | Active / Notes |
|---|---|---|---|---|
| `PIN_RELAY_1` | `D0` | `GPIO16` | 4-Ch Relay IN1 | Active LOW (`RELAY_ACTIVE_LOW=true`). No interrupts/PWM on GPIO16; plain digital ON/OFF only. |
| `PIN_RELAY_2` | `D1` | `GPIO5` | 4-Ch Relay IN2 | Active LOW. Free of boot-strapping constraints. |
| `PIN_RELAY_3` | `D2` | `GPIO4` | 4-Ch Relay IN3 (**Motor**) | Active LOW (`MOTOR_RELAY_INDEX = 2`). Protected by `motor_guard`. |
| `PIN_RELAY_4` | `D6` | `GPIO12` | 4-Ch Relay IN4 | Active LOW. Normal GPIO, free of boot-strapping constraints. |
| `PIN_BUZZER` | `D5` | `GPIO14` | Active Buzzer | Default `BUZZER_ACTIVE_LEVEL = HIGH`. Intermittent alarm pattern. |
| `PIN_WATER_SENSOR` | `D7` | `GPIO13` | Contactless Water Sensor | Single-point FULL / NOT FULL (`WATER_FULL_LEVEL = HIGH` default). |
| `PIN_GAS_SENSOR` | `A0` | `ADC0` | MQ-5 Gas Sensor (`AOUT`) | Analog 0–3.3V max (via voltage divider). |
| `PIN_STATUS_LED` | `LED_BUILTIN` | `GPIO2` (`D4`) | Onboard Blue LED | Active LOW. Fast blink = offline; slow blink = MQTT connected. |

### Reserved Pins (DO NOT assign in Phase 1)

| NodeMCU Pin | ESP8266 GPIO | Boot Behavior | Future Use |
|---|---|---|---|
| `D3` | `GPIO0` | Boot-strap pin (**must be HIGH at boot**; LOW enters flash mode) | Factory-reset button to GND |
| `D8` | `GPIO15` | Boot-strap pin (**must be LOW at boot**) | PIR motion sensor |

## 2. Boot-Pin & Glitch-Free Relay Notes

- **All four relay pins (`GPIO16`, `GPIO5`, `GPIO4`, `GPIO12`) are free of boot-strapping constraints**, meaning external relay module pull-ups will not prevent the ESP8266 from booting or flashing.
- In firmware (`relaysInit()` in [relays.cpp](../firmware/src/relays.cpp)), every relay pin is written to its **inactive level (`HIGH` when `RELAY_ACTIVE_LOW=true`) BEFORE `pinMode(..., OUTPUT)`** is called. This prevents momentary relay chatter/clicks at power-on or reset.
- Verify on the bench that flashing firmware over USB works without disconnecting any sensor or relay wires.

## 3. Voltage Divider & 3.3V Logic Level Safety

**ESP8266 GPIOs and NodeMCU `A0` are 3.3V-max (NOT 5V tolerant).**

1. **MQ-5 Gas Sensor (`AOUT` -> `A0`)**:
   - The MQ-5 heater and sensor run at **5V**, so `AOUT` can rise toward **5V** in high gas concentrations.
   - Use a resistive voltage divider (for example `R1 = 10 kOhm` from `AOUT` to `A0`, and `R2 = 20 kOhm` from `A0` to `GND`) so 5.0V scales down to `5.0 * (20 / 30) = 3.33V` (or `10 kOhm` + `18 kOhm` for `3.21V` max safety margin).
   - **Measure the divided output with a multimeter before connecting `A0`!**
2. **Contactless Water Level Sensor (`OUT` -> `D7 / GPIO13`)**:
   - Many contactless water sensors operate at 5V and output 5V when triggered.
   - Check your sensor datasheet and **measure its output voltage with a multimeter first**. If it outputs 5V, insert a voltage divider (e.g., `10 kOhm` + `18 kOhm`) or logic level shifter before `D7`.
   - Also verify polarity (`WATER_FULL_LEVEL = HIGH` vs `LOW` in [config.h](../firmware/include/config.h)).

## 4. Power Budget & Decoupling

| Component | Typical / Peak Current (5V) |
|---|---|
| NodeMCU ESP8266 (WiFi TX bursts) | ~80 mA avg, ~250–300 mA peak |
| MQ-5 Gas Sensor Heater | ~150–180 mA continuous |
| 4-Channel 5V Relay Coils (all 4 energized) | ~4 x 75 mA = ~300 mA |
| Active Buzzer + Water Sensor | ~40–60 mA |
| **Total Peak** | **~850 mA** |

- Use a **stable 5V DC power supply rated at minimum 1A (2A recommended)**. Do **not** power all 4 relay coils + MQ-5 heater from a weak PC USB port alone during full-load testing.
- **Share a common GND** across the 5V PSU, NodeMCU `GND`, relay module `GND`, MQ-5 `GND`, water sensor `GND`, and buzzer `GND`.
- Place a **470 uF to 1000 uF electrolytic capacitor** across `5V` and `GND` close to the NodeMCU `Vin` pin to absorb WiFi TX and relay switching current spikes.

## 5. High-Voltage Safety Warning

- **Phase 1 bench testing MUST use LOW-VOLTAGE loads only** (e.g., LEDs with resistors or a 12V DC bulb).
- **NEVER connect 110V/230V AC mains voltage to a breadboard or jumper wires.**
- Real water pump motors have high inductive inrush current and **must be driven through an appropriately rated contactor**, never directly through a bare 10A hobby relay module.
