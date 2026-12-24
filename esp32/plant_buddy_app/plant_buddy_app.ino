/*
  Plant Buddy board sketch (Seeed XIAO ESP32C3)
  - Wi-Fi setup page: on first start (or BOOT held 5 s) join the "PlantBuddy-Setup" Wi-Fi from a phone and pick the home Wi-Fi.
  - Sends soil moisture from plug-in sensors, light and (optional) motion to Firebase,
    so the phone app works from anywhere. With no extra parts, 2 sensors share D1 and take turns
    (each powered from its own pin, D4 / D5). With HAS_ADS1115 1, ports 2-5 are on an ADS1115 (I2C, D4/D5).
  - Counts how long the plant gets direct sun and daylight each day (photocell on D2).
  - Waters port 1's plant on request from the app (if a pump is fitted): short sips with soak pauses,
    stops at the target moisture or the max time.
  - Free phone alerts through ntfy.sh (topic is set in the app under Phone alerts).

  Libraries (Arduino Library Manager): "WiFiManager" by tzapu, "ArduinoJson" by Benoit Blanchon (v7),
  and only with an ADS1115: "Adafruit ADS1X15" by Adafruit (say yes to Adafruit BusIO with it).
  Board: XIAO_ESP32C3 (esp32 core 3.x). Tools > USB CDC On Boot: Enabled.
  Edit config.h first.
*/
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WiFiManager.h>
#define ARDUINOJSON_USE_LONG_LONG 1
#include <ArduinoJson.h>
#include <Preferences.h>
#include <time.h>
#include "config.h"
#ifndef HAS_ADS1115
#define HAS_ADS1115 (PORTS_FITTED > 2)   // config.h from before the 2-port option
#endif
#define USE_ADS (HAS_ADS1115 && PORTS_FITTED > 1)
#define SHARED_D1 (!HAS_ADS1115 && PORTS_FITTED == 2)   // 2 sensors on D1, powered one at a time
#if SHARED_D1 && !defined(PORT1_PWR)
#define PORT1_PWR D4
#endif
#if SHARED_D1 && !defined(PORT2_PWR)
#define PORT2_PWR D5
#endif
#if USE_ADS
#include <Wire.h>
#include <Adafruit_ADS1X15.h>   // only needed with an ADS1115
#endif
#include "pump_logic.h"
#include "sensor_logic.h"

#define FW_VERSION "1.1.0"
#if PORTS_FITTED < 1 || PORTS_FITTED > 5
#error "PORTS_FITTED must be 1 to 5"
#endif
#if !HAS_ADS1115 && PORTS_FITTED > 2
#error "More than 2 ports needs an ADS1115: set HAS_ADS1115 1, or PORTS_FITTED 2"
#endif

Preferences prefs;
Waterer waterer;
String deviceId, idToken, refreshToken, base;
uint32_t tokenExpires = 0;
int64_t lastReqN = 0;
uint32_t lastLive = 0, lastPoll = 0, lastSettings = 0, lastMotionSent = 0, lastHistory = 0, bootBtnSince = 0;
uint32_t lastLight = 0, lastSunSave = 0;
uint32_t pumpPinOnSince = 0;
bool pumpPin = false;
WaterReq activeReq;

// plant settings from the app (settings/prof), with safe defaults
struct Prof { int min = 30, max = 75, target = 60, maxSecs = 12, burstSecs = 3, soakSecs = 20, cooldownMin = 30,
              feedDays = 30, winterFeed = 0, rotateDays = 14, tzOffset = 0; } prof;
String petName = "Sprout", ntfyTopic;
struct PortSet { String name; int min = 0; } portSet[5];   // names and "thirsty below" for ports 2-5, from the app
bool alertDry = true, alertWet = true, alertWater = true, alertCare = true;
int64_t careFed = 0, careRotated = 0, careStart = 0;

// readings. Port 1 is also kept in rawMoist / moist, which the watering and the pet use.
MoistPort ports[5];
#if USE_ADS
Adafruit_ADS1115 ads;
#endif
bool adsOk = false;
SunTimer sun;
bool sunResumed = false, settingsLoaded = false;
int rawMoist = 0, moist = 0, lightPct = -1;
int minuteRing[30]; uint8_t ringN = 0, ringI = 0;
int dryCount = 0, wetCount = 0;
uint32_t lastDryAlert = 0, lastWetAlert = 0, lastManualWater = 0;
bool dryAlerted = false, wetAlerted = false, everDryAlert = false, everWetAlert = false;
int lastCareAlertDay = -1;

// ---------- pump (always off unless the watering logic says so) ----------
void setPump(bool on) {
#if !HAS_PUMP
  on = false;
#endif
  if (on && !pumpPin) pumpPinOnSince = millis();
  pumpPin = on;
  digitalWrite(PUMP_PIN, (on == (bool)PUMP_ACTIVE_HIGH) ? HIGH : LOW);
}

// ---------- sensors ----------
bool sensorOk() { return ports[0].on; }   // the 1M pull-down makes an empty socket read about 0 mV

// Port 1 only: fast, used every loop while watering.
void readMain() {
  long sum = 0;
  for (int i = 0; i < 16; i++) { sum += analogReadMilliVolts(MOISTURE_PIN); delayMicroseconds(300); }
  int mv = sum / 16;
  ports[0].update(mv, DRY_MV[0], WET_MV[0]);
  rawMoist = mv; moist = ports[0].pct;
}

#if SHARED_D1
// Two sensors share D1. Each sensor's output holds its level on a small capacitor, so after switching
// power from one sensor to the other the reading needs a moment to settle: read every 50 ms until two
// readings in a row agree within 15 mV (at least 400 ms, at most 4 s).
int settleD1() {
  uint32_t t0 = millis(); int last = -1000, mv = 0;
  delay(400);
  while (true) {
    long sum = 0;
    for (int k = 0; k < 8; k++) { sum += analogReadMilliVolts(MOISTURE_PIN); delayMicroseconds(300); }
    mv = sum / 8;
    if (abs(mv - last) <= 15 || millis() - t0 > 4000) break;
    last = mv; delay(50);
  }
  long sum = 0;
  for (int k = 0; k < 16; k++) { sum += analogReadMilliVolts(MOISTURE_PIN); delayMicroseconds(300); }
  return sum / 16;
}
void powerPort(int i) {   // 0 = port 1 on (the normal state), 1 = port 2 on
  digitalWrite(PORT1_PWR, i == 0 ? HIGH : LOW);
  digitalWrite(PORT2_PWR, i == 1 ? HIGH : LOW);
}
#endif

// mV on port 2-5 (i = 1-4): the ADS1115 channel, or port 2's turn on D1 without one.
int readPortMv(int i) {
#if USE_ADS
  long sum = 0;
  for (int k = 0; k < 4; k++) sum += ads.readADC_SingleEnded(i - 1);
  return (int)(ads.computeVolts((int16_t)(sum / 4)) * 1000.0f);
#elif SHARED_D1
  powerPort(1);
  int mv = settleD1();
  powerPort(0);
  settleD1();   // let port 1 come back before anything reads it
  return mv;
#else
  (void)i; return 0;
#endif
}

void readLight() {
#if HAS_LIGHT_SENSOR
  long sum = 0;
  for (int i = 0; i < 8; i++) sum += analogRead(LIGHT_PIN);
  lightPct = constrain((int)(sum / 8 * 100L / 4095), 0, 100);
#endif
}

// Every port, about once a minute.
void readSensors() {
  readMain();
  for (int i = 1; i < PORTS_FITTED; i++) {
    if (!adsOk) { ports[i].on = false; continue; }
#if SHARED_D1
    if (waterer.busy()) continue;   // port 1 stays powered while watering
#endif
    if (ports[i].update(readPortMv(i), DRY_MV[i], WET_MV[i]))
      Serial.printf("[port %d] sensor %s\n", i + 1, ports[i].on ? "plugged in" : "unplugged");
  }
  readLight();
}

int64_t epochMs() {
  struct timeval tv; gettimeofday(&tv, nullptr);
  return tv.tv_sec < 1600000000 ? 0 : (int64_t)tv.tv_sec * 1000 + tv.tv_usec / 1000;
}

// ---------- Firebase over HTTPS (REST) ----------
// setInsecure() skips checking Google's certificate. Simple and it works; the data is still encrypted.
WiFiClientSecure dbTls;
HTTPClient dbHttp;

bool authPost(const String &url, const String &body, const char *type, JsonDocument &out) {
  WiFiClientSecure tls; tls.setInsecure();
  HTTPClient http; http.setTimeout(10000);
  if (!http.begin(tls, url)) return false;
  http.addHeader("Content-Type", type);
  int code = http.POST(body);
  bool ok = code == 200 && !deserializeJson(out, http.getString());
  if (!ok) Serial.printf("[auth] HTTP %d\n", code);
  http.end();
  return ok;
}

bool ensureToken() {
  if (idToken.length() && (int32_t)(tokenExpires - millis()) > 0) return true;
  JsonDocument j;
  if (refreshToken.length() &&
      authPost("https://securetoken.googleapis.com/v1/token?key=" FIREBASE_API_KEY,
               "grant_type=refresh_token&refresh_token=" + refreshToken, "application/x-www-form-urlencoded", j)) {
    idToken = j["id_token"].as<String>(); refreshToken = j["refresh_token"].as<String>();
  } else if (authPost("https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" FIREBASE_API_KEY,
                      "{\"returnSecureToken\":true}", "application/json", j)) {
    idToken = j["idToken"].as<String>(); refreshToken = j["refreshToken"].as<String>();
  } else return false;
  prefs.putString("refresh", refreshToken);
  tokenExpires = millis() + 50UL * 60000;   // tokens last an hour, renew after 50 minutes
  Serial.println("[auth] signed in");
  return true;
}

// method GET / PUT / PATCH. path is under /devices/<id>. Returns the HTTP code.
int fb(const char *method, const String &path, const String &body = "", String *resp = nullptr) {
  if (WiFi.status() != WL_CONNECTED || !ensureToken()) return -1;
  String url = base + path + ".json?auth=" + idToken;
  for (int attempt = 0; attempt < 2; attempt++) {
    dbHttp.begin(dbTls, url);
    dbHttp.addHeader("Content-Type", "application/json");
    int code = strcmp(method, "GET") == 0 ? dbHttp.GET() : dbHttp.sendRequest(method, body);
    if (resp) *resp = dbHttp.getString(); else dbHttp.getString();
    dbHttp.end();
    if (code == 401 && attempt == 0) { idToken = ""; if (!ensureToken()) return code; url = base + path + ".json?auth=" + idToken; continue; }
    if (code != 200) Serial.printf("[db] %s %s -> %d\n", method, path.c_str(), code);
    return code;
  }
  return -1;
}

// ---------- ntfy alerts (free, no account) ----------
void notify(const String &title, const String &msg, const char *tags) {
  if (!ntfyTopic.length()) return;
  WiFiClientSecure tls; tls.setInsecure();
  HTTPClient http; http.setTimeout(8000);
  if (!http.begin(tls, "https://ntfy.sh/" + ntfyTopic)) return;
  http.addHeader("Title", title);
  http.addHeader("Tags", tags);
  int code = http.POST(msg);
  Serial.printf("[ntfy] %s -> %d\n", title.c_str(), code);
  http.end();
}

// ---------- settings from the app ----------
void loadSettings() {
  String s;
  if (fb("GET", "/settings", "", &s) != 200) return;
  JsonDocument d;
  if (deserializeJson(d, s) || d.isNull()) return;
  JsonObject p = d["prof"];
  if (!p.isNull()) {
    prof.min = p["min"] | prof.min; prof.max = p["max"] | prof.max; prof.target = p["target"] | prof.target;
    prof.maxSecs = p["maxSecs"] | prof.maxSecs; prof.burstSecs = p["burstSecs"] | prof.burstSecs;
    prof.soakSecs = p["soakSecs"] | prof.soakSecs; prof.cooldownMin = p["cooldownMin"] | prof.cooldownMin;
    prof.feedDays = p["feedDays"] | prof.feedDays; prof.winterFeed = p["winterFeed"] | prof.winterFeed;
    prof.rotateDays = p["rotateDays"] | prof.rotateDays;
  }
  prof.tzOffset = d["tzOffset"] | prof.tzOffset;
  petName = d["petName"] | "Sprout";
  ntfyTopic = d["ntfyTopic"] | "";
  JsonObject ps = d["ports"];
  for (int i = 1; i < 5; i++) {
    JsonObject q = ps["p" + String(i + 1)];
    portSet[i].name = (const char *)(q["name"] | "");
    portSet[i].min = q["min"] | 0;
  }
  settingsLoaded = true;
  JsonObject a = d["alerts"];
  if (!a.isNull()) { alertDry = a["dry"] | true; alertWet = a["wet"] | true; alertWater = a["water"] | true; alertCare = a["care"] | true; }
  if (fb("GET", "/care", "", &s) == 200 && !deserializeJson(d, s) && !d.isNull()) {
    careFed = d["fed"] | (int64_t)0; careRotated = d["rotated"] | (int64_t)0; careStart = d["start"] | (int64_t)0;
  }
}

// ---------- regular updates ----------
void sendLive() {
  JsonDocument d;
  d["m"] = moist; d["raw"] = rawMoist; d["ts"][".sv"] = "timestamp";
  d["rssi"] = WiFi.RSSI(); d["fw"] = FW_VERSION; d["hasLight"] = (bool)HAS_LIGHT_SENSOR;
  if (lightPct >= 0) d["light"] = lightPct;
  d["pump"] = !HAS_PUMP ? "none" : waterer.busy() ? "running" : "ready";
  d["sensorOk"] = sensorOk();
  d["nPorts"] = PORTS_FITTED; d["adc"] = PORTS_FITTED == 1 || adsOk;
  JsonObject po = d["ports"].to<JsonObject>();
  for (int i = 0; i < PORTS_FITTED; i++) {
    JsonObject q = po["p" + String(i + 1)].to<JsonObject>();
    q["on"] = ports[i].on; q["mv"] = ports[i].mv;
    if (ports[i].on) q["m"] = ports[i].pct;
  }
#if HAS_LIGHT_SENSOR
  if (sun.started) {
    char ds[11]; dayString(sun.day, ds);
    d["sunDay"] = ds; d["sunMin"] = sun.sunMin(); d["litMin"] = sun.litMin();
  }
#endif
  String b; serializeJson(d, b);
  fb("PATCH", "/live", b);
}

// One line per minute in the Serial Monitor, for calibrating: the mV numbers go in DRY_MV / WET_MV.
void printReadings() {
  for (int i = 0; i < PORTS_FITTED; i++) {
    if (i && !adsOk) { Serial.printf("port %d: no ADS1115 | ", i + 1); continue; }
    if (ports[i].on) Serial.printf("port %d: %d%% (%d mV) | ", i + 1, ports[i].pct, ports[i].mv);
    else Serial.printf("port %d: empty (%d mV) | ", i + 1, ports[i].mv);
  }
#if HAS_LIGHT_SENSOR
  Serial.printf("light %d%% | sun today %d min, daylight %d min\n", lightPct, sun.sunMin(), sun.litMin());
#else
  Serial.println();
#endif
}

// ---------- sun timer ----------
// Today's minutes go to /sun/s0../s13 (one slot per day, reused every 2 weeks), so the app can show a week.
void saveSun() {
  if (!sun.started) return;
  char ds[11]; dayString(sun.day, ds);
  JsonDocument d; d["d"] = ds; d["sun"] = sun.sunMin(); d["lit"] = sun.litMin();
  String b; serializeJson(d, b);
  fb("PUT", "/sun/s" + String(sun.day % 14), b);
}

void tickSun(uint32_t now) {
#if HAS_LIGHT_SENSOR
  int64_t t = epochMs();
  if (!t || !settingsLoaded) return;   // needs the time and her time zone first
  long today = SunTimer::dayOf(t, prof.tzOffset);
  if (!sunResumed) {   // after a restart, carry on from what was saved today
    sunResumed = true;
    String s; JsonDocument d;
    char ds[11]; dayString(today, ds);
    if (fb("GET", "/sun/s" + String(today % 14), "", &s) == 200 && !deserializeJson(d, s) && !d.isNull() && String((const char *)(d["d"] | "")) == ds)
      sun.begin(today, now, (uint32_t)(d["sun"] | 0) * 60, (uint32_t)(d["lit"] | 0) * 60);
    else sun.begin(today, now);
    return;
  }
  if (sun.willRoll(today)) { saveSun(); lastSunSave = now; }   // finish yesterday before starting today
  readLight();
  sun.sample(today, now, lightPct, SUN_PCT, DAYLIGHT_PCT);
#endif
}

void saveHistory() {   // one reading every 30 minutes, kept for 7 days in 336 slots that get reused
  int64_t now = epochMs(); if (!now) return;
  int slot = (int)((now / 1800000) % 336);
  JsonDocument d; d["m"] = moist; d["t"][".sv"] = "timestamp";
  for (int i = 1; i < PORTS_FITTED; i++) if (ports[i].on) d["m" + String(i + 1)] = ports[i].pct;
  String b; serializeJson(d, b);
  fb("PUT", "/history/s" + String(slot), b);
}

int localDay(int *hour) {
  int64_t now = epochMs(); if (!now) return -1;
  time_t t = (time_t)(now / 1000) + prof.tzOffset * 60;
  struct tm tmv; gmtime_r(&t, &tmv);
  if (hour) *hour = tmv.tm_hour;
  return tmv.tm_yday + tmv.tm_year * 400;
}

void checkPortAlerts() {
  for (int i = 1; i < PORTS_FITTED; i++) {
    if (!ports[i].wantsDryAlert(portSet[i].min, millis()) || !alertDry) continue;
    String nm = portSet[i].name.length() ? portSet[i].name : "The plant on port " + String(i + 1);
    notify(nm + " is thirsty", "Soil is at " + String(ports[i].pct) + "%. Time for a drink.", "droplet");
  }
}

void checkAlerts() {
  checkPortAlerts();
  if (!sensorOk()) return;
  // thirsty: 3 readings in a row below the plant's range, at most every 12 hours
  dryCount = moist < prof.min ? dryCount + 1 : 0;
  if (moist > prof.min + 5) dryAlerted = false;
  if (alertDry && dryCount >= 3 && !dryAlerted && (!everDryAlert || millis() - lastDryAlert > 12UL * 3600000)) {
    notify(petName + " is thirsty", "Soil is at " + String(moist) + "%. Open Plant Buddy and tap Water now.", "droplet");
    dryAlerted = everDryAlert = true; lastDryAlert = millis();
  }
  wetCount = moist > prof.max ? wetCount + 1 : 0;
  if (moist < prof.max - 5) wetAlerted = false;
  if (alertWet && wetCount >= 10 && !wetAlerted && (!everWetAlert || millis() - lastWetAlert > 24UL * 3600000)) {
    notify(petName + " is too wet", "Soil is at " + String(moist) + "%. Skip watering for a while and check the drainage.", "sweat_drops");
    wetAlerted = everWetAlert = true; lastWetAlert = millis();
  }
  // care reminders once a day after 9:00 her time
  int hour = 0, day = localDay(&hour);
  if (alertCare && day >= 0 && hour >= 9 && day != lastCareAlertDay && careStart > 0) {
    lastCareAlertDay = day;
    int64_t now = epochMs();
    time_t t = (time_t)(now / 1000) + prof.tzOffset * 60; struct tm tmv; gmtime_r(&t, &tmv);
    bool winter = tmv.tm_mon == 10 || tmv.tm_mon == 11 || tmv.tm_mon <= 1;
    int feedEvery = winter ? prof.feedDays * prof.winterFeed : prof.feedDays;
    const int64_t DAYMS = 86400000LL;
    String jobs;
    if (feedEvery > 0 && now - (careFed ? careFed : careStart) >= feedEvery * DAYMS) jobs += "plant food";
    if (prof.rotateDays > 0 && now - (careRotated ? careRotated : careStart) >= prof.rotateDays * DAYMS) jobs += jobs.length() ? " and a quarter turn" : "a quarter turn toward the light";
    if (jobs.length()) notify(petName + " has a care job", "Time for " + jobs + ". Tap Done in the app's care page after.", "seedling");
  }
}

// Notices a hand watering (moisture jumps 15% within 30 minutes) so the app shows the rain scene.
void checkManualWatering() {
  if (!sensorOk()) { ringN = 0; ringI = 0; return; }   // starts fresh when the sensor is plugged back in
  minuteRing[ringI] = moist; ringI = (ringI + 1) % 30; if (ringN < 30) ringN++;
  int lo = 100; for (int i = 0; i < ringN; i++) lo = min(lo, minuteRing[i]);
  bool recentPump = waterer.hasWatered && millis() - waterer.lastEnd < 30UL * 60000;
  if (moist - lo >= 15 && !recentPump && (lastManualWater == 0 || millis() - lastManualWater > 3600000UL)) {
    lastManualWater = millis();
    fb("PUT", "/care/watered", "{\".sv\":\"timestamp\"}");
    for (int i = 0; i < 30; i++) minuteRing[i] = moist;
  }
}

// ---------- watering requests ----------
void reportRun() {
  JsonDocument d;
  d["n"] = activeReq.n; d["state"] = waterer.state == Waterer::PUMPING ? "pumping" : "soaking";
  d["pumpMs"] = waterer.pumpedMs; d["m"] = moist;
  String b; serializeJson(d, b);
  fb("PUT", "/water/run", b);
}

void finishWatering(WResult r, int64_t n, int m0, bool started) {
  setPump(false);
  uint32_t pumped = started ? waterer.pumpedMs : 0;
  JsonDocument d;
  d["n"] = n; d["result"] = wresultName(r); d["pumpMs"] = pumped;
  d["m0"] = m0; d["m1"] = moist; d["at"][".sv"] = "timestamp";
  String b; serializeJson(d, b);
  if (started) fb("PUT", "/water/run", "null");
  fb("PUT", "/water/ack", b);
  if (pumped > 0) {
    fb("PUT", "/care/watered", "{\".sv\":\"timestamp\"}");
    if (alertWater) notify(petName + " got a drink", "Soil went from " + String(m0) + "% to " + String(moist) + "% (" + wresultName(r) + ").", "potted_plant");
  }
  sendLive();
  Serial.printf("[water] %s, pumped %u ms, %d%% -> %d%%\n", wresultName(r), (unsigned)pumped, m0, moist);
}

void pollWater() {
  String s;
  if (fb("GET", "/water", "", &s) != 200) return;
  JsonDocument d;
  if (deserializeJson(d, s) || d.isNull()) return;
  int64_t stopN = d["stop"] | (int64_t)0;
  if (waterer.busy()) {   // only reached while soaking: check for Stop
    if (stopN == activeReq.n) { WResult r = waterer.tick(millis(), moist, sensorOk(), true); finishWatering(r, activeReq.n, waterer.m0, true); }
    return;
  }
  JsonObject q = d["req"];
  if (q.isNull()) return;
  int64_t n = q["n"] | (int64_t)0;
  if (n == 0 || n == lastReqN) return;
  lastReqN = n; prefs.putLong64("lastN", n);   // never act on the same request twice, even after a restart
  WaterReq r;
  r.n = n; r.target = q["target"] | prof.target; r.maxSecs = q["maxSecs"] | prof.maxSecs;
  r.burstSecs = q["burstSecs"] | prof.burstSecs; r.soakSecs = q["soakSecs"] | prof.soakSecs; r.atMs = q["at"] | (int64_t)0;
  readMain();
  WResult why = waterer.begin(r, epochMs(), millis(), moist, sensorOk(), (uint32_t)prof.cooldownMin * 60000UL, HAS_PUMP);
  if (why != W_NONE) { finishWatering(why, n, moist, false); return; }
  activeReq = r;
  setPump(waterer.pumpOn());
  Serial.printf("[water] start: target %d%%, max %d s\n", waterer.target, (int)(waterer.maxMs / 1000));
}

// ---------- Wi-Fi setup page ----------
String portalHtml;
WiFiManagerParameter *portalInfo = nullptr;
void startWiFi(bool forcePortal) {
  if (!forcePortal && strlen(WIFI_NAME) > 0) {   // Wi-Fi typed into config.h
    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
    Serial.printf("[wifi] joining %s", WIFI_NAME);
    for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(500); Serial.print("."); }
    Serial.println();
    if (WiFi.status() == WL_CONNECTED) { Serial.println("[wifi] connected"); return; }
    Serial.println("[wifi] couldn't join the Wi-Fi in config.h. Check the name and password. Trying saved Wi-Fi / setup page.");
  }
  WiFiManager wm;
  portalHtml = "<p style='margin:12px 0'>Plant code: <b>" + deviceId + "</b></p>";
  if (!portalInfo) portalInfo = new WiFiManagerParameter(portalHtml.c_str());   // shows the code on the setup page
  wm.addParameter(portalInfo);
  wm.setTitle("Plant Buddy");
  wm.setConfigPortalTimeout(300);   // gives up after 5 minutes and keeps trying the saved Wi-Fi
  wm.setConnectTimeout(20);
  bool ok = forcePortal ? wm.startConfigPortal("PlantBuddy-Setup") : wm.autoConnect("PlantBuddy-Setup");
  Serial.println(ok ? "[wifi] connected" : "[wifi] not connected yet, will keep trying");
}

String makeId() {
  const char *abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // no 0/O or 1/I/L, easy to read out
  String s; for (int i = 0; i < 20; i++) s += abc[esp_random() % 31];
  return s;
}

void setup() {
  pinMode(PUMP_PIN, OUTPUT); setPump(false);   // first thing: pump off
#if SHARED_D1
  pinMode(PORT1_PWR, OUTPUT); pinMode(PORT2_PWR, OUTPUT); powerPort(0);   // port 1 on, port 2 off
#endif
  Serial.begin(115200);
  pinMode(BOOT_BTN, INPUT_PULLUP);
#if HAS_PIR
  pinMode(PIR_PIN, INPUT_PULLDOWN);
#endif
#if HAS_WIFI_BTN
  pinMode(WIFI_BTN_PIN, INPUT_PULLUP);
#endif
  analogReadResolution(12);
  delay(500);
#if !USE_ADS
  adsOk = true;   // no ADS1115 to find
#if SHARED_D1
  delay(300);     // port 1's sensor just got power
#endif
#else
  Wire.begin();   // SDA D4, SCL D5
  adsOk = ads.begin(ADS1115_ADDR);
  if (adsOk) ads.setGain(GAIN_ONE);   // 0 to 4.096 V, plenty for a 3.3 V sensor
  if (adsOk) Serial.printf("[ports] ADS1115 found, ports 2-%d ready\n", PORTS_FITTED);
  else Serial.println("[ports] no ADS1115 found on D4/D5, so only port 1 works. Check its wiring.");
#endif

  prefs.begin("plantbuddy", false);
  deviceId = prefs.getString("id", "");
  if (deviceId.length() < 16) { deviceId = makeId(); prefs.putString("id", deviceId); }
  refreshToken = prefs.getString("refresh", "");
  lastReqN = prefs.getLong64("lastN", 0);
  base = String(FIREBASE_DB_URL) + "/devices/" + deviceId;
  Serial.printf("\nPlant Buddy %s\nPlant code: %s\nPairing link: %s#d=%s\n", FW_VERSION, deviceId.c_str(), APP_URL, deviceId.c_str());

  startWiFi(false);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  dbTls.setInsecure();
  dbHttp.setReuse(true); dbHttp.setTimeout(8000);
  readSensors(); delay(50); readSensors();   // two readings: that's how a port decides a sensor is plugged in
  for (int i = 0; i < 30; i++) minuteRing[i] = moist;
  printReadings();
  loadSettings(); lastSettings = millis();
  sendLive(); lastLive = millis();
}

void loop() {
  uint32_t now = millis();

  // ---- watering runs first, and no network calls while the pump is on ----
  if (waterer.busy()) {
    readMain();
    WResult r = waterer.tick(now, moist, sensorOk(), false);
    if (r == W_NONE) r = waterer.failsafe(now);
    setPump(waterer.pumpOn());
    if (r != W_NONE) { finishWatering(r, activeReq.n, waterer.m0, true); return; }
    if (waterer.pumpOn()) { delay(20); return; }
    static uint32_t lastRun = 0;   // soaking: report progress and listen for Stop
    if (now - lastRun > 2500) { lastRun = now; reportRun(); pollWater(); }
    delay(20);
    return;
  }
  // independent safety net: pump pin must never stay on while nothing is watering
  if (pumpPin && now - pumpPinOnSince > 6000) setPump(false);

  // ---- hold BOOT (or the Wi-Fi button on the case) 5 s: Wi-Fi setup page ----
  bool btn = digitalRead(BOOT_BTN) == LOW;
#if HAS_WIFI_BTN
  btn = btn || digitalRead(WIFI_BTN_PIN) == LOW;
#endif
  if (btn) {
    if (!bootBtnSince) bootBtnSince = now;
    else if (now - bootBtnSince > 5000) { setPump(false); Serial.println("[wifi] setup page"); startWiFi(true); bootBtnSince = 0; }
  } else bootBtnSince = 0;

#if HAS_PIR
  // ---- motion: tell the app right away so the pet waves ----
  if (digitalRead(PIR_PIN) == HIGH && (lastMotionSent == 0 || now - lastMotionSent > 15000)) {
    lastMotionSent = now;
    fb("PATCH", "/live", "{\"motion\":{\".sv\":\"timestamp\"}}");
  }
#endif

  if (now - lastLight >= LIGHT_EVERY_MS) { lastLight = now; tickSun(now); }
  if (sun.started && now - lastSunSave > SUN_SAVE_EVERY_MS) { lastSunSave = now; saveSun(); }

  if (now - lastPoll > POLL_EVERY_MS) { lastPoll = now; pollWater(); }

  if (now - lastLive > LIVE_EVERY_MS) {
    lastLive = now;
    readSensors();
    printReadings();
    sendLive();
    checkManualWatering();
    checkAlerts();
  }
  if (now - lastHistory > 1800000UL || lastHistory == 0) { if (epochMs()) { lastHistory = now; saveHistory(); } }
  if (now - lastSettings > SETTINGS_EVERY_MS) { lastSettings = now; loadSettings(); }
  delay(20);
}
