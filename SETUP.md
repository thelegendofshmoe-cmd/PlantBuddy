# Plant Buddy: phone app + board, setup guide

Everything here runs on free plans: Firebase **Spark** (no card needed), **GitHub Pages**, and **ntfy** for alerts.

## What's in this folder

| Folder / file | What it is |
|---|---|
| `web/` | The phone app. Upload the *contents* of this folder to GitHub Pages. |
| `web/firebase-config.js` | Paste your two Firebase values here. Left as `null` = demo mode. |
| `web/art/` | Every picture the app uses, loaded by file name (see "Swapping in new art"). |
| `firebase/database.rules.json` | Security rules to paste into Firebase. |
| `esp32/plant_buddy_app/` | Arduino sketch for the XIAO ESP32C3. Edit `config.h` only. |
| `wiring.png` | Wiring for the sensor box: 2 moisture ports sharing D1 (powered from D4 and D5), the light sensor and the Wi-Fi button. No parts to buy. |
| `wiring_ads1115.png` | The bigger version with an ADS1115 for 3-5 plants, if you ever want it. |
| `QUICKSTART.md` | The short version: 2 plants and the sun timer with parts you already have, DuPont sockets on the case. |
| `wiring_pump.png` | The pump driver, for when you add the pump later. |
| `case/` | The 3D printed sensor box: `plant_buddy_case.scad` (every size is a setting), the STL files and preview pictures. |
| `ADDING_ITEMS.md` | How to add furniture and holiday decor (Nano Banana sheets). |
| `tools/` | Test scripts, the stand-in Firebase used for testing, and `cut_sheet.py`, which cuts a Nano Banana item sheet into decor items. Not needed to run anything. |

## Updating from 1.0 or 1.1 (the decorate update)

1. Upload the new `web/` contents over the old ones on GitHub (same as step 3).
2. **Paste the new rules:** Firebase > Realtime Database > Rules, replace everything with `firebase/database.rules.json`, **Publish**. Without this, certificate photos, item sizes and the pet's size can't be saved. If you already pasted rules for 1.1, paste them again: the resize update added two lines.
3. Nothing changes on the board, so no need to flash it again.

Her room starts with the same furniture as before, and she can move it from there.

## Updating to 1.3 (sensor ports and sun time)

1.3 lets one board read 2 moisture sensors that plug into sockets on the case (up to 5 with an ADS1115), and counts how long the plant sits in direct sun each day.

1. Upload the new `web/` contents over the old ones on GitHub (same as step 3).
2. **Paste the new rules** (Firebase > Realtime Database > Rules, replace everything, **Publish**). The app works without this, but the new rules check the sun history and the names of the extra plants.
3. Arduino IDE: 1 or 2 ports need no new library. Only with an ADS1115, install **Adafruit ADS1X15** in the Library Manager (say yes when it offers Adafruit BusIO too). Then flash the new sketch (step 4). Your Firebase values and `APP_URL` in `config.h` are kept, but calibration is now in mV per port, so redo step 4.5.
4. Build the sensor box (step 4b).

A board still on the old sketch keeps working with the new app: it just shows one plant and no sun time.

## 1. Try it right now (demo mode)

With `firebase-config.js` left as `null`, the app runs a pretend plant inside the browser: moisture drops, the pet waves, and **Water now** gives sips until the target. Once it's on GitHub Pages (step 3) just open the address. To try it on your computer first:

```
cd web
npx serve .
```
then open the address it prints. (Opening `index.html` by double-clicking won't work, browsers block that for apps like this.)

## 2. Firebase (free)

1. Go to https://console.firebase.google.com and **Add project**, name it `plant-buddy`. Google Analytics: off.
2. **Build > Authentication > Get started > Sign-in method > Anonymous > Enable > Save.**
3. **Build > Realtime Database > Create database**, pick the region closest to you, start in **locked mode**.
4. In the database, open the **Rules** tab, delete what's there, paste all of `firebase/database.rules.json`, and **Publish**.
5. **Project settings (gear) > General > Your apps > Web (`</>`)**, nickname `plant-buddy-web`, no hosting, **Register app**. You'll see a `firebaseConfig` block. You only need two values:
   - `apiKey`
   - `databaseURL` (if it's missing, copy the address from the top of the Realtime Database page, e.g. `https://plant-buddy-12345-default-rtdb.firebaseio.com`)
6. Put them in **both** places:
   - `web/firebase-config.js`:
     ```js
     window.PB_FIREBASE = {
       apiKey: "AIza...",
       databaseURL: "https://plant-buddy-12345-default-rtdb.firebaseio.com"
     };
     ```
   - `esp32/plant_buddy_app/config.h`: `FIREBASE_API_KEY` and `FIREBASE_DB_URL` (no slash at the end).

The API key is fine to have in a public repo, that's normal for Firebase web apps. What protects the plant is the rules plus the plant code: each board makes a random 20-letter code, and only phones that know it can see or water that plant. Nobody can list the plants.

## 3. GitHub Pages (free)

1. On GitHub (account `thelegendofshmoe-cmd`), **New repository**: `plant-buddy`, **Public** (free Pages needs public).
2. **Add file > Upload files**, and drag in everything *inside* `web/` (index.html, style.css, sw.js, manifest.webmanifest, firebase-config.js, and the `js` and `art` folders). Commit.
3. **Settings > Pages > Build and deployment > Deploy from a branch > main / (root) > Save.**
4. After a minute the app is at `https://thelegendofshmoe-cmd.github.io/plant-buddy/`. If you name the repo something else, change `APP_URL` in `config.h` to match.

## 4. The board

1. Wire it up as in `wiring.png`. Do the first pump test with the pump in a cup of water, not the plant.
2. Arduino IDE: board **XIAO_ESP32C3** (esp32 by Espressif, 3.x). **Tools > USB CDC On Boot: Enabled.**
3. Library Manager: install **WiFiManager** (by tzapu), **ArduinoJson** (by Benoit Blanchon, version 7) and, only with an ADS1115, **Adafruit ADS1X15** (by Adafruit, with Adafruit BusIO).
4. Open `esp32/plant_buddy_app/plant_buddy_app.ino`, edit `config.h`:
   - Firebase values (step 2), `APP_URL` (step 3).
   - `PORTS_FITTED 2` is the number of moisture sockets on the case: both sensors share D1 and take turns, powered from D4 and D5, nothing to buy. For 3-5, add an ADS1115 (`wiring_ads1115.png`) and set `HAS_ADS1115 1`; ports 2-5 then go on it.
   - `HAS_LIGHT_SENSOR 1` with the photocell on D2. `HAS_WIFI_BTN 1` if you fitted the Wi-Fi button on D7.
   - `HAS_PUMP 0` until the pump is wired. Then `HAS_PUMP 1`, and for a relay board instead of a MOSFET, `PUMP_ACTIVE_HIGH 0` if it clicks on when it should be off. The pump always waters the plant on port 1.
5. **Calibrate moisture:** upload, open the Serial Monitor (115200). Every minute it prints a line like `port 1: 42% (1830 mV) | port 2: empty (3 mV) | ... | light 12% | sun today 0 min, daylight 95 min`. For each sensor, note the mV in dry air, then standing in a glass of water up to the line. Put them in `DRY_MV` and `WET_MV` (one number per port, port 1 first), upload again. Sensors differ, so each port gets its own pair. An empty port reads close to 0 mV and shows as "nothing plugged in" in the app. (Seal each sensor's cut edges with clear nail polish so it lasts.)
6. **Sun time:** the light line shows 0-100%. On a sunny day note the % with the box in direct sun and in bright shade, and set `SUN_PCT` (counts as direct sun, default 80) and `DAYLIGHT_PCT` (counts as daylight, default 35) between them. The board counts the minutes of each per day, in her time zone, keeps 14 days, and picks up the count again after a restart.
7. **Wi-Fi:** on first start the board makes a Wi-Fi called **PlantBuddy-Setup**. Join it from a phone, a page opens (or go to 192.168.4.1), pick the home Wi-Fi, type the password, Save. The page also shows the plant code. To change Wi-Fi later: hold the Wi-Fi button on the case (or the **BOOT** button) for 5 seconds while it's running.
8. The Serial Monitor prints the **pairing link**, like `https://thelegendofshmoe-cmd.github.io/plant-buddy/#d=K7Q2MZP9XW4RT8VNB3HD`. Save it.

## 4b. The sensor box (3D printed case)

![case](case/preview_mini_back.png)

One box holds the board. Moisture sensors plug into 2 numbered DuPont sockets on the back, the light sensor looks up through the lid, and USB-C power goes in on the left. Port 1 is the plant the pet lives in; port 2 is a second plant she can name in the app.

**Parts** (all from the parts drawer, nothing to buy):

| Part | How many | Notes |
|---|---|---|
| 1x3 DuPont female housing with 3 female jumper wires | 2 | The sockets on the case. A 1x4 with one hole filled with glue works too (set `dupont_w = 10.6`). |
| 1x3 DuPont male plug (or 3 male jumpers heatshrunk together) | 1 per sensor | On the end of each sensor cable. |
| Capacitive soil sensor v1.2 | 1 per plant | |
| Light sensor from the night light | 1 | Sits in the lid. |
| Resistors | 2 x 1k, 1 x 1M, 1 x 10k | A 1k per port (needed: it keeps the two sensors from fighting over D1), one 1M from D1 to GND (optional: an empty socket then reads as "nothing plugged in"), 10k for the light sensor. Salvaged ones are fine. |
| Hot glue | a dab | Holds the XIAO on its pad in the mini box. No perfboard needed. |
| Any small push button | 1 (optional) | Wi-Fi setup from outside the box. The hole is 7 mm. |
| M3 screws, about 6 mm | 4 | Hold the lid on. Self-tapping into the plastic; any small screws that bite will do. |

**Print:** PLA or PETG, 0.2 mm layers, 3 walls, 20% infill, no supports. The mini box (about 55 x 49 x 27 mm): `plant_buddy_mini_base.stl` open side up, `plant_buddy_mini_lid.stl` as exported (top face down). Print `plant_buddy_fit_test_dupont.stl` first (about 10 minutes): try a DuPont housing, your USB-C cable, the light sensor, the button and a screw in it. If anything is tight or loose, change the size in `plant_buddy_case.scad` (OpenSCAD is free, sizes are at the top), set `ports = 2` and `jack_type = "dupont"`, press F6, then File > Export > STL with `part` set to `"base"` or `"lid"`. The mini box's sizes are in `plant_buddy_case_mini.scad`, which uses `plant_buddy_case.scad` for everything else. Other versions are in the folder too: the bigger 2-port DuPont box with room for a perfboard (`plant_buddy_base_2port_dupont.stl` with `plant_buddy_lid.stl`), 5 GX12 jacks (`plant_buddy_base.stl`) and 1 PC fan socket (`plant_buddy_base_1port_fan.stl`).

**The XIAO in the mini box:** it lies flat on a 3 mm pad against the left wall, with its USB-C port in the hole (5.6 mm above the inside floor) and tabs at the corners to place it. Solder the wires straight to its pads, put the resistors in the wires under heatshrink, and hold the board down with a dab of hot glue. Cut the DuPont jumper wires short so everything fits under the lid. Cable ends wider than about 12.5 x 7.5 mm won't reach; most phone cables fit.

**Build order:**
1. Solder a 1k into each port's signal wire and the light sensor's 10k (see `wiring.png`), with heatshrink over them, and the optional 1M from D1 to GND.
2. Push each DuPont housing into its slot from inside until its face is level with the outside, so the collar behind it takes the push when a plug goes in. Glue it to the collar (hot glue or superglue). Wire pin 1 GND, pin 2 to the port's power pin (port 1: D4, port 2: D5), pin 3 through its own 1k to D1. The small dot beside each slot marks the GND end. Port 1 is marked 1, on the left when you look at the back.
3. Wire each sensor's plug the same way: GND to pin 1, VCC to pin 2, AOUT to pin 3. DuPont plugs fit either way round, so paint a dot on the GND side of each plug (nail polish works) to match the dot on the case. Plugged in backwards, GND and signal swap (power stays on the middle pin), so the sensor reads nonsense until you flip it. That shouldn't harm it, but line the dots up anyway. For a plug that can only go in one way, use 1x4 housings with one end hole filled with glue on the socket and that pin cut off on the plug (set `dupont_w = 10.6` in the case file).
4. Zip-tie each sensor cable to something near the plug, or add a dab of hot glue, so a tug can't pull it out.
5. Push the light sensor into the lid from inside so its head is level with the top, dab of hot glue behind it. A drop of clear epoxy or a piece of clear tape over the top keeps watering splashes out.
6. Set the XIAO on its pad, plug in USB, check the Serial Monitor line before closing the lid. Then the start-up test: put both sensors in a glass of water and unplug and replug the USB 5 to 10 times. The board should start every time (nothing is on the start-up pins D0, D8 and D9, so it should).

Put the box where the plants get their light, with the lid facing up and not shaded by leaves, so the sun count matches what the plants see. The vents in the sides are under the lid's edge, so splashes from above don't get in, but keep the box out of the drip tray.

## 5. Connect the phones

- **Her phone:** open the pairing link, then **Share > Add to Home Screen** (iPhone, in Safari) or **menu > Install app** (Android, Chrome). It opens full screen like a real app from then on.
- **Your phone (to write love notes):** open the same link with `&writer` on the end: `...#d=CODE&writer`. Writer mode lets you add, date and delete notes, and opening the envelope on your phone never uses a note up. (Also: Menu, tap the version number 5 times to switch writer mode on or off.)
- Menu > **Plant code** shows a link to add more phones.

## 6. In the app

- **Room:** day, evening (lamps on), night (pet sleeps, 22:00 to 7:00), rain for 10 minutes after any watering, a snowy Christmas window from Dec 1 to Jan 1. Uses the phone's own clock and time zone.
- **Chair button: decorate.** Drag furniture around, **+ Add** for new things (tabs: seats, shelves, tables, little things, lights, rugs, wall art, certificates, plants, holidays), **Smaller** and **Bigger** to resize the selected thing, **Flip**, **Front** and **Back** for overlapping things, **Remove**, **Done**. Tap the plant pet while decorating to make it bigger or smaller too (it starts a third bigger than before; its bubbles follow). Small things dropped on a table or shelf stand on it. Lamps light up in the evening. Her room is saved with the plant, so every paired phone sees the same room. "Put back the starting room" is at the bottom of the add sheet.
- **Holidays:** Rosh Hashanah, Yom Kippur, Sukkot, Hanukkah, Tu BiShvat, Purim, Passover and Shavuot each unlock their own decor from the evening they start, worked out from the Hebrew calendar every year. She gets a short hello that day with a nudge to decorate at home too, and a red dot on the chair button. Locked items show when they unlock. The menorah lights one more candle each night of Hanukkah. Christmas decor unlocks in December. In writer mode you can tap a locked item to give it to her early.
- **Certificates:** Menu > **Certificates**, take or pick a photo of a certificate or diploma and type a caption, like "Math excellence". Add as many as she has. Then decorate, + Add, Certificates, pick a frame (8 styles, wide and tall) and then which certificate goes in it. Its caption shows on a little brass plate under the frame. To swap the certificate later, select the frame while decorating and press **Photo**. Tapping the framed certificate on the wall opens the photo big, and tapping an empty frame asks which certificate to put in. The photo is shrunk and kept in your Firebase database with this plant (only phones with the plant code can see it). It's never put on GitHub, so don't upload certificate photos there.
- **Pet mood:** thirsty below the plant's range, soggy above it, happy in between, waves when the motion sensor sees someone, blushes when a note is opened. Tap the pet to say hi.
- **Water drop button (or tap the meter):** moisture now, 7-day chart, **Water now** (when a pump is fitted), Stop, last result, "I watered it by hand", and care jobs (food, turning, repotting) with Done buttons. Below that: **Other plants** (ports 2-5, each with its moisture, tap one for its own 7-day chart) and **Sunlight** (minutes of direct sun and daylight today, a 7-day chart, and whether that suits the chosen plant).
- **Menu > Sensor ports:** pick which plant is on each port (port 1 too) and name ports 2-5, so each one's "thirsty" range, alerts and care tips fit. Tick **Sits right by the case** for a plant close enough to the box that its sun reading counts; sun tips are off for the others. Phone alerts go out for these plants too.
- **Care tips:** under each plant's chart, worked out from the last few days. Sun: too much direct sun 3 days running (over twice what the plant likes is a warning), not enough sun or daylight. Water: soil wet for 2 days, thirsty for a day, or drying out fast after a watering. A sun warning for the pet's own plant also shows in the pet's bubble.
- **Care guides:** Menu > Care guides, or the button at the bottom of a plant's page: watering, light and sun hours, repotting, plant food, air and temperature, whether it is safe for pets, what common signs mean, care after repotting, and where to put the sensor. Monstera deliciosa is in the list.
- **Envelope:** a love note. One new note waits at a time (red dot on the envelope, envelope bubble over the pet). Notes with a date (e.g. Dec 25) wait for that day.
- **Menu:** choose the plant (30 common houseplants with care data), watering and care settings, names, phone alerts, plant code, help.

### How "Water now" works

The app sends a request; the board checks it and waters in **sips**: pump for one sip (default 3 s), wait for it to soak in (default 20 s), read the soil again. It stops at whichever comes first:
- the soil reaches **Stop watering at** (default from the plant, e.g. 62% for pothos), or
- the total pumping reaches **Max watering time** (default 12 s).

It refuses (and the app says why) if the soil is already at the target, if it watered less than the rest time ago (default 30 min, never less than 10), if the sensor looks unplugged, or if the request is more than 2 minutes old (e.g. the board was offline). Hard limits built into the board that the app can't change: 30 s total, 5 s per sip, 6 minutes per watering. The pump pin is set off before anything else at power-up, and a 10k pull-down keeps the pump off while the board boots. While the pump runs, the board makes no network calls, so a slow connection can't keep it on.

All of these are in Menu > **Watering and care settings**.

## 7. Phone alerts (free, with ntfy)

Web push from Firebase needs paid Cloud Functions, so alerts go through **ntfy** instead, sent by the board itself, so they arrive even when the app is closed.

1. Install **ntfy** (App Store / Google Play).
2. In Plant Buddy: Menu > **Phone alerts** shows a topic like `plantbuddy-x7k2...`. In ntfy tap **+** and subscribe to that topic.
3. Tap **Send a test**.

Alerts: thirsty (at most every 12 h), too wet (at most daily), watering done, and care jobs once a day after 9:00. Each can be switched off there. The topic name works like a password, so keep it between you two.

## 8. Swapping in new art (Nano Banana redraws)

Everything is loaded by file name from `web/art/`, and `web/art/art.json` lists the names and positions:

- Rooms: `art/rooms/day.png`, `evening.png`, `night.png`, `rain.png`, `christmas.png` (now 540x1170, made from your Nano Banana empty room). The furniture is decor she places. To use a new room picture, run `python3 tools/make_rooms.py yourroom.png`: it makes all five scenes (evening, night, rain and Christmas are tinted versions with their own sky). If the new room has the floor or window in a different spot, tell me so I can move the pet and the floor area to match.
- Decor: `art/items/`, listed in `art/items/catalog.json`. See `ADDING_ITEMS.md`.
- Pet: `art/pet/idle.png`, `wiggle.png`, `blush.png`, `rain.png`, `dry.png`, `overwatered.png`, `sleep.png`: one horizontal strip per mood, frames side by side (60x60 each, or 120x120 at 2x).
- Extras: `art/extras/bubble_*.png`, `think_*.png`. UI: `art/ui/meter.png`, `btn_*.png`, `badge.png`.

Save a redraw with the same name and upload it over the old one. The app measures each picture, so 2x art works without code changes. If the room pictures are 2x, the whole app draws at 2x detail. Keep the pot bottom in the same spot in each frame so the pet doesn't jump.

## 9. Before you wrap it

- [ ] Choose her plant in Menu > Choose plant, and set the pet's name and her name in Menu > Names.
- [ ] Write 10-20 notes in writer mode, plus one dated 2026-12-25.
- [ ] Add her certificate photos (Menu > Certificates) and hang one or two, so they're there when she opens it.
- [ ] Pump test in a cup: Water now, watch it sip and stop. Then a real test in the plant.
- [ ] Add the app to her home screen, and subscribe her ntfy to the topic.
- [ ] If the board is going on a different Wi-Fi at her place, put a little card in the box: "Plug me in, join the Wi-Fi called PlantBuddy-Setup on your phone, and pick your home Wi-Fi."

## Free plan use

The board checks for "Water now" every 3 s and sends readings every minute, roughly 0.5 GB a month of the Spark plan's 10 GB, with one phone open now and then on top. History keeps 7 days in a fixed set of 336 slots, so the database stays tiny.

## What was tested, and what wasn't

- Tested on a computer: the app's logic (scenes, moods, care dates, note picking), the database client against a stand-in Firebase, the whole app flow in a stand-in browser (pairing link, note opens and is marked read, Water now with live progress and the result, plant change, writer adds a note, decorating: move, add, resize items and the pet, flip, remove, locked holiday items, adding certificate photos, hanging one, swapping it for another, refilling an emptied frame and tapping it open, writer gives an item early), the holiday dates for 2026 to 2028 against published calendars, Hanukkah candle counts, the sheet cutter on made-up magenta sheets, the pet art lined up by the pot in every frame (checked by eye), finding the paper inside certificate frames, the watering logic in `pump_logic.h` (target stop, max-time stop, limits, Stop, rest time, stale requests, timer roll-over), and the sketch compiles cleanly against the real ArduinoJson with stand-in Arduino headers.
- 1.3 (sensor ports and sun time), tested on a computer: the 2-port sketch (both sensors on D1, powered from D4 / D5, no ADS1115), the 1-port and the 5-port ADS1115 versions all pass the same syntax check. Earlier:: the port and sun-timer logic in `sensor_logic.h` (plug detection, mV to %, dry alerts, day change in her time zone, restarts, timer roll-over), the pump tests again, the app's port list, sun summary and 7-day sun chart, the care sheet with other plants and sunlight, naming a port in Menu > Sensor ports and saving it for the board, and the rules file is valid JSON. The 1.3 sketch was syntax-checked with stand-in headers for Arduino, ArduinoJson and the ADS1115 library, not compiled with the real ESP32 tools. The case was checked in OpenSCAD with stand-in parts (board, jacks, cable), not printed.
- **Not** tested: a real phone, a real Firebase project, real ESP32 hardware, the ADS1115, GX12 jacks, the photocell in real sun, the pump, or a printed case. Expect a little tuning: `DRY_MV` / `WET_MV` per port, `SUN_PCT` / `DAYLIGHT_PCT`, the case's hole sizes for your parts, sip and soak times for your pump and pot.
