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
  if (table === 'activity') { activity.push(await req.json()); return new Response(null, { status: 201 }); }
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

console.log(fails ? `\n${fails} GREŠAKA` : '\nSVE PROŠLO');
await mock.shutdown();
Deno.exit(fails ? 1 : 0);
