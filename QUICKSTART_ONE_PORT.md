# Plant Buddy one-port quick start (parts you already have)

This gets one plant and the sun timer running without the ADS1115 or GX12 jacks. You can add ports 2-5 later without reflashing anything but `config.h`.

**You need:** the XIAO ESP32C3, the capacitive soil sensor v1.2, the light sensor from the night light, a 10k resistor (the one you used before), a 3-pin PC fan extension cable, and a USB-C cable. A 1k and a 1M resistor help but are optional. No new Arduino libraries: WiFiManager and ArduinoJson are enough for one port.

## 1. Wire it

**Sensor plug (from the fan extension cable).** Cut the cable in half. The half with the socket end goes in the case, the other half becomes the sensor's lead. Wire both halves the same way:

| Fan wire | Case side (XIAO) | Sensor side |
|---|---|---|
| black | GND | sensor GND |
| red | 3V3 (not 5V) | sensor VCC |
| yellow | D1 (through the 1k if you have one) | sensor AOUT |

If you have the 1M, put it from D1 to GND. It makes an empty socket read 0, so the app can say "nothing plugged in". Without it, port 1 works fine as long as the sensor stays plugged in.

**Light sensor.** Wire it the way you checked it with the meter: the leg that read on the red probe goes to 3V3, the other leg to D2, and the 10k from D2 to GND. If the light reading sits at 95-100% in bright shade as well as in sun, swap the 10k for a 2.2k or 1k so sun and shade read differently.

Leave D0, D8 and D9 unconnected.

## 2. Set config.h

```
#define PORTS_FITTED      1
#define HAS_LIGHT_SENSOR  1
#define HAS_PUMP          0
#define HAS_PIR           0
#define HAS_WIFI_BTN      0   // 1 if you wire a push button from D7 to GND
```

Your Firebase values and `APP_URL` stay as they are.

## 3. Upload and check

Arduino IDE, board **XIAO_ESP32C3**, **Tools > USB CDC On Boot: Enabled**, Upload. This is the first time this version is built with the real ESP32 tools, so if it stops with an error, copy the first red lines and send them to me.

Open the Serial Monitor at 115200. Once a minute it prints a line like:

```
port 1: 42% (1830 mV) | light 12% | sun today 0 min, daylight 95 min
```

## 4. Calibrate

- **Moisture:** note the mV with the sensor in dry air, then standing in a glass of water up to the line. Put them in `DRY_MV[0]` and `WET_MV[0]` (the first number of each list), upload again.
- **Sun:** on a sunny day, note the light % in direct sun and in bright shade. Set `SUN_PCT` a little below the sun number and `DAYLIGHT_PCT` a little below the shade number.

## 5. Pair the phone

Same as before (SETUP.md, steps 7-8): join **PlantBuddy-Setup**, pick the home Wi-Fi, open the pairing link from the Serial Monitor. Moisture shows in the app right away. The sun minutes and the "Other plants" list only show once the new app is on GitHub.

## 6. The case

In the `case` folder:

1. Print `plant_buddy_fit_test_fan.stl` first (about 10 minutes). Check that the fan socket, your USB-C cable end, the light sensor and an M3 screw fit their holes.
2. Then `plant_buddy_base_1port_fan.stl` (open side up) and `plant_buddy_lid.stl` (as exported). No supports.
3. Glue the fan socket into the back slot from inside with its latch ramp facing up, so the plug always goes in the same way round.
4. Push the light sensor into the lid hole from inside, a dab of hot glue behind it. The hole is 5.3 mm for a 5 mm dome; if your sensor's dome is smaller, change `ldr_d` in `plant_buddy_case.scad` before printing the lid.

The USB-C hole height assumes the XIAO sits in female headers on a 70 x 50 mm perfboard on the standoffs. If you mount it another way, measure from the inside floor to the middle of the USB-C port and set `usb_z` in `plant_buddy_case.scad` before printing the base (OpenSCAD: set `part`, `ports = 1`, `jack_type = "fan3"`, F6, then File > Export > STL).

## Later: more ports

Add the ADS1115 and more sockets as in `wiring.png`, install **Adafruit ADS1X15** in the Library Manager, set `PORTS_FITTED` to the number of sockets, and print the base with that many ports.

Nothing here has been tried on a real board or printed yet.
