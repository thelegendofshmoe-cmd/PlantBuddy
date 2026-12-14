// ===== Plant Buddy: your settings (the only file you need to edit) =====
#pragma once

// From Firebase console > Project settings > General > Your apps > Web app (same values as firebase-config.js)
#define FIREBASE_API_KEY  "AIzaSyDAsaZFCd8Ra5eLEmr90rN0o7J87KUjoCg"
#define FIREBASE_DB_URL   "https://plant-buddy-2142b-default-rtdb.firebaseio.com"   // no slash at the end

// Your GitHub Pages address for the app (used to print the pairing link)
#define APP_URL           "https://thelegendofshmoe-cmd.github.io/PlantBuddy/"

// Pins (XIAO ESP32C3 labels). Always use the D-names.
#define MOISTURE_PIN  D1
#define LIGHT_PIN     D2
#define PIR_PIN       D10
#define PUMP_PIN      D3      // to the MOSFET gate (or transistor base through 1k)
#define BOOT_BTN      9       // the BOOT button: hold 5 s while running to set up Wi-Fi again

#define HAS_PUMP          1   // 0 until the pump is wired
#define HAS_LIGHT_SENSOR  0   // 1 once the photoresistor is on D2
#define PUMP_ACTIVE_HIGH  1   // 1 for a MOSFET or NPN transistor. Many relay boards switch on LOW: set 0 for those.

// Moisture calibration: raw reading in dry air and in a glass of water (Serial Monitor shows "raw").
#define DRY_RAW  3000
#define WET_RAW  1300

// How often things happen
#define LIVE_EVERY_MS     60000UL   // send moisture, light and Wi-Fi strength
#define POLL_EVERY_MS      3000UL   // check for "Water now"
#define SETTINGS_EVERY_MS 300000UL  // re-read plant settings and care dates
