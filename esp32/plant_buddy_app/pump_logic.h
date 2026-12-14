// Plant Buddy watering logic: short sips with soak pauses, stopping at the target moisture
// or the max total pump time, whichever comes first. Plain C++ so it can be tested on a computer
// (tools/pump_logic_test.cpp). The sketch turns the pump pin on only while pumpOn() is true.
#pragma once
#include <stdint.h>

enum WResult : uint8_t { W_NONE, W_TARGET, W_MAX_TIME, W_ALREADY_WET, W_COOLDOWN, W_SENSOR_ERROR,
                         W_STALE, W_NO_TIME, W_STOPPED, W_TIMEOUT, W_NO_PUMP };
inline const char *wresultName(WResult r) {
  static const char *n[] = {"none", "target", "max_time", "already_wet", "cooldown", "sensor_error",
                            "stale", "no_time", "stopped", "timeout", "no_pump"};
  return n[r];
}

// Hard limits. Nothing from the app or the database can go past these.
struct PumpLimits {
  uint32_t maxTotalMs = 30000;      // most pumping in one watering
  uint32_t minBurstMs = 500, maxBurstMs = 5000;
  uint32_t minSoakMs = 10000, maxSoakMs = 60000;
  uint32_t minCooldownMs = 10UL * 60000;  // rest between waterings
  uint32_t staleMs = 120000;        // ignore requests older than 2 minutes
  uint32_t sessionMaxMs = 6UL * 60000;    // whole watering, sips and soaks together
};

struct WaterReq {
  int64_t n = 0;          // request id (the app's clock in ms)
  int target = 60;        // stop at this moisture %
  int maxSecs = 12;       // max total pumping
  int burstSecs = 3;      // one sip
  int soakSecs = 20;      // wait between sips
  int64_t atMs = 0;       // server time the request was made
};

template <typename T> static inline T pbClamp(T v, T lo, T hi) { return v < lo ? lo : (v > hi ? hi : v); }

class Waterer {
 public:
  enum State : uint8_t { IDLE, PUMPING, SOAKING };
  PumpLimits lim;
  State state = IDLE;
  uint32_t pumpedMs = 0, maxMs = 0, burstMs = 0, soakMs = 0, curBurst = 0;
  uint32_t phaseStart = 0, sessionStart = 0, lastEnd = 0;
  bool hasWatered = false;
  int target = 60, m0 = 0, bursts = 0;
  WResult result = W_NONE;

  bool pumpOn() const { return state == PUMPING; }
  bool busy() const { return state != IDLE; }

  // Try to start. Returns W_NONE if watering started, otherwise the reason it didn't.
  WResult begin(const WaterReq &r, int64_t nowEpochMs, uint32_t nowMs, int moisture, bool sensorOk,
                uint32_t cooldownMs, bool hasPump) {
    if (busy()) return W_NONE;
    if (!hasPump) return W_NO_PUMP;
    if (nowEpochMs < 1600000000000LL) return W_NO_TIME;
    if (r.atMs <= 0 || nowEpochMs - r.atMs > (int64_t)lim.staleMs || r.atMs - nowEpochMs > 300000) return W_STALE;
    if (!sensorOk) return W_SENSOR_ERROR;
    uint32_t cd = cooldownMs > lim.minCooldownMs ? cooldownMs : lim.minCooldownMs;
    if (hasWatered && nowMs - lastEnd < cd) return W_COOLDOWN;
    target = pbClamp(r.target, 10, 95);
    if (moisture >= target) return W_ALREADY_WET;
    maxMs = pbClamp<uint32_t>((uint32_t)pbClamp(r.maxSecs, 1, 1000) * 1000, 1000, lim.maxTotalMs);
    burstMs = pbClamp<uint32_t>((uint32_t)pbClamp(r.burstSecs, 1, 100) * 1000, lim.minBurstMs, lim.maxBurstMs);
    soakMs = pbClamp<uint32_t>((uint32_t)pbClamp(r.soakSecs, 1, 1000) * 1000, lim.minSoakMs, lim.maxSoakMs);
    pumpedMs = 0; bursts = 0; m0 = moisture; result = W_NONE;
    sessionStart = nowMs;
    startBurst(nowMs);
    return W_NONE;
  }

  // Call often (every loop). Returns W_NONE while still watering, or why it stopped.
  WResult tick(uint32_t nowMs, int moisture, bool sensorOk, bool stopRequested) {
    if (state == IDLE) return W_NONE;
    if (stopRequested) return finish(nowMs, W_STOPPED);
    if (!sensorOk) return finish(nowMs, W_SENSOR_ERROR);
    if (nowMs - sessionStart > lim.sessionMaxMs) return finish(nowMs, W_TIMEOUT);
    if (state == PUMPING) {
      if (nowMs - phaseStart >= curBurst) {
        pumpedMs += nowMs - phaseStart;
        state = SOAKING; phaseStart = nowMs;
      }
    } else if (state == SOAKING) {
      if (nowMs - phaseStart >= soakMs) {
        if (moisture >= target) return finish(nowMs, W_TARGET);
        if (pumpedMs + 100 >= maxMs) return finish(nowMs, W_MAX_TIME);
        startBurst(nowMs);
      }
    }
    return W_NONE;
  }

  // Safety net for the sketch: if the pump has been on longer than one sip should take, stop now.
  WResult failsafe(uint32_t nowMs) {
    if (state == PUMPING && nowMs - phaseStart > lim.maxBurstMs + 1000) return finish(nowMs, W_TIMEOUT);
    return W_NONE;
  }

 private:
  void startBurst(uint32_t nowMs) {
    uint32_t left = maxMs > pumpedMs ? maxMs - pumpedMs : 0;
    curBurst = left < burstMs ? left : burstMs;
    state = PUMPING; phaseStart = nowMs; bursts++;
  }
  WResult finish(uint32_t nowMs, WResult r) {
    if (state == PUMPING) pumpedMs += nowMs - phaseStart;
    state = IDLE; result = r; lastEnd = nowMs;
    if (pumpedMs > 0) hasWatered = true;
    return r;
  }
};
