// Beta oblak: porodični nalozi, sinhronizacija dnevnika uživo i push obaveštenja (Supabase).
// Bez naloga aplikacija radi kao i ranije — samo na telefonu.
import * as S from './store.js';
import { CLOUD } from './config.js';

const ME_KEY = 'beta.me';
const SYNC_KEY = 'beta.sync';
let sb = null, me = null, members = [], activity = [], channel = null;
let syncing = false, again = false, timer = null, applying = false;
let status = 'off'; // off | ok | sync | offline | error
const listeners = new Set();

export const configured = () => !!(CLOUD.url && CLOUD.key && window.supabase);
export const member = () => me;
export const team = () => members;
export const feed = () => activity;
export const syncStatus = () => status;
export const canWrite = () => !me || me.role === 'unos' || me.role === 'admin';
export const isFollower = () => !!me && me.role === 'prati';
export const patient = () => (members.find(m => m.role === 'unos') || { name: 'Pacijent' }).name;
export function onUpdate(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(what) { listeners.forEach(fn => { try { fn(what); } catch (e) { console.error(e); } }); }
function setStatus(s) { if (s !== status) { status = s; emit('status'); } }

export const ROLE = { unos: 'unosi podatke', prati: 'prati', admin: 'admin (test)' };
export function slug(name) {
  return name.trim().toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
}
const meta = () => { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || { cursor: null }; } catch (e) { return { cursor: null }; } };
const saveMeta = m => localStorage.setItem(SYNC_KEY, JSON.stringify(m));
const emptyDay = () => ({ bg: {}, ins: {}, uh: {}, extra: [], misc: {} });

// ---------------------------------------------------------------- prijava
export async function init() {
  if (!configured()) return null;
  sb = window.supabase.createClient(CLOUD.url, CLOUD.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'beta.auth' } });
  S.onChange(() => { if (!applying && me && canWrite()) schedule(); });
  window.addEventListener('online', () => me && sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me) { sync(); touch(); } });
  try { const c = JSON.parse(localStorage.getItem(ME_KEY)); if (c) { me = c.me; members = c.members || []; } } catch (e) {}
  const { data } = await sb.auth.getSession();
  if (!data.session) { me = null; members = []; emit('auth'); return null; }
  await loadMember().catch(() => setStatus('offline'));
  emit('auth');
  if (me) { startRealtime(); sync(); loadActivity(); }
  return me;
}
async function loadMember() {
  const { data: u } = await sb.auth.getUser();
  if (!u || !u.user) throw new Error('offline');
  const { data, error } = await sb.from('members').select('*').order('created_at');
  if (error) throw error;
  members = data || [];
  me = members.find(m => m.id === u.user.id) || null;
  me && (me.mustChange = !!(u.user.user_metadata || {}).must_change);
  localStorage.setItem(ME_KEY, JSON.stringify({ me, members }));
  touch();
}
function touch() { if (me && sb) sb.from('members').update({ last_seen: new Date().toISOString() }).eq('id', me.id).then(() => {}, () => {}); }

export async function login(name, password) {
  if (!sb) throw new Error('Server nije podešen.');
  const email = `${slug(name)}@${CLOUD.domain}`;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid|credentials/i.test(error.message) ? 'Pogrešno ime ili šifra.' : /fetch|network/i.test(error.message) ? 'Nema interneta.' : error.message);
  await loadMember();
  if (!me) { await sb.auth.signOut(); throw new Error('Ovaj nalog nije član porodice.'); }
  localStorage.setItem('beta.lastName', name.trim());
  emit('auth');
  return me;
}
// Posle prijave: šta sa podacima koji su već na telefonu
export function localDays() { return Object.values(S.get().days).filter(S.hasData).length; }
export async function startFresh(keepLocal) {
  if (!keepLocal || !canWrite()) S.resetDiary(); else S.markAllDirty();
  saveMeta({ cursor: null });
  S.save();
  startRealtime();
  await sync({ full: true });
}
export async function changePassword(pw) {
  const { error } = await sb.auth.updateUser({ password: pw, data: { must_change: false } });
  if (error) throw new Error(/weak|short|length/i.test(error.message) ? 'Šifra je prekratka (najmanje 8 znakova).' : /same|different/i.test(error.message) ? 'Nova šifra mora da se razlikuje od stare.' : error.message);
  if (me) { me.mustChange = false; localStorage.setItem(ME_KEY, JSON.stringify({ me, members })); }
}
export async function logout() {
  try { await unsubscribePush(); } catch (e) {}
  stopRealtime();
  const wasFollower = isFollower();
  try { await sb.auth.signOut(); } catch (e) {}
  me = null; members = []; activity = [];
  localStorage.removeItem(ME_KEY); localStorage.removeItem(SYNC_KEY); localStorage.removeItem('beta.push');
  if (wasFollower) { S.resetDiary(); S.save(); }
  setStatus('off'); emit('auth');
}

// ---------------------------------------------------------------- sinhronizacija
function schedule(ms = 1200) { clearTimeout(timer); timer = setTimeout(() => sync(), ms); }
function apply(fn) { applying = true; try { return fn(); } finally { applying = false; } }

export async function sync({ full = false } = {}) {
  if (!sb || !me) return;
  if (syncing) { again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  syncing = true; setStatus('sync');
  try {
    const m = meta();
    // 1) preuzmi izmene sa servera
    let changed = 0;
    let q = sb.from('days').select('date,data,updated_at').order('updated_at', { ascending: true }).limit(2000);
    if (m.cursor && !full) q = q.gt('updated_at', m.cursor);
    const { data: rows, error } = await q;
    if (error) throw error;
    apply(() => { for (const r of rows || []) { changed += S.mergeDay(S.day(r.date, true), r.data); if (!m.cursor || r.updated_at > m.cursor) m.cursor = r.updated_at; } });
    const { data: docs, error: e2 } = await sb.from('docs').select('id,data,updated_at');
    if (e2) throw e2;
    for (const d of docs || []) changed += applyDoc(d);
    // 2) pošalji svoje izmene (samo ko unosi)
    if (canWrite()) {
      for (const date of S.dirtyList('days')) {
        const { data: srv, error: e3 } = await sb.from('days').select('data').eq('date', date).maybeSingle();
        if (e3) throw e3;
        const merged = structuredClone(srv ? srv.data : emptyDay());
        const local = S.day(date, true);
        S.mergeDay(merged, local);
        const { error: e4 } = await sb.from('days').upsert({ date, data: merged });
        if (e4) throw e4;
        apply(() => { changed += S.mergeDay(local, merged); });
        S.clean('days', date);
      }
      for (const id of S.dirtyList('docs')) {
        const st = S.get();
        const data = id === 'therapy' ? st.therapy : id === 'weeks' ? st.weeks : id === 'foods' ? { list: st.foods } : { name: st.profile.name, u: Date.now() };
        const { error: e5 } = await sb.from('docs').upsert({ id, data });
        if (e5) throw e5;
        S.clean('docs', id);
      }
    }
    saveMeta(m);
    if (changed) apply(() => S.save());
    setStatus('ok');
  } catch (e) {
    console.warn('sync', e);
    setStatus(navigator.onLine ? 'error' : 'offline');
  } finally {
    syncing = false;
    if (again) { again = false; schedule(300); }
  }
}
function applyDoc(d) {
  const st = S.get();
  let n = 0;
  apply(() => {
    if (d.id === 'therapy' && d.data && (d.data.u || 0) > (st.therapy.u || 0)) { st.therapy = { ...st.therapy, ...d.data }; st.profile.accepted = true; n++; }
    if (d.id === 'weeks') n += S.mergeWeeks(st.weeks, d.data);
    if (d.id === 'foods') for (const f of (d.data && d.data.list) || []) if (!st.foods.some(g => g.id === f.id)) { st.foods.push(f); n++; }
    if (d.id === 'profile' && d.data && d.data.name && d.data.name !== st.profile.name && !S.dirtyList('docs').includes('profile')) { st.profile.name = d.data.name; n++; }
  });
  return n;
}

// ---------------------------------------------------------------- uživo
function startRealtime() {
  if (!sb || !me) return;
  stopRealtime();
  channel = sb.channel('beta-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'days' }, p => {
      if (!p.new || !p.new.date) return;
      const n = apply(() => S.mergeDay(S.day(p.new.date, true), p.new.data));
      if (n) apply(() => S.save());
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => { if (p.new && applyDoc(p.new)) apply(() => S.save()); })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity' }, p => { activity = mergeActivity(activity, [p.new]); emit('activity'); })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'members' }, p => {
      const i = members.findIndex(x => x.id === p.new.id);
      if (i >= 0) { members[i] = { ...members[i], ...p.new }; emit('members'); }
    })
    .subscribe();
}
function stopRealtime() { if (channel && sb) sb.removeChannel(channel); channel = null; }

export async function loadActivity() {
  if (!sb || !me) return activity;
  const { data } = await sb.from('activity').select('*').order('at', { ascending: false }).limit(40);
  if (data) { activity = mergeActivity(activity.filter(a => a.id > (data[0]?.id || 0)), data); emit('activity'); }
  return activity;
}
// isti zapis može stići i uživo i kroz učitavanje — jednom po id-u, najnoviji prvi
function mergeActivity(cur, add) {
  const byId = new Map(cur.map(a => [a.id, a]));
  for (const a of add) byId.set(a.id, a);
  return [...byId.values()].sort((a, b) => b.id - a.id).slice(0, 50);
}
export async function refreshMembers() { if (sb && me) { await loadMember().catch(() => {}); emit('members'); } return members; }
export async function savePrefs(prefs) {
  const { error } = await sb.from('members').update({ prefs }).eq('id', me.id);
  if (error) throw error;
  me.prefs = prefs; localStorage.setItem(ME_KEY, JSON.stringify({ me, members }));
}
export const PREF_DEF = {
  unos: { reminders: true, alarms: false, missed: false, every: false, summary: false },
  prati: { reminders: false, alarms: true, missed: true, every: false, summary: true },
  admin: { reminders: true, alarms: true, missed: true, every: true, summary: true },
};
export const QUIET_DEF = { on: false, from: '23:00', to: '07:00' };
export function prefs() {
  const p = { ...(PREF_DEF[me && me.role] || {}), ...((me && me.prefs) || {}) };
  p.quiet = { ...QUIET_DEF, ...(p.quiet || {}) };
  return p;
}

// ---------------------------------------------------------------- push
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  return sub && localStorage.getItem('beta.push') === me?.id ? 'on' : 'off';
}
export async function enablePush() {
  if (!pushSupported()) throw new Error('Ovaj pregledač ne podržava push obaveštenja. Na iPhone-u: dodaj Beta na početni ekran i otvori je sa ikonice (iOS 16.4+).');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Obaveštenja nisu dozvoljena — uključi ih u podešavanjima telefona za Beta.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const key = unb64u(CLOUD.vapid);
  if (sub && sub.options && sub.options.applicationServerKey) {
    const cur = new Uint8Array(sub.options.applicationServerKey);
    if (cur.length !== key.length || cur.some((b, i) => b !== key[i])) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const j = sub.toJSON();
  await sb.from('push_subs').delete().eq('endpoint', j.endpoint);
  const { error } = await sb.from('push_subs').upsert({ endpoint: j.endpoint, member_id: me.id, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 180) });
  if (error) throw new Error('Uređaj nije prijavljen na serveru: ' + error.message);
  localStorage.setItem('beta.push', me.id);
  return true;
}
export async function unsubscribePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  if (sub) { if (sb && me) await sb.from('push_subs').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  localStorage.removeItem('beta.push');
}
async function fn(body) {
  const { data, error } = await sb.functions.invoke('push', { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch (e) {}
    throw new Error(msg);
  }
  return data;
}
export const testPush = () => fn({ type: 'test' });
export const nudge = text => fn({ type: 'nudge', text });
