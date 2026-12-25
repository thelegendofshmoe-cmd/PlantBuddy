// Draws the mushroom home, the pet, bubbles and the pixel UI into one canvas.
// Works in the browser and in Node (tools/render-test.mjs passes its own image loader and canvas maker).

// 3x5 pixel font (each glyph = 5 rows of 3 bits)
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', '%': '101001010100101', '.': '000000000000010', '-': '000000111000000', "'": '010010000000000',
  '!': '010010010000010', '?': '110001010000010', ':': '000010000010000', ' ': '000000000000000', '+': '000010111010000',
  '/': '001001010100100', '&': '010101010101011', '*': '000101010101000',
};

import { drawOrder, sizeOf, coverCrop, ROOM, petBox, petScaleOf } from './decor.js';
import { drawWeather, drawRoomLight } from './weather.js';

export class Renderer {
  constructor({ base = 'art/', loadImage, makeCanvas }) {
    this.base = base; this.loadImage = loadImage; this.makeCanvas = makeCanvas;
    this.img = {}; this.art = null; this.k = 1; this.cache = new Map(); this.alpha = new Map();
  }
  async load(art, catalog = null) {
    this.art = art; this.catalog = catalog;
    const files = new Set(Object.values(art.rooms));
    for (const a of Object.values(art.pet)) { files.add(a.file); if (a.blink) files.add(a.blink); for (const f of a.look || []) files.add(f); }
    for (const b of Object.values(art.bubbles)) files.add(b.file);
    files.add(art.ui.meter.file); files.add(art.ui.badge.file);
    if (art.weather && art.weather.mask) files.add(art.weather.mask);
    for (const b of art.ui.buttons) files.add(b.file);
    if (catalog) for (const it of catalog.items.values()) for (const f of this.itemFiles(it)) files.add(f);
    await Promise.all([...files].map(async f => {
      try { this.img[f] = await this.loadImage(this.base + f); } catch (e) { console.warn('missing art', f); }
    }));
    const day = this.img[art.rooms.day];
    let k = day ? Math.max(1, Math.round(day.width / art.canvas[0])) : 1;
    // A detailed item picture (2x, 4x...) raises the drawing resolution so it keeps its detail.
    if (catalog) for (const it of catalog.items.values()) {
      const im = this.img[it.file]; if (!im) continue;
      const [w] = sizeOf(it, im); k = Math.max(k, Math.min(6, Math.round(im.width / w)));
    }
    this.k = k;
    this.W = art.canvas[0] * this.k; this.H = art.canvas[1] * this.k;
    const pad = art.pet_pad || [0, 0];
    this.cell = this.makeCanvas(Math.ceil((art.frame[0] + 2 * pad[0]) * this.k * 2), Math.ceil((art.frame[1] + pad[1]) * this.k * 2));   // room for the pet at 2x
  }
  itemFiles(it) {
    const out = [it.file];
    if (it.fileOn) out.push(it.fileOn);
    if (it.candles) for (let n = 0; n <= 8; n++) out.push(it.candles.replace('{n}', n));
    return out;
  }
  size(it) { return sizeOf(it, this.img[it.file]); }
  order(placed, withPet = true) { return this.catalog ? drawOrder(placed, this.catalog, it => this.size(it), withPet) : (withPet ? [{ pet: true }] : []); }
  // frame index for an animation that started at t0
  frameAt(mood, t0, now) {
    const a = this.art.pet[mood]; if (!a) return 0;
    const seq = a.order, total = seq.reduce((s, i) => s + a.ms[i], 0);
    let t = now - t0;
    if (!a.loop && t >= total) return seq[seq.length - 1];
    t %= total;
    for (const i of seq) { if (t < a.ms[i]) return i; t -= a.ms[i]; }
    return seq[0];
  }
  _blit(ctx, file, x, y, w, h, sx, sy, sw, sh) {   // x,y,w,h in art pixels
    const im = this.img[file]; if (!im) return;
    const k = this.k;
    if (sw === undefined) ctx.drawImage(im, x * k, y * k, w * k, h * k);
    else ctx.drawImage(im, sx, sy, sw, sh, x * k, y * k, w * k, h * k);
  }
  // A copy of a picture with the scene's light on it (dimmer and bluer at night), made once and kept.
  tinted(file, scene) {
    const im = this.img[file], t = this.art.tint && this.art.tint[scene];
    if (!im || !t || (t[0] === 1 && t[1] === 1 && t[2] === 1 && !t[3] && !t[4] && !t[5])) return im;
    const key = file + '|' + scene;
    if (this.cache.has(key)) return this.cache.get(key);
    const c = this.makeCanvas(im.width, im.height), x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    try {
      const d = x.getImageData(0, 0, im.width, im.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        p[i] = Math.min(255, p[i] * t[0] + (t[3] || 0)); p[i + 1] = Math.min(255, p[i + 1] * t[1] + (t[4] || 0)); p[i + 2] = Math.min(255, p[i + 2] * t[2] + (t[5] || 0));
      }
      x.putImageData(d, 0, 0);
    } catch (e) { /* pictures from another site can't be read; draw them as they are */ return im; }
    this.cache.set(key, c);
    return c;
  }
  _alphaAt(file, px, py) {   // is the picture solid at this pixel of its own?
    let a = this.alpha.get(file);
    if (a === undefined) {
      const im = this.img[file]; a = null;
      if (im) try { const c = this.makeCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); a = { w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data }; } catch (e) { a = null; }
      this.alpha.set(file, a);
    }
    if (!a) return true;
    const ix = Math.floor(px), iy = Math.floor(py);
    if (ix < 0 || iy < 0 || ix >= a.w || iy >= a.h) return false;
    return a.d[(iy * a.w + ix) * 4 + 3] > 40;
  }
  _itemFile(e, st) {
    const it = e.it;
    if (it.candles && st.candles != null) return it.candles.replace('{n}', st.candles);
    if (it.fileOn && st.lamp > 0) return it.fileOn;
    return it.file;
  }
  _drawItem(ctx, e, st) {
    const k = this.k, file = this._itemFile(e, st);
    const lit = file === e.it.fileOn;
    const im = lit ? this.img[file] : this.tinted(file, st.scene);
    if (!im) return;
    ctx.save();
    if (e.flip) { ctx.translate((e.x0 * 2 + e.w) * k, 0); ctx.scale(-1, 1); }
    ctx.drawImage(im, e.x0 * k, e.y0 * k, e.w * k, e.h * k);
    ctx.restore();
    if (e.it.kind === 'certificate' && e.it.doc) {
      const rx = e.w / (e.bw || e.w), ry = e.h / (e.bh || e.h), d0 = e.it.doc;
      const dx = Math.round(d0[0] * rx), dy = Math.round(d0[1] * ry), dw = Math.round(d0[2] * rx), dh = Math.round(d0[3] * ry);
      const th = st.thumbs && e.cert && st.thumbs[e.cert];
      const fx = e.flip ? e.w - dx - dw : dx;
      if (th && th.width) {
        const [sx, sy, sw, sh] = coverCrop(th.width, th.height, dw, dh);
        ctx.drawImage(th, sx, sy, sw, sh, (e.x0 + fx) * k, (e.y0 + dy) * k, dw * k, dh * k);
        const t = this.art.tint && this.art.tint[st.scene];
        if (t && (t[0] < 1 || t[1] < 1 || t[2] < 1)) {
          ctx.save(); ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = `rgb(${Math.round(t[0] * 255)},${Math.round(t[1] * 255)},${Math.round(t[2] * 255)})`;
          ctx.fillRect((e.x0 + fx) * k, (e.y0 + dy) * k, dw * k, dh * k); ctx.restore();
        }
      }
      const c = st.certs && e.cert && st.certs[e.cert];
      if (c && c.title) this._plaque(ctx, c.title, e, st);
    }
  }
  // A small brass plate under a certificate frame with its title, in a font half the room's pixel size.
  _plaque(ctx, title, e, st) {
    const k = this.k, s = Math.max(1, Math.round(k * 2 / 3));
    const max = Math.max(4, Math.floor(((e.w + 14) * k / s + 1) / 4));
    const chars = String(title).toUpperCase().split('').filter(ch => FONT[ch] !== undefined);
    while (chars.length > max) chars.pop();
    while (chars.length && chars[chars.length - 1] === ' ') chars.pop();
    if (!chars.length) return;
    const tw = (chars.length * 4 - 1) * s, pw = tw + 6 * s, ph = 9 * s;
    const x0 = Math.round((e.x0 + e.w / 2) * k - pw / 2), y0 = Math.round((e.y0 + e.h) * k + k);
    ctx.fillStyle = '#5a3a16'; ctx.fillRect(x0, y0, pw, ph);
    ctx.fillStyle = '#d8b25a'; ctx.fillRect(x0 + s, y0 + s, pw - 2 * s, ph - 2 * s);
    ctx.fillStyle = '#f0d58a'; ctx.fillRect(x0 + s, y0 + s, pw - 2 * s, s);
    ctx.fillStyle = '#3a2410';
    let xx = x0 + 3 * s;
    for (const ch of chars) {
      const g = FONT[ch];
      for (let i = 0; i < 15; i++) if (g[i] === '1') ctx.fillRect(xx + (i % 3) * s, y0 + 2 * s + Math.floor(i / 3) * s, s, s);
      xx += 4 * s;
    }
    const t = this.art.tint && this.art.tint[st.scene];
    if (t && (t[0] < 1 || t[1] < 1 || t[2] < 1)) {
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${Math.round(t[0] * 255)},${Math.round(t[1] * 255)},${Math.round(t[2] * 255)})`;
      ctx.fillRect(x0, y0, pw, ph); ctx.restore();
    }
  }
  _ellipse(ctx, cx, cy, rx, ry) {   // a pixel ellipse made of rows, in art pixels
    const k = this.k;
    for (let y = -Math.floor(ry); y <= Math.floor(ry); y++) {
      const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y + 0.5) * (y + 0.5) / (ry * ry))));
      if (half > 0) ctx.fillRect(Math.round(cx - half) * k, Math.round(cy + y) * k, half * 2 * k, k);
    }
  }
  _glow(ctx, x, y, level) {
    const k = this.k, A = this.art, rings = A.glow_rings || [];
    ctx.save();
    ctx.beginPath(); ctx.rect(0, A.interior[1] * k, A.canvas[0] * k, (A.interior[3] - A.interior[1] + 1) * k);
    const g = A.window_glass; ctx.rect(g[0] * k, g[1] * k, (g[2] - g[0] + 1) * k, (g[3] - g[1] + 1) * k);
    ctx.clip('evenodd');
    ctx.globalCompositeOperation = 'lighter';
    for (const [rad, r, gg, b] of rings) {
      ctx.fillStyle = `rgb(${Math.round(r * level)},${Math.round(gg * level)},${Math.round(b * level)})`;
      this._ellipse(ctx, x, y, rad, rad);
    }
    ctx.restore();
  }
  text(ctx, str, cx, y, color = '#f6ecd6', shadow = '#2e1a12') {
    const s = String(str).toUpperCase().split('').filter(c => FONT[c] !== undefined);
    const w = s.length * 4 - 1, k = this.k;
    let x = Math.round(cx - w / 2);
    const draw = (ox, oy, col) => {
      ctx.fillStyle = col;
      let xx = x + ox;
      for (const c of s) {
        const g = FONT[c];
        for (let i = 0; i < 15; i++) if (g[i] === '1') ctx.fillRect((xx + i % 3) * k, (y + oy + Math.floor(i / 3)) * k, k, k);
        xx += 4;
      }
    };
    if (shadow) { draw(1, 0, shadow); draw(-1, 0, shadow); draw(0, 1, shadow); draw(0, -1, shadow); }
    draw(0, 0, color);
    return w;
  }
  // st: {scene, mood, t0, now, bubble, meter:{m,min,max,target,offline}, label, badges, pressed,
  //      placed, sel, thumbs, lamp, candles, editing, petScale}
  draw(ctx, st) {
    const A = this.art, k = this.k, ps = petScaleOf(st.petScale), pb = petBox(A.pet_cell, ps);
    ctx.imageSmoothingEnabled = false;
    const hop = petHop(st);
    ctx.clearRect(0, 0, this.W, this.H);
    this._blit(ctx, A.rooms[st.scene] || A.rooms.day, 0, 0, A.canvas[0], A.canvas[1]);
    if (st.weather) drawWeather(this, ctx, st, st.weather);   // snow, rain and the window tree, behind everything in the room

    const order = this.order(st.placed || {});
    // soft shadows under big furniture standing on the floor, and under the pet
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgb(199,199,199)';
    for (const e of order) {
      if (e.pet) { const sh = 1 - Math.min(0.35, hop / 14); this._ellipse(ctx, pb.ax, pb.ay, 17 * ps * sh, 3.2 * Math.min(ps, 1.4) * sh); }
      else if (e.it.shadow && e.y >= ROOM.floorTop - 4) this._ellipse(ctx, e.x, e.y - 1, e.w * 0.48, 3.5 * Math.min(e.s || 1, 1.4));
    }
    ctx.restore();

    let lights = [];
    for (const e of order) {
      if (e.pet) { this._drawPet(ctx, st, pb, hop); continue; }
      this._drawItem(ctx, e, st);
      const l0 = e.it.light, src = l0 && [l0[0] * e.w / (e.bw || e.w), l0[1] * e.h / (e.bh || e.h)];
      if (src && ((e.it.candles && st.candles > 0 && st.scene !== 'day') || (!e.it.candles && st.lamp > 0)))
        lights.push([e.x0 + (e.flip ? e.w - src[0] : src[0]), e.y0 + src[1], (e.it.glow || 1) * (e.it.candles ? 1 : st.lamp) * Math.min(1.5, e.s || 1)]);
    }
    for (const [x, y, lv] of lights) this._glow(ctx, x, y, lv);
    if (st.weather && !st.editing) drawRoomLight(this, ctx, st, st.weather);   // sun through the window, a warm evening

    // thought bubble above everything in the room: a care bubble, or the one the mood's art thinks
    let bub = st.bubble && A.bubbles[st.bubble] ? [st.bubble, A.bubble_at] : null;
    if (!bub && A.pet[st.mood] && A.pet[st.mood].think) {
      const t = A.pet[st.mood].think[this.frameAt(st.mood, st.t0, st.now)];
      if (t && A.bubbles[t[0]]) bub = t;
    }
    if (bub && !st.editing) {
      const bb = A.bubbles[bub[0]], bob = st.bubble ? Math.floor(st.now / 500) % 2 : 0;
      // the bubble keeps its size and moves out with the pet's head as the pet grows
      let bx = Math.round(pb.ax + (A.pet_cell[0] + bub[1][0] - pb.ax) * ps), by = Math.round(pb.ay + (A.pet_cell[1] + bub[1][1] - pb.ay) * ps - hop);
      bx = Math.max(0, Math.min(A.canvas[0] - bb.size[0], bx)); by = Math.max(ROOM.ceiling - 20, by);
      this._blit(ctx, bb.file, bx, by - bob, bb.size[0], bb.size[1]);
    }
    // the item being moved
    if (st.sel) {
      const e = st.sel === '_pet' ? { x0: Math.round(pb.hit[0]), y0: Math.round(pb.hit[1]), w: Math.round(pb.hit[2] - pb.hit[0]), h: Math.round(pb.hit[3] - pb.hit[1]) }
        : order.find(o => o.key === st.sel);
      if (e) {
        const x0 = e.x0 - 1, y0 = e.y0 - 1, x1 = e.x0 + e.w, y1 = e.y0 + e.h, on = Math.floor(st.now / 250) % 2;
        for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) { ctx.fillStyle = (x + on) % 4 < 2 ? '#ffffff' : '#2e1a12'; ctx.fillRect(x * k, y * k, k, k); }
        for (let y = y0; y <= y1; y++) for (const x of [x0, x1]) { ctx.fillStyle = (y + on) % 4 < 2 ? '#ffffff' : '#2e1a12'; ctx.fillRect(x * k, y * k, k, k); }
      }
    }

    // moisture meter
    const M = A.ui.meter, mt = st.meter || {};
    this._blit(ctx, M.file, M.at[0], M.at[1], M.size[0], M.size[1]);
    const [x0, y0, x1, y1] = M.bar, bw = x1 - x0 + 1;
    if (typeof mt.m === 'number' && !mt.offline) {
      const fill = Math.round(bw * Math.max(0, Math.min(100, mt.m)) / 100);
      ctx.fillStyle = meterColor(mt);
      ctx.fillRect(x0 * k, y0 * k, fill * k, (y1 - y0 + 1) * k);
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x0 * k, y0 * k, fill * k, k);
    }
    ctx.fillStyle = '#3d7052';
    for (const v of [mt.min, mt.max]) if (typeof v === 'number') {
      const x = x0 + Math.round(bw * v / 100);
      ctx.fillRect(x * k, (y0 - 3) * k, k, 2 * k); ctx.fillRect(x * k, (y1 + 2) * k, k, 2 * k);
    }
    if (typeof mt.target === 'number') {
      ctx.fillStyle = '#2e1a12'; const x = x0 + Math.round(bw * mt.target / 100);
      ctx.fillRect(x * k, (y1 + 2) * k, k, k);
    }
    if (st.label) this.text(ctx, st.label, A.ui.label_at[0], A.ui.label_at[1]);

    // buttons (the decorate toolbar covers this panel while decorating)
    if (!st.editing) {
      const [bw2, bh2] = A.ui.button_size;
      for (const b of A.ui.buttons) {
        const dy = st.pressed === b.id ? 1 : 0;
        this._blit(ctx, b.file, b.c[0] - (bw2 >> 1), b.c[1] - (bh2 >> 1) + dy, bw2, bh2);
      }
      const B = A.ui.badge, badges = st.badges || (st.badge ? ['notes'] : []);
      for (const b of A.ui.buttons) if (badges.includes(b.id))
        this._blit(ctx, B.file, b.c[0] + B.offset[0], b.c[1] + B.offset[1] - (Math.floor(st.now / 600) % 2), B.size[0], B.size[1]);
    }
    return order;
  }
  _drawPet(ctx, st, pb, hop = 0) {
    const A = this.art, k = this.k, P = A.pet_pad || [0, 0];
    if (!pb) pb = petBox(A.pet_cell, 1);
    const q = k * pb.size / A.frame[0];            // device pixels per pet pixel at this size
    const sw = Math.round((A.frame[0] + 2 * P[0]) * q), sh = Math.round((A.frame[1] + P[1]) * q);
    // pet into its own cell first, so the night tint only touches the pet
    const a = A.pet[st.mood] || A.pet.idle, fi = this.frameAt(st.mood, st.t0, st.now);
    const c = this.cell.getContext('2d'); c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, this.cell.width, this.cell.height);
    const fx = st.calm ? petBlink(st.now) : petFx(st.now, hop);
    const fxFile = fx === 'blink' ? a.blink : fx === 'left' ? (a.look || [])[0] : fx === 'right' ? (a.look || [])[1] : null;
    const sheet = this.img[fxFile] || this.img[a.file];
    if (sheet) {
      const fw = sheet.width / a.frames;
      c.drawImage(sheet, fi * fw, 0, fw, sheet.height, 0, 0, sw, sh);
    }
    if (st.scene === 'night') {
      const [r, g, b, al] = A.night_tint;
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(${r},${g},${b},${al})`;
      c.fillRect(0, 0, sw, sh); c.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(this.cell, 0, 0, sw, sh, Math.round((pb.x0 - P[0] * pb.size / A.frame[0]) * k), Math.round((pb.y0 - P[1] * pb.size / A.frame[0] - hop) * k), sw, sh);
    this.petHit = pb.hit;
  }
  // Which placed item is under (x, y), front-most first. Uses the drawing order from the last frame.
  itemAt(x, y, order) {
    for (let i = order.length - 1; i >= 0; i--) {
      const e = order[i]; if (e.pet) continue;
      if (x < e.x0 || y < e.y0 || x >= e.x0 + e.w || y >= e.y0 + e.h) continue;
      const im = this.img[e.it.file]; if (!im) return e;
      let u = (x - e.x0) / e.w; if (e.flip) u = 1 - u;
      if (this._alphaAt(e.it.file, u * im.width, (y - e.y0) / e.h * im.height)) return e;
    }
    return null;
  }
  hit(x, y, editing = false) {   // x,y in art pixels
    const A = this.art;
    if (!editing) for (const b of A.ui.buttons) if ((x - b.c[0]) ** 2 + (y - b.c[1]) ** 2 <= 15 * 15) return b.id;
    const M = A.ui.meter;
    if (!editing && x >= M.at[0] && x < M.at[0] + M.size[0] && y >= M.at[1] && y < M.at[1] + M.size[1] + 10) return 'care';
    const [hx0, hy0, hx1, hy1] = this.petHit || petBox(A.pet_cell, 1).hit;
    if (x >= hx0 && x < hx1 && y >= hy0 && y < hy1) return 'pet';
    return null;
  }
}

// ---------- little bits of life for the pet ----------
// All worked out from the clock, so nothing is stored. Times in ms.
// A blink every 3 to 6 seconds (now and then a double blink).
export function petBlink(now) {
  const per = 4200, cyc = Math.floor(now / per), off = (Math.sin(cyc * 12.9898) * 43758.5453 % 1 + 1) % 1;
  const t = now - cyc * per - off * 1800;
  return (t >= 0 && t < 130) || (cyc % 4 === 1 && t >= 260 && t < 380) ? 'blink' : null;
}
// Now and then a look to one side, then the other, then back. Not while hopping.
export function petFx(now, hop = 0) {
  if (hop > 0) return null;
  const t = now % 26000;
  if (t > 15000 && t < 16300) return 'left';
  if (t > 16700 && t < 18000) return 'right';
  return petBlink(now);
}
// A happy bounce after she taps the pet: two little hops, the second smaller. Height in art pixels.
export function petHop(st) {
  const d = (st.now || 0) - (st.hopAt || -1e9);
  if (st.calm || d < 0 || d > 700) return 0;
  const h = d < 360 ? 6 * Math.sin(Math.PI * d / 360) : 3 * Math.sin(Math.PI * (d - 360) / 340);
  return Math.max(0, Math.round(h * 2) / 2);
}
// The water bar: green when the soil is in the plant's happy range, orange as it gets dry, red when it needs water now,
// blue when it is too wet.
export function meterColor({ m, min, max }) {
  if (typeof min !== 'number' || typeof max !== 'number') return '#4fa3d9';
  if (m < min) return '#d9483b';
  if (m > max) return '#3d63b8';
  if (m < min + Math.max(4, (max - min) * 0.25)) return '#e8962e';
  return '#5cb85c';
}
