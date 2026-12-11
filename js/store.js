// Čuvanje podataka: telefon (localStorage) + rezervna kopija u fajl; sa nalogom i server (cloud.js).
import { DEFAULT_DOSES, SLOTS } from './guide.js';
import { num } from './calc.js';

const KEY = 'tabledata.v1'; // naziv ključa ostaje zbog postojećih podataka
export const APP = 'Beta';
const APPS = ['Beta', 'TableData'];

export function defaults() {
  return {
    v: 1,
    created: Date.now(),
    profile: { name: '', accepted: false },
    therapy: {
      doses: DEFAULT_DOSES.map(d => ({ ...d })),
      target: 7.0,
      isfRule: 83, icrRule: 500,
      isfOverride: null, icrOverride: null,
      tddSource: 'sema',
      method: 'sema',
      rounding: 'nanize', step: 1, clamp: true,
      u: 0,
    },
    settings: {
      theme: 'auto',
      notify: { enabled: false, before: 0, postMeal: false, postMealAfter: 120 },
      lastBackup: null,
      backupEvery: 7,
    },
    days: {},
    weeks: {},
    foods: [],
    timers: [],
  };
}

let state = null;
const listeners = new Set();

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    state = raw ? upgrade(JSON.parse(raw)) : defaults();
  } catch (e) {
    console.error(e);
    state = defaults();
  }
  return state;
}
function upgrade(s) {
  const d = defaults();
  s.profile = { ...d.profile, ...(s.profile || {}) };
  s.therapy = { ...d.therapy, ...(s.therapy || {}) };
  if (!Array.isArray(s.therapy.doses) || !s.therapy.doses.length) s.therapy.doses = d.therapy.doses;
  s.settings = { ...d.settings, ...(s.settings || {}), notify: { ...d.settings.notify, ...((s.settings || {}).notify || {}) } };
  s.days = s.days || {}; s.weeks = s.weeks || {}; s.foods = s.foods || []; s.timers = s.timers || [];
  return s;
}
export function get() { return state || load(); }
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { alert('Čuvanje nije uspelo (pun memorijski prostor?). Napravite rezervnu kopiju.'); }
  listeners.forEach(fn => fn(state));
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// Zatraži trajno čuvanje (da ga pregledač ne obriše kad mu zatreba prostora)
export async function persist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) {}
  return false;
}

// ---------- datumi ----------
export function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function today() { return iso(new Date()); }
export function nowHM() { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); }
export function monday(s) { const d = parseISO(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return iso(d); }
export function range(from, n) { return Array.from({ length: n }, (_, i) => addDays(from, i)); }
export function pad(n) { return String(n).padStart(2, '0'); }

// ---------- dan ----------
export function day(date, create = false) {
  let d = state.days[date];
  if (!d && create) d = state.days[date] = { bg: {}, ins: {}, uh: {}, extra: [], misc: {} };
  if (d) { d.bg ||= {}; d.ins ||= {}; d.uh ||= {}; d.extra ||= []; d.misc ||= {}; }
  return d || { bg: {}, ins: {}, uh: {}, extra: [], misc: {} };
}
export function hasData(d) {
  if (!d) return false;
  const any = o => Object.values(o || {}).some(e => e && e.v !== null && e.v !== undefined && e.v !== '');
  return any(d.bg) || any(d.ins) || any(d.uh) || any(d.misc) || (d.extra || []).some(x => !x.del);
}

// Postavi jednu vrednost: group = bg | ins | uh | misc, key = termin/injekcija/polje
export function setVal(date, group, key, value, extra = {}) {
  const d = day(date, true);
  const old = d[group][key];
  const empty = value === null || value === undefined || value === '';
  if (empty && !old) return;
  d[group][key] = { ...(old || {}), ...extra, v: empty ? null : value, u: Date.now() };
  markDirty('days', date);
}
export function addExtra(date, item) {
  const d = day(date, true);
  const x = { id: uid(), u: Date.now(), ...item };
  d.extra.push(x);
  markDirty('days', date);
  return x;
}
export function delExtra(date, id) {
  const d = day(date, true);
  const x = d.extra.find(e => e.id === id);
  if (x) { x.del = 1; x.u = Date.now(); markDirty('days', date); }
}
export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

export function weekVal(mon, key) { return state.weeks[mon] && state.weeks[mon][key] ? state.weeks[mon][key].v : null; }
export function setWeekVal(mon, key, v) {
  state.weeks[mon] ||= {};
  state.weeks[mon][key] = { v: v === '' ? null : v, u: Date.now() };
  markDirty('docs', 'weeks');
}

// Sva merenja glikemije (za grafikone/statistiku)
export function readings(from, to) {
  const out = [];
  for (const [date, d] of Object.entries(state.days)) {
    if (date < from || date > to) continue;
    for (const s of SLOTS) {
      const e = d.bg && d.bg[s.id];
      const v = num(e && e.v);
      if (v !== null) out.push({ date, time: e.t || s.from, slot: s.id, v });
    }
    for (const x of d.extra || []) {
      if (x.del || x.type !== 'bg') continue;
      const v = num(x.v);
      if (v !== null) out.push({ date, time: x.t || '12:00', slot: x.slot || 'extra', v, extra: true });
    }
  }
  out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return out;
}

// ---------- rezervna kopija ----------
export function snapshot() {
  return { app: APP, format: 1, exported: new Date().toISOString(), data: state };
}

export async function exportFile(password) {
  const snap = snapshot();
  let payload;
  if (password) {
    const enc = await encrypt(JSON.stringify(snap.data), password);
    payload = { app: APP, format: 1, exported: snap.exported, enc: true, ...enc };
  } else payload = snap;
  const name = `Beta-rezervna-kopija-${today()}${password ? '-sifrovano' : ''}.json`;
  return { name, text: JSON.stringify(payload) };
}

export async function parseBackup(text, password) {
  let obj;
  try { obj = JSON.parse(text); } catch (e) { throw new Error('Fajl nije ispravna rezervna kopija (JSON).'); }
  if (!obj || !APPS.includes(obj.app)) throw new Error('Ovo nije rezervna kopija aplikacije Beta.');
  if (obj.enc) {
    if (!password) { const e = new Error('Rezervna kopija je šifrovana — unesite lozinku.'); e.needPassword = true; throw e; }
    try { return upgrade(JSON.parse(await decrypt(obj, password))); }
    catch (e) { const er = new Error('Pogrešna lozinka.'); er.needPassword = true; throw er; }
  }
  return upgrade(obj.data);
}

// Spajanje jednog dana: za svako polje pobeđuje novija izmena (u). Menja cur, vraća broj izmena.
export function mergeDay(cur, inc) {
  let changed = 0;
  if (!inc) return 0;
  for (const g of ['bg', 'ins', 'uh', 'misc']) {
    cur[g] ||= {};
    for (const [k, e] of Object.entries(inc[g] || {})) {
      if (!e) continue;
      if (!cur[g][k] || (e.u || 0) > (cur[g][k].u || 0)) { cur[g][k] = e; changed++; }
    }
  }
  cur.extra ||= [];
  for (const x of inc.extra || []) {
    const i = cur.extra.findIndex(y => y.id === x.id);
    if (i < 0) { cur.extra.push(x); changed++; }
    else if ((x.u || 0) > (cur.extra[i].u || 0)) { cur.extra[i] = x; changed++; }
  }
  return changed;
}
// Nedelje (težina, pritisak): isto pravilo po polju
export function mergeWeeks(cur, inc) {
  let changed = 0;
  for (const [w, fields] of Object.entries(inc || {})) {
    cur[w] ||= {};
    for (const [k, e] of Object.entries(fields || {})) {
      if (!cur[w][k] || (e.u || 0) > (cur[w][k].u || 0)) { cur[w][k] = e; changed++; }
    }
  }
  return changed;
}

export function merge(incoming, mode = 'merge') {
  if (mode === 'replace') {
    state = upgrade(incoming);
    Object.keys(state.days).forEach(d => markDirty('days', d));
    ['therapy', 'weeks', 'foods', 'profile'].forEach(k => markDirty('docs', k));
    save(); return { days: Object.keys(state.days).length };
  }
  let changed = 0;
  for (const [date, inc] of Object.entries(incoming.days || {})) {
    const n = mergeDay(day(date, true), inc);
    if (n) { changed += n; markDirty('days', date); }
  }
  const w = mergeWeeks(state.weeks, incoming.weeks);
  if (w) { changed += w; markDirty('docs', 'weeks'); }
  if ((incoming.therapy && incoming.therapy.u || 0) > (state.therapy.u || 0)) { state.therapy = incoming.therapy; changed++; markDirty('docs', 'therapy'); }
  if (incoming.profile && incoming.profile.name && !state.profile.name) { state.profile.name = incoming.profile.name; markDirty('docs', 'profile'); }
  for (const f of incoming.foods || []) if (!state.foods.some(g => g.id === f.id)) { state.foods.push(f); changed++; markDirty('docs', 'foods'); }
  save();
  return { changed };
}

// Šta još nije poslato na server (preživljava zatvaranje aplikacije)
const DIRTY_KEY = 'beta.dirty';
let dirty = (() => { try { const d = JSON.parse(localStorage.getItem(DIRTY_KEY)); if (d && d.days && d.docs) return d; } catch (e) {} return { days: {}, docs: {} }; })();
export function markDirty(kind, key) { dirty[kind][key] = 1; try { localStorage.setItem(DIRTY_KEY, JSON.stringify(dirty)); } catch (e) {} }
export function clean(kind, key) { delete dirty[kind][key]; try { localStorage.setItem(DIRTY_KEY, JSON.stringify(dirty)); } catch (e) {} }
export function dirtyList(kind) { return Object.keys(dirty[kind]); }
export function markAllDirty() {
  Object.keys(state.days).forEach(d => markDirty('days', d));
  ['therapy', 'weeks', 'foods', 'profile'].forEach(k => markDirty('docs', k));
}
// Prazan dnevnik na ovom uređaju (npr. član porodice koji samo prati) — podešavanja ostaju
export function resetDiary() {
  const d = defaults();
  state.days = {}; state.weeks = {}; state.foods = []; state.therapy = d.therapy; state.timers = [];
  state.profile.accepted = true;
  dirty = { days: {}, docs: {} };
  try { localStorage.setItem(DIRTY_KEY, JSON.stringify(dirty)); } catch (e) {}
}

// AES-256-GCM, ključ iz lozinke: PBKDF2-SHA256, 310 000 iteracija
async function keyFrom(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encrypt(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { kdf: 'PBKDF2-SHA256-310000', salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
async function decrypt(obj, password) {
  const key = await keyFrom(password, unb64(obj.salt));
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.ct));
  return new TextDecoder().decode(pt);
}
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }

// ---------- CSV ----------
export function toCSV() {
  const rows = [['Datum', 'Vreme', 'Vrsta', 'Termin / injekcija', 'Vrednost', 'Jedinica', 'Napomena']];
  const dates = Object.keys(state.days).sort();
  const dl = Object.fromEntries(state.therapy.doses.map(d => [d.id, d]));
  for (const date of dates) {
    const d = state.days[date];
    for (const s of SLOTS) { const e = d.bg && d.bg[s.id]; if (e && e.v !== null && e.v !== undefined) rows.push([date, e.t || '', 'Glikemija', s.label, e.v, 'mmol/l', '']); }
    for (const [k, e] of Object.entries(d.ins || {})) if (e && e.v !== null && e.v !== undefined) rows.push([date, e.t || '', 'Insulin', `${dl[k] ? dl[k].label : k} — ${e.insulin || (dl[k] && dl[k].insulin) || ''}`, e.v, 'j', '']);
    for (const [k, e] of Object.entries(d.uh || {})) if (e && e.v !== null && e.v !== undefined) rows.push([date, e.t || '', 'Ugljeni hidrati', dl[k] ? dl[k].meal || dl[k].label : k, e.v, 'g', (e.items || []).map(i => `${i.n} ×${i.q}`).join('; ')]);
    for (const x of d.extra || []) if (!x.del) rows.push([date, x.t || '', ({ bg: 'Glikemija', ins: 'Insulin (vanredna)', uh: 'Ugljeni hidrati (užina)' })[x.type] || x.type, x.slot || '', x.v ?? '', ({ bg: 'mmol/l', ins: 'j', uh: 'g' })[x.type] || '', x.note || '']);
    const m = d.misc || {};
    if (m.ketoni && m.ketoni.v) rows.push([date, '', 'Ketoni u urinu', '', m.ketoni.v, '', '']);
    if (m.urin && m.urin.v) rows.push([date, '', 'Glukoza u urinu', '', m.urin.v, '', '']);
    if (m.nap && m.nap.v) rows.push([date, '', 'Napomena', '', '', '', m.nap.v]);
  }
  return '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n');
}
function csvCell(v) { const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

// Uvoz CSV-a sa glukometra (LibreView, Accu-Chek, Contour… — prepoznaje datum, vreme i glukozu)
export function parseMeterCSV(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  if (lines.length < 2) throw new Error('Fajl je prazan.');
  const sep = [';', ',', '\t'].map(s => [s, (lines[0].match(new RegExp('\\' + s, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  let hi = lines.findIndex(l => /gluk|gluc|bg|šećer|secer|mmol|mg\/dl/i.test(l));
  if (hi < 0) hi = 0;
  const head = split(lines[hi], sep).map(h => h.toLowerCase());
  const ci = re => head.findIndex(h => re.test(h));
  let cDate = ci(/datum|date|vreme|time|timestamp/);
  let cTime = ci(/^(vreme|time)$/);
  let cVal = ci(/gluk|gluc|bg|šećer|secer|mmol|mg\/dl/);
  if (cVal < 0) throw new Error('Nije pronađena kolona sa glukozom.');
  const mg = /mg\/dl/i.test(head[cVal]);
  const out = [];
  for (const l of lines.slice(hi + 1)) {
    const c = split(l, sep);
    const v = num(c[cVal]);
    if (v === null) continue;
    const dt = parseDateTime(c[cDate], cTime >= 0 && cTime !== cDate ? c[cTime] : null);
    if (!dt) continue;
    out.push({ date: dt.date, time: dt.time, v: +(mg || v > 35 ? v / 18.016 : v).toFixed(1) });
  }
  if (!out.length) throw new Error('Nema prepoznatih merenja.');
  return out;
}
function split(l, sep) {
  const out = []; let cur = '', q = false;
  for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; }
  out.push(cur.trim()); return out;
}
function parseDateTime(a, b) {
  const s = ((a || '') + ' ' + (b || '')).trim();
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(s);
  if (m) return { date: `${m[1]}-${pad(m[2])}-${pad(m[3])}`, time: `${pad(m[4])}:${m[5]}` };
  m = /(\d{1,2})[./-](\d{1,2})[./-](\d{4})\.?\s+(\d{1,2}):(\d{2})/.exec(s);
  if (m) return { date: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, time: `${pad(m[4])}:${m[5]}` };
  return null;
}
