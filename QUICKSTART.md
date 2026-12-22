# Plant Buddy quick start: 2 plants, parts you already have

This gets 2 plants and the sun timer running with nothing to buy: DuPont sockets on the case, both sensors sharing D1 and taking turns, each powered from its own pin (D4 and D5). Nothing goes on D0, so the board always starts normally. An ADS1115 can add up to 5 plants later (`wiring_ads1115.png`).

**You need:** the XIAO ESP32C3, a capacitive soil sensor v1.2 per plant, the light sensor from the night light, a 10k resistor (the one you used before), two 1k resistors, DuPont jumper wires and housings, and a USB-C cable. A 1M resistor helps but is optional. No new Arduino libraries: WiFiManager and ArduinoJson are enough.

## 1. Wire it

**Sockets and plugs.** On the case: a 1x3 DuPont female housing per port, with female jumper wires going to the XIAO. On each sensor cable: 3 male pins, in a 1x3 housing or heatshrunk together. Wire them all the same way:

| Pin | Case side (XIAO) | Sensor side |
|---|---|---|
| 1 (dot on the case) | GND | sensor GND |
| 2 | port 1: D4, port 2: D5 (the board switches the sensor on) | sensor VCC |
| 3 | D1 for both ports, each through its own 1k | sensor AOUT |

Paint a dot on the GND side of every plug to match the dot on the case. Plugged in backwards, GND and signal swap (power stays on the middle pin), so the sensor reads nonsense until you flip it. That shouldn't harm it, but line the dots up anyway.

The two 1k resistors matter here: they keep the two sensors from fighting over D1. One 1M from D1 to GND makes an empty socket read 0, so the app can say "nothing plugged in". Without the 1M the ports still work while the sensors stay plugged in.

Every minute the board switches power from port 1 to port 2 for a few seconds, reads D1, then switches back and lets port 1 settle. Port 1 stays powered while the pump waters.

**Light sensor.** Wire it the way you checked it with the meter: the leg that read on the red probe goes to 3V3, the other leg to D2, and the 10k from D2 to GND. If the light reading sits at 95-100% in bright shade as well as in sun, swap the 10k for a 2.2k or 1k so sun and shade read differently.

Leave D0, D8 and D9 unconnected: they are the chip's start-up pins. D3 stays free for a pump later.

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

**Start-up test:** put both sensors in a glass of water and unplug and replug the USB 5 to 10 times. The board should start every time, since nothing is connected to its start-up pins.

## 4. Calibrate

- **Moisture:** for each sensor, note the mV in dry air, then standing in a glass of water up to the line. Put port 1's numbers first in `DRY_MV` and `WET_MV` and port 2's second, upload again.
- **Sun:** on a sunny day, note the light % in direct sun and in bright shade. Set `SUN_PCT` a little below the sun number and `DAYLIGHT_PCT` a little below the shade number.

## 5. Pair the phone

Same as before (SETUP.md, steps 7-8): join **PlantBuddy-Setup**, pick the home Wi-Fi, open the pairing link from the Serial Monitor. Moisture shows in the app right away. In Menu > Sensor ports, pick which plant is on each port and name port 2.

## 6. The case

In the `case` folder:

1. Print `plant_buddy_fit_test_dupont.stl` first (about 10 minutes). Check that a DuPont housing, your USB-C cable end, the light sensor and a screw fit their holes.
2. Then the mini box, about 55 x 49 x 27 mm: `plant_buddy_mini_base.stl` (open side up) and `plant_buddy_mini_lid.stl` (as exported). No supports. The XIAO lies on a small raised pad against the left wall, with its USB-C port in the hole; tabs hold it in place and a dab of hot glue keeps it there. No perfboard needed: solder the wires straight to its pads and put the 1k and 10k resistors in the wires under heatshrink. Cut the DuPont jumper wires short so they fit. (The bigger `plant_buddy_base_2port_dupont.stl` with `plant_buddy_lid.stl` is still there if you want room for a perfboard.)
3. Push each DuPont housing into its slot from inside until its face is level with the outside, and glue it to the collar behind it. The dot beside each slot is the GND end.
4. Zip-tie each sensor cable near its plug so a tug can't pull it out.
5. Push the light sensor into the lid hole from inside, a dab of hot glue behind it. The hole is 5.3 mm for a 5 mm dome; if your sensor's dome is smaller, change `ldr_d` in `plant_buddy_case.scad` before printing the lid.

The mini box's sizes are in `plant_buddy_case_mini.scad` (open it in OpenSCAD, change a number, set `part` to `"base"` or `"lid"`, F6, then File > Export > STL). The USB-C hole sits 5.6 mm above the inside floor, for the XIAO lying flat on its 3 mm pad.

## Later: more plants

Add an ADS1115 as in `wiring_ads1115.png`, install **Adafruit ADS1X15** in the Library Manager, set `HAS_ADS1115 1` and `PORTS_FITTED` to the number of sockets (ports 2-5 then move to the ADS1115), and print the base with that many ports.

Nothing here has been tried on a real board or printed yet.
