// deno test tests/webpush.test.ts — provera Web Push šifrovanja (RFC 8291 primer) i VAPID potpisa.
import { b64u, encrypt, unb64u, vapidAuth } from '../supabase/functions/push/webpush.ts';

function eq(a: unknown, b: unknown, msg: string) { if (a !== b) throw new Error(`${msg}\n  dobijeno: ${a}\n  očekivano: ${b}`); }

Deno.test('RFC 8291 §5 — primer šifrovane poruke', async () => {
  const out = await encrypt(new TextEncoder().encode('When I grow up, I want to be a watermelon'),
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    'BTBZMqHH6r4Tts7J_aSIgg',
    { asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
      asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' });
  eq(b64u(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'šifrovano');
});

Deno.test('VAPID — JWT potpis se proverava javnim ključem', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const d = (await crypto.subtle.exportKey('jwk', kp.privateKey)).d!;
  const h = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc', { publicKey: b64u(pub), privateKey: d, subject: 'https://tr1fa.github.io/Beta/' });
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
  const claims = JSON.parse(new TextDecoder().decode(unb64u(m[2])));
  eq(claims.aud, 'https://fcm.googleapis.com', 'aud');
  eq(m[4], b64u(pub), 'k');
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, unb64u(m[3]) as BufferSource, new TextEncoder().encode(`${m[1]}.${m[2]}`) as BufferSource);
  eq(ok, true, 'potpis');
});
