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
| `wiring.png` | Wiring for the moisture sensor, light sensor, PIR and pump. |
| `ADDING_ITEMS.md` | How to add furniture and holiday decor (Nano Banana sheets). |
| `tools/` | Test scripts, the stand-in Firebase used for testing, and `cut_sheet.py`, which cuts a Nano Banana item sheet into decor items. Not needed to run anything. |

## Updating from 1.0 or 1.1 (the decorate update)

1. Upload the new `web/` contents over the old ones on GitHub (same as step 3).
2. **Paste the new rules:** Firebase > Realtime Database > Rules, replace everything with `firebase/database.rules.json`, **Publish**. Without this, certificate photos, item sizes and the pet's size can't be saved. If you already pasted rules for 1.1, paste them again: the resize update added two lines.
3. Nothing changes on the board, so no need to flash it again.

Her room starts with the same furniture as before, and she can move it from there.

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
3. Library Manager: install **WiFiManager** (by tzapu) and **ArduinoJson** (by Benoit Blanchon, version 7).
4. Open `esp32/plant_buddy_app/plant_buddy_app.ino`, edit `config.h`:
   - Firebase values (step 2), `APP_URL` (step 3).
   - `HAS_PUMP 1` once the pump is wired, `HAS_LIGHT_SENSOR 1` once the light sensor is on D2.
   - Relay board instead of a MOSFET: `PUMP_ACTIVE_HIGH 0` if it clicks on when it should be off.
5. **Calibrate moisture:** upload, open the Serial Monitor (115200). Every minute it prints `moisture ..% (raw ....)`. Note the raw number with the sensor in dry air, then standing in a glass of water up to the line. Put them in `DRY_RAW` and `WET_RAW`, upload again. (Seal the sensor's cut edges with clear nail polish so it lasts.)
6. **Wi-Fi:** on first start the board makes a Wi-Fi called **PlantBuddy-Setup**. Join it from a phone, a page opens (or go to 192.168.4.1), pick the home Wi-Fi, type the password, Save. The page also shows the plant code. To change Wi-Fi later: hold the **BOOT** button for 5 seconds while it's running.
7. The Serial Monitor prints the **pairing link**, like `https://thelegendofshmoe-cmd.github.io/plant-buddy/#d=K7Q2MZP9XW4RT8VNB3HD`. Save it.

## 5. Connect the phones

- **Her phone:** open the pairing link, then **Share > Add to Home Screen** (iPhone, in Safari) or **menu > Install app** (Android, Chrome). It opens full screen like a real app from then on.
- **Your phone (to write love notes):** open the same link with `&writer` on the end: `...#d=CODE&writer`. Writer mode lets you add, date and delete notes, and opening the envelope on your phone never uses a note up. (Also: Menu, tap the version number 5 times to switch writer mode on or off.)
- Menu > **Plant code** shows a link to add more phones.

## 6. In the app

- **Room:** day, evening (lamps on), night (pet sleeps, 22:00 to 7:00), rain for 10 minutes after any watering, a snowy Christmas window from Dec 1 to Jan 1. Uses the phone's own clock and time zone.
- **Chair button: decorate.** Drag furniture around, **+ Add** for new things (tabs: seats, shelves, tables, little things, lights, rugs, wall art, certificates, plants, holidays), **Smaller** and **Bigger** to resize the selected thing, **Flip**, **Front** and **Back** for overlapping things, **Remove**, **Done**. Tap the plant pet while decorating to make it bigger or smaller too (it starts a third bigger than before; its hat, scarf and bubbles follow). Small things dropped on a table or shelf stand on it. Lamps light up in the evening. Her room is saved with the plant, so every paired phone sees the same room. "Put back the starting room" is at the bottom of the add sheet.
- **Holidays:** Rosh Hashanah, Yom Kippur, Sukkot, Hanukkah, Tu BiShvat, Purim, Passover and Shavuot each unlock their own decor from the evening they start, worked out from the Hebrew calendar every year. She gets a short hello that day with a nudge to decorate at home too, and a red dot on the chair button. Locked items show when they unlock. The menorah lights one more candle each night of Hanukkah. Christmas decor unlocks in December. In writer mode you can tap a locked item to give it to her early.
- **Certificates:** Menu > **Certificates**, take or pick a photo of a certificate or diploma and type a caption, like "Math excellence". Add as many as she has. Then decorate, + Add, Certificates, pick a frame (8 styles, wide and tall) and then which certificate goes in it. Its caption shows on a little brass plate under the frame. To swap the certificate later, select the frame while decorating and press **Photo**. Tapping the framed certificate on the wall opens the photo big, and tapping an empty frame asks which certificate to put in. The photo is shrunk and kept in your Firebase database with this plant (only phones with the plant code can see it). It's never put on GitHub, so don't upload certificate photos there.
- **Pet mood:** thirsty below the plant's range, soggy above it, happy in between, waves when the motion sensor sees someone, blushes when a note is opened. Tap the pet to say hi.
- **Water drop button (or tap the meter):** moisture now, 7-day chart, **Water now**, Stop, last result, "I watered it by hand", and care jobs (food, turning, repotting) with Done buttons.
- **Envelope:** a love note. One new note waits at a time (red dot on the envelope, envelope bubble over the pet). Notes with a date (e.g. Dec 25) wait for that day.
- **Hat button: wardrobe.** A hat (straw hat, beanie, crown, bow, mushroom cap, wizard hat, daisy crown, Santa hat), something for the neck (striped scarf, blue scarf, sailor collar) and glasses (round glasses, sunglasses). December puts the Santa hat and striped scarf on by itself unless she picks something else.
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
- Extras: `art/extras/hat.png`, `scarf.png`, `bubble_*.png`. UI: `art/ui/meter.png`, `btn_*.png`, `badge.png`.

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

- Tested on a computer: the app's logic (scenes, moods, care dates, note picking, outfits), the database client against a stand-in Firebase, the whole app flow in a stand-in browser (pairing link, note opens and is marked read, Water now with live progress and the result, plant change, wardrobe, writer adds a note, decorating: move, add, resize items and the pet, flip, remove, locked holiday items, adding certificate photos, hanging one, swapping it for another, refilling an emptied frame and tapping it open, writer gives an item early), the holiday dates for 2026 to 2028 against published calendars, Hanukkah candle counts, the sheet cutter on made-up magenta sheets, the pet art lined up by the pot in every frame (checked by eye), every outfit on the pet (including finding the paper inside certificate frames), the watering logic in `pump_logic.h` (target stop, max-time stop, limits, Stop, rest time, stale requests, timer roll-over), and the sketch compiles cleanly against the real ArduinoJson with stand-in Arduino headers.
- **Not** tested: a real phone, a real Firebase project, real ESP32 hardware or the pump. Expect a little tuning: `DRY_RAW` / `WET_RAW`, sip and soak times for your pump and pot, and the PIR's sensitivity knob.
