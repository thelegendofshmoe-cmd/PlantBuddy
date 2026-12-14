// Demo mode: a pretend plant board inside the browser, so the app can be tried with no hardware or Firebase.
// It follows the same rules as the ESP32 sketch, just faster (short bursts and soaks).
import { DAY } from './logic.js';

export function seedDemo(id, now = Date.now()) {
  const hist = {};
  for (let i = 0; i < 7 * 48; i++) {
    const t = now - i * 1800000, cyc = (i % 96) / 96;
    hist['s' + Math.floor(t / 1800000) % 336] = { t, m: Math.round(35 + 32 * cyc + Math.sin(i / 3) * 2) };
  }
  return {
    devices: {
      [id]: {
        settings: { petName: 'Sprout', herName: '', fromName: 'Joe', plant: 'pothos', noteEvery: 1 },
        live: { m: 48, raw: 2200, ts: now, motion: 0, hasLight: true, light: 60, fw: 'demo', pump: 'ready' },
        care: { start: now - 40 * DAY, fed: now - 33 * DAY, rotated: now - 3 * DAY, potted: now - 200 * DAY },
        history: hist,
        certs: { c1: { title: 'Math excellence', thumb: 'art/items/sample_certificate.jpg', full: 'art/items/sample_certificate.jpg', w: 800, h: 600, added: now } },
        notes: {
          d1: { text: 'Hi love! I made this little guy so you always have someone saying hi when you walk by.', created: now, showOn: '' },
          d2: { text: 'You make every day feel cozy. Merry Christmas!', created: now, showOn: '2026-12-25' },
          d3: { text: 'Remember to drink some water too :)', created: now },
        },
      },
    },
  };
}

export function runDemoDevice(db, id) {
  const P = `devices/${id}`;
  let m = 48, lastN = 0, lastEnd = 0, busy = false, settings = {};
  db.listen(`${P}/settings`, s => { settings = s || {}; });
  const live = extra => db.update(`${P}/live`, { m: Math.round(m), raw: Math.round(3000 - m * 17), ts: Date.now(), ...extra });
  setInterval(() => {
    if (!busy) m = Math.max(0, m - 0.25);
    live({ light: 40 + Math.round(Math.random() * 30) });
  }, 4000);
  setInterval(() => { if (Math.random() < 0.3) db.update(`${P}/live`, { motion: Date.now() }); }, 15000);
  db.listen(`${P}/water/req`, async req => {
    if (!req || !req.n || req.n === lastN || busy) return;
    lastN = req.n;
    const target = req.target ?? 60, maxMs = Math.min(30, req.maxSecs ?? 12) * 1000;
    const ack = (result, pumpMs, m0) => db.set(`${P}/water/ack`, { n: req.n, result, pumpMs, m0, m1: Math.round(m), at: Date.now() });
    if (Date.now() - lastEnd < 20000) return ack('cooldown', 0, Math.round(m));
    if (m >= target) return ack('already_wet', 0, Math.round(m));
    busy = true; const m0 = Math.round(m); let pumped = 0, result = 'max_time';
    await db.update(`${P}/live`, { pump: 'running' });
    while (pumped < maxMs) {
      const burst = Math.min(2000, maxMs - pumped);
      await db.set(`${P}/water/run`, { n: req.n, state: 'pumping', pumpMs: pumped, m: Math.round(m) });
      await sleep(burst); pumped += burst; m = Math.min(100, m + burst / 1000 * 4.5);
      await db.set(`${P}/water/run`, { n: req.n, state: 'soaking', pumpMs: pumped, m: Math.round(m) });
      await sleep(2500); await live({});
      const stop = await db.get(`${P}/water/stop`);
      if (stop === req.n) { result = 'stopped'; break; }
      if (m >= target) { result = 'target'; break; }
    }
    busy = false; lastEnd = Date.now();
    await db.set(`${P}/water/run`, null);
    await db.update(`${P}/live`, { pump: 'ready' });
    if (pumped) await db.update(`${P}/care`, { watered: Date.now() });
    ack(result, pumped, m0);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
