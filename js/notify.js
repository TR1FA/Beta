// Podsetnici: obaveštenja dok je aplikacija otvorena/nedavno korišćena +
// kalendar (.ics) za pouzdane podsetnike i kad je aplikacija zatvorena.
import * as S from './store.js';
import { toMin } from './calc.js';

const FIRED = 'tabledata.fired';

export function supported() { return 'Notification' in window && 'serviceWorker' in navigator; }
export function permission() { return supported() ? Notification.permission : 'unsupported'; }
export function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
export function standalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }

export async function enable() {
  if (!supported()) throw new Error(isIOS() && !standalone()
    ? 'Na iPhone-u obaveštenja rade tek kada se aplikacija doda na početni ekran (Deli → Dodaj na početni ekran).'
    : 'Ovaj pregledač ne podržava obaveštenja.');
  const p = await Notification.requestPermission();
  if (p !== 'granted') throw new Error('Obaveštenja nisu dozvoljena. Uključite ih u podešavanjima telefona za ovu aplikaciju.');
  return true;
}

export async function show(title, body, tag) {
  if (permission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', vibrate: [200, 100, 200], renotify: true, data: { url: './#/danas' } });
    return true;
  } catch (e) {
    try { new Notification(title, { body, tag, icon: 'icons/icon-192.png' }); return true; } catch (e2) { return false; }
  }
}

// Lista današnjih podsetnika iz šeme terapije
export function plan(st) {
  const n = st.settings.notify, out = [];
  for (const d of st.therapy.doses) {
    if (!d.time) continue;
    const at = toMin(d.time) - (Number(n.before) || 0);
    const dose = d.dose != null && d.dose !== '' ? ` ${d.dose} j (±${d.range})` : '';
    out.push({ id: 'dose-' + d.id, at, title: `${d.label}: ${d.insulin}${dose}`,
      body: d.kind === 'bazalni' ? 'Izmerite glikemiju pred spavanje i dajte bazalni insulin.' : 'Izmerite glikemiju i izračunajte dozu u aplikaciji Beta.' });
    if (n.postMeal && d.kind !== 'bazalni' && d.kind !== 'srednje') {
      out.push({ id: 'post-' + d.id, at: toMin(d.time) + (Number(n.postMealAfter) || 120), title: `Glikemija posle obroka (${(d.meal || d.label).toLowerCase()})`, body: 'Vreme je za merenje 1,5 – 2 h posle obroka.' });
    }
  }
  return out;
}

function fired() { try { return JSON.parse(localStorage.getItem(FIRED) || '{}'); } catch (e) { return {}; } }
function markFired(key) { const f = fired(); const t = S.today(); for (const k of Object.keys(f)) if (!k.startsWith(t)) delete f[k]; f[key] = 1; localStorage.setItem(FIRED, JSON.stringify(f)); }

let timer = null;
export function start() {
  clearInterval(timer);
  tick();
  timer = setInterval(tick, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

export function tick() {
  const st = S.get();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const t = S.today();
  const f = fired();
  // podsetnike za doze šalje server (push) kad je uključen — bez duplih
  if (st.settings.notify.enabled && !localStorage.getItem('beta.push')) {
    for (const r of plan(st)) {
      const key = `${t}:${r.id}`;
      // okida se u prozoru od 15 minuta posle zakazanog vremena (ako je aplikacija bila uspavana)
      if (nowMin >= r.at && nowMin <= r.at + 15 && !f[key]) { markFired(key); show(r.title, r.body, r.id); }
    }
  }
  // Jednokratni tajmeri (npr. „obrok za 30 min")
  const due = st.timers.filter(x => x.at <= Date.now());
  if (due.length) {
    for (const x of due) show(x.title, x.body, 'timer-' + x.id);
    st.timers = st.timers.filter(x => x.at > Date.now());
    S.save();
  }
}

export function addTimer(minutes, title, body) {
  const st = S.get();
  const x = { id: S.uid(), at: Date.now() + minutes * 60000, title, body };
  st.timers.push(x);
  S.save();
  setTimeout(tick, minutes * 60000 + 500);
  return x;
}

// Kalendar: dnevno ponavljanje sa alarmom — radi i kada je aplikacija zatvorena.
export function ics(st) {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const start = S.iso(now).replace(/-/g, '');
  const ev = [];
  for (const r of plan({ ...st, settings: { ...st.settings, notify: { ...st.settings.notify, before: 0 } } })) {
    const h = Math.floor(r.at / 60) % 24, m = r.at % 60;
    const dt = `${start}T${S.pad(h)}${S.pad(m)}00`;
    const endM = r.at + 10, eh = Math.floor(endM / 60) % 24, em = endM % 60;
    const alarmBefore = Number(st.settings.notify.before) || 0;
    ev.push([
      'BEGIN:VEVENT',
      `UID:tabledata-${r.id}@tabledata`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${dt}`,
      `DTEND:${start}T${S.pad(eh)}${S.pad(em)}00`,
      'RRULE:FREQ=DAILY',
      `SUMMARY:${icsText(r.title)}`,
      `DESCRIPTION:${icsText(r.body + ' (Beta)')}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(r.title)}`, `TRIGGER:-PT${alarmBefore}M`, 'END:VALARM',
      'END:VEVENT',
    ].join('\r\n'));
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Beta//SR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Beta — terapija', ...ev, 'END:VCALENDAR'].join('\r\n');
}
function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
