// Zajednički UI delovi: ikonice, prozori (sheet), obaveštenja na ekranu, datumi.
import { parseISO, today } from './store.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export { icon, tile, foodTile, foodEmoji } from './icons.js';
import { icon } from './icons.js';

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
  const last = stack[stack.length - 1];
  if (last && last.locked) { history.pushState({ sheet: stack.length }, ''); return; }
  const top = stack.pop();
  if (top) top._remove();
});

export function openSheet({ title, body = '', foot = '', full = false, onClose, headExtra = '', locked = false }) {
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
  sh.locked = locked;
  if (locked) wrap.querySelector('[data-close]').remove();
  else wrap.querySelector('[data-close]').onclick = () => sh.close();
  wrap.addEventListener('click', e => { if (e.target === wrap && !sh.locked) sh.close(); });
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
