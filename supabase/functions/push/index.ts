// Beta — server za obaveštenja (Supabase Edge Function „push").
//   type=day   (okidač baze pri svakoj izmeni dana)  → alarmi i obaveštenja porodici
//   type=tick  (pg_cron svakog minuta)               → podsetnici za doze, propušteni unosi, merenje posle obroka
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

interface Member { id: string; name: string; role: 'unos' | 'prati' | 'admin'; prefs: Record<string, boolean> | null }
const DEF: Record<string, Record<string, boolean>> = {
  unos: { reminders: true, alarms: false, missed: false, every: false, nudges: true },
  prati: { reminders: false, alarms: true, missed: true, every: false, nudges: false },
  admin: { reminders: true, alarms: true, missed: true, every: true, nudges: true },
};
const pref = (m: Member, k: string) => (m.prefs && k in m.prefs ? !!m.prefs[k] : !!(DEF[m.role] || {})[k]);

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
async function deliver(targets: Member[], msg: Msg, opts: { urgency?: 'normal' | 'high'; ttl?: number } = {}) {
  const ids = [...new Set(targets.map(m => m.id))];
  if (!ids.length) return { devices: 0, sent: 0, failed: 0 };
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
  return { devices: subs.length, sent, failed, errors };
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
function local(d = new Date()) {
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
  const alarms: { title: string; body: string; tag: string; level: string }[] = [];
  const bgEvent = (slot: string, v: number, t?: string) => {
    lines.push(`${f1(v)} ${SLOT[slot] || slot}`);
    const at = t ? ` u ${t}` : '';
    if (v < 3.5) alarms.push({ level: 'hipo', tag: `bg-${b.date}-${slot}`, title: `🔴 ${who}: hipoglikemija ${f1(v)} mmol/l`, body: `Izmereno ${SLOT[slot] || ''}${at}. Proverite da li je uzeo šećer i javite se.` });
    else if (v < 4) alarms.push({ level: 'nisko', tag: `bg-${b.date}-${slot}`, title: `🟠 ${who}: nizak šećer ${f1(v)} mmol/l`, body: `Izmereno ${SLOT[slot] || ''}${at}. Ispod cilja (4,0).` });
    else if (v >= 14) alarms.push({ level: 'visok', tag: `bg-${b.date}-${slot}`, title: `🟠 ${who}: visok šećer ${f1(v)} mmol/l`, body: `Izmereno ${SLOT[slot] || ''}${at}. Na 14 i više treba izmeriti ketone u urinu.` });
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
    if (k === 'umer' || k === 'velik' || k === 'mali') alarms.push({ level: 'ketoni', tag: `ket-${b.date}`, title: `⚠️ ${who}: ketoni u urinu — ${KET[k]}`, body: 'Pogledajte Tabelu 6 u aplikaciji (dodatni insulin) i javite se lekaru ako ketoni rastu.' });
  }
  if (!lines.length) return { events: 0 };
  // ako nije upisao sam pacijent, porodica vidi ko jeste
  if (author && author.role !== 'unos') lines.push(`upis: ${author.name}`);

  // ko dobija: autor ne dobija sopstvene alarme (osim admina, zbog testiranja)
  const notAuthor = (m: Member) => !author || m.id !== author.id || m.role === 'admin';
  const out: Record<string, unknown> = {};
  for (const a of alarms) {
    out[a.tag] = await deliver(members.filter(m => pref(m, 'alarms') && notAuthor(m)), { title: a.title, body: a.body, tag: a.tag, kind: 'alarm' }, { urgency: 'high' });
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
  // jednom dnevno: čišćenje
  if (now.min >= 180 && now.min < 185 && await once(`clean:${now.date}`)) {
    await db(`sent_log?at=lt.${new Date(Date.now() - 4 * 86400000).toISOString()}`, { method: 'DELETE' });
    await db(`activity?at=lt.${new Date(Date.now() - 90 * 86400000).toISOString()}`, { method: 'DELETE' });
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
  return await deliver([me], { title: '✅ Beta obaveštenja rade', body: `Probno obaveštenje za ${me.name} — ${local().hm}.`, tag: 'test', kind: 'test' }, { urgency: 'high' });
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
