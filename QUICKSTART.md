# Plant Buddy quick start: 2 plants, parts you already have

This gets 2 plants and the sun timer running with nothing to buy: DuPont sockets on the case, port 1 on D1, port 2 on D0. An ADS1115 can add up to 5 plants later (`wiring_ads1115.png`).

**You need:** the XIAO ESP32C3, a capacitive soil sensor v1.2 per plant, the light sensor from the night light, a 10k resistor (the one you used before), DuPont jumper wires and housings, and a USB-C cable. A 1k and a 1M resistor per port help but are optional. No new Arduino libraries: WiFiManager and ArduinoJson are enough.

## 1. Wire it

**Sockets and plugs.** On the case: a 1x3 DuPont female housing per port, with female jumper wires going to the XIAO. On each sensor cable: 3 male pins, in a 1x3 housing or heatshrunk together. Wire them all the same way:

| Pin | Case side (XIAO) | Sensor side |
|---|---|---|
| 1 (dot on the case) | GND | sensor GND |
| 2 | 3V3 (not 5V) | sensor VCC |
| 3 | port 1: D1, port 2: D0 (each through a 1k if you have one) | sensor AOUT |

Paint a dot on the GND side of every plug to match the dot on the case. Plugged in backwards, 3.3V and GND swap, which can damage the sensor.

If you have two 1M resistors, put one from D1 to GND and one from D0 to GND. They make an empty socket read 0, so the app can say "nothing plugged in". Without them the ports work fine as long as the sensors stay plugged in.

**Light sensor.** Wire it the way you checked it with the meter: the leg that read on the red probe goes to 3V3, the other leg to D2, and the 10k from D2 to GND. If the light reading sits at 95-100% in bright shade as well as in sun, swap the 10k for a 2.2k or 1k so sun and shade read differently.

Leave D8 and D9 unconnected. D0 is a start-up pin too, but it doesn't pick how the board starts, so a sensor on it is fine. If an upload ever fails with a sensor in port 2, unplug it while uploading.

## 2. Set config.h

```
#define PORTS_FITTED      2
#define HAS_ADS1115       0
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
port 1: 42% (1830 mV) | port 2: 55% (1640 mV) | light 12% | sun today 0 min, daylight 95 min
```

## 4. Calibrate

- **Moisture:** for each sensor, note the mV in dry air, then standing in a glass of water up to the line. Put port 1's numbers first in `DRY_MV` and `WET_MV` and port 2's second, upload again.
- **Sun:** on a sunny day, note the light % in direct sun and in bright shade. Set `SUN_PCT` a little below the sun number and `DAYLIGHT_PCT` a little below the shade number.

## 5. Pair the phone

Same as before (SETUP.md, steps 7-8): join **PlantBuddy-Setup**, pick the home Wi-Fi, open the pairing link from the Serial Monitor. Moisture shows in the app right away. In Menu > Sensor ports, pick which plant is on each port and name port 2.

## 6. The case

In the `case` folder:

1. Print `plant_buddy_fit_test_dupont.stl` first (about 10 minutes). Check that a DuPont housing, your USB-C cable end, the light sensor and a screw fit their holes.
2. Then `plant_buddy_base_2port_dupont.stl` (open side up) and `plant_buddy_lid.stl` (as exported). No supports.
3. Push each DuPont housing into its slot from inside until its face is level with the outside, and glue it to the collar behind it. The dot beside each slot is the GND end.
4. Zip-tie each sensor cable near its plug so a tug can't pull it out.
5. Push the light sensor into the lid hole from inside, a dab of hot glue behind it. The hole is 5.3 mm for a 5 mm dome; if your sensor's dome is smaller, change `ldr_d` in `plant_buddy_case.scad` before printing the lid.

The USB-C hole height assumes the XIAO sits in female headers on a 70 x 50 mm perfboard on the standoffs. If you mount it another way, measure from the inside floor to the middle of the USB-C port and set `usb_z` in `plant_buddy_case.scad` before printing the base (OpenSCAD: set `part`, `ports = 2`, `jack_type = "dupont"`, F6, then File > Export > STL).

## Later: more plants

Add an ADS1115 as in `wiring_ads1115.png`, install **Adafruit ADS1X15** in the Library Manager, set `HAS_ADS1115 1` and `PORTS_FITTED` to the number of sockets (ports 2-5 then move to the ADS1115), and print the base with that many ports.

Nothing here has been tried on a real board or printed yet.
