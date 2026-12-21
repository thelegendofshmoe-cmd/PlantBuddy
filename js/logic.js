// Pure logic: no DOM, no network. Tested in Node by tools/test-logic.mjs.
import { plantByKey, LIGHT_MIN, LIGHT_HOURS, careGuide } from './plants.js';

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

// ---------- sensor ports (one board, up to 5 plug-in moisture sensors) ----------
// Port 1 is the pet's plant (main settings, and the pump waters it). Ports 2-5 each get a name and a plant
// in settings.ports.pN. Boards from before 1.1 send no ports, so port 1 comes from live.m then.
export const MAX_PORTS = 5;
export function portProfile(ps = {}) {
  const base = plantByKey(ps.plant);
  return { ...base, min: clamp(+(ps.min ?? base.min), 0, 95), max: clamp(+(ps.max ?? base.max), 1, 100) };
}
export function portList(live = {}, settings = {}) {
  const lp = live.ports || {};
  const n = clamp(+(live.nPorts || Object.keys(lp).length || 1), 1, MAX_PORTS);
  const out = [];
  for (let i = 1; i <= n; i++) {
    const key = 'p' + i, q = lp[key] || (i === 1 ? { on: typeof live.m === 'number' && live.sensorOk !== false, m: live.m } : {});
    const ps = i === 1 ? { name: settings.petName || 'Sprout', plant: settings.plant } : (settings.ports || {})[key] || {};
    const prof = i === 1 ? profileFor(settings) : portProfile(ps);
    const on = !!q.on && (i === 1 || live.adc !== false);
    out.push({ key, n: i, name: ps.name || (i === 1 ? 'Sprout' : `Plant ${i}`), named: !!ps.name, plant: ps.plant || null, byBox: i === 1 || !!ps.byBox,
      on, m: on && typeof q.m === 'number' ? Math.round(q.m) : null, mv: q.mv ?? null, profile: prof, main: i === 1 });
  }
  return out;
}

// ---------- sun timer ----------
// live.sunDay / sunMin / litMin = today so far (from the board); sun/sN = {d, sun, lit} one slot per day.
export function fmtMins(min) {
  if (typeof min !== 'number' || min < 0) return '-';
  min = Math.round(min);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
export function sunToday(live = {}, now) {
  if (live.sunDay !== dayStr(new Date(now))) return { sun: 0, lit: 0, known: false };
  return { sun: +live.sunMin || 0, lit: +live.litMin || 0, known: true };
}
// The last 7 days, oldest first, today last (today from live, since the saved slot can be 10 minutes behind).
export function sunWeek(sun = {}, live = {}, now) {
  const byDay = {};
  for (const v of Object.values(sun || {})) if (v && v.d) byDay[v.d] = { sun: +v.sun || 0, lit: +v.lit || 0 };
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i);
    const k = dayStr(d), v = i === 0 && live.sunDay === k ? { sun: +live.sunMin || 0, lit: +live.litMin || 0 } : byDay[k];
    out.push({ d: k, date: d, sun: v ? v.sun : null, lit: v ? v.lit : null });
  }
  return out;
}
// A short line on how today's light compares with what the plant likes.
export function sunVerdict(p, today, hour) {
  const need = LIGHT_HOURS[p.light] || LIGHT_HOURS.medium;
  if (need.sun && today.sun >= need.sun * 60) return 'Plenty of sun today';
  if (!need.sun && today.sun >= 3 * 60 && p.light === 'low') return 'A lot of direct sun for this plant';
  if (today.lit >= need.lit * 60) return 'Enough light today';
  if (hour < 15) return 'Still soaking up the day';
  return 'A bit less light than it likes today';
}

// ---------- care tips from the readings ----------
// Looks at the last few days of sun (from the box's photocell) and moisture (one port's history) and says
// what, if anything, the plant would like changed. Each tip: {kind: 'sun'|'shade'|'water'|'dry', level: 'warn'|'info', title, text}.
// sunDays: sunWeek() output (today last). hist: [{t, m}] oldest first. byBox: false when the plant is too far from
// the case for its photocell reading to count.
export function careTips({ plantKey, profile, sunDays = [], hist = [], now, byBox = true }) {
  const g = careGuide(plantKey), p = profile || g, name = g.name.split(' (')[0], out = [];
  const hrs = m => fmtMins(m);
  // whole days only (today is still counting), newest 3
  const done = sunDays.slice(0, -1).filter(d => d.sun != null).slice(-3);
  if (byBox && done.length === 3) {
    const avgSun = done.reduce((a, d) => a + d.sun, 0) / 3, avgLit = done.reduce((a, d) => a + d.lit, 0) / 3;
    const maxM = g.sunMax * 60, minM = g.sunMin * 60, litM = g.litHours * 60;
    const allOver = f => done.every(d => d.sun > Math.max(maxM * f, 30));
    if (allOver(2)) out.push({ kind: 'shade', level: 'warn', title: 'Too much direct sun',
      text: `About ${hrs(avgSun)} of direct sun a day for the last 3 days, ${maxM ? `over twice the ${hrs(maxM)} a ${name} likes` : `and a ${name} prefers none`}. ` +
        'A spot a little back from the window, or a sheer curtain, would help. Pale or scorched patches on the leaves are the sign it is too much.' });
    else if (allOver(1.4)) out.push({ kind: 'shade', level: 'info', title: 'A bit more sun than it likes',
      text: `About ${hrs(avgSun)} of direct sun a day lately, and a ${name} likes ${maxM ? `up to ${hrs(maxM)}` : 'none'}. Keep an eye out for pale patches on the leaves.` });
    if (minM && done.every(d => d.sun < minM / 2)) out.push({ kind: 'sun', level: 'warn', title: 'Not enough sun',
      text: `Only about ${hrs(avgSun)} of direct sun a day for the last 3 days, and a ${name} wants at least ${hrs(minM)}. The sunniest window in the house would suit it better.` });
    else if (!minM && done.every(d => d.lit < litM / 2) && avgSun < 30) out.push({ kind: 'sun', level: 'warn', title: 'A bit dark here',
      text: `About ${hrs(avgLit)} of daylight a day for the last 3 days, and a ${name} likes about ${hrs(litM)}. A spot closer to a window would help.` });
  }
  // moisture, from the history of this port
  const last = (ms) => hist.filter(x => now - x.t <= ms);
  const day2 = last(2 * DAY), day1 = last(DAY);
  if (day2.length >= 24 && day2[0].t <= now - 1.8 * DAY && day2.every(x => x.m > p.max)) out.push({ kind: 'water', level: 'warn', title: 'Soil has stayed wet for 2 days',
    text: `Skip watering until it dries below ${p.max}%, and check that the pot drains and the saucer is empty. Freshly repotted plants hold more water for a while, so this can be normal for a week or two after a repot.` });
  else if (day1.length >= 12 && day1[0].t <= now - 0.9 * DAY && day1.every(x => x.m < p.min)) out.push({ kind: 'dry', level: 'warn', title: 'Thirsty for a day',
    text: `The soil has been under ${p.min}% for a full day. ${g.water}` });
  // drinks fast: after the last watering (a jump of 15 points within 2 hours), how long until thirsty again
  for (let i = hist.length - 1; i > 0; i--) {
    const prev = hist.slice(0, i).filter(x => hist[i].t - x.t <= 2 * 3600000 && hist[i].t - x.t > 0);
    if (!prev.length || hist[i].m - Math.min(...prev.map(x => x.m)) < 15) continue;
    const dry = hist.slice(i).find(x => x.m < p.min);
    if (dry && dry.t - hist[i].t < 2 * DAY && now - hist[i].t < 7 * DAY) out.push({ kind: 'dry', level: 'info', title: 'Drinks fast',
      text: `After its last watering it was thirsty again in ${fmtMins((dry.t - hist[i].t) / 60000)}. Check it every day or two, and a pot one size bigger may help at its next repot.` });
    break;
  }
  return out;
}
// One port's moisture history from the shared history slots, oldest first.
export function portHistory(history = {}, n = 1, now = Date.now()) {
  const key = n === 1 ? 'm' : 'm' + n;
  return Object.values(history || {}).filter(x => x && typeof x[key] === 'number' && now - x.t < 7 * DAY)
    .sort((a, b) => a.t - b.t).map(x => ({ t: x.t, m: x[key] }));
}
