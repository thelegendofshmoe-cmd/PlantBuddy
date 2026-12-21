// Plain logic for the moisture ports and the sun timer, with no Arduino calls,
// so it can be tested on a computer (tools/sensor_logic_test.cpp).
#pragma once
#include <stdint.h>

// ---------- moisture ports ----------
// A capacitive sensor v1.2 on 3.3 V gives about 2.4 V in dry air and about 1.1 V in water.
// Each port has a 1M resistor to GND, so an empty socket reads close to 0 V.
#ifndef UNPLUGGED_MV
#define UNPLUGGED_MV 400    // below this: nothing plugged in
#endif
#ifndef SHORTED_MV
#define SHORTED_MV   3150   // above this: wired wrong (signal touching 3.3 V)
#endif

static inline int mvToPct(int mv, int dryMv, int wetMv) {
  if (dryMv == wetMv) return 0;
  long p = (long)(dryMv - mv) * 100L / (long)(dryMv - wetMv);
  return p < 0 ? 0 : p > 100 ? 100 : (int)p;
}

// One socket. A sensor counts as plugged in (or unplugged) after 2 readings in a row agree,
// so a single odd reading while she pushes a plug in doesn't flicker the app.
struct MoistPort {
  int mv = 0, pct = 0;
  bool on = false;
  uint8_t streak = 0;
  // for the thirsty alert on ports 2-5
  uint8_t dryCount = 0; bool dryAlerted = false; bool everAlert = false; uint32_t lastAlert = 0;

  // returns true if the plugged-in state just changed
  bool update(int newMv, int dryMv, int wetMv) {
    mv = newMv;
    bool looksOn = newMv > UNPLUGGED_MV && newMv < SHORTED_MV;
    bool changed = false;
    if (looksOn != on) {
      if (++streak >= 2) { on = looksOn; streak = 0; changed = true; dryCount = 0; dryAlerted = false; }
    } else streak = 0;
    pct = on ? mvToPct(newMv, dryMv, wetMv) : 0;
    return changed;
  }
  // thirsty: 3 readings in a row under min, then at most once every 12 hours.
  bool wantsDryAlert(int minPct, uint32_t nowMs) {
    if (!on || minPct <= 0) { dryCount = 0; return false; }
    dryCount = pct < minPct ? (uint8_t)(dryCount < 250 ? dryCount + 1 : dryCount) : 0;
    if (pct > minPct + 5) dryAlerted = false;
    if (dryCount >= 3 && !dryAlerted && (!everAlert || nowMs - lastAlert > 12UL * 3600000UL)) {
      dryAlerted = everAlert = true; lastAlert = nowMs;
      return true;
    }
    return false;
  }
};

// ---------- sun timer ----------
// Counts how long the light sensor reads at or above two levels today:
//   sun:   direct sunshine (SUN_PCT in config.h)
//   light: bright daylight, sun or not (DAYLIGHT_PCT)
// Days follow her local time (the app sends the phone's time zone).
struct SunTimer {
  long day = -1;               // days since 1970 in her time zone, -1 = not started
  uint32_t sunSec = 0, litSec = 0;
  uint32_t lastMs = 0;
  bool started = false;

  static long dayOf(int64_t epochMs, int tzOffsetMin) {
    int64_t s = epochMs / 1000 + (int64_t)tzOffsetMin * 60;
    return (long)(s >= 0 ? s / 86400 : (s - 86399) / 86400);
  }
  // Call every few seconds with the light %. Returns true when a new day began:
  // before calling, the caller should save the old day (see willRoll).
  bool willRoll(long today) const { return started && today != day; }
  void begin(long today, uint32_t nowMs, uint32_t sunS = 0, uint32_t litS = 0) {
    day = today; sunSec = sunS; litSec = litS; lastMs = nowMs; started = true;
  }
  void sample(long today, uint32_t nowMs, int lightPct, int sunPct, int dayPct) {
    if (!started) { begin(today, nowMs); return; }
    if (today != day) { begin(today, nowMs); return; }
    uint32_t dt = (nowMs - lastMs) / 1000; lastMs += dt * 1000;
    if (dt > 120) dt = 120;    // a long gap (watering, Wi-Fi setup) counts for 2 minutes at most
    if (lightPct >= sunPct) sunSec += dt;
    if (lightPct >= dayPct) litSec += dt;
  }
  int sunMin() const { return (int)(sunSec / 60); }
  int litMin() const { return (int)(litSec / 60); }
};

// "2026-12-18" for a day number from SunTimer::dayOf (civil-from-days, Howard Hinnant's method).
static inline void dayString(long z, char out[11]) {
  z += 719468;
  long era = (z >= 0 ? z : z - 146096) / 146097;
  unsigned doe = (unsigned)(z - era * 146097);
  unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  long y = (long)yoe + era * 400;
  unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  unsigned mp = (5 * doy + 2) / 153;
  unsigned d = doy - (153 * mp + 2) / 5 + 1;
  unsigned m = mp < 10 ? mp + 3 : mp - 9;
  if (m <= 2) y++;
  out[0] = '0' + (y / 1000) % 10; out[1] = '0' + (y / 100) % 10; out[2] = '0' + (y / 10) % 10; out[3] = '0' + y % 10;
  out[4] = '-'; out[5] = '0' + m / 10; out[6] = '0' + m % 10; out[7] = '-'; out[8] = '0' + d / 10; out[9] = '0' + d % 10; out[10] = 0;
}
