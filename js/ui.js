// Zajednički UI delovi: ikonice, prozori (sheet), obaveštenja na ekranu, datumi.
import { parseISO, today } from './store.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M3 14.5h18M9 4v16M15 4v16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  drop: '<path d="M12 2.8s6.5 7 6.5 11.7a6.5 6.5 0 0 1-13 0C5.5 9.8 12 2.8 12 2.8z"/>',
  syringe: '<path d="m18 2 4 4M17 7l3-3M19 9 8.7 19.3a2 2 0 0 1-2.8 0l-1.2-1.2a2 2 0 0 1 0-2.8L15 5M9 11l4 4M5 19l-3 3M14 4l6 6"/>',
  food: '<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M17 21V3c-2.5 0-4 2.5-4 6v5h4"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  thermo: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  candy: '<circle cx="12" cy="12" r="4"/><path d="m8 8-4-1 1-3 3 4M16 16l4 1-1 3-3-4"/>',
  bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
};
export function icon(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

// ---------- datumi na srpskom ----------
export const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'jun', 'jul', 'avgust', 'septembar', 'oktobar', 'novembar', 'decembar'];
export const MONTHS_GEN = MONTHS; // u srpskom se kod datuma koristi isti oblik („11. decembar")
export const DAYS = ['nedelja', 'ponedeljak', 'utorak', 'sreda', 'četvrtak', 'petak', 'subota'];
export const DAYS_SHORT = ['NED', 'PON', 'UTO', 'SRE', 'ČET', 'PET', 'SUB'];
export function longDate(s) { const d = parseISO(s); return `${DAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}.`; }
export function shortDate(s) { const d = parseISO(s); return `${d.getDate()}. ${MONTHS_GEN[d.getMonth()]}`; }
export function numDate(s) { const d = parseISO(s); return `${d.getDate()}.${d.getMonth() + 1}.`; }
export function relDay(s) {
  const t = today();
  if (s === t) return 'danas';
  const diff = Math.round((parseISO(t) - parseISO(s)) / 86400000);
  if (diff === 1) return 'juče';
  if (diff === -1) return 'sutra';
  return shortDate(s);
}
export function ago(date, time) {
  const [h, m] = (time || '00:00').split(':').map(Number);
  const d = parseISO(date); d.setHours(h, m, 0, 0);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 0) return 'kasnije danas';
  if (min < 1) return 'upravo';
  if (min < 60) return `pre ${min} min`;
  const hh = Math.floor(min / 60);
  if (hh < 24) return `pre ${hh} h ${min % 60 ? (min % 60) + ' min' : ''}`.trim();
  const dd = Math.floor(hh / 24);
  return dd === 1 ? 'juče' : `pre ${dd} dana`;
}

// ---------- toast ----------
let toastTimer = null;
export function toast(msg, { action, onAction, ms = 3200 } = {}) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; onAction && onAction(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? Math.max(ms, 6000) : ms);
}

// ---------- prozori (sheet) sa podrškom za dugme „nazad" ----------
const stack = [];
let ignorePop = 0;
const popWaiters = [];
window.addEventListener('popstate', () => {
  if (ignorePop > 0) { ignorePop--; const w = popWaiters.shift(); w && w(); return; }
  const top = stack.pop();
  if (top) top._remove();
});

export function openSheet({ title, body = '', foot = '', full = false, onClose, headExtra = '' }) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet ${full ? 'full' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-head"><h2>${esc(title)}</h2>${headExtra}<button class="icon-btn" data-close aria-label="Zatvori">${icon('x')}</button></div>
    <div class="sheet-body"></div>
    <div class="sheet-foot" ${foot ? '' : 'hidden'}></div>
  </div>`;
  document.getElementById('sheet-root').appendChild(wrap);
  document.body.style.overflow = 'hidden';
  const sh = {
    el: wrap,
    body: wrap.querySelector('.sheet-body'),
    foot: wrap.querySelector('.sheet-foot'),
    closed: false,
    setBody(html) { this.body.innerHTML = html; },
    setFoot(html) { this.foot.innerHTML = html; this.foot.hidden = !html; },
    _remove() {
      if (this.closed) return;
      this.closed = true;
      wrap.remove();
      if (!stack.length) document.body.style.overflow = '';
      onClose && onClose();
    },
    close() {
      if (this.closed) return Promise.resolve();
      const i = stack.indexOf(this);
      if (i >= 0) stack.splice(i, 1);
      this._remove();
      return new Promise(res => { ignorePop++; popWaiters.push(res); history.back(); setTimeout(res, 400); });
    },
  };
  sh.body.innerHTML = body;
  if (foot) sh.foot.innerHTML = foot;
  wrap.querySelector('[data-close]').onclick = () => sh.close();
  wrap.addEventListener('click', e => { if (e.target === wrap) sh.close(); });
  stack.push(sh);
  history.pushState({ sheet: stack.length }, '');
  return sh;
}
export function sheetsOpen() { return stack.length; }

export function confirmBox(title, text, { ok = 'Potvrdi', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const sh = openSheet({
      title, body: `<p class="muted">${text}</p>`,
      foot: `<div class="btn-row"><button class="btn" data-no>Odustani</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button></div>`,
      onClose: () => { if (!done) resolve(false); },
    });
    sh.foot.querySelector('[data-no]').onclick = () => sh.close();
    sh.foot.querySelector('[data-yes]').onclick = async () => { done = true; await sh.close(); resolve(true); };
  });
}

// Izbor između više opcija: [{v, label, cls}] → vraća v ili null
export function choiceBox(title, text, options) {
  return new Promise(resolve => {
    let done = false;
    const sh = openSheet({
      title, body: `<p class="muted">${text}</p><div class="stack">${options.map((o, i) => `<button class="btn block ${o.cls || ''}" data-i="${i}">${esc(o.label)}</button>`).join('')}<button class="btn block" data-no>Odustani</button></div>`,
      onClose: () => { if (!done) resolve(null); },
    });
    sh.body.querySelector('[data-no]').onclick = () => sh.close();
    sh.body.querySelectorAll('[data-i]').forEach(b => b.onclick = async () => { done = true; await sh.close(); resolve(options[+b.dataset.i].v); });
  });
}

export function promptBox(title, label, { type = 'text', ok = 'U redu', placeholder = '' } = {}) {
  return new Promise(resolve => {
    let done = false;
    const sh = openSheet({
      title, body: `<label class="field"><span>${esc(label)}</span><input class="input" type="${type}" placeholder="${esc(placeholder)}" autocomplete="off"></label>`,
      foot: `<div class="btn-row"><button class="btn" data-no>Odustani</button><button class="btn primary" data-yes>${esc(ok)}</button></div>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const inp = sh.body.querySelector('input');
    setTimeout(() => inp.focus(), 250);
    const go = async () => { done = true; const v = inp.value; await sh.close(); resolve(v); };
    sh.foot.querySelector('[data-no]').onclick = () => sh.close();
    sh.foot.querySelector('[data-yes]').onclick = go;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });
}

// Deljenje/preuzimanje fajla (Web Share na telefonu, preuzimanje na računaru)
export async function shareFile(name, text, mime = 'application/json') {
  const file = new File([text], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'aborted'; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

export function pickFile(accept) {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}
