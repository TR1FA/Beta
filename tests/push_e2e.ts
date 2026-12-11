// deno run -A tests/push_e2e.ts — funkcija „push" protiv lažne baze i lažnog push servisa (dešifruje svaku poruku).
import { b64u, unb64u } from '../supabase/functions/push/webpush.ts';

const te = new TextEncoder(), td = new TextDecoder();
const MOCK = 'http://127.0.0.1:54329';
let fails = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? '  ok ' : 'FAIL '} ${m}`); if (!c) fails++; };

// --- članovi i njihovi „uređaji"
const M = [
  { id: 'u1', name: 'Pacijent', role: 'unos', prefs: {} },
  { id: 'p1', name: 'Mama', role: 'prati', prefs: {} },
  { id: 'p2', name: 'Tata', role: 'prati', prefs: { alarms: false } },
  { id: 'a1', name: 'Admin', role: 'admin', prefs: {} },
];
const keys: Record<string, { priv: CryptoKey; pub: Uint8Array; auth: Uint8Array }> = {};
const subs: Record<string, unknown>[] = [];
for (const m of M) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  keys[m.id] = { priv: kp.privateKey, pub, auth };
  subs.push({ endpoint: `${MOCK}/push/${m.id}`, member_id: m.id, p256dh: b64u(pub), auth: b64u(auth), fails: 0 });
}
// --- VAPID ključ funkcije
const vk = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']) as CryptoKeyPair;
const vpub = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', vk.publicKey)));
const vpriv = (await crypto.subtle.exportKey('jwk', vk.privateKey)).d!;

// --- lokalno vreme (Beograd) za terapiju
const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]));
const today = `${p.year}-${p.month}-${p.day}`;
const nowMin = +(p.hour === '24' ? 0 : p.hour) * 60 + +p.minute;
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const therapy = { doses: [
  { id: 'dor', slot: 'naste', time: hm(Math.max(0, nowMin - 1)), insulin: 'Actrapid FlexPen', dose: 15, meal: 'Doručak', label: 'Pre doručka', kind: 'kratko' },
  { id: 'ruc', slot: 'preRuc', time: hm(Math.max(0, nowMin - 61)), insulin: 'Actrapid FlexPen', dose: 12, meal: 'Ručak', label: 'Pre ručka', kind: 'kratko' },
] };
const days: Record<string, unknown> = {};
const sent = new Set<string>();
const activity: Record<string, unknown>[] = [];
const held: Record<string, unknown>[] = [];
const inbox: { to: string; msg: Record<string, string>; vapid: string }[] = [];

async function decrypt(to: string, body: Uint8Array) {
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const k = keys[to];
  const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, k.priv, 256));
  const hk = async (s: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const ikm = await hk(k.auth, ecdh, new Uint8Array([...te.encode('WebPush: info\0'), ...k.pub, ...asPub]), 32);
  const cek = await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), ct));
  return JSON.parse(td.decode(pt.slice(0, pt.lastIndexOf(2))));
}

// --- lažna baza + push servis
const mock = Deno.serve({ port: 54329, hostname: '127.0.0.1', onListen() {} }, async req => {
  const u = new URL(req.url);
  const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
  if (u.pathname.startsWith('/push/')) {
    const to = u.pathname.split('/')[2];
    inbox.push({ to, msg: await decrypt(to, new Uint8Array(await req.arrayBuffer())), vapid: req.headers.get('authorization') || '' });
    return new Response(null, { status: 201 });
  }
  if (u.pathname === '/auth/v1/user') {
    const t = (req.headers.get('authorization') || '').replace('Bearer ', '');
    return t.startsWith('tok-') ? J({ id: t.slice(4) }) : J({ msg: 'bad' }, 401);
  }
  const table = u.pathname.replace('/rest/v1/', '');
  const q = u.search;
  if (table === 'members') return J(q.includes('id=eq.') ? M.filter(m => q.includes(`id=eq.${m.id}`)) : M);
  if (table === 'docs') return J([{ data: therapy }]);
  if (table === 'days') { const d = /date=eq\.([\d-]+)/.exec(q)?.[1] || ''; return J(days[d] ? [{ data: days[d] }] : []); }
  if (table === 'push_subs') {
    if (req.method === 'GET') { const ids = /in\.\(([^)]*)\)/.exec(decodeURIComponent(q))?.[1].split(',') || []; return J(subs.filter(s => ids.includes(s.member_id as string))); }
    return new Response(null, { status: 204 });
  }
  if (table === 'activity') {
    if (req.method !== 'POST') return new Response(null, { status: 204 });
    activity.push(await req.json()); return new Response(null, { status: 201 });
  }
  if (table === 'push_held') {
    const mid = /member_id=eq\.([\w-]+)/.exec(q)?.[1];
    if (req.method === 'POST') { held.push(...(await req.json())); return new Response(null, { status: 201 }); }
    if (req.method === 'GET') return J(held.filter(h => h.member_id === mid));
    if (req.method === 'DELETE' && mid) { for (let i = held.length - 1; i >= 0; i--) if (held[i].member_id === mid) held.splice(i, 1); }
    return new Response(null, { status: 204 });
  }
  if (table === 'sent_log') {
    if (req.method !== 'POST') return new Response(null, { status: 204 });
    const { key } = await req.json();
    if (sent.has(key)) return J([], 201);
    sent.add(key); return J([{ key }], 201);
  }
  return J({ error: 'nepoznato ' + table }, 404);
});

Deno.env.set('SUPABASE_URL', MOCK);
Deno.env.set('BETA_SERVICE_KEY', 'service-test-key');
Deno.env.set('BETA_PUSH_SECRET', 'tajna');
Deno.env.set('BETA_VAPID_PUBLIC', vpub);
Deno.env.set('BETA_VAPID_PRIVATE', vpriv);
await import('../supabase/functions/push/index.ts'); // pokreće Deno.serve na :8000
const FN = 'http://127.0.0.1:8000';
const call = (body: unknown, h: Record<string, string> = {}) => fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json() }));
const S = { 'x-beta-secret': 'tajna' };
const take = () => inbox.splice(0, inbox.length);

console.log('1) bez tajne → odbijeno');
ok((await call({ type: 'tick' })).status === 403, 'tick bez tajne = 403');
ok((await call({ type: 'test' })).status === 401, 'test bez prijave = 401');

console.log('2) hipoglikemija koju upisuje pacijent');
let r = await call({ type: 'day', date: today, by: 'u1', old: null, new: { bg: { preRuc: { v: 3.2, t: '12:55', u: 1 } } } }, S);
let got = take();
ok(r.status === 200, 'status 200 ' + JSON.stringify(r.body).slice(0, 120));
ok(got.some(x => x.to === 'p1' && /hipoglikemija 3,2/.test(x.msg.title)), 'mama dobija alarm');
ok(got.some(x => x.to === 'a1' && /hipoglikemija/.test(x.msg.title)), 'admin dobija alarm');
ok(!got.some(x => x.to === 'u1'), 'pacijent ne dobija sopstveni alarm');
ok(!got.some(x => x.to === 'p2'), 'tata isključio alarme');
ok(got.every(x => /^vapid t=.+, k=/.test(x.vapid)), 'VAPID zaglavlje');
ok(activity.some(a => a.kind === 'alarm') && activity.some(a => a.kind === 'entry'), 'upisano u aktivnost');

console.log('3) normalan unos → samo „svaki unos" (admin)');
r = await call({ type: 'day', date: today, by: 'u1', old: { bg: { preRuc: { v: 3.2 } } }, new: { bg: { preRuc: { v: 3.2 }, posleRuc: { v: 8.1, t: '15:00' } }, ins: { ruc: { v: 12, t: '13:00' } } } }, S);
got = take();
ok(got.length === 1 && got[0].to === 'a1' && /8,1 posle ručka/.test(got[0].msg.body) && /Actrapid 12 j/.test(got[0].msg.body), 'admin: ' + (got[0]?.msg.body || '-'));

console.log('4) stari datum se preskače');
r = await call({ type: 'day', date: '2020-01-01', by: 'u1', old: null, new: { bg: { naste: { v: 2.5 } } } }, S);
ok(take().length === 0 && r.body.skipped, 'bez obaveštenja za stari dan');

console.log('5) tick: podsetnik i propušten unos');
r = await call({ type: 'tick' }, S);
got = take();
ok(nowMin < 2 || got.some(x => x.to === 'u1' && /Doručak/.test(x.msg.title)), 'pacijent dobija podsetnik za doručak');
ok(nowMin < 62 || got.some(x => x.to === 'p1' && /ručak nije upisan/.test(x.msg.title)), 'mama dobija „ručak nije upisan"');
ok(!got.some(x => x.to === 'p1' && /Doručak ·/.test(x.msg.title)), 'mama ne dobija podsetnik za dozu');
r = await call({ type: 'tick' }, S);
ok(take().length === 0, 'drugi tick ne ponavlja');

console.log('6) podsetnik od mame i probno obaveštenje');
r = await call({ type: 'nudge', text: 'Izmeri šećer!' }, { Authorization: 'Bearer tok-p1' });
got = take();
ok(got.some(x => x.to === 'u1' && x.msg.title === '🔔 Mama te podseća' && x.msg.body === 'Izmeri šećer!'), 'pacijent dobija podsetnik');
ok(!got.some(x => x.to === 'p2'), 'tata ne dobija');
r = await call({ type: 'test' }, { Authorization: 'Bearer tok-a1' });
got = take();
ok(got.length === 1 && got[0].to === 'a1', 'probno samo meni');

// ---- od ovde sat je zadat (BETA_TEST_NOW, UTC); 15. jun = letnje vreme, Beograd = UTC+2
const at = (iso: string) => Deno.env.set('BETA_TEST_NOW', iso);
const ms = (iso: string) => Date.parse(iso);
therapy.doses.length = 0;

console.log('7) kontrola posle hipoglikemije');
days['2026-06-15'] = { bg: { naste: { v: 3.1, t: '09:40', u: ms('2026-06-15T07:41:00Z') } } };
at('2026-06-15T07:50:00Z'); // 09:50 — još rano
r = await call({ type: 'tick' }, S);
ok(take().length === 0, '10 min posle: još ništa');
at('2026-06-15T07:57:00Z'); // 09:57
r = await call({ type: 'tick' }, S);
got = take();
ok(got.some(x => x.to === 'u1' && /Izmeri ponovo/.test(x.msg.title)), 'pacijent: „Izmeri ponovo" posle 15 min');
ok(!got.some(x => x.to === 'p1'), 'mama još ne dobija ništa');
at('2026-06-15T08:12:00Z'); // 10:12
r = await call({ type: 'tick' }, S);
got = take();
ok(got.some(x => x.to === 'p1' && /nema kontrolnog merenja/.test(x.msg.title)), 'mama: „nema kontrolnog merenja" posle 30 min');
ok(got.some(x => x.to === 'a1') && !got.some(x => x.to === 'u1') && !got.some(x => x.to === 'p2'), 'admin da, pacijent ne, tata (alarmi isključeni) ne');
ok(activity.some(a => (a.data as { level?: string } | null)?.level === 'hipo-kontrola'), 'upisano u aktivnost');
r = await call({ type: 'tick' }, S);
ok(take().length === 0, 'ne ponavlja se');
days['2026-06-16'] = { bg: { naste: { v: 3.0, t: '09:40', u: ms('2026-06-16T07:40:00Z') }, posleDor: { v: 5.6, t: '09:55', u: ms('2026-06-16T07:55:00Z') } } };
at('2026-06-16T08:15:00Z');
r = await call({ type: 'tick' }, S);
ok(!take().some(x => /Izmeri ponovo|kontrolnog/.test(x.msg.title)), 'ponovo izmereno → bez upozorenja');

console.log('8) večernji sažetak u 21 h');
therapy.doses.push(
  { id: 'dor', slot: 'naste', time: '07:00', insulin: 'Actrapid FlexPen', dose: 15, meal: 'Doručak', label: 'Pre doručka', kind: 'kratko' },
  { id: 'ruc', slot: 'preRuc', time: '13:00', insulin: 'Actrapid FlexPen', dose: 12, meal: 'Ručak', label: 'Pre ručka', kind: 'kratko' },
  { id: 'noc', slot: 'predSpav', time: '22:00', insulin: 'Tresiba', dose: 20, meal: undefined as unknown as string, label: 'Pred spavanje', kind: 'bazalni' });
days['2026-06-15'] = { bg: { naste: { v: 3.1, t: '09:40', u: ms('2026-06-15T07:41:00Z') }, posleDor: { v: 9.4, t: '11:00' }, preVec: { v: 7.2, t: '18:50' } }, ins: { dor: { v: 15 } }, misc: { ketoni: { v: 'trag' } } };
at('2026-06-15T19:03:00Z'); // 21:03
r = await call({ type: 'tick' }, S);
got = take().filter(x => /danas/.test(x.msg.title));
const sum = got.find(x => x.to === 'p1');
ok(!!sum && /3 merenja, prosek 6,6/.test(sum.msg.title), 'mama: ' + (sum?.msg.title || '-'));
ok(!!sum && /doze 1\/2 \(nije upisano: ručak\)/.test(sum.msg.body) && /najniža 3,1/.test(sum.msg.body) && /hipoglikemija 1×/.test(sum.msg.body) && /ketoni u tragu/.test(sum.msg.body), 'telo: ' + (sum?.msg.body || '-'));
ok(got.some(x => x.to === 'p2') && got.some(x => x.to === 'a1') && !got.some(x => x.to === 'u1'), 'tata i admin da, pacijent ne');
r = await call({ type: 'tick' }, S);
ok(!take().some(x => /danas/.test(x.msg.title)), 'sažetak samo jednom');
therapy.doses.length = 0;

console.log('9) tihi sati (mama 22–07)');
(M[1].prefs as Record<string, unknown>).quiet = { on: true, from: '22:00', to: '07:00' };
at('2026-06-17T21:30:00Z'); // 23:30
r = await call({ type: 'day', date: '2026-06-17', by: 'u1', old: null, new: { bg: { posleVec: { v: 15.2, t: '23:25' } } } }, S);
got = take();
ok(!got.some(x => x.to === 'p1') && got.some(x => x.to === 'a1'), 'visok šećer: mama u tihim satima ne dobija, admin dobija');
ok(held.some(h => h.member_id === 'p1'), 'sačuvano za jutro');
r = await call({ type: 'day', date: '2026-06-17', by: 'u1', old: { bg: { posleVec: { v: 15.2 } } }, new: { bg: { posleVec: { v: 15.2 }, predSpav: { v: 3.0, t: '23:29' } } } }, S);
ok(take().some(x => x.to === 'p1' && /hipoglikemija/.test(x.msg.title)), 'hipoglikemija stiže i u tihim satima');
r = await call({ type: 'nudge', text: 'Laku noć' }, { Authorization: 'Bearer tok-a1' });
take();
at('2026-06-18T05:04:00Z'); // 07:04
r = await call({ type: 'tick' }, S);
got = take();
const dg = got.find(x => x.to === 'p1' && /Tokom tihih sati/.test(x.msg.title));
ok(!!dg && /1 obaveštenje/.test(dg.msg.title) && /visok šećer 15,2/.test(dg.msg.body), 'jutarnji zbir: ' + (dg ? dg.msg.title + ' — ' + dg.msg.body : '-'));
ok(!held.some(h => h.member_id === 'p1'), 'sačuvano je obrisano posle slanja');
r = await call({ type: 'test' }, { Authorization: 'Bearer tok-p1' });
ok(take().some(x => x.to === 'p1'), 'probno obaveštenje uvek stiže');
Deno.env.delete('BETA_TEST_NOW');

console.log(fails ? `\n${fails} GREŠAKA` : '\nSVE PROŠLO');
await mock.shutdown();
Deno.exit(fails ? 1 : 0);
