// Tiny Firebase Realtime Database client over REST, with anonymous sign-in.
// No Firebase SDK needed: the same calls work from the ESP32, and from tests against a fake server.
export const TIMESTAMP = { '.sv': 'timestamp' };

const parts = p => String(p || '').split('/').filter(Boolean);
export function getAt(tree, path) {
  let t = tree;
  for (const k of parts(path)) { if (t == null || typeof t !== 'object') return null; t = t[k]; }
  return t === undefined ? null : t;
}
// Returns a new root with val written at path (null deletes, empty objects are pruned like Firebase does).
export function setAt(tree, path, val) {
  const ks = parts(path);
  if (!ks.length) return prune(val);
  const root = (tree && typeof tree === 'object') ? { ...tree } : {};
  let t = root;
  for (let i = 0; i < ks.length - 1; i++) {
    const nxt = t[ks[i]];
    t[ks[i]] = (nxt && typeof nxt === 'object') ? { ...nxt } : {};
    t = t[ks[i]];
  }
  const v = prune(val);
  if (v === null) delete t[ks[ks.length - 1]]; else t[ks[ks.length - 1]] = v;
  return prune(root);
}
function prune(v) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) { const y = prune(x); if (y !== null) o[k] = y; }
  return Object.keys(o).length ? o : null;
}
function resolveSv(v, now) {
  if (v && typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return now;
    const o = Array.isArray(v) ? [] : {};
    for (const [k, x] of Object.entries(v)) o[k] = resolveSv(x, now);
    return o;
  }
  return v;
}

// ---------- real database (REST) ----------
export class FireDB {
  constructor(cfg, store = globalThis.localStorage) {
    this.cfg = cfg;
    this.base = cfg.databaseURL.replace(/\/$/, '');
    this.authBase = cfg.authBase || 'https://identitytoolkit.googleapis.com/v1';
    this.tokenBase = cfg.tokenBase || 'https://securetoken.googleapis.com/v1';
    this.store = store;
    this.token = null; this.exp = 0; this.offset = 0;
  }
  now() { return Date.now() + this.offset; }
  async signIn() {
    const key = encodeURIComponent(this.cfg.apiKey);
    const saved = this.store && this.store.getItem('pb.refresh');
    if (saved) {
      const r = await fetch(`${this.tokenBase}/token?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(saved)}`,
      });
      if (r.ok) { const j = await r.json(); return this._keep(j.id_token, j.refresh_token, j.expires_in); }
    }
    const r = await fetch(`${this.authBase}/accounts:signUp?key=${key}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
    });
    if (!r.ok) throw new Error('Sign-in failed (' + r.status + '). Is Anonymous sign-in turned on in Firebase?');
    const j = await r.json();
    return this._keep(j.idToken, j.refreshToken, j.expiresIn);
  }
  _keep(tok, refresh, expiresIn) {
    this.token = tok; this.exp = Date.now() + (+expiresIn || 3600) * 1000 - 120000;
    if (this.store) this.store.setItem('pb.refresh', refresh);
    return tok;
  }
  async auth() { if (!this.token || Date.now() > this.exp) await this.signIn(); return this.token; }
  async url(path, extra = '') { return `${this.base}/${parts(path).join('/')}.json?auth=${await this.auth()}${extra}`; }
  async _req(method, path, body) {
    const r = await fetch(await this.url(path), { method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.status === 401) { this.token = null; const r2 = await fetch(await this.url(path), { method, body: body === undefined ? undefined : JSON.stringify(body) }); if (!r2.ok) throw new Error(`${method} ${path}: ${r2.status}`); return r2.json(); }
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status}`);
    return r.json();
  }
  get(path) { return this._req('GET', path); }
  set(path, v) { return this._req('PUT', path, v); }
  update(path, obj) { return this._req('PATCH', path, obj); }
  async push(path, v) { return (await this._req('POST', path, v)).name; }
  remove(path) { return this._req('DELETE', path); }
  // Live updates with Server-Sent Events. cb(value) gets the whole subtree on every change.
  listen(path, cb, onState = () => {}) {
    let es = null, tree = null, closed = false, retry = 1000, timer = null;
    const open = async () => {
      if (closed) return;
      try { es = new EventSource(await this.url(path)); } catch (e) { onState('offline'); return setTimeout(open, retry = Math.min(retry * 2, 30000)); }
      const apply = (kind, ev) => {
        const { path: p, data } = JSON.parse(ev.data);
        if (kind === 'put') tree = setAt(tree, p, data);
        else for (const [k, v] of Object.entries(data || {})) tree = setAt(tree, p.replace(/\/$/, '') + '/' + k, v);
        retry = 1000; onState('live'); cb(tree);
      };
      es.addEventListener('put', e => apply('put', e));
      es.addEventListener('patch', e => apply('patch', e));
      const reopen = () => { es.close(); if (closed) return; this.token = null; onState('offline'); clearTimeout(timer); timer = setTimeout(open, retry = Math.min(retry * 2, 30000)); };
      es.addEventListener('auth_revoked', reopen);
      es.addEventListener('cancel', reopen);
      es.onerror = reopen;
      // ID tokens last an hour: reconnect with a fresh one before it runs out.
      clearTimeout(timer);
      timer = setTimeout(() => { if (!closed && es) { es.close(); this.token = null; open(); } }, Math.max(60000, this.exp - Date.now()));
    };
    open();
    return () => { closed = true; clearTimeout(timer); if (es) es.close(); };
  }
}

// ---------- in-memory database for demo mode ----------
export class FakeDB {
  constructor(seed = {}) { this.tree = seed; this.subs = new Set(); }
  now() { return Date.now(); }
  async signIn() { return 'demo'; }
  _write(path, val) { this.tree = setAt(this.tree, path, resolveSv(val, Date.now())); this._emit(); }
  _emit() { for (const s of this.subs) s.cb(getAt(this.tree, s.path)); }
  async get(path) { return structuredClone(getAt(this.tree, path)); }
  async set(path, v) { this._write(path, v); return v; }
  async update(path, obj) { for (const [k, v] of Object.entries(obj)) this.tree = setAt(this.tree, parts(path).concat(parts(k)).join('/'), resolveSv(v, Date.now())); this._emit(); return obj; }
  async push(path, v) { const k = 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); this._write(parts(path).concat(k).join('/'), v); return k; }
  async remove(path) { this._write(path, null); }
  listen(path, cb, onState = () => {}) {
    const s = { path, cb }; this.subs.add(s);
    setTimeout(() => { onState('live'); cb(getAt(this.tree, path)); }, 0);
    return () => this.subs.delete(s);
  }
}
