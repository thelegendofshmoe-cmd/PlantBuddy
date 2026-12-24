// ===== Plant Buddy: your settings (the only file you need to edit) =====
#pragma once

// From Firebase console > Project settings > General > Your apps > Web app (same values as firebase-config.js)
#define FIREBASE_API_KEY  "AIzaSyDAsaZFCd8Ra5eLEmr90rN0o7J87KUjoCg"
#define FIREBASE_DB_URL   "https://plant-buddy-2142b-default-rtdb.firebaseio.com"   // no slash at the end

// ---- Home Wi-Fi ----
// Type her Wi-Fi name and password between the quotes before you flash.
// Never copy this file to GitHub with them filled in: the repo is public.
// Left empty, the board opens the "PlantBuddy-Setup" page instead.
// Backup: hold the BOOT button on the board 5 s to open the setup page anyway.
#define WIFI_NAME         ""
#define WIFI_PASSWORD     ""

// Your GitHub Pages address for the app (used to print the pairing link)
#define APP_URL           "https://thelegendofshmoe-cmd.github.io/PlantBuddy/"

// ---- Pins (XIAO ESP32C3 labels). Always use the D-names. ----
#define MOISTURE_PIN  D1      // port 1 (the pet's plant, and the one the pump waters)
#define PORT1_PWR     D4      // port 1 sensor's VCC (2 ports, no ADS1115): the board switches it
#define PORT2_PWR     D5      // port 2 sensor's VCC (2 ports, no ADS1115). Both sensors' AOUT go to D1.
#define LIGHT_PIN     D2      // photocell
#define PUMP_PIN      D3      // to the MOSFET gate (or transistor base through 1k)
#define PIR_PIN       D10     // only used if HAS_PIR is 1
#define WIFI_BTN_PIN  D7      // the Wi-Fi button on the case (to GND). Hold 5 s for the Wi-Fi setup page.
#define BOOT_BTN      9       // the BOOT button on the board does the same
// With 2 ports and no ADS1115, both sensors share D1: the board powers one sensor at a time from D4 or D5
// and reads it. D0, D8 and D9 are the chip's start-up pins, so nothing is connected to them.
// The ADS1115 (optional, for 3-5 ports) uses I2C on D4/D5 instead, and its sensors run from 3V3.

// ---- What is fitted ----
#define PORTS_FITTED      2   // moisture sockets on the case: 1 or 2 with no extra parts, up to 5 with an ADS1115
#define HAS_ADS1115       0   // 0: 1 or 2 ports on D1 (2 ports take turns, powered from D4 / D5), nothing to buy.
                              // 1: port 1 on D1, ports 2-5 on an ADS1115, all sensors on 3V3
#define HAS_LIGHT_SENSOR  1   // photocell from 3V3 to D2, with a resistor from D2 to GND (1k is best for sun)
#define HAS_PUMP          0   // 1 once the pump is wired (it waters the plant on port 1)
#define HAS_PIR           0   // 1 if a motion sensor is on D10
#define HAS_WIFI_BTN      0   // 1 if the case has the Wi-Fi button wired to D7
#define PUMP_ACTIVE_HIGH  1   // 1 for a MOSFET or NPN transistor. Many relay boards switch on LOW: set 0 for those.
#define ADS1115_ADDR   0x48   // ADDR pin to GND (the usual)

// ---- Moisture calibration, one pair per port, in millivolts ----
// The Serial Monitor prints every port's mV each minute. Write down the number with the sensor
// in dry air (DRY) and standing in a glass of water up to the line (WET).
// Each sensor is a little different, so calibrate the sensor that lives on each port.
//                         port 1  port 2  port 3  port 4  port 5
static const int DRY_MV[5] = { 2450,   2450,   2450,   2450,   2450 };
static const int WET_MV[5] = { 1100,   1100,   1100,   1100,   1100 };

// ---- Sun timer ----
// Light % (0-100) from the photocell. The Serial Monitor shows "light ..%" every minute:
// note it in shade, in bright daylight and in direct sun, and set these between them.
#define SUN_PCT        80     // at or above = direct sun
#define DAYLIGHT_PCT   35     // at or above = daylight (counts toward "hours of light")
#define LIGHT_EVERY_MS 10000UL   // how often the photocell is checked

// How often things happen
#define LIVE_EVERY_MS     60000UL   // send moisture, light and Wi-Fi strength
#define POLL_EVERY_MS      3000UL   // check for "Water now"
#define SETTINGS_EVERY_MS 300000UL  // re-read plant settings and care dates
#define SUN_SAVE_EVERY_MS 600000UL  // save today's sun minutes (so a restart keeps them)
