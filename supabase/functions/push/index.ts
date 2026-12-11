// Beta — server za obaveštenja (Supabase Edge Function „push").
//   type=day   (okidač baze pri svakoj izmeni dana)  → alarmi i obaveštenja porodici
//   type=tick  (pg_cron svakog minuta)               → podsetnici za doze, propušteni unosi, merenje posle obroka,
//                                                       kontrola posle hipoglikemije, večernji sažetak, jutarnji zbir tihih sati
//   type=nudge (član porodice iz aplikacije)          → „Podseti" pacijenta
//   type=test  (član iz aplikacije)                   → probno obaveštenje na sopstvene uređaje
import { send, type Vapid } from './webpush.ts';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('BETA_SERVICE_KEY')!;
const SECRET = Deno.env.get('BETA_PUSH_SECRET')!;
const APP_URL = Deno.env.get('BETA_APP_URL') || 'https://tr1fa.github.io/Beta/';
const VAPID: Vapid = {
  publicKey: Deno.env.get('BETA_VAPID_PUBLIC')!,
  privateKey: Deno.env.get('BETA_VAPID_PRIVATE')!,
  subject: Deno.env.get('BETA_VAPID_SUBJECT') || APP_URL,
};
const TZ = 'Europe/Belgrade';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// ---------------- baza (PostgREST sa serverskim ključem) ----------------
function headers(extra: Record<string, string> = {}) {
  const h: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json', ...extra };
  if (!KEY.startsWith('sb_')) h.Authorization = 'Bearer ' + KEY;
  return h;
}
// deno-lint-ignore no-explicit-any
async function db(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<any> {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    method: init.method || 'GET',
    headers: headers(init.prefer ? { Prefer: init.prefer } : {}),
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const t = await res.text();
  if (!res.ok) throw new Error(`db ${init.method || 'GET'} ${path.split('?')[0]}: ${res.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

interface Quiet { on?: boolean; from?: string; to?: string }
interface Member { id: string; name: string; role: 'unos' | 'prati' | 'admin'; prefs: (Record<string, unknown> & { quiet?: Quiet }) | null }
const DEF: Record<string, Record<string, boolean>> = {
  unos: { reminders: true, alarms: false, missed: false, every: false, nudges: true, summary: false },
  prati: { reminders: false, alarms: true, missed: true, every: false, nudges: false, summary: true },
  admin: { reminders: true, alarms: true, missed: true, every: true, nudges: true, summary: true },
};
const pref = (m: Member, k: string) => (m.prefs && k in m.prefs ? !!m.prefs[k] : !!(DEF[m.role] || {})[k]);
// Sat (u testovima se pomera promenljivom BETA_TEST_NOW; na serveru je nema)
const clock = () => { const t = Deno.env.get('BETA_TEST_NOW'); return t ? new Date(t) : new Date(); };
// Tihi sati: ne-hitna obaveštenja se čuvaju i ujutro stižu kao jedno zbirno
function inQuiet(m: Member, min: number) {
  const q = m.prefs && m.prefs.quiet;
  if (!q || !q.on) return false;
  const a = toMin(q.from), b = toMin(q.to);
  if (a === null || b === null || a === b) return false;
  return a < b ? min >= a && min < b : min >= a || min < b;
}

async function memberFromRequest(req: Request): Promise<Member | null> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || token.startsWith('sb_')) return null;
  const res = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: KEY, Authorization: 'Bearer ' + token } });
  if (!res.ok) return null;
  const u = await res.json();
  const rows = await db(`members?id=eq.${u.id}&select=*`);
  return rows[0] || null;
}

// ---------------- slanje ----------------
interface Msg { title: string; body: string; tag?: string; url?: string; kind: string }
async function deliver(targets: Member[], msg: Msg, opts: { urgency?: 'normal' | 'high'; ttl?: number; critical?: boolean } = {}) {
  const uniq = [...new Map(targets.map(m => [m.id, m])).values()];
  const nowMin = local().min;
  const held = opts.critical ? [] : uniq.filter(m => inQuiet(m, nowMin));
  if (held.length) await db('push_held', { method: 'POST', body: held.map(m => ({ member_id: m.id, kind: msg.kind, title: msg.title, body: msg.body })), prefer: 'return=minimal' });
  const ids = uniq.filter(m => !held.includes(m)).map(m => m.id);
  if (!ids.length) return { devices: 0, sent: 0, failed: 0, held: held.length };
  const subs = await db(`push_subs?member_id=in.(${ids.join(',')})&select=*`);
  let sent = 0, failed = 0;
  const errors: string[] = [];
  await Promise.all(subs.map(async (s: { endpoint: string; p256dh: string; auth: string; fails: number }) => {
    const where = `push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`;
    try {
      const r = await send(s, { title: msg.title, body: msg.body, tag: msg.tag || msg.kind, url: msg.url || './#/danas', kind: msg.kind, at: Date.now() }, VAPID,
        { urgency: opts.urgency || 'normal', ttl: opts.ttl, topic: msg.tag });
      if (r.ok) { sent++; await db(where, { method: 'PATCH', body: { last_ok: new Date().toISOString(), fails: 0 } }); }
      else {
        failed++; errors.push(`${r.status} ${r.text}`);
        if (r.gone || s.fails >= 20) await db(where, { method: 'DELETE' });
        else await db(where, { method: 'PATCH', body: { fails: (s.fails || 0) + 1 } });
      }
    } catch (e) { failed++; errors.push(String(e)); }
  }));
  if (errors.length) console.log('push greške:', errors.join(' | '));
  return { devices: subs.length, sent, failed, errors, held: held.length };
}
async function log(member: string | null, kind: string, title: string, body: string, data: unknown = null) {
  await db('activity', { method: 'POST', body: { member_id: member, kind, title, body, data }, prefer: 'return=minimal' });
}
// Pošalji samo jednom (ključ u sent_log)
async function once(key: string): Promise<boolean> {
  const rows = await db('sent_log', { method: 'POST', body: { key }, prefer: 'return=representation,resolution=ignore-duplicates' });
  return Array.isArray(rows) && rows.length > 0;
}

// ---------------- pomoćno ----------------
function local(d = clock()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(d).map(x => [x.type, x.value]));
  const hh = p.hour === '24' ? '00' : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, min: +hh * 60 + +p.minute, hm: `${hh}:${p.minute}` };
}
function addDays(date: string, n: number) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const toMin = (t?: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
// deno-lint-ignore no-explicit-any
const num = (v: any) => { if (v === null || v === undefined || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const f1 = (v: number) => v.toFixed(1).replace('.', ',');
const SLOT: Record<string, string> = {
  naste: 'našte', posleDor: 'posle doručka', preRuc: 'pre ručka', posleRuc: 'posle ručka',
  preVec: 'pre večere', posleVec: 'posle večere', predSpav: 'pred spavanje', noc: 'noću', extra: 'dodatno merenje',
};
const KET: Record<string, string> = { trag: 'u tragu', mali: 'mali (+)', umer: 'umereni (++)', velik: 'veliki (+++)' };
const patientName = (ms: Member[]) => (ms.find(m => m.role === 'unos') || { name: 'Pacijent' }).name;
const plural = (n: number, one: string, many: string) => (n % 10 === 1 && n % 100 !== 11 ? one : many);
const SUMMARY_AT = 21 * 60;

// Sva merenja jednog dana (termini + dodatna) sa vremenom u minutima; off = −1440 za juče
interface Pt { key: string; date: string; v: number; t: string; abs: number; entered: number | null }
// deno-lint-ignore no-explicit-any
function readingsOf(day: any, date: string, off: number, absOf: (ms?: number) => number | null): Pt[] {
  const out: Pt[] = [];
  for (const [slot, e] of Object.entries(day.bg || {}) as [string, { v: unknown; t?: string; u?: number }][]) {
    const v = num(e && e.v), m = toMin(e && e.t);
    if (v === null || m === null) continue;
    out.push({ key: `${date}:${slot}:${v}`, date, v, t: e.t!, abs: m + off, entered: absOf(e.u) });
  }
  for (const x of (day.extra || []) as { id: string; type: string; v: unknown; t?: string; u?: number; del?: number }[]) {
    const v = num(x.v), m = toMin(x.t);
    if (x.del || x.type !== 'bg' || v === null || m === null) continue;
    out.push({ key: `${date}:x:${x.id}`, date, v, t: x.t!, abs: m + off, entered: absOf(x.u) });
  }
  return out;
}

// ---------------- 1) izmena dana ----------------
// deno-lint-ignore no-explicit-any
async function onDay(b: { date: string; by: string | null; old: any; new: any }) {
  const now = local();
  if (b.date < addDays(now.date, -1) || b.date > addDays(now.date, 1)) return { skipped: 'stari datum' };
  const members: Member[] = await db('members?select=*');
  const author = members.find(m => m.id === b.by) || null;
  const who = patientName(members);
  const old = b.old || {}, nw = b.new || {};
  const doses = ((await db('docs?id=eq.therapy&select=data'))[0]?.data?.doses || []) as { id: string; insulin: string; meal?: string; label: string }[];

  const lines: string[] = [];
  // crit = stiže i u tihim satima
  const alarms: { title: string; body: string; tag: string; level: string; crit: boolean }[] = [];
  const bgEvent = (slot: string, v: number, t?: string) => {
    lines.push(`${f1(v)} ${SLOT[slot] || slot}`);
    const at = t ? ` u ${t}` : '';
    if (v < 3.5) alarms.push({ level: 'hipo', crit: true, tag: `bg-${b.date}-${slot}`, title: `🔴 ${who}: hipoglikemija ${f1(v)} mmol/l`, body: `Izmereno ${SLOT[slot] || ''}${at}. Proverite da li je uzeo šećer i javite se.` });
    else if (v < 4) alarms.push({ level: 'nisko', crit: true, tag: `bg-${b.date}-${slot}`, title: `🟠 ${who}: nizak šećer ${f1(v)} mmol/l`, body: `Izmereno ${SLOT[slot] || ''}${at}. Ispod cilja (4,0).` });
    else if (v >= 14) alarms.push({ level: 'visok', crit: false, tag: `bg-${b.date}-${slot}`, title: `🟠 ${who}: visok šećer ${f1(v)} mmol/l`, body: `Izmereno ${SLOT[slot] || ''}${at}. Na 14 i više treba izmeriti ketone u urinu.` });
  };
  for (const [slot, e] of Object.entries(nw.bg || {}) as [string, { v: unknown; t?: string }][]) {
    const v = num(e && e.v);
    if (v === null || num(old.bg?.[slot]?.v) === v) continue;
    bgEvent(slot, v, e.t);
  }
  for (const x of (nw.extra || []) as { id: string; type: string; v: unknown; t?: string; del?: number }[]) {
    if (x.del) continue;
    const o = (old.extra || []).find((y: { id: string }) => y.id === x.id);
    const v = num(x.v);
    if (v === null || (o && num(o.v) === v && !o.del)) continue;
    if (x.type === 'bg') bgEvent('extra', v, x.t);
    if (x.type === 'ins') lines.push(`vanredna doza ${v} j`);
    if (x.type === 'uh') lines.push(`užina ${v} g UH`);
  }
  for (const [id, e] of Object.entries(nw.ins || {}) as [string, { v: unknown; t?: string }][]) {
    const v = num(e && e.v);
    if (v === null || num(old.ins?.[id]?.v) === v) continue;
    const d = doses.find(z => z.id === id);
    lines.push(`${d ? d.insulin.split(' ')[0] : 'insulin'} ${v} j${d && d.meal ? ' (' + d.meal.toLowerCase() + ')' : ''}`);
  }
  const k = nw.misc?.ketoni?.v, ko = old.misc?.ketoni?.v;
  if (k && k !== ko && k !== 'neg') {
    lines.push(`ketoni ${KET[k] || k}`);
    if (k === 'umer' || k === 'velik' || k === 'mali') alarms.push({ level: 'ketoni', crit: k !== 'mali', tag: `ket-${b.date}`, title: `⚠️ ${who}: ketoni u urinu — ${KET[k]}`, body: 'Pogledajte Tabelu 6 u aplikaciji (dodatni insulin) i javite se lekaru ako ketoni rastu.' });
  }
  if (!lines.length) return { events: 0 };
  // ako nije upisao sam pacijent, porodica vidi ko jeste
  if (author && author.role !== 'unos') lines.push(`upis: ${author.name}`);

  // ko dobija: autor ne dobija sopstvene alarme (osim admina, zbog testiranja)
  const notAuthor = (m: Member) => !author || m.id !== author.id || m.role === 'admin';
  const out: Record<string, unknown> = {};
  for (const a of alarms) {
    out[a.tag] = await deliver(members.filter(m => pref(m, 'alarms') && notAuthor(m)), { title: a.title, body: a.body, tag: a.tag, kind: 'alarm' }, { urgency: 'high', critical: a.crit });
    await log(b.by, 'alarm', a.title, a.body, { date: b.date, level: a.level });
  }
  const summary = `${who}: ${lines.join(' · ')}`;
  const alarmed = new Set(alarms.length ? members.filter(m => pref(m, 'alarms')).map(m => m.id) : []);
  out.every = await deliver(members.filter(m => pref(m, 'every') && notAuthor(m) && !alarmed.has(m.id)),
    { title: `📝 Novi unos — ${who}`, body: lines.join(' · '), tag: `entry-${b.date}`, kind: 'entry' });
  await log(b.by, 'entry', summary, lines.join(' · '), { date: b.date });
  return out;
}

// ---------------- 2) svakog minuta ----------------
async function onTick() {
  const now = local();
  const members: Member[] = await db('members?select=*');
  const therapy = (await db('docs?id=eq.therapy&select=data'))[0]?.data;
  const doses = (therapy?.doses || []) as { id: string; slot: string; time: string; insulin: string; dose: number | null; meal?: string; label: string; kind: string }[];
  const day = (await db(`days?date=eq.${now.date}&select=data`))[0]?.data || {};
  const who = patientName(members);
  const writers = members.filter(m => (m.role === 'unos' || m.role === 'admin') && pref(m, 'reminders'));
  const watchers = members.filter(m => m.role !== 'unos' && pref(m, 'missed'));
  const done: string[] = [];

  for (const d of doses) {
    const T = toMin(d.time);
    if (T === null) continue;
    const given = num(day.ins?.[d.id]?.v) !== null;
    const measured = num(day.bg?.[d.slot]?.v) !== null;
    if (given) continue;
    const name = d.meal || d.label;
    if (now.min >= T && now.min < T + 20 && await once(`rem:${now.date}:${d.id}`)) {
      await deliver(writers, { title: `⏰ ${name} · ${d.time}`, body: `Izmeri šećer i upiši dozu (${d.insulin}${d.dose != null ? `, po šemi ${d.dose} j` : ''}).`, tag: `rem-${d.id}`, kind: 'reminder', url: `./#/danas?unos=${d.slot}` });
      done.push('rem ' + d.id);
    }
    if (now.min >= T + 45 && now.min < T + 60 && await once(`rem2:${now.date}:${d.id}`)) {
      await deliver(writers, { title: `⏰ Još nije upisano: ${name}`, body: measured ? 'Šećer je izmeren — upiši i dozu insulina.' : 'Ne zaboravi da izmeriš šećer i upišeš dozu.', tag: `rem-${d.id}`, kind: 'reminder', url: `./#/danas?unos=${d.slot}` }, { urgency: 'high' });
      done.push('rem2 ' + d.id);
    }
    if (now.min >= T + 60 && now.min < T + 120 && await once(`miss:${now.date}:${d.id}`)) {
      const title = `⚠️ ${who}: ${name.toLowerCase()} nije upisan`;
      const body = `Doza u ${d.time} (${d.insulin}) još nije zabeležena${measured ? ', a šećer jeste izmeren' : ''}. Podsetite ga.`;
      await deliver(watchers, { title, body, tag: `miss-${d.id}`, kind: 'missed' }, { urgency: 'high' });
      await log(null, 'missed', title, body, { date: now.date, dose: d.id });
      done.push('miss ' + d.id);
    }
  }
  // merenje 2 h posle obroka
  const POST: Record<string, string> = { naste: 'posleDor', preRuc: 'posleRuc', preVec: 'posleVec' };
  for (const d of doses) {
    const post = POST[d.slot];
    const e = day.ins?.[d.id];
    if (!post || num(e?.v) === null || num(day.bg?.[post]?.v) !== null) continue;
    const t = toMin(e.t) ?? toMin(d.time)!;
    if (now.min >= t + 120 && now.min < t + 140 && await once(`post:${now.date}:${post}`)) {
      await deliver(writers, { title: '🩸 Merenje posle obroka', body: `Prošla su 2 sata od doze (${(d.meal || d.label).toLowerCase()}) — izmeri i upiši šećer.`, tag: `post-${post}`, kind: 'reminder', url: `./#/danas?unos=${post}` });
      done.push('post ' + post);
    }
  }
  // kontrola posle hipoglikemije: pacijentu posle 15 min „izmeri ponovo",
  // porodici posle 30 min ako i dalje nema novog merenja (računa se od merenja ili od upisa, šta je kasnije)
  const yday = addDays(now.date, -1);
  const dayY = (await db(`days?date=eq.${yday}&select=data`))[0]?.data || {};
  const absOf = (ms?: number) => { if (!ms) return null; const l = local(new Date(ms)); return l.date === now.date ? l.min : l.date === yday ? l.min - 1440 : null; };
  const pts = [...readingsOf(dayY, yday, -1440, absOf), ...readingsOf(day, now.date, 0, absOf)];
  for (const r of pts) {
    if (r.v >= 3.5 || pts.some(x => x.abs > r.abs)) continue;
    const base = Math.max(r.abs, r.entered ?? r.abs);
    if (now.min >= base + 15 && now.min < base + 40 && await once(`hre:${r.key}`)) {
      await deliver(members.filter(m => m.role === 'unos' || (m.role === 'admin' && pref(m, 'reminders'))),
        { title: '🩸 Izmeri ponovo šećer', body: `Prošlo je 15 min od merenja ${f1(r.v)} mmol/l (${r.t}). Izmeri i upiši — ako je i dalje nizak, ponovi postupak za hipoglikemiju.`, tag: 'hypo-recheck', kind: 'reminder' },
        { urgency: 'high', critical: true });
      done.push('hre ' + r.key);
    }
    if (now.min >= base + 30 && now.min < base + 120 && await once(`hra:${r.key}`)) {
      const title = `⚠️ ${who}: nema kontrolnog merenja posle hipoglikemije`;
      const body = `Poslednje merenje ${f1(r.v)} mmol/l u ${r.t}, posle toga nije upisano novo. Javite mu se.`;
      await deliver(members.filter(m => m.role !== 'unos' && pref(m, 'alarms')), { title, body, tag: 'hypo-check', kind: 'alarm' }, { urgency: 'high', critical: true });
      await log(null, 'alarm', title, body, { date: r.date, level: 'hipo-kontrola' });
      done.push('hra ' + r.key);
    }
  }
  // večernji sažetak za porodicu u 21 h
  if (now.min >= SUMMARY_AT && now.min < SUMMARY_AT + 20 && await once(`sum:${now.date}`)) {
    const vals = readingsOf(day, now.date, 0, absOf).map(r => r.v);
    const n = vals.length;
    const due = doses.filter(d => { const T = toMin(d.time); return T !== null && T <= now.min; });
    const given = due.filter(d => num(day.ins?.[d.id]?.v) !== null);
    const missing = due.filter(d => !given.includes(d)).map(d => (d.meal || d.label).toLowerCase());
    const hypo = vals.filter(v => v < 3.5).length;
    const ket = day.misc?.ketoni?.v;
    const title = n ? `📊 ${who} danas: ${n} ${plural(n, 'merenje', 'merenja')}, prosek ${f1(vals.reduce((a, v) => a + v, 0) / n)}` : `📊 ${who} danas: nema upisanih merenja`;
    const parts: string[] = [];
    if (due.length) parts.push(`doze ${given.length}/${due.length}${missing.length ? ` (nije upisano: ${missing.join(', ')})` : ''}`);
    if (n) parts.push(`najniža ${f1(Math.min(...vals))} · najviša ${f1(Math.max(...vals))}`);
    if (hypo) parts.push(`hipoglikemija ${hypo}×`);
    if (ket && ket !== 'neg') parts.push(`ketoni ${KET[ket] || ket}`);
    const body = parts.join(' · ') || 'Bez podataka za danas.';
    await deliver(members.filter(m => pref(m, 'summary')), { title, body, tag: `sum-${now.date}`, kind: 'summary' });
    await log(null, 'summary', title, body, { date: now.date });
    done.push('sum');
  }
  // kraj tihih sati: jedno zbirno obaveštenje za sve što je čekalo
  for (const m of members) {
    const q = m.prefs && m.prefs.quiet;
    const end = q && q.on ? toMin(q.to) : null;
    if (end === null || now.min < end || now.min >= end + 30 || inQuiet(m, now.min)) continue;
    if (!await once(`qd:${now.date}:${m.id}`)) continue;
    const rows: { title: string }[] = await db(`push_held?member_id=eq.${m.id}&select=title&order=id.asc`);
    if (!rows.length) continue;
    await db(`push_held?member_id=eq.${m.id}`, { method: 'DELETE' });
    const n = rows.length;
    await deliver([m], { title: `🌅 Tokom tihih sati: ${n} ${plural(n, 'obaveštenje', 'obaveštenja')}`, body: rows.slice(0, 3).map(x => x.title).join(' · ') + (n > 3 ? ` · i još ${n - 3}` : ''), tag: 'digest', kind: 'digest' }, { critical: true });
    done.push('digest ' + m.name);
  }
  // jednom dnevno: čišćenje
  if (now.min >= 180 && now.min < 185 && await once(`clean:${now.date}`)) {
    await db(`sent_log?at=lt.${new Date(Date.now() - 4 * 86400000).toISOString()}`, { method: 'DELETE' });
    await db(`activity?at=lt.${new Date(Date.now() - 90 * 86400000).toISOString()}`, { method: 'DELETE' });
    await db(`push_held?at=lt.${new Date(Date.now() - 2 * 86400000).toISOString()}`, { method: 'DELETE' });
  }
  return { at: now.hm, done };
}

// ---------------- 3) podsetnik od porodice ----------------
async function onNudge(me: Member, b: { text?: string }) {
  const members: Member[] = await db('members?select=*');
  const text = (b.text || '').trim().slice(0, 160) || 'Izmeri šećer i upiši u Beta.';
  const targets = members.filter(m => m.role === 'unos' || m.role === 'admin');
  const title = `🔔 ${me.name} te podseća`;
  const r = await deliver(targets, { title, body: text, tag: 'nudge', kind: 'nudge' }, { urgency: 'high' });
  await log(me.id, 'nudge', title, text, null);
  return r;
}
async function onTest(me: Member) {
  return await deliver([me], { title: '✅ Beta obaveštenja rade', body: `Probno obaveštenje za ${me.name} — ${local().hm}.`, tag: 'test', kind: 'test' }, { urgency: 'high', critical: true });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    if (b.type === 'day' || b.type === 'tick') {
      if (!SECRET || req.headers.get('x-beta-secret') !== SECRET) return json({ error: 'forbidden' }, 403);
      return json(b.type === 'day' ? await onDay(b) : await onTick());
    }
    const me = await memberFromRequest(req);
    if (!me) return json({ error: 'Niste prijavljeni.' }, 401);
    if (b.type === 'nudge') return json(await onNudge(me, b));
    if (b.type === 'test') return json(await onTest(me));
    if (b.type === 'ping') return json({ ok: true, me: me.name, role: me.role });
    return json({ error: 'Nepoznat zahtev.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
