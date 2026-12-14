// Pure logic: no DOM, no network. Tested in Node by tools/test-logic.mjs.
import { plantByKey, LIGHT_MIN } from './plants.js';

export const DAY = 86400000;
export const RAIN_MS = 10 * 60000;       // rain scene after a watering
export const MOTION_MS = 20000;          // wiggle if the PIR saw someone this recently
export const OFFLINE_MS = 15 * 60000;    // no reading for this long = plant offline

export function pad(n) { return String(n).padStart(2, '0'); }
export function dayStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The plant profile = built-in plant + anything changed in Plant settings.
export function profileFor(settings = {}) {
  const base = plantByKey(settings.plant);
  const p = { ...base, ...(settings.custom || {}) };
  p.min = clamp(+p.min, 0, 95); p.max = clamp(+p.max, p.min + 5, 100);
  p.target = clamp(+(settings.target ?? p.target), p.min, 95);
  p.maxSecs = clamp(+(settings.maxSecs ?? 12), 1, 30);
  return p;
}

export function isChristmas(d) {
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1);
}

// Background scene: rain after a watering, night 22:00-7:00, evening 17:30-22:00, day otherwise.
// In December, Christmas replaces day and evening (night stays night).
export function sceneFor(d, wateredAt = 0) {
  const t = d.getTime();
  if (wateredAt && t - wateredAt >= 0 && t - wateredAt < RAIN_MS) return 'rain';
  const mins = d.getHours() * 60 + d.getMinutes();
  if (mins >= 22 * 60 || mins < 7 * 60) return 'night';
  if (isChristmas(d)) return 'christmas';
  if (mins >= 17 * 60 + 30) return 'evening';
  return 'day';
}

// Which animation the pet plays. Short reactions (blush, wiggle) win, then rain,
// then how the soil feels, and sleep at night when the soil is fine.
export function moodFor({ now, scene, live, profile, blushUntil = 0, wiggleUntil = 0 }) {
  if (now < blushUntil) return 'blush';
  const online = live && live.ts && now - live.ts < OFFLINE_MS;
  if (now < wiggleUntil || (online && live.motion && now - live.motion < MOTION_MS && scene !== 'night')) return 'wiggle';
  if (scene === 'rain') return 'rain';
  if (online && typeof live.m === 'number') {
    if (live.m < profile.min) return 'dry';
    if (live.m > profile.max) return 'overwatered';
  }
  if (scene === 'night') return 'sleep';
  return 'idle';
}

export function soilWord(m, p) {
  if (typeof m !== 'number') return 'No reading yet';
  if (m < p.min) return 'Thirsty';
  if (m > p.max) return 'Too wet';
  if (m < p.min + (p.max - p.min) * 0.25) return 'Getting dry soon';
  return 'Happy';
}

function winter(d) { const mo = d.getMonth(); return mo === 10 || mo === 11 || mo === 0 || mo === 1; }

// Care jobs that are due now. care = {fed, rotated, repotted, potted} (ms timestamps).
export function careDue(care = {}, p, now, live = null) {
  const d = new Date(now), out = [];
  const feedEvery = winter(d) ? (p.winterFeed ? p.feedDays * p.winterFeed : 0) : p.feedDays;
  const since = (t, fallback) => now - (t || fallback || now);
  const start = care.start || now;   // when the app was set up
  if (feedEvery && since(care.fed, start) >= feedEvery * DAY) out.push({ kind: 'feed', text: 'Time for some plant food' });
  if (p.rotateDays && since(care.rotated, start) >= p.rotateDays * DAY) out.push({ kind: 'light', text: 'Turn the pot a quarter turn toward the light' });
  if (p.repotMonths && since(care.repotted || care.potted, start) >= p.repotMonths * 30 * DAY) out.push({ kind: 'repot', text: 'Might be time for a bigger pot' });
  if (live && live.hasLight && typeof live.light === 'number') {
    const h = d.getHours();
    if (h >= 10 && h < 15 && live.light < (LIGHT_MIN[p.light] ?? 20)) out.push({ kind: 'light', text: 'It is a bit dark here, a brighter spot would help', sensor: true });
  }
  return out;
}

export function nextCareDates(care = {}, p, now) {
  const d = new Date(now), start = care.start || now;
  const feedEvery = winter(d) ? (p.winterFeed ? p.feedDays * p.winterFeed : 0) : p.feedDays;
  return {
    feed: feedEvery ? (care.fed || start) + feedEvery * DAY : null,
    rotate: p.rotateDays ? (care.rotated || start) + p.rotateDays * DAY : null,
    repot: p.repotMonths ? (care.repotted || care.potted || start) + p.repotMonths * 30 * DAY : null,
  };
}

// Love notes. notes = {key: {text, showOn?, created, shown?}}, state = {pending, day, last}.
// A dated note shows on its day. Otherwise a new note waits every `every` days,
// picked at random from the ones she hasn't read. Returns the new state (or the same object if nothing changed).
export function pickNote(notes = {}, state = {}, now, every = 1, rand = Math.random) {
  const today = dayStr(new Date(now));
  const list = Object.entries(notes || {}).filter(([, n]) => n && n.text);
  if (state.pending && notes[state.pending] && !notes[state.pending].shown) return state;
  const dated = list.find(([, n]) => n.showOn === today && !n.shown);
  if (dated) return { pending: dated[0], day: today, last: state.last || 0 };
  if (state.day === today) return state.pending ? { ...state, pending: null } : state;
  if (state.last && now - state.last < (every - 0.5) * DAY) return state;
  const pool = list.filter(([, n]) => !n.shown && (!n.showOn || n.showOn < today));
  if (!pool.length) return { ...state, pending: null };
  const [key] = pool[Math.floor(rand() * pool.length)];
  return { pending: key, day: today, last: state.last || 0 };
}

// What the pet wears today. Each part is 'auto' (on in December), 'on' (the holiday one), 'off' or an outfit name.
export const OUTFIT_DEFAULTS = { hat: ['santa', 'auto'], scarf: ['scarf', 'auto'], glasses: ['glasses', 'off'] };
export function outfitFor(outfit = {}, d) {
  const out = {};
  for (const [part, [holiday, dflt]] of Object.entries(OUTFIT_DEFAULTS)) {
    const v = outfit[part] ?? dflt;
    out[part] = v === 'on' ? holiday : v === 'off' ? null : v === 'auto' ? (isChristmas(d) ? holiday : null) : v;
  }
  return out;
}

// The thought bubble over the pet: a waiting note first, then care jobs (one at a time).
export function bubbleFor({ notePending, due, mood, now }) {
  if (mood === 'dry' || mood === 'sleep' || mood === 'rain') return null;   // dry art has its own cloud
  const items = [];
  if (notePending) items.push({ icon: 'envelope', open: 'notes' });
  for (const j of due) items.push({ icon: j.kind, open: 'care', text: j.text });
  if (!items.length) return null;
  return items[Math.floor(now / 6000) % items.length];
}

export const RESULT_TEXT = {
  target: 'Watered until the soil reached the target',
  max_time: 'Stopped at the max watering time',
  already_wet: 'Soil is already wet enough, so no water was given',
  cooldown: 'Watered recently, so it is resting for a bit',
  sensor_error: 'Moisture sensor looks unplugged, so the pump stayed off',
  stale: 'The request was too old when the plant got it, so it was skipped',
  no_time: 'The plant has not got the time from the internet yet, try again in a minute',
  stopped: 'Stopped from the app',
  timeout: 'Stopped by the safety timer',
  no_pump: 'This plant has no pump fitted',
};

export function fmtAgo(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
