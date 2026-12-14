// Decorating the mushroom home: the item list, where things may go, and the order they are drawn in.
// Pure functions (no DOM, no network), tested in Node by tools/test-decor.mjs.

// Room areas in art pixels (the room is 180 x 390).
export const ROOM = { w: 180, ceiling: 129, wallBottom: 262, floorTop: 270, floorBottom: 334 };
export const PET_BASE = 310;          // the pot bottom, used to sort the pet among standing furniture
export const Z_STEP = 400;            // one z step puts an item in front of everything with a lower z

// Sizes she can pick while decorating (1 = the size in the item list), and for the pet.
export const SCALES = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
export const PET_SCALES = [1, 1.15, 1.33, 1.5, 1.67, 1.83, 2];
export const PET_DEFAULT = 1.33;
export const PET_ANCHOR = [29.5, 53];   // the pot bottom inside the 60 x 60 pet picture
export function scaleOf(p) { const s = +(p && p.s); return s > 0 ? Math.max(SCALES[0], Math.min(SCALES[SCALES.length - 1], s)) : 1; }
export function petScaleOf(v) { const s = +v; return s > 0 ? Math.max(PET_SCALES[0], Math.min(PET_SCALES[PET_SCALES.length - 1], s)) : PET_DEFAULT; }
export function scaled(w, h, s) { return [Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s))]; }
// The next size up (dir 1) or down (dir -1) from s in a list of sizes.
export function stepScale(s, dir, list = SCALES) {
  if (dir > 0) return list.find(v => v > s + 1e-6) ?? list[list.length - 1];
  return [...list].reverse().find(v => v < s - 1e-6) ?? list[0];
}
// Where the pet is drawn at size ps: its picture's top-left, size and the box she can tap, in art pixels.
export function petBox(cell, ps) {
  const ax = cell[0] + PET_ANCHOR[0], ay = cell[1] + PET_ANCHOR[1];
  return { ax, ay, x0: ax - PET_ANCHOR[0] * ps, y0: ay - PET_ANCHOR[1] * ps, size: 60 * ps,
    hit: [ax - 24 * ps, ay - 53 * ps, ax + 27 * ps, ay + 3 * ps] };
}

export function loadCatalog(cat) {
  const items = new Map();
  for (const it of cat.items || []) {
    if (!it || !it.id || !it.file) continue;
    items.set(it.id, { place: 'floor', unlock: 'start', ...it });
  }
  const cats = (cat.categories || []).filter(c => [...items.values()].some(i => i.cat === c.id));
  for (const i of items.values()) if (!cats.some(c => c.id === i.cat)) cats.push({ id: i.cat, name: i.cat });
  return { cats, items, start: cat.start_layout || [] };
}

// Size in room pixels. "size": [w, h]; or "height": h with the width from the picture's shape; or the picture's own size.
export function sizeOf(it, img) {
  if (Array.isArray(it.size) && it.size.length === 2) return [+it.size[0], +it.size[1]];
  if (img && it.height) return [Math.max(1, Math.round(img.width * it.height / img.height)), +it.height];
  if (img) return [img.width, img.height];
  return [16, 16];
}

export function isUnlocked(it, unlocked = {}) {
  return !it.unlock || it.unlock === 'start' || !!(unlocked && unlocked[it.id]);
}

// Items to unlock now: every locked item whose unlock key is active today.
export function newUnlocks(catalog, unlocked = {}, activeKeys = []) {
  const out = [];
  for (const it of catalog.items.values()) if (!isUnlocked(it, unlocked) && activeKeys.includes(it.unlock)) out.push(it.id);
  return out;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// x, y are where the item is held: floor and flat items by the middle of their bottom edge, wall items by their centre.
export function clampPos(it, w, h, x, y) {
  x = clamp(Math.round(x), Math.ceil(w / 2), ROOM.w - Math.floor(w / 2));
  y = Math.round(y);
  if (it.place === 'wall') y = clamp(y, ROOM.ceiling + Math.ceil(h / 2), ROOM.wallBottom - Math.floor(h / 2));
  else if (it.place === 'flat') y = clamp(y, ROOM.floorTop + h, ROOM.floorBottom + 2);
  else y = clamp(y, ROOM.ceiling + h, ROOM.floorBottom);
  return [x, y];
}
// Top-left corner of an item's picture.
export function topLeft(it, w, h, x, y) {
  return [Math.round(x - w / 2), it.place === 'wall' ? Math.round(y - h / 2) : y - h];
}
// A fresh spot for a new item: middle of the wall, or the open floor left of the pet.
export function defaultPos(it, w, h, n = 0) {
  const j = (n % 5) * 6;
  if (it.place === 'wall') return clampPos(it, w, h, 104, 166 - j);
  if (it.place === 'flat') return clampPos(it, w, h, 90, 326);
  return clampPos(it, w, h, 40 + j, 326 - j);
}

// Placed items -> drawing entries in back-to-front order. placed = {key: {item, x, y, flip, z, cert}}.
// size(it) gives [w, h]. The pet is one entry ({pet: true}) sorted among the standing things.
export function drawOrder(placed = {}, catalog, size, withPet = true) {
  const flat = [], wall = [], stand = [];
  for (const [key, p] of Object.entries(placed || {})) {
    const it = p && catalog.items.get(p.item);
    if (!it) continue;
    const [bw, bh] = size(it), s = scaleOf(p), [w, h] = scaled(bw, bh, s);
    const [x, y] = clampPos(it, w, h, +p.x || 0, +p.y || 0);
    const [x0, y0] = topLeft(it, w, h, x, y);
    const e = { key, it, x, y, x0, y0, w, h, bw, bh, s, flip: !!p.flip, z: +p.z || 0, cert: p.cert || null, order: +p.t || 0 };
    (it.place === 'flat' ? flat : it.place === 'wall' ? wall : stand).push(e);
  }
  const by = (a, b) => (a.sort - b.sort) || (a.order - b.order) || (a.key < b.key ? -1 : 1);
  for (const e of flat) e.sort = e.z * Z_STEP + e.y;
  for (const e of wall) e.sort = e.z * Z_STEP + e.order / 1e13;
  for (const e of stand) e.sort = e.z * Z_STEP + e.y;
  if (withPet) stand.push({ pet: true, key: '_pet', sort: PET_BASE, order: 0 });
  return [...flat.sort(by), ...wall.sort(by), ...stand.sort(by)];
}

// The z that brings an entry in front of (or behind) everything in its layer.
const sameLayer = (order, e) => order.filter(o => !o.pet && o.it && o.it.place === e.it.place && o.key !== e.key);
export function zToFront(order, e) { return Math.max(e.z, ...sameLayer(order, e).map(o => o.z + 1)); }
export function zToBack(order, e) { return Math.min(e.z, ...sameLayer(order, e).map(o => o.z - 1)); }

// After a standing item is dropped with its bottom on top of another standing thing (a table, a shelf),
// lift it so it draws in front of that thing.
export function zOnTop(e, under) {
  if (!under || under.pet) return e.z;
  const front = s => s.z * Z_STEP + s.y;
  if (front(e) > front(under)) return e.z;
  return Math.max(e.z, under.z + 1);
}

// Cover-fit a picture of size (iw, ih) into a box (bw, bh): the source crop to draw.
export function coverCrop(iw, ih, bw, bh) {
  const s = Math.max(bw / iw, bh / ih), cw = bw / s, ch = bh / s;
  return [(iw - cw) / 2, (ih - ch) / 2, cw, ch];
}
