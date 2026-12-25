// Plant Buddy phone app: the mushroom home, care, love notes, decorating and remote watering.
import { Renderer } from './render.js';
import { FireDB, FakeDB, TIMESTAMP } from './db.js';
import { PLANTS, LIGHT_WORDS, LIGHT_HOURS, plantByKey, careGuide, AFTER_REPOT, whereOf, petSafe, SENSOR_OUTSIDE } from './plants.js';
import * as L from './logic.js';
import { seedDemo, runDemoDevice } from './demo.js';
import * as D from './decor.js';
import * as HD from './holidays.js';
import { currentWeather, findTown, windowWeather } from './forecast.js';
import { skyTop } from './weather.js';

const VERSION = '1.6.0';
const $ = s => document.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v; else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
};
// append that skips empty slots and flattens lists, so `cond ? el : null` and helpers that return arrays are safe
const put = (el, ...kids) => { el.append(...kids.flat(2).filter(c => c !== null && c !== undefined && c !== false)); return el; };
const toast = (msg, ms = 3500) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); };
const fmtDate = t => t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '-';

// ---------- which plant, which database ----------
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('d')) localStorage.setItem('pb.device', hash.get('d').trim());
if (hash.has('writer')) localStorage.setItem('pb.writer', '1');
if (hash.has('demo')) localStorage.setItem('pb.device', 'demo');
if ([...hash.keys()].length) history.replaceState(null, '', location.pathname + location.search);
const cfg = window.PB_FIREBASE;
let deviceId = localStorage.getItem('pb.device');
const writer = () => localStorage.getItem('pb.writer') === '1';

const S = { dev: {}, mood: 'idle', t0: Date.now(), blushUntil: 0, wiggleUntil: 0, heartUntil: 0, pressed: null, conn: 'connecting', gotData: false, sheet: null, lastReqN: 0, edit: null, sel: null, drag: null, thumbs: {} };
let db, P, R, CAT;

async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  const art = await (await fetch('art/art.json', { cache: 'no-cache' })).json();
  R = new Renderer({
    base: 'art/',
    loadImage: src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; }),
    makeCanvas: (w, hh) => Object.assign(document.createElement('canvas'), { width: w, height: hh }),
  });
  try { CAT = D.loadCatalog(await (await fetch('art/' + (art.catalog || 'items/catalog.json'), { cache: 'no-cache' })).json()); }
  catch (e) { console.warn('no decor list', e); CAT = D.loadCatalog({}); }
  await R.load(art, CAT);
  const cv = $('#room'); cv.width = R.W; cv.height = R.H;
  layout(); addEventListener('resize', layout);
  cv.addEventListener('pointerdown', e => { S.downAt = performance.now(); onDown(e); });
  // A sheet opened by a press: on phones the same tap then sends a click to whatever is now under
  // the finger (a row in the new sheet, or the dark backdrop). Swallow that one click.
  document.addEventListener('click', e => {
    if (!e.isTrusted || !S.ghostUntil || performance.now() > S.ghostUntil) return;
    S.ghostUntil = 0; e.preventDefault(); e.stopPropagation();
  }, true);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', onUp);
  buildDecorBar();
  $('#sheet-close').onclick = closeSheet; $('#sheet-back').onclick = backdropClose;

  if (!deviceId && cfg) return pairScreen();
  if (!cfg || deviceId === 'demo') {
    deviceId = 'demo';
    db = new FakeDB(seedDemo('demo'));
    runDemoDevice(db, 'demo');
  } else {
    db = new FireDB(cfg);
    try { await db.signIn(); } catch (e) { S.conn = 'offline'; toast(e.message, 8000); }
  }
  P = `devices/${deviceId}`;
  db.listen(P, onData, st => { S.conn = st; });
  setInterval(() => onData(S.devRaw), 60000);   // day changes, note timing
  requestAnimationFrame(frame);
}

// Pixel-perfect size: a whole number of screen pixels per art pixel.
function layout() {
  const dpr = devicePixelRatio || 1, A = R.art.canvas;
  // Fill the screen: as big as fits, even if that isn't a whole number of pixels per art pixel.
  void dpr;
  const f = Math.min(innerWidth / A[0], innerHeight / A[1]);
  const w = A[0] * f, hh = A[1] * f;
  Object.assign($('#stage').style, { width: w + 'px', height: hh + 'px' });
  const scene = S.scene || 'day', top = skyTop(R, scene);
  document.body.style.background = `linear-gradient(rgb(${top}) 50%, ${R.art.soil} 50%)`;
  // On a tall phone the room sits at the bottom: the band above it gets real sky, with the weather carried up.
  const sky = $('#sky'), gap = innerHeight - hh, hs = Math.ceil(gap / f);
  if (sky && gap >= 1 && R.k) {
    if (sky.width !== A[0] * R.k || sky.height !== hs * R.k) { sky.width = A[0] * R.k; sky.height = hs * R.k; }
    Object.assign(sky.style, { width: w + 'px', height: hs * f + 'px', top: (gap - hs * f) + 'px', display: 'block' });
    R.sky = { canvas: sky, h: hs };
  } else { if (sky) sky.style.display = 'none'; R.sky = null; }
}

// ---------- data ----------
function onData(dev) {
  S.devRaw = dev; S.dev = dev || {}; S.gotData = true;
  const d = S.dev, now = Date.now();
  if (!d.care || !d.care.start) write(`${P}/care/start`, TIMESTAMP, true);
  if (!d.settings) write(`${P}/settings`, defaultSettings(), true);
  if (!d.home || !d.home.placed) { if (!S.seeded) { S.seeded = true; write(`${P}/home/placed`, startPlaced(), true); } }
  checkUnlocks(now);
  giveWelcome();
  loadThumbs();
  if (!writer()) {
    const ns = L.pickNote(d.notes, d.noteState || {}, now, +(d.settings?.noteEvery || 1));
    if (JSON.stringify(ns) !== JSON.stringify(d.noteState || {})) write(`${P}/noteState`, ns, true);
  }
  const ack = d.water && d.water.ack;
  if (ack && ack.n === S.lastReqN) { S.lastReqN = 0; toast(L.RESULT_TEXT[ack.result] || ack.result, 6000); if (ack.result === 'target' || ack.result === 'max_time') S.wiggleUntil = now + 1500; }
  if (S.sheet && S.sheet.live) S.sheet.live();
  holidayHello(now);
}
function defaultSettings() {
  return { petName: 'Sprout', herName: '', fromName: '', plant: 'pothos', noteEvery: 1,
    burstSecs: 3, soakSecs: 20, cooldownMin: 30, ntfyTopic: 'plantbuddy-' + Math.random().toString(36).slice(2, 12),
    alerts: { dry: true, wet: true, care: true, water: true }, tzOffset: -new Date().getTimezoneOffset() };
}
async function write(path, val, quiet = false) {
  try { await db.set(path, val); } catch (e) { if (!quiet) toast('Could not save: ' + e.message); console.warn(e); }
}
async function saveSettings(patch) {
  const s = { ...(S.dev.settings || defaultSettings()), ...patch, tzOffset: -new Date().getTimezoneOffset() };
  const p = L.profileFor(s);
  // A flat copy of the numbers the board needs, so it doesn't need the plant list.
  s.prof = { min: p.min, max: p.max, target: p.target, maxSecs: p.maxSecs, burstSecs: +s.burstSecs || 3, soakSecs: +s.soakSecs || 20,
    cooldownMin: +s.cooldownMin || 30, feedDays: p.feedDays, winterFeed: p.winterFeed, rotateDays: p.rotateDays };
  try { await db.set(`${P}/settings`, s); return true; } catch (e) { toast('Could not save: ' + e.message); return false; }
}
const settings = () => S.dev.settings || defaultSettings();
const profile = () => L.profileFor(settings());
// The board's live reading. With the moisture sensor unplugged it still sends a number (about 0%),
// so drop it then: the pet shouldn't look thirsty and the meter shouldn't say 0%.
const sensorGone = () => { const l = S.dev.live; return !!(l && l.sensorOk === false); };
const live = () => { const l = S.dev.live || {}; return l.sensorOk === false ? { ...l, m: null } : l; };
const care = () => S.dev.care || {};
const online = () => { const l = live(); return l.ts && Date.now() - l.ts < L.OFFLINE_MS; };
// The note she always sees: shows in Love notes whenever no new note is waiting. Joe can change it or turn it off
// in writer mode (settings.standingNote; an empty string means off). It counts as new (red dot, envelope) the first
// time and again each time its words change (standingSeen keeps the words she last saw).
const DEFAULT_NOTE = "Hello my love! I'm always thinking of you and don't know where I would be without you. Thank you for making my life what I never thought it could be. I love you forever and ever!";
const standingNote = () => { const v = settings().standingNote; return typeof v === 'string' ? v : DEFAULT_NOTE; };
const standingNew = () => S.gotData && !!standingNote() && S.dev.standingSeen !== standingNote();
const newNote = () => !writer() && (notePending() || standingNew());
const notePending = () => { const ns = S.dev.noteState, n = S.dev.notes; return !!(ns && ns.pending && n && n[ns.pending] && !n[ns.pending].shown); };
const lastWatered = () => Math.max(care().watered || 0, 0);
// Care tips (sun and watering) for one port, worked out from the last few days of readings.
function tipsFor(x, now = Date.now()) {
  const l = live();
  return L.careTips({ plantKey: x.main ? settings().plant : x.plant, profile: x.profile, now, byBox: x.byBox,
    sunDays: l.hasLight ? L.sunWeek(S.dev.sun, l, now) : [], hist: L.portHistory(S.dev.history, x.n, now) });
}
// The pet's bubble shows a sun tip for its own plant; worked out once a minute, not every frame.
function petTips(now) {
  if (!S.tipCache || now - S.tipCache.t > 60000) {
    const x = L.portList(live(), settings())[0];
    S.tipCache = { t: now, v: tipsFor(x, now).filter(t => t.level === 'warn' && (t.kind === 'shade' || t.kind === 'sun')).map(t => ({ kind: 'light', text: t.title })) };
  }
  return S.tipCache.v;
}
function tipList(tips) {
  if (!tips.length) return null;
  return h('ul', { class: 'list' }, tips.map(t => h('li', { style: 'display:block' },
    h('b', { text: t.title }), ' ', h('span', { class: 'tag' + (t.level === 'warn' ? ' due' : ''), text: t.level === 'warn' ? 'tip' : 'note' }),
    h('div', { class: 'muted', text: t.text }))));
}

// ---------- drawing ----------
function frame() {
  // 30 frames a second is plenty for the pixel art, and half the work for her phone's battery
  if (performance.now() - (S.lastFrame || 0) < 30) { requestAnimationFrame(frame); return; }
  S.lastFrame = performance.now();
  const now = Date.now(), date = new Date(now), p = profile(), l = live(), st = settings();
  let scene = L.sceneFor(date, lastWatered());
  if (scene === 'day' && S.wx && S.wx.rain > 0) scene = 'rain';   // a rainy day outside looks grey inside too
  if (scene !== S.scene) { S.scene = scene; layout(); }
  const mood = L.moodFor({ now, scene, live: l, profile: p, blushUntil: S.blushUntil, wiggleUntil: S.wiggleUntil });
  if (mood !== S.mood) { S.mood = mood; S.t0 = now; }
  const due = [...L.careDue(care(), p, now, l), ...petTips(now)];
  const b = now < S.heartUntil ? { icon: 'heart' } : L.bubbleFor({ notePending: newNote(), due, mood, now });
  const run = S.dev.water && S.dev.water.run;
  const m = typeof l.m === 'number' ? Math.round(l.m) : null;
  const name = (st.petName || 'Sprout').slice(0, 12);
  const label = S.edit ? 'DECORATING' : !S.gotData ? 'CONNECTING...' : run ? 'WATERING ' + (run.m ?? m) + '%' : !online() ? name + ' - OFFLINE' : sensorGone() ? name + ' - CHECK SENSOR' : m === null ? name + ' ...' : `${name} ${m}%`;
  const ctx = $('#room').getContext('2d');
  S.order = R.draw(ctx, { scene, mood, t0: S.t0, now, bubble: b && b.icon,
    meter: { m: run ? run.m : m, min: p.min, max: p.max, target: p.target, offline: !online() }, label,
    badges: [newNote() ? 'notes' : null, newItems().length ? 'decor' : null], pressed: S.pressed,
    placed: placedNow(), sel: S.sel, editing: !!S.edit, thumbs: S.thumbs, certs: S.dev.certs || {}, petScale: petScale(), lamp: R.art.lamp ? R.art.lamp[scene] || 0 : 0,
    candles: HD.hanukkahCandles(now), hopAt: S.hopAt, calm: reducedMotion(),
    weather: windowWeather({ real: S.wx, scene, december: L.isChristmas(date), calm: reducedMotion(), hour: date.getHours() + date.getMinutes() / 60,
      rainEnded: Math.min(...[lastWatered() ? now - lastWatered() - L.RAIN_MS : -1, S.wxRainStop ? now - S.wxRainStop : -1].filter(v => v >= 0), Infinity) }) });
  weatherTick(now);
  statusLine();
  greet(now);
  requestAnimationFrame(frame);
}
// ---------- weather in the window ----------
const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function weatherTick(now) {
  const pl = settings().place;
  if (!pl || typeof pl.lat !== 'number') { S.wx = null; return; }
  const key = pl.lat + ',' + pl.lon;
  if (S.wxBusy || (S.wxKey === key && now - (S.wxAt || 0) < 30 * 60000)) return;
  S.wxBusy = true; S.wxKey = key; S.wxAt = now;
  currentWeather(pl.lat, pl.lon).then(w => { if (S.wx && S.wx.rain > 0 && !w.rain) S.wxRainStop = Date.now(); S.wx = w; }).catch(e => { console.warn(e); S.wxAt = now - 25 * 60000; }).finally(() => { S.wxBusy = false; });
}
let lastStatus = '';
function statusLine() {
  const l = live();
  let t = '';
  if (S.conn === 'offline') t = 'No connection to the cloud, retrying...';
  else if (S.gotData && !l.ts) t = 'Waiting for the plant to check in';
  else if (S.gotData && !online()) t = 'Plant last seen ' + L.fmtAgo(Date.now() - l.ts);
  else if (sensorGone()) t = 'The moisture sensor looks unplugged';
  if (t !== lastStatus) { lastStatus = t; const el = $('#status'); el.textContent = t; el.hidden = !t; }
}
function say(text, ms = 5000) { const el = $('#say'); el.textContent = text; el.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => el.hidden = true, ms); }
function greet(now) {
  if (!S.gotData || greet.done) return;
  greet.done = true;
  const d = new Date(now), today = L.dayStr(d), her = settings().herName;
  if (localStorage.getItem('pb.greet') === today) return;
  localStorage.setItem('pb.greet', today);
  const hr = d.getHours();
  const hi = hr < 12 ? 'Good morning' : hr < 18 ? 'Hi' : 'Good evening';
  // With a new love note waiting, nothing pops up: the pet just wiggles and the envelope's red dot says there's mail.
  setTimeout(() => { if (!newNote()) say(`${hi}${her ? ', ' + her : ''}!`); S.wiggleUntil = Date.now() + 1500; }, 600);
}

// ---------- taps ----------
const artXY = e => { const r = $('#room').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * R.art.canvas[0], (e.clientY - r.top) / r.height * R.art.canvas[1]]; };
function onDown(e) {
  const [x, y] = artXY(e);
  if (S.edit) return editDown(e, x, y);
  const hit = R.hit(x, y);
  if (hit && hit !== 'pet') { S.pressed = hit; setTimeout(() => S.pressed = null, 160); return hit === 'decor' ? startDecor() : openSheet(hit); }
  const it = S.order ? R.itemAt(x, y, S.order) : null;
  if (it && it.it.kind === 'certificate' && !(hit === 'pet' && it.y < D.PET_BASE))
    return it.cert && (S.dev.certs || {})[it.cert] ? openSheet('certview', it.cert) : openSheet('certpick', { key: it.key });
  if (hit === 'pet') {
    S.hopAt = Date.now();                       // a happy little bounce
    const b = L.bubbleFor({ notePending: newNote(), due: L.careDue(care(), profile(), Date.now(), live()), mood: S.mood, now: Date.now() });
    if (b) return openSheet(b.open);
    S.wiggleUntil = Date.now() + 1300; S.heartUntil = Date.now() + 2200;
  }
}
function onMove(e) {
  const g = S.drag; if (!g || !S.edit) return;
  const [x, y] = artXY(e);
  if (!g.moved && Math.abs(x - g.sx) + Math.abs(y - g.sy) < 2) return;
  g.moved = true;
  const p = S.edit[g.key], it = CAT.items.get(p.item); if (!it) return;
  const [w, hh] = D.scaled(...R.size(it), D.scaleOf(p));
  [p.x, p.y] = D.clampPos(it, w, hh, x - g.dx, y - g.dy);
}
function onUp() {
  const g = S.drag; S.drag = null;
  if (!g || !S.edit || !g.moved) return;
  const p = S.edit[g.key], it = CAT.items.get(p.item);
  if (it && it.place === 'floor') {
    // Dropped onto a table or shelf? Then it stands in front of it.
    const order = R.order(S.edit, false), me = order.find(o => o.key === g.key);
    const others = order.filter(o => o.key !== g.key && o.it.place === 'floor');
    const under = R.itemAt(p.x, p.y - 2, others);
    if (me && under) p.z = D.zOnTop(me, under);
  }
  saveItem(g.key);
}

// ---------- decorating ----------
const newKey = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const home = () => S.dev.home || {};
function startPlaced() {
  const out = {}; let t = Date.now();
  for (const p of CAT.start) if (CAT.items.has(p.item)) out[newKey() + (t++)] = { z: 0, ...p, t: t };
  // The demo plant also shows a certificate frame with the sample photo.
  if (deviceId === 'demo' && CAT.items.has('cert_gold')) out.kdemo_cert = { item: 'cert_gold', x: 104, y: 162, z: 1, t: t + 1, cert: 'c1' };
  return out;
}
function placedNow() { return S.edit || home().placed || (S.gotData ? {} : startPlaced.cache || (startPlaced.cache = startPlaced())); }
const newItems = () => Object.keys(home().newItems || {}).filter(id => CAT && CAT.items.has(id));
function checkUnlocks(now) {
  if (!CAT || !S.gotData) return;
  const ids = D.newUnlocks(CAT, home().unlocked || {}, HD.activeUnlocks(new Date(now))).filter(id => !S.unlocking?.has(id));
  if (!ids.length) return;
  S.unlocking = new Set([...(S.unlocking || []), ...ids]);
  const up = {};
  for (const id of ids) { up[`home/unlocked/${id}`] = TIMESTAMP; up[`home/newItems/${id}`] = true; }
  db.update(P, up).catch(e => console.warn(e));
}
// A one-time welcome gift: Hanukkah 2026 ended (Dec 12) before she got Plant Buddy for Christmas, so the
// Hanukkah decor is unlocked and put out in her room the first time the app opens. Her own room is kept:
// these are added to it. The mark lives in home/greeted, so it happens once per plant.
const WELCOME = { mark: 'gift-hanukkah-2026', unlock: 'hanukkah', until: new Date(2027, 2, 1).getTime(), place: [
  { item: 'rug_hanukkah', x: 90, y: 334 }, { item: 'hanukkah_banner', x: 90, y: 142 }, { item: 'star_of_david', x: 89, y: 218 },
  { item: 'menorah', x: 140, y: 181, z: 1 }, { item: 'dreidel', x: 64, y: 343 }, { item: 'gelt', x: 120, y: 344 }, { item: 'sufganiyot', x: 60, y: 352 }] };
function giveWelcome() {
  const hm = home();
  if (!CAT || !S.gotData || !hm.placed || S.welcomed || (hm.greeted || {})[WELCOME.mark] || Date.now() > WELCOME.until) return;
  S.welcomed = true;
  const up = { [`home/greeted/${WELCOME.mark}`]: TIMESTAMP };
  for (const it of CAT.items.values()) if (it.unlock === WELCOME.unlock && !(hm.unlocked || {})[it.id]) { up[`home/unlocked/${it.id}`] = TIMESTAMP; up[`home/newItems/${it.id}`] = true; }
  let t = Date.now();
  for (const p of WELCOME.place) if (CAT.items.has(p.item)) up[`home/placed/${newKey()}${t}`] = { z: 0, flip: false, ...p, t: t++ };
  db.update(P, up).catch(e => { S.welcomed = false; console.warn(e); });
}
function holidayHello(now) {
  if (writer() || S.sheet || S.edit || !S.gotData) return;
  const hd = HD.holidayOn(new Date(now)); if (!hd) return;
  const key = `${hd.key}-${hd.year}`;
  if ((home().greeted || {})[key] || holidayHello.done === key) return;
  holidayHello.done = key;
  write(`${P}/home/greeted/${key}`, TIMESTAMP, true);
  setTimeout(() => openSheet('holiday', hd), 1200);
}
function editDown(e, x, y) {
  let it = R.itemAt(x, y, S.order || []);
  // the pet can be picked (to resize it) unless something stands in front of it there
  if (R.hit(x, y, true) === 'pet' && (!it || it.it.place !== 'floor' || it.z * D.Z_STEP + it.y <= D.PET_BASE)) {
    S.sel = '_pet'; S.drag = null; say((settings().petName || 'Sprout') + ': tap Bigger or Smaller', 1800); decorBar(); return;
  }
  S.sel = it ? it.key : null;
  if (it) {
    const p = S.edit[it.key];
    S.drag = { key: it.key, dx: x - it.x, dy: y - it.y, sx: x, sy: y, moved: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
    if (p) say(CAT.items.get(p.item)?.name || '', 1500);
  }
  decorBar();
}
function startDecor() {
  closeSheet();
  S.edit = structuredClone(home().placed || startPlaced());
  S.petScale = null; S.sel = null; decorBar();
  say('Drag things to move them. Tap + to add.', 4000);
}
function endDecor() { S.edit = null; S.sel = null; S.drag = null; decorBar(); }
function saveItem(key) {
  const p = S.edit && S.edit[key];
  write(`${P}/home/placed/${key}`, p ? { ...p } : null);
}
function addItem(id, cert = null) {
  const it = CAT.items.get(id); if (!it || !S.edit) return;
  const [w, hh] = R.size(it), n = Object.keys(S.edit).length;
  const [x, y] = D.defaultPos(it, w, hh, n), key = newKey();
  const order = R.order(S.edit, false), same = order.filter(o => o.it.place === it.place);
  const z = same.length ? Math.max(0, ...same.map(o => o.z)) + (it.place === 'floor' ? 0 : 1) : 0;
  S.edit[key] = { item: id, x, y, z, flip: false, t: Date.now(), ...(cert ? { cert } : {}) };
  S.sel = key; saveItem(key); closeSheet(); decorBar();
  say(it.name, 1500);
}
const petScale = () => S.edit && S.petScale != null ? S.petScale : D.petScaleOf(home().petScale);
function selAction(act) {
  if (S.sel === '_pet' && S.edit) {
    if (act !== 'bigger' && act !== 'smaller') return;
    S.petScale = D.stepScale(petScale(), act === 'bigger' ? 1 : -1, D.PET_SCALES);
    write(`${P}/home/petScale`, S.petScale); decorBar(); return;
  }
  const key = S.sel, p = key && S.edit && S.edit[key]; if (!p) return;
  if (act === 'bigger' || act === 'smaller') {
    const it = CAT.items.get(p.item); if (!it) return;
    const s = D.stepScale(D.scaleOf(p), act === 'bigger' ? 1 : -1);
    if (Math.abs(s - 1) < 1e-6) delete p.s; else p.s = s;
    [p.x, p.y] = D.clampPos(it, ...D.scaled(...R.size(it), s), p.x, p.y);
  }
  const order = R.order(S.edit, false), e = order.find(o => o.key === key);
  if (act === 'flip') p.flip = !p.flip;
  if (act === 'front' && e) p.z = D.zToFront(order, e);
  if (act === 'back' && e) p.z = D.zToBack(order, e);
  if (act === 'remove') { delete S.edit[key]; S.sel = null; }
  saveItem(key); decorBar();
}
function buildDecorBar() {
  const bar = h('div', { id: 'decorbar', hidden: true });
  const b = (id, label, fn) => h('button', { 'data-id': id, text: label, onclick: fn });
  bar.append(b('add', '+ Add', () => openSheet('decor')), b('smaller', 'Smaller', () => selAction('smaller')), b('bigger', 'Bigger', () => selAction('bigger')),
    b('flip', 'Flip', () => selAction('flip')), b('front', 'Front', () => selAction('front')),
    b('back', 'Back', () => selAction('back')), b('photo', 'Photo', () => S.sel && openSheet('certpick', { key: S.sel })),
    b('remove', 'Remove', () => selAction('remove')), b('done', 'Done', endDecor));
  $('#stage').append(bar);
}
function decorBar() {
  const bar = $('#decorbar'); if (!bar) return;
  bar.hidden = !S.edit; $('#stage').classList.toggle('editing', !!S.edit);
  const pet = S.sel === '_pet', item = S.sel && !pet && S.edit && S.edit[S.sel];
  for (const id of ['flip', 'front', 'back', 'remove']) bar.querySelector(`[data-id=${id}]`).disabled = !item;
  const cur = pet ? petScale() : item ? D.scaleOf(item) : 1, list = pet ? D.PET_SCALES : D.SCALES;
  bar.querySelector('[data-id=smaller]').disabled = !(pet || item) || cur <= list[0] + 1e-6;
  bar.querySelector('[data-id=bigger]').disabled = !(pet || item) || cur >= list[list.length - 1] - 1e-6;
  const sp = S.sel && S.edit && S.edit[S.sel], sit = sp && CAT.items.get(sp.item);
  bar.querySelector('[data-id=photo]').hidden = !(sit && sit.kind === 'certificate');
  const a = bar.querySelector('[data-id=add]');
  a.classList.toggle('dot', newItems().length > 0);
}

// Certificate pictures: a small copy lives with the plant (for the frame), the full photo is loaded when she opens it.
function loadThumbs() {
  for (const [id, c] of Object.entries(S.dev.certs || {})) {
    if (!c || !c.thumb || (S.thumbs[id] && S.thumbs[id].from === c.thumb)) continue;
    const im = new Image(); im.from = c.thumb; im.src = c.thumb; S.thumbs[id] = im;
  }
}
async function certImage(id) {
  const c = (S.dev.certs || {})[id];
  if (c && c.full) return c.full;               // demo plant
  const v = await db.get(`certImg/${deviceId}/${id}`);
  return v || (c && c.thumb);
}
function shrinkPhoto(file, maxSide, maxChars) {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      const out = [];
      for (const [side, cap] of [[maxSide, maxChars], [120, 24000]]) {
        let s = Math.min(1, side / Math.max(im.width, im.height)), q = 0.85, data;
        for (let i = 0; i < 12; i++) {
          const c = h('canvas', { width: Math.max(1, Math.round(im.width * s)), height: Math.max(1, Math.round(im.height * s)) });
          const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
          data = c.toDataURL('image/jpeg', q);
          if (data.length <= cap) break;
          if (q > 0.55) q -= 0.1; else s *= 0.85;
        }
        out.push(data);
      }
      ok({ full: out[0], thumb: out[1], w: im.width, h: im.height });
    };
    im.onerror = () => { URL.revokeObjectURL(url); bad(new Error('That picture could not be opened')); };
    im.src = url;
  });
}

// ---------- sheets ----------
const SHEETS = {};
function openSheet(name, arg) {
  const body = $('#sheet-body'); body.innerHTML = '';
  S.sheet = { name };
  const out = SHEETS[name](body, arg);
  if (typeof out === 'function') S.sheet.live = out;
  $('#sheet').hidden = false; $('#sheet-back').hidden = false;
  $('#sheet').scrollTop = 0;
  S.sheetAt = performance.now();
  if (S.sheetAt - (S.downAt || 0) < 100) S.ghostUntil = S.sheetAt + 700;
}
// The tap that opened a sheet also sends a click a moment later; on some phones it lands on the
// dark backdrop and closed the sheet straight away. Ignore backdrop taps for the first half second.
function backdropClose() { if (performance.now() - (S.sheetAt || 0) > 500) closeSheet(); }
function closeSheet() { $('#sheet').hidden = true; $('#sheet-back').hidden = true; S.sheet = null; }

SHEETS.care = body => {
  const wrap = h('div');
  put(body, h('h2', { text: `${settings().petName || 'Sprout'}'s care` }), wrap);
  const draw = () => {
    const p = profile(), l = live(), c = care(), run = S.dev.water && S.dev.water.run, ack = S.dev.water && S.dev.water.ack;
    const m = typeof l.m === 'number' ? Math.round(l.m) : null;
    wrap.innerHTML = '';
    put(wrap, 
      h('div', { class: 'row' }, h('div', { class: 'big', text: m === null ? '--' : m + '%' }),
        h('div', { class: 'grow' }, h('b', { text: sensorGone() ? 'Check the sensor' : L.soilWord(m, p) }), h('div', { class: 'muted', text: sensorGone() ? 'The moisture sensor on port 1 looks unplugged. Push it back into its socket.' : l.ts ? 'Checked ' + L.fmtAgo(Date.now() - l.ts) : 'No reading yet' }))),
      bar(m, p),
      h('p', { class: 'muted', text: `Happy between ${p.min}% and ${p.max}%.` + (hasPump() ? ` Watering stops at ${p.target}%.` : '') }),
    );
    const ch = h('canvas', { class: 'chart', width: 600, height: 260 });
    put(wrap, h('h3', { text: 'Last 7 days' }), ch); chart(ch, p);
    const tips = tipsFor(L.portList(l, settings())[0]);
    if (tips.length) put(wrap, h('h3', { text: 'Care tips' }), tipList(tips));

    if (!hasPump() && !run) put(wrap, handCard(p, l, m));
    else {
      const pumpCard = h('div', { class: 'card' }, h('b', { text: 'Water from here' }));
      if (run) {
        put(pumpCard, h('p', { text: `${run.state === 'soaking' ? 'Letting it soak in' : 'Pumping'}... soil ${run.m}% (target ${p.target}%), pumped ${(run.pumpMs / 1000).toFixed(0)} of ${p.maxSecs} s` }),
          h('button', { class: 'btn red', text: 'Stop watering', onclick: () => write(`${P}/water/stop`, run.n) }));
      } else {
        put(pumpCard, h('p', { class: 'muted', text: `Gives short sips and checks the soil between them. Stops at ${p.target}% or after ${p.maxSecs} s of pumping, whichever comes first.` }));
        const btn = h('button', { class: 'btn primary', text: 'Water now', onclick: () => waterNow(btn) });
        if (!online()) { btn.disabled = true; put(pumpCard, h('p', { class: 'muted', text: 'The plant is offline right now.' })); }
        put(pumpCard, btn);
        if (S.lastReqN) put(pumpCard, h('p', { class: 'muted', text: 'Sent. Waiting for the plant to start...' }));
      }
      if (ack && ack.at) put(pumpCard, h('p', { class: 'muted', text: `Last time (${L.fmtAgo(Date.now() - ack.at)}): ${L.RESULT_TEXT[ack.result] || ack.result}` + (ack.pumpMs ? `. Pumped ${(ack.pumpMs / 1000).toFixed(0)} s, soil ${ack.m0}% to ${ack.m1}%.` : '.') }));
      put(wrap, pumpCard);
      put(wrap, h('button', { class: 'btn small', text: 'I watered it by hand', onclick: () => handWatered() }));
    }

    const others = L.portList(l, settings()).filter(x => !x.main);
    if (others.length) {
      put(wrap, h('h3', { text: 'Other plants' }), h('ul', { class: 'list' }, others.map(x => h('li', { class: 'pick', onclick: () => openSheet('port', x.key) },
        h('div', { class: 'grow' }, h('b', { text: x.name }), ' ',
          h('span', { class: 'muted', text: x.on ? L.soilWord(x.m, x.profile) : l.adc === false ? 'the board can\'t see its extra ports' : 'nothing plugged in' }),
          x.on && tipsFor(x).some(t => t.level === 'warn') ? h('span', { class: 'tag due', text: 'tip' }) : null,
          x.on ? bar(x.m, x.profile, true) : null),
        h('b', { text: x.on ? x.m + '%' : '' }), '›'))),
        h('button', { class: 'btn small', text: 'Name the plants', onclick: () => openSheet('ports') }));
    }
    if (l.hasLight) {
      const td = L.sunToday(l, Date.now()), need = LIGHT_HOURS[p.light] || LIGHT_HOURS.medium;
      const stat = (v, label) => h('div', { class: 'sunstat' }, h('b', { text: L.fmtMins(v) }), h('span', { class: 'muted', text: label }));
      const sc = h('canvas', { class: 'chart', width: 600, height: 220 });
      put(wrap, h('h3', { text: 'Sunlight' }), h('div', { class: 'row' }, stat(td.sun, 'direct sun today'), stat(td.lit, 'daylight today')),
        h('p', { class: 'muted', text: `${L.sunVerdict(p, td, new Date().getHours())}. ${p.name} likes ${LIGHT_WORDS[p.light].toLowerCase()}, ` +
          (need.sun ? `about ${need.sun} h of sun a day.` : `about ${need.lit} h of daylight.`) + ` Light right now: ${l.light ?? '-'}%.` }),
        sc);
      sunChart(sc);
    }
    const next = L.nextCareDates(c, p, Date.now()), dueKinds = new Set(L.careDue(c, p, Date.now(), l).map(j => j.kind));
    const job = (label, key, kind, when, extra) => h('li', {}, h('div', { class: 'grow' }, h('b', { text: label }), ' ',
      when === null ? h('span', { class: 'muted', text: extra || 'not needed now' }) : dueKinds.has(kind) ? h('span', { class: 'tag due', text: 'due' }) : h('span', { class: 'muted', text: 'next ' + fmtDate(when) })),
      when === null ? null : h('button', { class: 'btn small', text: 'Done', onclick: () => { write(`${P}/care/${key}`, TIMESTAMP); toast('Nice! ' + label + ' done.'); } }));
    put(wrap, h('h3', { text: 'Care jobs' }), h('ul', { class: 'list' },
      job('Plant food', 'fed', 'feed', next.feed, 'resting for winter'),
      job('Turn the pot', 'rotated', 'light', next.rotate, 'best left still'),
      job('Bigger pot', 'repotted', 'repot', next.repot)));
    if (!l.hasLight) put(wrap, h('p', { class: 'muted', text: `Light: ${LIGHT_WORDS[p.light]}.` }));
    put(wrap, h('p', { class: 'muted', text: p.tip }),
      h('p', {}, h('button', { class: 'btn', text: `${careGuide(settings().plant).name.split(' (')[0]} care guide`, onclick: () => openSheet('guide', settings().plant) })));
  };
  draw();
  return draw;
};
function bar(m, p, noTarget = false) {
  const el = h('div', { class: 'progress' }, h('i', { style: `width:${m ?? 0}%;background:${m < p.min ? '#e0a33a' : m > p.max ? '#3d63b8' : '#4fa3d9'}` }));
  for (const v of [p.min, p.max]) el.append(h('b', { style: `left:${v}%;background:#3d7052` }));
  if (!noTarget) el.append(h('b', { style: `left:${p.target}%` }));
  return el;
}
// Hours of daylight (pale) and direct sun (orange) for the last 7 days.
function sunChart(cv) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, now = Date.now();
  const days = L.sunWeek(S.dev.sun, live(), now);
  const top = Math.max(12 * 60, ...days.map(d => d.lit || 0)), base = H - 30, Y = v => base - (base - 14) * v / top, bw = (W - 40) / 7;
  c.fillStyle = '#fffaf0'; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#e8dcc0'; c.lineWidth = 1; c.fillStyle = '#7a5a44'; c.font = '18px system-ui';
  for (let hr = 4; hr * 60 <= top; hr += 4) { c.beginPath(); c.moveTo(30, Y(hr * 60)); c.lineTo(W - 8, Y(hr * 60)); c.stroke(); c.fillText(hr + 'h', 2, Y(hr * 60) + 6); }
  days.forEach((d, i) => {
    const x = 36 + i * bw;
    if (d.lit != null) { c.fillStyle = '#f3d28a'; c.fillRect(x, Y(d.lit), bw - 12, base - Y(d.lit)); }
    if (d.sun) { c.fillStyle = '#e8862f'; c.fillRect(x + 6, Y(d.sun), bw - 24, base - Y(d.sun)); }
    c.fillStyle = '#7a5a44'; c.font = '20px system-ui';
    c.fillText(i === 6 ? 'today' : d.date.toLocaleDateString(undefined, { weekday: 'short' }), x, H - 6);
  });
  if (days.every(d => d.lit == null)) { c.fillStyle = '#7a5a44'; c.fillText('The light sensor is still counting its first day', 60, H / 2); }
}
function chart(cv, p, key = 'm') {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, now = Date.now();
  const pts = Object.values(S.dev.history || {}).filter(x => x && typeof x[key] === 'number' && now - x.t < 7 * L.DAY).sort((a, b) => a.t - b.t).map(x => ({ t: x.t, m: x[key] }));
  const X = t => 10 + (W - 20) * (1 - (now - t) / (7 * L.DAY)), Y = m => H - 12 - (H - 24) * m / 100;
  c.fillStyle = 'rgba(79,163,217,.12)'; c.fillRect(10, Y(p.max), W - 20, Y(p.min) - Y(p.max));
  c.strokeStyle = '#3d7052'; c.setLineDash([6, 6]); c.lineWidth = 2;
  for (const v of [p.min, p.max]) { c.beginPath(); c.moveTo(10, Y(v)); c.lineTo(W - 10, Y(v)); c.stroke(); }
  c.setLineDash([]);
  c.fillStyle = '#7a5a44'; c.font = '20px system-ui';
  for (let i = 6; i >= 0; i--) { const t = now - i * L.DAY; c.fillText(new Date(t).toLocaleDateString(undefined, { weekday: 'narrow' }), X(t) - 6, H - 2 + 0); }
  if (pts.length < 2) { c.fillText('Not enough readings yet', W / 2 - 110, H / 2); return; }
  c.strokeStyle = '#4fa3d9'; c.lineWidth = 4; c.beginPath();
  pts.forEach((q, i) => i ? c.lineTo(X(q.t), Y(q.m)) : c.moveTo(X(q.t), Y(q.m))); c.stroke();
}
// A pump counts as fitted once the board says so. Until then (or with no board paired yet) watering is by hand.
const hasPump = () => { const pm = (S.dev.live || {}).pump; return pm === 'ready' || pm === 'running'; };
// About how many days between drinks, from the plant's thirsty level (dry-loving plants wait longer).
const waterDays = p => p.min <= 12 ? 14 : p.min <= 20 ? 10 : p.min <= 30 ? 7 : p.min <= 40 ? 5 : 3;
function handWatered() {
  write(`${P}/care/watered`, TIMESTAMP);
  closeSheet();
  S.wiggleUntil = Date.now() + 1800; S.heartUntil = Date.now() + 2600;
  say('Ahh, thank you!', 3000);
}
function handCard(p, l, m) {
  const last = care().watered || 0, every = waterDays(p), name = p.name.split(' (')[0];
  const next = (last || care().start || Date.now()) + every * L.DAY;
  const card = h('div', { class: 'card' }, h('b', { text: 'Watering' }));
  put(card, h('p', {}, h('span', { class: 'muted', text: 'Last drink: ' }), h('b', { text: last ? `${fmtDate(last)} (${L.fmtAgo(Date.now() - last)})` : 'not logged yet' })));
  const now = typeof m === 'number' && online();
  put(card, h('p', { class: 'muted', text: now
    ? (m < p.min ? `The soil is at ${m}%, so it's thirsty now.` : `The soil is at ${m}%, so no water is needed yet. The pet looks thirsty when it is.`) + ` A ${name} usually needs a drink about every ${every} days.`
    : `A ${name} usually needs a drink about every ${every} days, so check around ${fmtDate(next)}. Feel the top of the soil first.` }));
  put(card, h('button', { class: 'btn primary', text: 'I watered it', onclick: () => handWatered() }),
    h('p', { class: 'muted', text: 'Watering from the phone can be added later with a small pump. The Water now button shows up here by itself once a pump is connected.' }));
  return card;
}
async function waterNow(btn) {
  const p = profile(), s = settings();
  btn.disabled = true;
  const n = Date.now();
  S.lastReqN = n;
  try {
    await db.set(`${P}/water/req`, { n, target: p.target, maxSecs: p.maxSecs, burstSecs: +s.burstSecs || 3, soakSecs: +s.soakSecs || 20, at: TIMESTAMP });
    say('Ooh, a drink!', 3000);
  } catch (e) { S.lastReqN = 0; toast('Could not send: ' + e.message); }
  if (S.sheet && S.sheet.live) S.sheet.live();
}

// One of the other plants (ports 2-5).
SHEETS.port = (body, key) => {
  const wrap = h('div');
  put(body, wrap);
  const draw = () => {
    const x = L.portList(live(), settings()).find(q => q.key === key);
    wrap.innerHTML = '';
    if (!x) { put(wrap, h('p', { text: 'This port is not on the board any more.' })); return; }
    const p = x.profile;
    put(wrap, h('h2', { text: x.name }),
      h('div', { class: 'row' }, h('div', { class: 'big', text: x.on ? x.m + '%' : '--' }),
        h('div', { class: 'grow' }, h('b', { text: x.on ? L.soilWord(x.m, p) : 'Nothing plugged in' }),
          h('div', { class: 'muted', text: `Port ${x.n} on the case` + (x.plant ? ` · ${p.name}` : '') }))),
      x.on ? bar(x.m, p, true) : h('p', { class: 'muted', text: `Plug a moisture sensor into port ${x.n} and it shows up here within a couple of minutes.` }),
      h('p', { class: 'muted', text: x.plant ? `Happy between ${p.min}% and ${p.max}%. ${p.tip}` : 'Pick which plant this is, so the app knows when it is thirsty.' }));
    const ch = h('canvas', { class: 'chart', width: 600, height: 260 });
    put(wrap, h('h3', { text: 'Last 7 days' }), ch); chart(ch, p, 'm' + x.n);
    const tips = x.on ? tipsFor(x) : [];
    if (tips.length) put(wrap, h('h3', { text: 'Care tips' }), tipList(tips));
    if (live().hasLight && !x.byBox) put(wrap, h('p', { class: 'muted', text: 'Sun tips are off for this plant because it does not sit by the case. Turn them on in Sensor ports if it does.' }));
    put(wrap, h('p', { class: 'row' },
      x.plant ? h('button', { class: 'btn', text: 'Care guide', onclick: () => openSheet('guide', x.plant) }) : null,
      h('button', { class: 'btn small', text: 'Rename or change plant', onclick: () => openSheet('ports') })));
  };
  draw();
  return draw;
};

// Names and plant types for the sensor ports on the case.
SHEETS.ports = body => {
  const s = settings(), list = L.portList(live(), s), cur = s.ports || {}, fields = {};
  let mainPick = null;
  put(body, h('h2', { text: 'Sensor ports' }),
    h('p', { class: 'muted', text: 'Each moisture sensor plugs into a numbered port on the case. Port 1 is the pet\'s own plant.' }));
  const ul = h('ul', { class: 'list' });
  for (const x of list) {
    const state = h('span', { class: 'muted', text: x.on ? ` · ${x.m}% now` : ' · nothing plugged in' });
    const plantPick = (val, first) => {
      const opt = q => h('option', { value: q.key, text: q.name }), list = PLANTS.filter(q => q.key !== 'custom');
      const sel = h('select', {}, first ? h('option', { value: '', text: first }) : null,
        h('optgroup', { label: 'Indoor plants' }, list.filter(q => whereOf(q.key).main === 'in').map(opt)),
        h('optgroup', { label: 'Outdoor plants' }, list.filter(q => whereOf(q.key).main === 'out').map(opt)),
        first ? null : opt(plantByKey('custom')));
      sel.value = val; return sel;
    };
    if (x.main) {
      mainPick = plantPick(plantByKey(s.plant).key, null);
      ul.append(h('li', { style: 'display:block' }, h('b', { text: `Port 1: ${x.name}` }), state, h('div', { class: 'muted', text: 'The pet\'s own plant, and the one the pump waters.' }), mainPick));
      continue;
    }
    const name = h('input', { value: (cur[x.key] || {}).name || '', maxlength: 16, placeholder: `Plant ${x.n}` });
    const pick = plantPick((cur[x.key] || {}).plant || '', 'Which plant?');
    const byBox = h('input', { type: 'checkbox' }); byBox.checked = !!(cur[x.key] || {}).byBox;
    fields[x.key] = { name, pick, byBox };
    ul.append(h('li', { style: 'display:block' }, h('b', { text: `Port ${x.n}` }), state, name, pick,
      h('label', { class: 'muted', style: 'display:flex;gap:8px;align-items:center;margin-top:6px' }, byBox, 'Sits right by the case (use its sun reading)')));
  }
  put(body, ul, h('p', {}, h('button', { class: 'btn primary', text: 'Save', onclick: async () => {
    const ports = {};
    for (const [k, f] of Object.entries(fields)) {
      const nm = f.name.value.trim().slice(0, 16), pl = f.pick.value;
      if (!nm && !pl) continue;
      const base = pl ? plantByKey(pl) : null;
      ports[k] = { name: nm, plant: pl || '', min: base ? base.min : 0, max: base ? base.max : 100 };
      if (f.byBox.checked) ports[k].byBox = true;
    }
    const patch = { ports: Object.keys(ports).length ? ports : null };
    // a new plant on port 1 starts from that plant's numbers, like Menu > Choose plant
    if (mainPick && mainPick.value !== plantByKey(s.plant).key) Object.assign(patch, { plant: mainPick.value, custom: null, target: null });
    if (await saveSettings(patch)) { toast('Saved'); closeSheet(); }
  } })));
};

// The care guide for one plant.
SHEETS.guide = (body, key) => {
  const g = careGuide(key);
  const hrs = v => v >= 1 ? `${v} h` : v > 0 ? `${Math.round(v * 60)} min` : 'none';
  const sec = (title, text) => [h('h3', { text: title }), h('p', { text })];
  put(body, h('h2', { text: g.name }),
    g.key === 'custom' ? null : h('p', { class: 'tags' }, h('span', { class: 'tag where' + (g.isOut ? ' out' : ''), text: g.whereWord }), g.petSafe ? h('span', { class: 'tag safe', text: 'Pet safe' }) : null),
    h('div', { class: 'row' },
      h('div', { class: 'sunstat' }, h('b', { text: `${g.min}-${g.max}%` }), h('span', { class: 'muted', text: 'happy soil moisture' })),
      h('div', { class: 'sunstat' }, h('b', { text: g.sunMin ? `${hrs(g.sunMin)}+` : `up to ${hrs(g.sunMax)}` }), h('span', { class: 'muted', text: 'direct sun a day' }))),
    g.key === 'custom' ? null : sec('Indoors or outdoors', g.inout + (g.isOut ? ' ' + SENSOR_OUTSIDE : '')),
    ...sec('Watering', g.water),
    ...sec('Light and sun', `${g.light} About ${g.litHours} h of daylight a day, and ${g.sunMin ? `at least ${hrs(g.sunMin)}` : `no more than ${hrs(g.sunMax)}`} of direct sun.`),
    ...sec('Repotting', g.repot),
    ...sec('Plant food', g.feed),
    ...sec('Air and temperature', g.air),
    ...sec('Pets', g.pets));
  if (g.signs && g.signs.length) put(body, h('h3', { text: 'If you see...' }), h('ul', { class: 'list' }, g.signs.map(([sign, fix]) => h('li', { style: 'display:block' }, h('b', { text: sign + ': ' }), fix))));
  put(body, ...sec('After repotting', AFTER_REPOT),
    ...sec('Where the sensor goes', 'Push it in up to the line on the sensor, halfway between the stem and the edge of the pot, where most roots are. Keep the electronics at the top dry. Moving it changes the reading a little, so leave it in one place.'),
    h('p', { class: 'muted', text: 'General guidance for the plant. Every home is different, so go by how the plant looks too.' }));
};
// Browse every plant's care guide.
SHEETS.guides = (body, tab) => {
  put(body, h('h2', { text: 'Care guides' }),
    plantBrowser({ tab: tab || 'in', onPick: pl => openSheet('guide', pl.key) }));
};
// A plant list with Indoor / Outdoor / All tabs and a search box. Searching looks through every plant.
const TAB_NOTE = {
  in: 'Plants that do best inside. Tap one for its care guide.',
  out: 'Plants that do best outside, in pots or the garden. ' + SENSOR_OUTSIDE,
  all: 'Every plant in the app, A to Z.',
};
function plantBrowser({ tab = 'in', cur = null, withCustom = false, numbers = false, onPick }) {
  const q = h('input', { type: 'search', placeholder: 'Search all plants' }), ul = h('ul', { class: 'list' });
  const tabs = h('div', { class: 'tabs' }), note = h('p', { class: 'muted' });
  const fill = () => {
    const term = q.value.trim().toLowerCase();
    tabs.innerHTML = '';
    for (const [k, label] of [['in', 'Indoor'], ['out', 'Outdoor'], ['all', 'All']])
      tabs.append(h('button', { class: k === tab && !term ? 'on' : '', text: label, onclick: () => { tab = k; q.value = ''; fill(); } }));
    note.textContent = term ? 'Searching every plant.' : TAB_NOTE[tab];
    let list = PLANTS.filter(x => x.key !== 'custom' && (term ? x.name.toLowerCase().includes(term) : tab === 'all' || whereOf(x.key)[tab]));
    if (tab === 'all' || term) list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
    else list = list.filter(x => whereOf(x.key).main === tab).concat(list.filter(x => whereOf(x.key).main !== tab));   // plants that do best here first
    if (withCustom) list.push(plantByKey('custom'));
    ul.innerHTML = '';
    for (const pl of list) {
      const w = whereOf(pl.key), other = pl.key !== 'custom' && (tab === 'all' || term || pl.both);
      ul.append(h('li', { class: 'pick' + (pl.key === cur ? ' on' : ''), onclick: () => onPick(pl) },
        h('div', { class: 'grow' }, h('b', { text: pl.name }), ' ',
          other ? h('span', { class: 'tag where' + (w.main === 'out' ? ' out' : ''), text: pl.both ? 'In or out' : w.main === 'out' ? 'Outdoor' : 'Indoor' }) : null, ' ',
          pl.key !== 'custom' && petSafe(pl.key) ? h('span', { class: 'tag safe', text: 'Pet safe' }) : null,
          h('div', { class: 'muted', text: LIGHT_WORDS[pl.light] + (numbers ? `. Happy at ${pl.min}-${pl.max}%.` : '') })), '›'));
    }
    if (!list.length) ul.append(h('li', {}, h('span', { class: 'muted', text: 'No plant by that name yet. Pick "Something else" and set your own numbers.' })));
  };
  q.oninput = fill; fill();
  return h('div', {}, tabs, q, note, ul);
}

SHEETS.notes = body => {
  const d = S.dev, st = settings(), notes = d.notes || {};
  put(body, h('h2', { text: 'Love notes' }));
  if (writer()) {
    put(body, h('p', { class: 'muted', text: 'Writer mode is on for this phone, so opening notes here never uses them up.' }),
      h('button', { class: 'btn primary', text: 'Write and manage notes', onclick: () => openSheet('writer') }));
  } else if (notePending()) {
    const k = d.noteState.pending, n = notes[k];
    put(body, noteCard(n, st));
    db.update(`${P}`, { [`notes/${k}/shown`]: TIMESTAMP, noteState: { ...d.noteState, pending: null, last: Date.now() } }).catch(() => {});
    S.blushUntil = Date.now() + 7000; S.heartUntil = Date.now() + 7000;
  } else if (standingNote()) {
    put(body, noteCard({ text: standingNote() }, st));
    if (standingNew()) {
      write(`${P}/standingSeen`, standingNote(), true);
      S.blushUntil = Date.now() + 7000; S.heartUntil = Date.now() + 7000;
    }
  } else {
    put(body, h('p', { text: 'No new note right now. Check back tomorrow.' }));
  }
  const read = Object.entries(notes).filter(([, n]) => n.shown).sort((a, b) => b[1].shown - a[1].shown);
  if (read.length) {
    put(body, h('h3', { text: 'Read again' }), h('ul', { class: 'list' }, read.map(([, n]) =>
      h('li', { class: 'pick', onclick: () => { const b = $('#sheet-body'); b.innerHTML = ''; b.append(h('h2', { text: 'Love note' }), noteCard(n, st), h('p', {}, h('button', { class: 'btn small', text: 'Back', onclick: () => openSheet('notes') }))); } },
        h('div', { class: 'grow' }, n.text.length > 60 ? n.text.slice(0, 60) + '...' : n.text), h('span', { class: 'muted', text: fmtDate(n.shown) })))));
  }
};
const noteCard = (n, st) => h('div', { class: 'note' }, n.text, st.fromName ? h('div', { class: 'from', text: '- ' + st.fromName }) : null);

SHEETS.writer = body => {
  const notes = S.dev.notes || {}, st = settings();
  const ta = h('textarea', { placeholder: 'Write something sweet...' , maxlength: 500 });
  const standing = h('textarea', { maxlength: 500, placeholder: 'Empty = turned off' }); standing.value = standingNote();
  const date = h('input', { type: 'date' });
  put(body, h('h2', { text: 'Write love notes' }),
    h('p', { class: 'muted', text: 'She gets one new note at a time, picked at random, with a red dot on the envelope. A note with a date waits for that day.' }),
    h('h3', { text: 'Add a new note' }),
    ta, h('label', { class: 'f', text: 'Show on a certain day (optional)' }), date,
    h('p', {}, h('button', { class: 'btn primary', text: 'Add note', onclick: async () => {
      const text = ta.value.trim(); if (!text) return;
      try { await db.push(`${P}/notes`, { text, showOn: date.value || '', created: TIMESTAMP }); toast('Note saved'); openSheet('writer'); } catch (e) { toast('Could not save: ' + e.message); }
    } })),
    h('label', { class: 'f', text: 'A new note every' }),
    seg([['1', '1 day'], ['2', '2 days'], ['3', '3 days'], ['7', 'week']], String(st.noteEvery || 1), v => saveSettings({ noteEvery: +v })),
    h('h3', { text: 'The note she always sees' }),
    h('p', { class: 'muted', text: 'Shows whenever no new note is waiting. She gets a red dot each time you change it.' }),
    standing, h('p', { class: 'row' },
      h('button', { class: 'btn primary', text: 'Save this note', onclick: async () => { if (await saveSettings({ standingNote: standing.value.trim() })) toast(standing.value.trim() ? 'Saved' : 'Turned off'); } }),
      h('button', { class: 'btn small', text: 'Turn it off', onclick: async () => { if (await saveSettings({ standingNote: '' })) { standing.value = ''; toast('Turned off'); } } })));
  const list = Object.entries(notes).sort((a, b) => (b[1].created || 0) - (a[1].created || 0));
  const waiting = list.filter(([, n]) => !n.shown).length;
  put(body, h('h3', { text: `Your notes (${waiting} waiting, ${list.length - waiting} read)` }),
    h('ul', { class: 'list' }, list.map(([k, n]) => h('li', {},
      h('div', { class: 'grow' }, n.text, h('div', { class: 'muted', text: n.shown ? 'Read ' + fmtDate(n.shown) : n.showOn ? 'Waiting for ' + n.showOn : 'Waiting' })),
      h('button', { class: 'btn small', text: 'Delete', onclick: async () => { if (confirm('Delete this note?')) { await db.remove(`${P}/notes/${k}`); openSheet('writer'); } } })))));
};

function seg(opts, cur, onPick) {
  const el = h('div', { class: 'seg' });
  for (const [v, label] of opts) el.append(h('button', { class: v === cur ? 'on' : '', text: label, onclick: () => { [...el.children].forEach(b => b.className = ''); el.children[opts.findIndex(o => o[0] === v)].className = 'on'; onPick(v); } }));
  return el;
}

SHEETS.decor = (body, tab) => {
  const un = home().unlocked || {}, fresh = new Set(newItems());
  if (fresh.size) write(`${P}/home/newItems`, null, true);
  const cats = CAT.cats;
  tab = tab || (fresh.size ? CAT.items.get([...fresh][0]).cat : cats[0]?.id);
  put(body, h('h2', { text: 'Add to your home' }));
  const tabs = h('div', { class: 'tabs' }, cats.map(c => h('button', { class: c.id === tab ? 'on' : '', text: c.name, onclick: () => openSheet('decor', c.id) })));
  put(body, tabs);
  const grid = h('div', { class: 'grid' });
  const list = [...CAT.items.values()].filter(it => it.cat === tab);
  list.sort((a, b) => D.isUnlocked(b, un) - D.isUnlocked(a, un));
  for (const it of list) {
    const open = D.isUnlocked(it, un);
    const cell = h('button', { class: 'item' + (open ? '' : ' locked') + (fresh.has(it.id) ? ' new' : ''), onclick: () => {
      if (open) return it.kind === 'certificate' ? openSheet('certpick', it.id) : addItem(it.id);
      if (writer()) { if (confirm(`Give her the ${it.name} now? It unlocks right away.`)) db.update(P, { [`home/unlocked/${it.id}`]: TIMESTAMP, [`home/newItems/${it.id}`]: true }).then(() => openSheet('decor', tab)); return; }
      toast(HD.unlockLabel(it.unlock));
    } }, h('img', { src: 'art/' + it.file, alt: '' }), h('span', { text: it.name }), open ? null : h('small', { text: HD.unlockLabel(it.unlock) }));
    grid.append(cell);
  }
  put(body, grid);
  if (tab === 'cert') put(body, h('p', { class: 'muted', text: 'Certificate frames show a photo of a real certificate. Add the photos in Menu, Certificates.' }));
  put(body, h('p', {}, h('button', { class: 'btn small', text: 'Put back the starting room', onclick: async () => {
    if (!confirm('Clear the room and put back the starting furniture?')) return;
    S.edit = startPlaced(); S.sel = null;
    await write(`${P}/home/placed`, S.edit); closeSheet(); decorBar();
  } })));
};

// The frame with her certificate photo in it, drawn 3x for the picker.
function framed(itemId, certId) {
  const it = CAT.items.get(itemId), fr = R.img[it.file], [w, hh] = R.size(it), z = 3;
  const c = h('canvas', { width: w * z, height: hh * z, class: 'framed' }), x = c.getContext('2d');
  const paint = () => {
    x.imageSmoothingEnabled = false; x.clearRect(0, 0, c.width, c.height);
    if (fr) x.drawImage(fr, 0, 0, c.width, c.height);
    const th = S.thumbs[certId];
    if (th && th.width && it.doc) {
      const [dx, dy, dw, dh] = it.doc, [sx, sy, sw, sh] = D.coverCrop(th.width, th.height, dw, dh);
      x.imageSmoothingEnabled = true; x.drawImage(th, sx, sy, sw, sh, dx * z, dy * z, dw * z, dh * z);
    }
  };
  paint(); const th = S.thumbs[certId]; if (th && !th.complete) th.addEventListener('load', paint, { once: true });
  return c;
}
// Pick the certificate for a new frame (arg = item id) or swap the one in a hung frame (arg = {key}).
function placedFrame(key) { return (S.edit && S.edit[key]) || (home().placed || {})[key] || null; }
async function setFrameCert(key, certId) {
  if (S.edit && S.edit[key]) { S.edit[key].cert = certId; saveItem(key); closeSheet(); decorBar(); return; }
  await write(`${P}/home/placed/${key}/cert`, certId); closeSheet();
}
SHEETS.certpick = (body, arg) => {
  const certs = Object.entries(S.dev.certs || {}).sort((a, b) => (a[1].added || 0) - (b[1].added || 0));
  const key = arg && typeof arg === 'object' ? arg.key : null, pl = key ? placedFrame(key) : null;
  const itemId = key ? pl && pl.item : arg, it = CAT.items.get(itemId), n = certs.length;
  if (!it) { put(body, h('h2', { text: 'Certificate' }), h('p', { text: 'That frame is gone.' })); return; }
  const live = () => { if (Object.keys(S.dev.certs || {}).length !== n) openSheet('certpick', arg); };
  put(body, h('h2', { text: key ? 'Which certificate goes in this frame?' : 'Which certificate?' }),
    h('p', { class: 'muted', text: `It goes in the ${it.name.toLowerCase()}. You can change it later.` }));
  if (!certs.length) {
    put(body, h('p', { text: 'There are no certificate photos yet.' }), h('button', { class: 'btn primary', text: 'Add a certificate photo', onclick: () => openSheet('certs', arg) }));
    return live;
  }
  put(body, h('div', { class: 'grid' }, certs.map(([id, c]) => h('button', { class: 'item cert' + (pl && pl.cert === id ? ' on' : ''), onclick: () => key ? setFrameCert(key, id) : addItem(itemId, id) },
    framed(itemId, id), h('span', { text: c.title || 'Certificate' })))),
    h('p', {}, h('button', { class: 'btn small', text: 'Add another photo', onclick: () => openSheet('certs', arg) })));
  return live;
};

SHEETS.certview = (body, id) => {
  const c = (S.dev.certs || {})[id];
  if (!c) { put(body, h('h2', { text: 'Certificate' }), h('p', { text: 'This photo was removed.' })); return; }
  const img = h('img', { class: 'cert', alt: c.title || 'Certificate', src: c.thumb });
  put(body, h('h2', { text: c.title || 'Certificate' }), img);
  certImage(id).then(src => { if (src) img.src = src; }).catch(() => {});
};

SHEETS.certs = (body, backTo) => {
  const certs = Object.entries(S.dev.certs || {}).sort((a, b) => (a[1].added || 0) - (b[1].added || 0)), n = certs.length;
  const title = h('input', { placeholder: 'Caption, like Math excellence', maxlength: 40 });
  const file = h('input', { type: 'file', accept: 'image/*' });
  const btn = h('button', { class: 'btn primary', text: 'Add certificate', onclick: async () => {
    if (!file.files[0]) return toast('Pick a photo first');
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      const ph = await shrinkPhoto(file.files[0], 1400, 420000), id = newKey();
      if (deviceId === 'demo') await db.set(`${P}/certs/${id}`, { title: title.value.trim() || 'Certificate', thumb: ph.thumb, full: ph.full, w: ph.w, h: ph.h, added: TIMESTAMP });
      else {
        await db.set(`certImg/${deviceId}/${id}`, ph.full);
        await db.set(`${P}/certs/${id}`, { title: title.value.trim() || 'Certificate', thumb: ph.thumb, w: ph.w, h: ph.h, added: TIMESTAMP });
      }
      toast('Certificate saved');
      if (backTo && (S.edit || typeof backTo === 'object')) openSheet('certpick', backTo); else openSheet('certs');
    } catch (e) { toast('Could not save: ' + e.message); btn.disabled = false; btn.textContent = 'Add certificate'; }
  } });
  put(body, h('h2', { text: 'Certificates' }),
    h('p', { class: 'muted', text: 'Take a clear photo of a certificate or diploma. It is shrunk to a small copy and kept with this plant only, never on the website. Then hang it in a certificate frame while decorating, and tap the frame to see it big.' }),
    h('label', { class: 'f', text: 'Caption under the frame' }), title,
    h('label', { class: 'f', text: 'Photo' }), file, h('p', {}, btn));
  if (certs.length) put(body, h('h3', { text: 'Saved' }), h('ul', { class: 'list' }, certs.map(([id, c]) => h('li', {},
    h('img', { class: 'thumb', src: c.thumb, alt: '', onclick: () => openSheet('certview', id) }), h('div', { class: 'grow' }, h('b', { text: c.title || 'Certificate' })),
    h('button', { class: 'btn small', text: 'Delete', onclick: async () => {
      if (!confirm('Delete this certificate photo? Frames that show it will be emptied.')) return;
      const up = { [`certs/${id}`]: null };
      for (const [k, pl] of Object.entries(home().placed || {})) if (pl && pl.cert === id) up[`home/placed/${k}/cert`] = null;
      await db.update(P, up); if (deviceId !== 'demo') await db.remove(`certImg/${deviceId}/${id}`).catch(() => {});
      openSheet('certs');
    } })))));
  return () => { if (!btn.disabled && Object.keys(S.dev.certs || {}).length !== n) openSheet('certs', backTo); };
};

SHEETS.holiday = (body, hd) => {
  const h0 = hd.holiday, her = settings().herName;
  const got = [...CAT.items.values()].filter(it => it.unlock === hd.key).map(it => it.name.toLowerCase());
  put(body, h('h2', { text: h0.greet + (her ? ' ' + her + '!' : '') }),
    h('p', { text: hd.eve ? `${hd.name} starts tonight.` : `It's ${hd.name}.` }),
    h('p', { text: h0.home }),
    got.length ? h('p', { class: 'muted', text: 'New in your decor: ' + got.join(', ') + '.' }) : null,
    h('p', {}, h('button', { class: 'btn primary', text: 'Decorate now', onclick: () => { startDecor(); openSheet('decor', 'holiday'); } })));
  S.wiggleUntil = Date.now() + 1500;
};

SHEETS.menu = body => {
  const item = (label, sub, go) => h('li', { class: 'pick', onclick: go }, h('div', { class: 'grow' }, h('b', { text: label }), h('div', { class: 'muted', text: sub })), '›');
  const p = profile(), ports = L.portList(live(), settings());
  let taps = 0;
  put(body, h('h2', { text: 'Menu' }), h('ul', { class: 'list' },
    item('Choose plant', p.name, () => openSheet('plants')),
    item('Watering and care settings', hasPump() ? `Water to ${p.target}%, max ${p.maxSecs} s` : `Thirsty below ${p.min}%, too wet above ${p.max}%`, () => openSheet('plantset')),
    ports.length > 1 ? item('Sensor ports', `${ports.filter(x => x.on).length} of ${ports.length} have a sensor plugged in`, () => openSheet('ports')) : null,
    item('Care guides', 'Indoor and outdoor plants: watering, light, pets and more', () => openSheet('guides')),
    item('Names', `${settings().petName || 'Sprout'}`, () => openSheet('names')),
    item('Certificates', 'Photos for the certificate frames', () => openSheet('certs')),
    item('Phone alerts', 'Get a ping when the plant needs you', () => openSheet('alerts')),
    item('Weather in the window', settings().place ? settings().place.name : 'Off. Pick a town for real rain, snow and wind', () => openSheet('weather')),
    writer() ? item('Write love notes', 'Writer mode', () => openSheet('writer')) : null,
    item('Plant code', deviceId === 'demo' ? 'Demo plant' : 'Pair another phone', () => openSheet('code')),
    item('Help', 'Sensor check and tips', () => openSheet('help'))),
    h('p', { class: 'muted', text: `Plant Buddy ${VERSION}`, onclick: () => { if (++taps === 5) { localStorage.setItem('pb.writer', writer() ? '0' : '1'); toast(writer() ? 'Writer mode on' : 'Writer mode off'); openSheet('menu'); } } }));
};

SHEETS.plants = body => {
  const cur = settings().plant, w = whereOf(cur);
  put(body, h('h2', { text: 'Which plant is it?' }),
    plantBrowser({ tab: cur === 'custom' ? 'all' : w.main, cur, withCustom: true, numbers: true, onPick: async pl => {
      if (await saveSettings({ plant: pl.key, custom: null, target: null, maxSecs: settings().maxSecs ?? null })) { toast(pl.name + ' picked'); closeSheet(); }
    } }));
};

SHEETS.plantset = body => {
  const s = settings(), p = profile();
  const vals = { min: p.min, max: p.max, target: p.target, maxSecs: p.maxSecs, burstSecs: +s.burstSecs || 3, soakSecs: +s.soakSecs || 20,
    cooldownMin: +s.cooldownMin || 30, feedDays: p.feedDays, rotateDays: p.rotateDays, repotMonths: p.repotMonths };
  const slider = (key, label, min, max, unit, help) => {
    const out = h('b', { text: vals[key] + unit });
    const r = h('input', { type: 'range', min, max, value: vals[key], oninput: () => { vals[key] = +r.value; out.textContent = r.value + unit; } });
    return [h('label', { class: 'f' }, label + ': ', out), r, help ? h('div', { class: 'muted', text: help }) : null];
  };
  put(body, h('h2', { text: 'Watering and care' }), h('p', { class: 'muted', text: `Starting values come from ${p.name}.` }),
    hasPump() ? [h('h3', { text: 'Watering' }),
      slider('target', 'Stop watering at', 10, 95, '%', 'The pump stops once the soil reads this.'),
      slider('maxSecs', 'Max watering time', 2, 30, ' s', 'Total pumping time. It always stops here, even if the target is not reached.'),
      slider('burstSecs', 'Each sip', 1, 5, ' s'),
      slider('soakSecs', 'Soak time between sips', 10, 60, ' s', 'The sensor needs a moment to feel the water.'),
      slider('cooldownMin', 'Rest between waterings', 10, 240, ' min')] : null,
    h('h3', { text: 'Mood' }),
    slider('min', 'Thirsty below', 0, 80, '%'),
    slider('max', 'Too wet above', 20, 100, '%'),
    h('h3', { text: 'Care jobs' }),
    slider('feedDays', 'Plant food every', 7, 90, ' days'),
    slider('rotateDays', 'Turn the pot every', 0, 60, ' days', '0 = never'),
    slider('repotMonths', 'Bigger pot every', 6, 48, ' months'),
    h('p', { class: 'row' },
      h('button', { class: 'btn primary', text: 'Save', onclick: async () => {
        if (vals.max <= vals.min + 5) return toast('"Too wet" needs to be above "Thirsty"');
        const custom = { min: vals.min, max: vals.max, feedDays: vals.feedDays, rotateDays: vals.rotateDays, repotMonths: vals.repotMonths };
        if (await saveSettings({ custom, target: vals.target, maxSecs: vals.maxSecs, burstSecs: vals.burstSecs, soakSecs: vals.soakSecs, cooldownMin: vals.cooldownMin })) { toast('Saved'); closeSheet(); }
      } }),
      h('button', { class: 'btn', text: 'Plant defaults', onclick: async () => { if (await saveSettings({ custom: null, target: null })) openSheet('plantset'); } })));
};

SHEETS.names = body => {
  const s = settings();
  const pet = h('input', { value: s.petName || '', maxlength: 12 }), her = h('input', { value: s.herName || '', maxlength: 24 }), from = h('input', { value: s.fromName || '', maxlength: 24 });
  put(body, h('h2', { text: 'Names' }),
    h('label', { class: 'f', text: "Pet's name" }), pet,
    h('label', { class: 'f', text: 'Your name (for the morning hello)' }), her,
    h('label', { class: 'f', text: 'Love notes are from' }), from,
    h('p', {}, h('button', { class: 'btn primary', text: 'Save', onclick: async () => { if (await saveSettings({ petName: pet.value.trim() || 'Sprout', herName: her.value.trim(), fromName: from.value.trim() })) { toast('Saved'); closeSheet(); } } })));
};

SHEETS.alerts = body => {
  const s = settings(), a = { dry: true, wet: true, care: true, water: true, ...(s.alerts || {}) };
  const topic = s.ntfyTopic || defaultSettings().ntfyTopic;
  const box = (k, label) => { const c = h('input', { type: 'checkbox', style: 'width:auto' }); c.checked = !!a[k]; c.onchange = () => { a[k] = c.checked; saveSettings({ alerts: a, ntfyTopic: topic }); }; return h('label', { class: 'row', style: 'margin:6px 0' }, c, label); };
  put(body, h('h2', { text: 'Phone alerts' }),
    h('p', { text: 'The plant sends free alerts through the ntfy app, even when this app is closed.' }),
    h('ol', {}, h('li', { text: 'Install "ntfy" from the App Store or Google Play.' }),
      h('li', {}, 'Tap + and subscribe to this topic: ', h('b', { text: topic })),
      h('li', { text: 'Allow notifications.' })),
    h('p', { class: 'muted', text: 'Anyone who knows the topic name can read the alerts, so keep it to yourselves.' }),
    box('dry', 'Thirsty'), box('wet', 'Too wet'), box('water', 'Watering done'), box('care', 'Care jobs (food, turning, repotting)'),
    h('p', { class: 'row' },
      h('button', { class: 'btn', text: 'Copy topic', onclick: () => navigator.clipboard?.writeText(topic).then(() => toast('Copied')) }),
      h('button', { class: 'btn primary', text: 'Send a test', onclick: async () => {
        await saveSettings({ ntfyTopic: topic, alerts: a });
        try { const r = await fetch('https://ntfy.sh/' + encodeURIComponent(topic), { method: 'POST', body: `Hi from ${s.petName || 'Sprout'}! Alerts are working.`, headers: { Title: 'Plant Buddy' } }); toast(r.ok ? 'Sent! Check ntfy.' : 'ntfy said ' + r.status); } catch (e) { toast('Could not reach ntfy'); }
      } })));
};

SHEETS.weather = body => {
  const pl = settings().place, q = h('input', { type: 'search', placeholder: 'Town or city' }), ul = h('ul', { class: 'list' });
  const wx = S.wx, now = wx ? (wx.snow ? 'Snowing' : wx.rain ? 'Raining' : 'Dry') + `, wind ${Math.round(wx.wind * 3.6)} km/h (${Math.round(wx.wind * 2.237)} mph)` : null;
  put(body, h('h2', { text: 'Weather in the window' }),
    h('p', { class: 'muted', text: 'Pick a town and the window shows its real weather: rain, snow, and the little tree blowing on windy days. December always has a bit of snow. The weather comes from Open-Meteo, a free weather service, and only the town\'s position is sent.' }),
    pl ? h('div', { class: 'card' }, h('b', { text: pl.name }), h('div', { class: 'muted', text: now ? 'Right now: ' + now : 'Checking the weather...' })) : null,
    q, h('p', {}, h('button', { class: 'btn', text: 'Search', onclick: async () => {
      const v = q.value.trim(); if (!v) return;
      ul.innerHTML = ''; ul.append(h('li', {}, h('span', { class: 'muted', text: 'Searching...' })));
      try {
        const res = await findTown(v); ul.innerHTML = '';
        if (!res.length) ul.append(h('li', {}, h('span', { class: 'muted', text: 'No town by that name. Try a bigger city nearby.' })));
        for (const p of res) ul.append(h('li', { class: 'pick', onclick: async () => { if (await saveSettings({ place: p })) { S.wxAt = 0; toast('Weather on for ' + p.name.split(',')[0]); closeSheet(); } } }, h('div', { class: 'grow' }, h('b', { text: p.name })), '›'));
      } catch (e) { ul.innerHTML = ''; toast('Could not reach the weather service'); }
    } })), ul,
    pl ? h('p', {}, h('button', { class: 'btn small', text: 'Turn real weather off', onclick: async () => { if (await saveSettings({ place: null })) { S.wx = null; toast('Turned off'); closeSheet(); } } })) : null);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') body.querySelector('button.btn:not(.small)').click(); });
};

SHEETS.code = body => {
  const link = location.origin + location.pathname + '#d=' + deviceId;
  put(body, h('h2', { text: 'Plant code' }),
    h('p', { text: 'Open this link on another phone to see the same plant:' }),
    h('div', { class: 'card', style: 'word-break:break-all', text: deviceId === 'demo' ? 'This is the demo plant. Connect a real one below.' : link }),
    deviceId === 'demo' ? null : h('button', { class: 'btn', text: 'Copy link', onclick: () => navigator.clipboard?.writeText(link).then(() => toast('Copied')) }),
    h('p', { class: 'muted', text: 'The code works like a key, so only share it with people who should see and water the plant.' }),
    cfg ? h('p', {}, h('button', { class: 'btn small', text: 'Connect a different plant', onclick: () => { localStorage.removeItem('pb.device'); location.reload(); } })) : h('p', { class: 'muted', text: 'Add your Firebase settings to firebase-config.js to connect a real plant.' }));
};

SHEETS.help = body => {
  put(body, h('h2', { text: 'Help' }),
    h('h3', { text: 'The numbers look wrong' }),
    h('p', { text: 'Each moisture sensor needs a one-time check: hold it in the air, then stand it in a glass of water, and put the two readings in the plant sketch (DRY_MV and WET_MV in config.h, one pair per port). Readings now: ' +
      L.portList(live(), settings()).map(x => `port ${x.n} ${x.mv ?? (x.main ? live().raw : null) ?? '-'} mV`).join(', ') + '.' }),
    h('h3', { text: 'Sun time looks wrong' }),
    h('p', { text: 'The sun timer counts minutes when the light sensor reads at or above SUN_PCT (direct sun) and DAYLIGHT_PCT (daylight) in config.h. Light right now: ' + (live().light ?? '-') + '%. Check the number in shade and in sun, and set the two levels between them.' }),
    h('h3', { text: 'Watering did not start' }),
    h('p', { text: 'The pump only runs when the soil is below the stop level, the plant is online, and it has rested since the last watering. The reason is shown under "Water now".' }),
    h('h3', { text: 'Add to home screen' }),
    h('p', { text: 'iPhone: Share, then Add to Home Screen. Android: the menu, then Install app.' }));
};

function pairScreen() {
  const inp = h('input', { placeholder: 'Plant code', autocapitalize: 'off', autocomplete: 'off' });
  const box = h('div', { class: 'pair' }, h('div', { class: 'card' },
    h('h2', { text: 'Connect your plant' }),
    h('p', { text: 'Open the link that came with your plant, or type its code.' }), inp,
    h('p', { class: 'row' },
      h('button', { class: 'btn primary', text: 'Connect', onclick: () => { const v = inp.value.trim(); if (v.length >= 16) { localStorage.setItem('pb.device', v); location.reload(); } else toast('That code looks too short'); } }),
      h('button', { class: 'btn', text: 'Try the demo', onclick: () => { localStorage.setItem('pb.device', 'demo'); location.reload(); } }))));
  document.body.append(box);
  const ctx = $('#room').getContext('2d');
  S.scene = L.sceneFor(new Date()); layout();
  R.draw(ctx, { scene: S.scene, mood: 'idle', t0: 0, now: Date.now(), meter: {}, label: 'HELLO!', placed: startPlaced(), lamp: 0 });
}

boot().catch(e => { console.error(e); toast('Something went wrong: ' + e.message, 10000); });
