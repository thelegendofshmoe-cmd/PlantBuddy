// Weather in the mushroom home (1.5): falling snow, rain, drops on the window glass and a little tree in the
// window that sways in the wind. Everything outdoors is drawn into its own layer and cut to the outdoor mask
// (the sky around the roof and the window glass), so the room, the curtains and the window bars stay in front.
// No stored state: each flake or drop is worked out from its number and the time, so it costs nothing to keep.

const fract = v => v - Math.floor(v);
const rnd = (i, s) => fract(Math.sin(i * 127.1 + s * 311.7) * 43758.5453);   // steady "random" 0..1 per flake

// w: {snow, rain, hail, clouds, fog, sun, rainbow 0..1, thunder, wind m/s, glow: 'dawn' | 'dusk' | null, calm: reduced motion}
export function drawWeather(R, ctx, st, w) {
  const A = R.art, W = A.weather; if (!W || !R.img[W.mask]) return;
  const k = R.k, top = W.top || 216, cw = A.canvas[0] * k, ch = top * k;
  if (!R.wx || R.wx.width !== cw || R.wx.height !== ch) R.wx = R.makeCanvas(cw, ch);
  const c = R.wx.getContext('2d'), t = (st.now || 0) / 1000, calm = !!w.calm, slow = calm ? 0.45 : 1;
  c.imageSmoothingEnabled = false;
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, cw, ch);
  const wind = Math.max(0, Math.min(20, +w.wind || 0));            // m/s
  const gust = calm ? 0 : Math.sin(t * 0.7) * 0.5 + Math.sin(t * 1.9 + 1) * 0.3;
  // outdoors gets half of the room's light tint, so snow stays white and only dims at night
  const t0 = (A.tint && A.tint[st.scene]) || [1, 1, 1, 0, 0, 0], tint = t0.map((v, i) => i < 3 ? (1 + v) / 2 : v / 2);
  const col = (r, g, b, a = 1) => `rgba(${Math.min(255, Math.round(r * tint[0] + tint[3]))},${Math.min(255, Math.round(g * tint[1] + tint[4]))},${Math.min(255, Math.round(b * tint[2] + tint[5]))},${a})`;
  const px = (x, y, s) => c.fillRect(Math.round(x * k), Math.round(y * k), s, s);

  const sky = (A.canvas[0]) * k;
  // sunrise and sunset: a warm glow low in the sky
  if (w.glow) {
    const g = c.createLinearGradient(0, 0, 0, 95 * k), warm = w.glow === 'dawn' ? '255,170,140' : '255,140,70';
    g.addColorStop(0, `rgba(${warm},0)`); g.addColorStop(1, `rgba(${warm},${w.glow === 'dawn' ? 0.42 : 0.4})`);
    c.fillStyle = g; c.fillRect(0, 0, sky, 95 * k);
    const g2 = c.createLinearGradient(0, W.glass[1] * k, 0, W.glass[3] * k);
    g2.addColorStop(0, `rgba(${warm},0.25)`); g2.addColorStop(1, `rgba(${warm},0)`); c.fillStyle = g2; c.fillRect(0, W.glass[1] * k, sky, (W.glass[3] - W.glass[1]) * k);
  }
  // sun rays from the top right corner on clear days, turning very slowly
  if (w.sun > 0) {
    const ox = 176 * k, oy = -8 * k, turn = calm ? 0 : Math.sin(t * 0.08) * 0.05;
    for (let i = 0; i < 6; i++) {
      const a0 = 1.95 + i * 0.19 + turn, a1 = a0 + 0.07 + (i % 2) * 0.04, r = 260 * k;
      const shimmer = calm ? 1 : 0.75 + 0.25 * Math.sin(t * 0.6 + i * 1.7);
      c.fillStyle = `rgba(255,246,200,${(0.07 + (i % 3) * 0.025) * w.sun * shimmer})`;
      c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + Math.cos(a0) * r, oy + Math.sin(a0) * r); c.lineTo(ox + Math.cos(a1) * r, oy + Math.sin(a1) * r); c.closePath(); c.fill();
    }
    const g = c.createRadialGradient(ox, oy, 0, ox, oy, 60 * k);
    g.addColorStop(0, `rgba(255,248,210,${0.45 * w.sun})`); g.addColorStop(1, 'rgba(255,248,210,0)');
    c.fillStyle = g; c.fillRect(0, 0, sky, 70 * k);
  }
  // a rainbow after the rain, arching behind the house (it shows in the sky and the window)
  if (w.rainbow > 0) {
    const cols = ['230,70,70', '240,150,60', '240,220,80', '110,190,90', '80,140,220', '140,100,200'];
    c.lineWidth = k;
    const bow = (cx, cy, r0, a) => cols.forEach((cc, i) => { c.strokeStyle = `rgba(${cc},${a * w.rainbow})`; c.beginPath(); c.arc(cx * k, cy * k, (r0 - i) * k, Math.PI * 1.02, Math.PI * 1.98); c.stroke(); });
    bow(90, 300, 262, 0.5);                                              // the big one, peeking out on both sides of the roof
    bow((W.glass[0] + W.glass[2]) / 2, W.glass[3] + 12, 34, 0.55);         // a little one through the window
  }
  // clouds drifting by, high in the sky and through the top of the window
  if (w.clouds > 0) {
    const n = Math.max(1, Math.round(6 * w.clouds)), span = A.canvas[0] + 60, dark = w.rain > 0 || w.thunder;
    const shade = dark ? [150, 158, 170] : [222, 232, 242], lite = dark ? [178, 186, 196] : [250, 252, 255];
    for (let i = 0; i < n; i++) {
      const sp = (1.5 + rnd(i, 20) * 2 + wind * 0.4) * slow, x = ((rnd(i, 21) * span + t * sp) % span) - 40;
      const y = i % 3 === 2 ? W.glass[1] + 8 + rnd(i, 22) * 10 : 6 + rnd(i, 23) * 55, sz = 0.7 + rnd(i, 24) * 0.6;
      const puffs = [[0, 0, 7], [8, 1, 6], [-7, 2, 5], [3, -4, 5], [14, 3, 4]];
      for (const [dx, dy, r] of puffs) blob(c, Math.round((x + dx * sz) * k), Math.round((y + dy * sz + 1) * k), Math.round(r * sz * k), col(...shade, dark ? 0.9 : 0.85));
      for (const [dx, dy, r] of puffs) blob(c, Math.round((x + dx * sz - 0.6) * k), Math.round((y + dy * sz - 0.6) * k), Math.round(r * sz * 0.86 * k), col(...lite, dark ? 0.9 : 0.92));
    }
  }
  // the tree in the window, behind the bars
  if (W.tree) drawTree(c, k, W.tree, calm ? 0 : sway(t, wind, gust), col);
  // fog: pale bands drifting slowly across
  if (w.fog > 0) {
    c.fillStyle = col(228, 232, 238, 0.3 * w.fog); c.fillRect(0, 0, cw, ch);   // an overall haze
    for (let b = 0; b < 4; b++) {
      const y = [W.glass[1] + 14, W.glass[1] + 30, 40, 70][b], h = 7 + b % 2 * 4, drift = (t * (1.5 + b) * slow) % 60;
      for (let x = -60; x < A.canvas[0] + 60; x += 3) {
        const thick = h * (0.6 + 0.4 * Math.sin((x + drift * (b % 2 ? 1 : -1)) / 11 + b));
        c.fillStyle = col(238, 241, 245, 0.32 * w.fog);
        c.fillRect(Math.round(x * k), Math.round((y - thick / 2) * k), 3 * k, Math.round(thick * k));
      }
    }
  }

  // snow: three depths, small and faint far away, bigger and brighter close up, each flake drifting side to side
  if (w.snow > 0) {
    const n = Math.round((calm ? 60 : 140) * w.snow), span = A.canvas[0] + 20;
    for (let i = 0; i < n; i++) {
      const d = i % 3, sp = [5, 8, 12][d] * slow, size = [Math.max(1, Math.round(k * 0.67)), k, Math.round(k * 1.67)][d];
      const fall = sp * (0.85 + rnd(i, 2) * 0.3);
      const y = fract(rnd(i, 1) + t * fall / top) * (top + 6) - 4;
      const drift = wind * 1.2 * slow * t * (0.6 + d * 0.2);
      const sw = Math.sin(t * (0.5 + rnd(i, 3) * 0.6) * slow + i) * (1.5 + d * 0.8);
      const x = ((rnd(i, 4) * span + drift + sw) % span + span) % span - 10;
      c.fillStyle = col(255, 255, 255, [0.5, 0.75, 0.95][d]);
      px(x, y, size);
    }
  }
  // rain: thin slanted streaks falling fast, tilted by the wind
  if (w.rain > 0) {
    const n = Math.round((calm ? 40 : 90) * w.rain), span = A.canvas[0] + 30, lean = Math.min(1.2, wind / 8 + 0.15);
    c.fillStyle = col(205, 222, 240, 0.6);
    for (let i = 0; i < n; i++) {
      const sp = (110 + rnd(i, 5) * 60) * slow, len = 4 + Math.floor(rnd(i, 6) * 4);
      const y = fract(rnd(i, 7) + t * sp / top) * (top + 10) - 8;
      const x = ((rnd(i, 8) * span + y * lean) % span + span) % span - 15;
      for (let j = 0; j < len * k; j++) c.fillRect(Math.round(x * k - j * lean), Math.round(y * k - j), Math.max(1, Math.round(k / 2)), 1);
    }
    // drops on the glass: they sit, then slide down and leave a short trail
    const [gx0, gy0, gx1, gy1] = W.glass, gw = gx1 - gx0, gh = gy1 - gy0;
    for (let i = 0; i < (calm ? 4 : 8); i++) {
      const per = 6 + rnd(i, 9) * 6, ph = fract(t / per + rnd(i, 10));
      const slide = ph < 0.55 ? 0 : (ph - 0.55) / 0.45;              // waits, then slides
      const x = gx0 + 2 + rnd(i, 11) * (gw - 4), y = gy0 + 3 + rnd(i, 12) * gh * 0.5 + slide * gh * 0.5;
      c.fillStyle = col(230, 240, 250, 0.35);
      for (let j = 1; j <= Math.round(slide * 6); j++) c.fillRect(Math.round(x * k), Math.round((y - j) * k), Math.max(1, Math.round(k / 2)), k);
      c.fillStyle = col(235, 245, 255, 0.85); px(x, y, Math.max(2, Math.round(k * 0.8)));
      c.fillStyle = col(90, 110, 140, 0.5); c.fillRect(Math.round(x * k), Math.round((y + 0.8) * k), Math.max(2, Math.round(k * 0.8)), Math.max(1, Math.round(k / 3)));
    }
  }
  // hail: small white pellets falling fast and straight
  if (w.hail > 0) {
    const n = Math.round((calm ? 20 : 45) * w.hail), span = A.canvas[0] + 10;
    c.fillStyle = col(245, 250, 255, 0.95);
    for (let i = 0; i < n; i++) {
      const sp = (150 + rnd(i, 30) * 40) * slow, y = fract(rnd(i, 31) + t * sp / top) * (top + 6) - 4;
      const x = ((rnd(i, 32) * span + y * Math.min(0.6, wind / 15)) % span + span) % span - 5;
      px(x, y, Math.max(2, Math.round(k * 0.9)));
    }
  }
  // thunder: a soft flash now and then (one gentle fade, never a strobe), off with reduced motion
  if (w.thunder && !calm) {
    const cyc = Math.floor(t / 11), p = t - cyc * 11 - rnd(cyc, 40) * 6;
    if (p > 0 && p < 0.6) {
      const a = (p < 0.12 ? p / 0.12 : 1 - (p - 0.12) / 0.48) * 0.38;
      c.fillStyle = `rgba(235,240,255,${a})`; c.fillRect(0, 0, cw, ch);
    }
  }
  // a windy day blows a few leaves past
  if (wind >= 8 && !calm) {
    const span = A.canvas[0] + 20;
    for (let i = 0; i < 5; i++) {
      const sp = 25 + wind * 2 + rnd(i, 13) * 15, x = fract(rnd(i, 14) + t * sp / span) * span - 10;
      const y = 20 + rnd(i, 15) * (top - 40) + Math.sin(t * 2 + i) * 4;
      c.fillStyle = i % 2 ? col(205, 140, 60) : col(120, 165, 70);
      px(x, y, k); px(x + 1, y + (Math.floor(t * 4 + i) % 2), k);
    }
  }
  c.globalCompositeOperation = 'destination-in';
  const m = R.img[W.mask];
  c.drawImage(m, 0, 0, m.width, m.height * top / A.canvas[1], 0, 0, cw, ch);
  c.globalCompositeOperation = 'source-over';
  ctx.drawImage(R.wx, 0, 0);
}

// How far the treetop leans, in art pixels: a soft breeze on calm days, a strong push and gusts when it is windy.
function sway(t, wind, gust) {
  const base = Math.min(1.3, wind / 9);
  return Math.max(-0.6, Math.min(2.2, base + Math.sin(t * (1.2 + wind / 10)) * (0.3 + wind / 20) + gust * wind / 20));
}
function blob(c, cx, cy, r, fill) {
  c.fillStyle = fill;
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - (y + 0.5) * (y + 0.5))));
    if (half > 0) c.fillRect(cx - half, cy + y, half * 2, 1);
  }
}
// A small round tree drawn at the room's fine detail (k device pixels per art pixel), so it matches the painted art.
function drawTree(c, k, [bx, by], lean, col) {
  const x0 = bx * k, y0 = by * k, h = 9 * k, tilt = lean * k;
  // trunk, bending a little toward the top
  c.fillStyle = col(98, 70, 46);
  for (let y = 0; y < h; y++) { const f = y / h; c.fillRect(Math.round(x0 - k * 0.7 + tilt * f * f * 0.6), y0 - y, Math.round(k * 1.4), 1); }
  // leaves: a few overlapping clumps, the higher ones leaning further
  const cl = [[-0.4, 9.5, 3.4, 0.7], [2.2, 10.5, 3.0, 0.8], [0.6, 12.8, 3.6, 1], [-2.0, 11.8, 2.6, 0.9]];
  const dark = col(52, 96, 58), mid = col(84, 140, 70), light = col(132, 182, 92);
  for (const [dx, dy, r, f] of cl) blob(c, Math.round(x0 + dx * k + tilt * f), Math.round(y0 - dy * k), Math.round((r + 0.5) * k), dark);
  for (const [dx, dy, r, f] of cl) blob(c, Math.round(x0 + dx * k + tilt * f), Math.round(y0 - dy * k), Math.round(r * k), mid);
  for (const [dx, dy, r, f] of cl) blob(c, Math.round(x0 + (dx - 0.8) * k + tilt * f), Math.round(y0 - (dy + 0.9) * k), Math.round(r * 0.5 * k), light);
}
