// Draws the mushroom home, the pet, outfits, bubbles and the pixel UI into one canvas.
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

export class Renderer {
  constructor({ base = 'art/', loadImage, makeCanvas }) {
    this.base = base; this.loadImage = loadImage; this.makeCanvas = makeCanvas;
    this.img = {}; this.art = null; this.k = 1;
  }
  async load(art) {
    this.art = art;
    const files = new Set(Object.values(art.rooms));
    for (const a of Object.values(art.pet)) files.add(a.file);
    for (const o of Object.values(art.overlays)) files.add(o.file);
    for (const b of Object.values(art.bubbles)) files.add(b.file);
    files.add(art.ui.meter.file); files.add(art.ui.badge.file);
    for (const b of art.ui.buttons) files.add(b.file);
    await Promise.all([...files].map(async f => {
      try { this.img[f] = await this.loadImage(this.base + f); } catch (e) { console.warn('missing art', f); }
    }));
    const day = this.img[art.rooms.day];
    this.k = day ? Math.max(1, Math.round(day.width / art.canvas[0])) : 1;
    this.W = art.canvas[0] * this.k; this.H = art.canvas[1] * this.k;
    this.cell = this.makeCanvas(art.frame[0] * this.k, art.frame[1] * this.k);
  }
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
  // st: {scene, mood, t0, now, outfit:{hat,scarf}, bubble, meter:{m,min,max,target,offline}, label, badge, pressed, bob}
  draw(ctx, st) {
    const A = this.art, k = this.k;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.W, this.H);
    this._blit(ctx, A.rooms[st.scene] || A.rooms.day, 0, 0, A.canvas[0], A.canvas[1]);

    // pet into its own cell first, so the night tint only touches the pet
    const a = A.pet[st.mood] || A.pet.idle, fi = this.frameAt(st.mood, st.t0, st.now);
    const c = this.cell.getContext('2d'); c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, this.cell.width, this.cell.height);
    const sheet = this.img[a.file];
    if (sheet) {
      const fw = sheet.width / a.frames;
      c.drawImage(sheet, fi * fw, 0, fw, sheet.height, 0, 0, A.frame[0] * k, A.frame[1] * k);
    }
    const head = a.head[fi], neck = a.neck[fi];
    const ov = (o, p) => { const im = this.img[o.file]; if (im) c.drawImage(im, (p[0] + o.dx) * k, (p[1] + o.dy) * k, o.size[0] * k, o.size[1] * k); };
    if (st.outfit && st.outfit.scarf) ov(A.overlays.scarf, neck);
    if (st.outfit && st.outfit.hat) ov(A.overlays.hat, head);
    if (st.scene === 'night') {
      const [r, g, b, al] = A.night_tint;
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(${r},${g},${b},${al})`;
      c.fillRect(0, 0, this.cell.width, this.cell.height); c.globalCompositeOperation = 'source-over';
    }
    if (st.bubble && A.bubbles[st.bubble]) {
      const bb = A.bubbles[st.bubble], im = this.img[bb.file], bob = Math.floor(st.now / 500) % 2;
      if (im) c.drawImage(im, A.bubble_at[0] * k, (A.bubble_at[1] - bob) * k, bb.size[0] * k, bb.size[1] * k);
    }
    ctx.drawImage(this.cell, A.pet_cell[0] * k, A.pet_cell[1] * k);

    // moisture meter
    const M = A.ui.meter, mt = st.meter || {};
    this._blit(ctx, M.file, M.at[0], M.at[1], M.size[0], M.size[1]);
    const [x0, y0, x1, y1] = M.bar, bw = x1 - x0 + 1;
    if (typeof mt.m === 'number' && !mt.offline) {
      const fill = Math.round(bw * Math.max(0, Math.min(100, mt.m)) / 100);
      ctx.fillStyle = mt.m < mt.min ? '#e0a33a' : mt.m > mt.max ? '#3d63b8' : '#4fa3d9';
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

    // buttons
    const [bw2, bh2] = A.ui.button_size;
    for (const b of A.ui.buttons) {
      const dy = st.pressed === b.id ? 1 : 0;
      this._blit(ctx, b.file, b.c[0] - (bw2 >> 1), b.c[1] - (bh2 >> 1) + dy, bw2, bh2);
    }
    if (st.badge) { const B = A.ui.badge; this._blit(ctx, B.file, B.at[0], B.at[1] - (Math.floor(st.now / 600) % 2), B.size[0], B.size[1]); }
  }
  hit(x, y) {   // x,y in art pixels
    const A = this.art;
    for (const b of A.ui.buttons) if ((x - b.c[0]) ** 2 + (y - b.c[1]) ** 2 <= 15 * 15) return b.id;
    const M = A.ui.meter;
    if (x >= M.at[0] && x < M.at[0] + M.size[0] && y >= M.at[1] && y < M.at[1] + M.size[1] + 10) return 'care';
    const [px, py] = A.pet_cell;
    if (x >= px + 6 && x < px + 56 && y >= py && y < py + 56) return 'pet';
    return null;
  }
}
