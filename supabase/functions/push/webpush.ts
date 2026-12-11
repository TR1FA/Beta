// Web Push bez spoljnih biblioteka: šifrovanje poruke (RFC 8291, aes128gcm) i VAPID potpis (RFC 8292),
// samo pomoću WebCrypto — radi u Deno / Supabase Edge Functions.

const te = new TextEncoder();

export function b64u(buf: ArrayBuffer | Uint8Array): string {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s: string): Uint8Array {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, len * 8));
}
function ecJwk(pub: Uint8Array, d?: string): JsonWebKey {
  const jwk: JsonWebKey = { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true };
  if (d) jwk.d = d;
  return jwk;
}

export interface Vapid { publicKey: string; privateKey: string; subject: string } // base64url: javni 65 B, privatni d 32 B
export interface Sub { endpoint: string; p256dh: string; auth: string }

let cachedKey: CryptoKey | null = null;
let cachedFor = '';
async function signingKey(v: Vapid): Promise<CryptoKey> {
  if (cachedKey && cachedFor === v.privateKey) return cachedKey;
  cachedKey = await crypto.subtle.importKey('jwk', ecJwk(unb64u(v.publicKey), v.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  cachedFor = v.privateKey;
  return cachedKey;
}

export async function vapidAuth(endpoint: string, v: Vapid, now = Date.now()): Promise<string> {
  const head = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(v), te.encode(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${v.publicKey}`;
}

// Šifrovanje sadržaja za jednu pretplatu. test: fiksni ključ servera i so (za proveru sa RFC 8291 primerom).
export async function encrypt(payload: Uint8Array, p256dh: string, auth: string,
  test?: { asPublic: string; asPrivate: string; salt: string }): Promise<Uint8Array> {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  let asPrivate: CryptoKey, asPublic: Uint8Array;
  if (test) {
    asPublic = unb64u(test.asPublic);
    asPrivate = await crypto.subtle.importKey('jwk', ecJwk(asPublic, test.asPrivate), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  } else {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    asPrivate = kp.privateKey;
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(te.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = test ? unb64u(test.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, key, concat(payload, new Uint8Array([2])) as BufferSource));
  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  header.set(asPublic, 21);
  return concat(header, ct);
}

export interface SendResult { ok: boolean; status: number; gone: boolean; text: string }
export async function send(sub: Sub, data: unknown, v: Vapid,
  opts: { ttl?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string } = {}): Promise<SendResult> {
  const body = await encrypt(te.encode(JSON.stringify(data)), sub.p256dh, sub.auth);
  const headers: Record<string, string> = {
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttl ?? 6 * 3600),
    Urgency: opts.urgency || 'normal',
    Authorization: await vapidAuth(sub.endpoint, v),
  };
  if (opts.topic) headers.Topic = opts.topic.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const res = await fetch(sub.endpoint, { method: 'POST', headers, body: body as BodyInit });
  const text = res.ok ? '' : (await res.text()).slice(0, 300);
  if (res.ok) await res.body?.cancel().catch(() => {});
  return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410, text };
}
