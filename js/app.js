// Plant Buddy phone app: the mushroom home, care, love notes, wardrobe and remote watering.
import { Renderer } from './render.js';
import { FireDB, FakeDB, TIMESTAMP } from './db.js';
import { PLANTS, LIGHT_WORDS, plantByKey } from './plants.js';
import * as L from './logic.js';
import { seedDemo, runDemoDevice } from './demo.js';

const VERSION = '1.0.0';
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

const S = { dev: {}, mood: 'idle', t0: Date.now(), blushUntil: 0, wiggleUntil: 0, heartUntil: 0, pressed: null, conn: 'connecting', gotData: false, sheet: null, lastReqN: 0 };
let db, P, R;

async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  const art = await (await fetch('art/art.json', { cache: 'no-cache' })).json();
  R = new Renderer({
    base: 'art/',
    loadImage: src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; }),
    makeCanvas: (w, hh) => Object.assign(document.createElement('canvas'), { width: w, height: hh }),
  });
  await R.load(art);
  const cv = $('#room'); cv.width = R.W; cv.height = R.H;
  layout(); addEventListener('resize', layout);
  cv.addEventListener('pointerdown', onTap);
  $('#sheet-close').onclick = closeSheet; $('#sheet-back').onclick = closeSheet;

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
  let s = Math.floor(Math.min(innerWidth * dpr / A[0], innerHeight * dpr / A[1]));
  let w = A[0] * s / dpr, hh = A[1] * s / dpr;
  if (s < 1) { const f = Math.min(innerWidth / A[0], innerHeight / A[1]); w = A[0] * f; hh = A[1] * f; }
  Object.assign($('#stage').style, { width: w + 'px', height: hh + 'px' });
  const scene = S.scene || 'day';
  document.body.style.background = `linear-gradient(${R.art.sky[scene] || '#7cc6ee'} 50%, ${R.art.soil} 50%)`;
}

// ---------- data ----------
function onData(dev) {
  S.devRaw = dev; S.dev = dev || {}; S.gotData = true;
  const d = S.dev, now = Date.now();
  if (!d.care || !d.care.start) write(`${P}/care/start`, TIMESTAMP, true);
  if (!d.settings) write(`${P}/settings`, defaultSettings(), true);
  if (!writer()) {
    const ns = L.pickNote(d.notes, d.noteState || {}, now, +(d.settings?.noteEvery || 1));
    if (JSON.stringify(ns) !== JSON.stringify(d.noteState || {})) write(`${P}/noteState`, ns, true);
  }
  const ack = d.water && d.water.ack;
  if (ack && ack.n === S.lastReqN) { S.lastReqN = 0; toast(L.RESULT_TEXT[ack.result] || ack.result, 6000); if (ack.result === 'target' || ack.result === 'max_time') S.wiggleUntil = now + 1500; }
  if (S.sheet && S.sheet.live) S.sheet.live();
}
function defaultSettings() {
  return { petName: 'Sprout', herName: '', fromName: '', plant: 'pothos', noteEvery: 1, outfit: { hat: 'auto', scarf: 'auto' },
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
const live = () => S.dev.live || {};
const care = () => S.dev.care || {};
const online = () => { const l = live(); return l.ts && Date.now() - l.ts < L.OFFLINE_MS; };
const notePending = () => { const ns = S.dev.noteState, n = S.dev.notes; return !!(ns && ns.pending && n && n[ns.pending] && !n[ns.pending].shown); };
const lastWatered = () => Math.max(care().watered || 0, 0);

// ---------- drawing ----------
function frame() {
  const now = Date.now(), date = new Date(now), p = profile(), l = live(), st = settings();
  const scene = L.sceneFor(date, lastWatered());
  if (scene !== S.scene) { S.scene = scene; layout(); }
  const mood = L.moodFor({ now, scene, live: l, profile: p, blushUntil: S.blushUntil, wiggleUntil: S.wiggleUntil });
  if (mood !== S.mood) { S.mood = mood; S.t0 = now; }
  const due = L.careDue(care(), p, now, l);
  const b = now < S.heartUntil ? { icon: 'heart' } : L.bubbleFor({ notePending: notePending() && !writer(), due, mood, now });
  const run = S.dev.water && S.dev.water.run;
  const m = typeof l.m === 'number' ? Math.round(l.m) : null;
  const name = (st.petName || 'Sprout').slice(0, 12);
  const label = !S.gotData ? 'CONNECTING...' : run ? 'WATERING ' + (run.m ?? m) + '%' : !online() ? name + ' - OFFLINE' : `${name} ${m}%`;
  const ctx = $('#room').getContext('2d');
  R.draw(ctx, { scene, mood, t0: S.t0, now, outfit: L.outfitFor(st.outfit, date), bubble: b && b.icon,
    meter: { m: run ? run.m : m, min: p.min, max: p.max, target: p.target, offline: !online() }, label,
    badge: notePending() && !writer(), pressed: S.pressed });
  statusLine();
  greet(now);
  requestAnimationFrame(frame);
}
let lastStatus = '';
function statusLine() {
  const l = live();
  let t = '';
  if (S.conn === 'offline') t = 'No connection to the cloud, retrying...';
  else if (S.gotData && !l.ts) t = 'Waiting for the plant to check in';
  else if (S.gotData && !online()) t = 'Plant last seen ' + L.fmtAgo(Date.now() - l.ts);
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
  setTimeout(() => { say(`${hi}${her ? ', ' + her : ''}!`); S.wiggleUntil = Date.now() + 1500; }, 600);
}

// ---------- taps ----------
function onTap(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * R.art.canvas[0], y = (e.clientY - r.top) / r.height * R.art.canvas[1];
  const hit = R.hit(x, y);
  if (!hit) return;
  if (hit !== 'pet') { S.pressed = hit; setTimeout(() => S.pressed = null, 160); }
  if (hit === 'pet') {
    const b = L.bubbleFor({ notePending: notePending() && !writer(), due: L.careDue(care(), profile(), Date.now(), live()), mood: S.mood, now: Date.now() });
    if (b) return openSheet(b.open);
    S.wiggleUntil = Date.now() + 1300; S.heartUntil = Date.now() + 2200;
    return;
  }
  openSheet(hit);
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
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet-back').hidden = true; S.sheet = null; }

SHEETS.care = body => {
  const wrap = h('div');
  body.append(h('h2', { text: `${settings().petName || 'Sprout'}'s care` }), wrap);
  const draw = () => {
    const p = profile(), l = live(), c = care(), run = S.dev.water && S.dev.water.run, ack = S.dev.water && S.dev.water.ack;
    const m = typeof l.m === 'number' ? Math.round(l.m) : null;
    wrap.innerHTML = '';
    wrap.append(
      h('div', { class: 'row' }, h('div', { class: 'big', text: m === null ? '--' : m + '%' }),
        h('div', { class: 'grow' }, h('b', { text: L.soilWord(m, p) }), h('div', { class: 'muted', text: l.ts ? 'Checked ' + L.fmtAgo(Date.now() - l.ts) : 'No reading yet' }))),
      bar(m, p),
      h('p', { class: 'muted', text: `Happy between ${p.min}% and ${p.max}%. Watering stops at ${p.target}%.` }),
    );
    const ch = h('canvas', { class: 'chart', width: 600, height: 260 });
    wrap.append(h('h3', { text: 'Last 7 days' }), ch); chart(ch, p);

    const pumpCard = h('div', { class: 'card' }, h('b', { text: 'Water from here' }));
    if (run) {
      pumpCard.append(h('p', { text: `${run.state === 'soaking' ? 'Letting it soak in' : 'Pumping'}... soil ${run.m}% (target ${p.target}%), pumped ${(run.pumpMs / 1000).toFixed(0)} of ${p.maxSecs} s` }),
        h('button', { class: 'btn red', text: 'Stop watering', onclick: () => write(`${P}/water/stop`, run.n) }));
    } else {
      pumpCard.append(h('p', { class: 'muted', text: `Gives short sips and checks the soil between them. Stops at ${p.target}% or after ${p.maxSecs} s of pumping, whichever comes first.` }));
      const btn = h('button', { class: 'btn primary', text: 'Water now', onclick: () => waterNow(btn) });
      if (!online()) { btn.disabled = true; pumpCard.append(h('p', { class: 'muted', text: 'The plant is offline right now.' })); }
      pumpCard.append(btn);
      if (S.lastReqN) pumpCard.append(h('p', { class: 'muted', text: 'Sent. Waiting for the plant to start...' }));
    }
    if (ack && ack.at) pumpCard.append(h('p', { class: 'muted', text: `Last time (${L.fmtAgo(Date.now() - ack.at)}): ${L.RESULT_TEXT[ack.result] || ack.result}` + (ack.pumpMs ? `. Pumped ${(ack.pumpMs / 1000).toFixed(0)} s, soil ${ack.m0}% to ${ack.m1}%.` : '.') }));
    wrap.append(pumpCard);
    wrap.append(h('button', { class: 'btn small', text: 'I watered it by hand', onclick: () => { write(`${P}/care/watered`, TIMESTAMP); toast('Noted, thank you!'); } }));

    const next = L.nextCareDates(c, p, Date.now()), dueKinds = new Set(L.careDue(c, p, Date.now(), l).map(j => j.kind));
    const job = (label, key, kind, when, extra) => h('li', {}, h('div', { class: 'grow' }, h('b', { text: label }), ' ',
      when === null ? h('span', { class: 'muted', text: extra || 'not needed now' }) : dueKinds.has(kind) ? h('span', { class: 'tag due', text: 'due' }) : h('span', { class: 'muted', text: 'next ' + fmtDate(when) })),
      when === null ? null : h('button', { class: 'btn small', text: 'Done', onclick: () => { write(`${P}/care/${key}`, TIMESTAMP); toast('Nice! ' + label + ' done.'); } }));
    wrap.append(h('h3', { text: 'Care jobs' }), h('ul', { class: 'list' },
      job('Plant food', 'fed', 'feed', next.feed, 'resting for winter'),
      job('Turn the pot', 'rotated', 'light', next.rotate, 'best left still'),
      job('Bigger pot', 'repotted', 'repot', next.repot)));
    if (l.hasLight) wrap.append(h('p', { class: 'muted', text: `Light right now: ${l.light}%. Likes: ${LIGHT_WORDS[p.light]}.` }));
    else wrap.append(h('p', { class: 'muted', text: `Light: ${LIGHT_WORDS[p.light]}.` }));
    wrap.append(h('p', { class: 'muted', text: p.tip }));
  };
  draw();
  return draw;
};
function bar(m, p) {
  const el = h('div', { class: 'progress' }, h('i', { style: `width:${m ?? 0}%;background:${m < p.min ? '#e0a33a' : m > p.max ? '#3d63b8' : '#4fa3d9'}` }));
  for (const v of [p.min, p.max]) el.append(h('b', { style: `left:${v}%;background:#3d7052` }));
  el.append(h('b', { style: `left:${p.target}%` }));
  return el;
}
function chart(cv, p) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, now = Date.now();
  const pts = Object.values(S.dev.history || {}).filter(x => x && now - x.t < 7 * L.DAY).sort((a, b) => a.t - b.t);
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

SHEETS.notes = body => {
  const d = S.dev, st = settings(), notes = d.notes || {};
  body.append(h('h2', { text: 'Love notes' }));
  if (writer()) {
    body.append(h('p', { class: 'muted', text: 'Writer mode is on for this phone, so opening notes here never uses them up.' }),
      h('button', { class: 'btn primary', text: 'Write and manage notes', onclick: () => openSheet('writer') }));
  } else if (notePending()) {
    const k = d.noteState.pending, n = notes[k];
    body.append(noteCard(n, st));
    db.update(`${P}`, { [`notes/${k}/shown`]: TIMESTAMP, noteState: { ...d.noteState, pending: null, last: Date.now() } }).catch(() => {});
    S.blushUntil = Date.now() + 7000; S.heartUntil = Date.now() + 7000;
  } else {
    body.append(h('p', { text: 'No new note right now. Check back tomorrow.' }));
  }
  const read = Object.entries(notes).filter(([, n]) => n.shown).sort((a, b) => b[1].shown - a[1].shown);
  if (read.length) {
    body.append(h('h3', { text: 'Read again' }), h('ul', { class: 'list' }, read.map(([, n]) =>
      h('li', { class: 'pick', onclick: () => { const b = $('#sheet-body'); b.innerHTML = ''; b.append(h('h2', { text: 'Love note' }), noteCard(n, st), h('p', {}, h('button', { class: 'btn small', text: 'Back', onclick: () => openSheet('notes') }))); } },
        h('div', { class: 'grow' }, n.text.length > 60 ? n.text.slice(0, 60) + '...' : n.text), h('span', { class: 'muted', text: fmtDate(n.shown) })))));
  }
};
const noteCard = (n, st) => h('div', { class: 'note' }, n.text, st.fromName ? h('div', { class: 'from', text: '- ' + st.fromName }) : null);

SHEETS.writer = body => {
  const notes = S.dev.notes || {}, st = settings();
  const ta = h('textarea', { placeholder: 'Write something sweet...' , maxlength: 500 });
  const date = h('input', { type: 'date' });
  body.append(h('h2', { text: 'Write love notes' }),
    h('p', { class: 'muted', text: 'She gets one new note at a time, picked at random, with a red dot on the envelope. A note with a date waits for that day.' }),
    ta, h('label', { class: 'f', text: 'Show on a certain day (optional)' }), date,
    h('p', {}, h('button', { class: 'btn primary', text: 'Add note', onclick: async () => {
      const text = ta.value.trim(); if (!text) return;
      try { await db.push(`${P}/notes`, { text, showOn: date.value || '', created: TIMESTAMP }); toast('Note saved'); openSheet('writer'); } catch (e) { toast('Could not save: ' + e.message); }
    } })),
    h('label', { class: 'f', text: 'A new note every' }),
    seg([['1', '1 day'], ['2', '2 days'], ['3', '3 days'], ['7', 'week']], String(st.noteEvery || 1), v => saveSettings({ noteEvery: +v })));
  const list = Object.entries(notes).sort((a, b) => (b[1].created || 0) - (a[1].created || 0));
  const waiting = list.filter(([, n]) => !n.shown).length;
  body.append(h('h3', { text: `Your notes (${waiting} waiting, ${list.length - waiting} read)` }),
    h('ul', { class: 'list' }, list.map(([k, n]) => h('li', {},
      h('div', { class: 'grow' }, n.text, h('div', { class: 'muted', text: n.shown ? 'Read ' + fmtDate(n.shown) : n.showOn ? 'Waiting for ' + n.showOn : 'Waiting' })),
      h('button', { class: 'btn small', text: 'Delete', onclick: async () => { if (confirm('Delete this note?')) { await db.remove(`${P}/notes/${k}`); openSheet('writer'); } } })))));
};

function seg(opts, cur, onPick) {
  const el = h('div', { class: 'seg' });
  for (const [v, label] of opts) el.append(h('button', { class: v === cur ? 'on' : '', text: label, onclick: () => { [...el.children].forEach(b => b.className = ''); el.children[opts.findIndex(o => o[0] === v)].className = 'on'; onPick(v); } }));
  return el;
}

SHEETS.wardrobe = body => {
  const o = settings().outfit || {};
  const pick = part => seg([['auto', 'December'], ['on', 'Always'], ['off', 'Off']], o[part] || 'auto',
    v => saveSettings({ outfit: { ...(settings().outfit || {}), [part]: v } }));
  body.append(h('h2', { text: 'Wardrobe' }),
    h('label', { class: 'f', text: 'Santa hat' }), pick('hat'),
    h('label', { class: 'f', text: 'Striped scarf' }), pick('scarf'),
    h('p', { class: 'muted', text: 'December means it goes on for the holidays by itself. More outfits can be added later.' }));
};

SHEETS.menu = body => {
  const item = (label, sub, go) => h('li', { class: 'pick', onclick: go }, h('div', { class: 'grow' }, h('b', { text: label }), h('div', { class: 'muted', text: sub })), '›');
  const p = profile();
  let taps = 0;
  body.append(h('h2', { text: 'Menu' }), h('ul', { class: 'list' },
    item('Choose plant', p.name, () => openSheet('plants')),
    item('Watering and care settings', `Water to ${p.target}%, max ${p.maxSecs} s`, () => openSheet('plantset')),
    item('Names', `${settings().petName || 'Sprout'}`, () => openSheet('names')),
    item('Phone alerts', 'Get a ping when the plant needs you', () => openSheet('alerts')),
    writer() ? item('Write love notes', 'Writer mode', () => openSheet('writer')) : null,
    item('Plant code', deviceId === 'demo' ? 'Demo plant' : 'Pair another phone', () => openSheet('code')),
    item('Help', 'Sensor check and tips', () => openSheet('help'))),
    h('p', { class: 'muted', text: `Plant Buddy ${VERSION}`, onclick: () => { if (++taps === 5) { localStorage.setItem('pb.writer', writer() ? '0' : '1'); toast(writer() ? 'Writer mode on' : 'Writer mode off'); openSheet('menu'); } } }));
};

SHEETS.plants = body => {
  const cur = settings().plant;
  const q = h('input', { type: 'search', placeholder: 'Search plants' });
  const ul = h('ul', { class: 'list' });
  const fill = () => {
    ul.innerHTML = '';
    for (const pl of PLANTS.filter(x => x.name.toLowerCase().includes(q.value.toLowerCase())))
      ul.append(h('li', { class: 'pick' + (pl.key === cur ? ' on' : ''), onclick: async () => {
        if (await saveSettings({ plant: pl.key, custom: null, target: null, maxSecs: settings().maxSecs ?? null })) { toast(pl.name + ' picked'); closeSheet(); }
      } }, h('div', { class: 'grow' }, h('b', { text: pl.name }), h('div', { class: 'muted', text: `${LIGHT_WORDS[pl.light]}. Happy at ${pl.min}-${pl.max}%.` }))));
  };
  q.oninput = fill; fill();
  body.append(h('h2', { text: 'Which plant is it?' }), q, ul);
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
  body.append(h('h2', { text: 'Watering and care' }), h('p', { class: 'muted', text: `Starting values come from ${p.name}.` }),
    h('h3', { text: 'Watering' }),
    slider('target', 'Stop watering at', 10, 95, '%', 'The pump stops once the soil reads this.'),
    slider('maxSecs', 'Max watering time', 2, 30, ' s', 'Total pumping time. It always stops here, even if the target is not reached.'),
    slider('burstSecs', 'Each sip', 1, 5, ' s'),
    slider('soakSecs', 'Soak time between sips', 10, 60, ' s', 'The sensor needs a moment to feel the water.'),
    slider('cooldownMin', 'Rest between waterings', 10, 240, ' min'),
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
  body.append(h('h2', { text: 'Names' }),
    h('label', { class: 'f', text: "Pet's name" }), pet,
    h('label', { class: 'f', text: 'Your name (for the morning hello)' }), her,
    h('label', { class: 'f', text: 'Love notes are from' }), from,
    h('p', {}, h('button', { class: 'btn primary', text: 'Save', onclick: async () => { if (await saveSettings({ petName: pet.value.trim() || 'Sprout', herName: her.value.trim(), fromName: from.value.trim() })) { toast('Saved'); closeSheet(); } } })));
};

SHEETS.alerts = body => {
  const s = settings(), a = { dry: true, wet: true, care: true, water: true, ...(s.alerts || {}) };
  const topic = s.ntfyTopic || defaultSettings().ntfyTopic;
  const box = (k, label) => { const c = h('input', { type: 'checkbox', style: 'width:auto' }); c.checked = !!a[k]; c.onchange = () => { a[k] = c.checked; saveSettings({ alerts: a, ntfyTopic: topic }); }; return h('label', { class: 'row', style: 'margin:6px 0' }, c, label); };
  body.append(h('h2', { text: 'Phone alerts' }),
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

SHEETS.code = body => {
  const link = location.origin + location.pathname + '#d=' + deviceId;
  body.append(h('h2', { text: 'Plant code' }),
    h('p', { text: 'Open this link on another phone to see the same plant:' }),
    h('div', { class: 'card', style: 'word-break:break-all', text: deviceId === 'demo' ? 'This is the demo plant. Connect a real one below.' : link }),
    deviceId === 'demo' ? null : h('button', { class: 'btn', text: 'Copy link', onclick: () => navigator.clipboard?.writeText(link).then(() => toast('Copied')) }),
    h('p', { class: 'muted', text: 'The code works like a key, so only share it with people who should see and water the plant.' }),
    cfg ? h('p', {}, h('button', { class: 'btn small', text: 'Connect a different plant', onclick: () => { localStorage.removeItem('pb.device'); location.reload(); } })) : h('p', { class: 'muted', text: 'Add your Firebase settings to firebase-config.js to connect a real plant.' }));
};

SHEETS.help = body => {
  body.append(h('h2', { text: 'Help' }),
    h('h3', { text: 'The numbers look wrong' }),
    h('p', { text: 'The moisture sensor needs a one-time check: hold it in the air, then in a glass of water, and put the two readings in the plant sketch (DRY_RAW and WET_RAW). Raw reading now: ' + (live().raw ?? '-') + '.' }),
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
  R.draw(ctx, { scene: L.sceneFor(new Date()), mood: 'idle', t0: 0, now: Date.now(), meter: {}, label: 'HELLO!' });
}

boot().catch(e => { console.error(e); toast('Something went wrong: ' + e.message, 10000); });
