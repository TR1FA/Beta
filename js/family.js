// Porodica: prijava, nalog, push obaveštenja, podsetnici i aktivnost.
import * as S from './store.js';
import * as cloud from './cloud.js';
import { esc, icon, tile, toast, openSheet, choiceBox, $, $$ } from './ui.js';

const COLORS = ['#2563eb', '#db2777', '#16a34a', '#d97706', '#7c3aed', '#0891b2'];
export function avatar(m, size = '') {
  const i = Math.max(0, cloud.team().findIndex(x => x.id === m.id));
  return `<span class="avatar ${size}" style="--c:${COLORS[i % COLORS.length]}">${esc((m.name || '?').charAt(0).toUpperCase())}</span>`;
}
export function seen(iso) {
  if (!iso) return 'još se nije prijavio/la';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 2) return 'aktivan/na sada';
  if (min < 60) return `aktivan/na pre ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `aktivan/na pre ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'aktivan/na juče' : `aktivan/na pre ${d} dana`;
}
function when(iso) {
  const d = new Date(iso), now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return hm;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'juče ' + hm;
  return `${d.getDate()}.${d.getMonth() + 1}. ${hm}`;
}
const KIND = { alarm: ['dropLow', 'hypo'], entry: ['edit', 'ther'], missed: ['clock', 'sick'], nudge: ['bellRing', 'bell'], reminder: ['timer', 'ins'], test: ['check', 'good'], summary: ['chart', 'guide'] };
export function activityList(items, n = 20) {
  if (!items.length) return '<p class="small muted" style="margin:0">Još nema aktivnosti. Ovde se vide unosi, alarmi i podsetnici.</p>';
  return `<div class="feed">${items.slice(0, n).map(a => {
    const [ic, tone] = KIND[a.kind] || ['info', 'slate'];
    return `<div class="fi">${tile(ic, tone, 'sm')}<div class="tx"><b>${esc(a.title || '')}</b>${a.body && a.kind !== 'entry' ? `<span>${esc(a.body)}</span>` : ''}</div><time>${when(a.at)}</time></div>`;
  }).join('')}</div>`;
}

// ---------------------------------------------------------------- prijava
export function openLogin({ onDone } = {}) {
  const last = localStorage.getItem('beta.lastName') || '';
  const sh = openSheet({ title: 'Prijava', full: true, locked: true });
  sh.setBody(`
    <div class="login">
      <img class="login-logo" src="icons/icon-192.png" alt="">
      <h2>Beta</h2>
      <p class="muted">Dnevnik</p>
      <form class="stack" autocomplete="on">
        <label class="field"><span>Ime</span><input class="input" name="name" autocomplete="username" autocapitalize="words" value="${esc(last)}" placeholder="Tvoje ime"></label>
        <label class="field"><span>Šifra</span><span class="pw"><input class="input" type="password" name="pw" autocomplete="current-password" placeholder="Šifra"><button type="button" class="icon-btn" data-eye aria-label="Prikaži šifru">${icon('eye')}</button></span></label>
        <div class="alert crit" id="lerr" hidden></div>
        <button class="btn primary block" type="submit" data-go>${icon('key')} Prijavi se</button>
      </form>
      <button class="btn block ghost" data-local>Nastavi bez naloga (samo na ovom telefonu)</button>
      <p class="tiny faint" style="text-align:center">Nalog i privremenu šifru dobijaš od administratora porodice. Pri prvoj prijavi biraš svoju šifru.</p>
    </div>`);
  const b = sh.body;
  const err = $('#lerr', b);
  setTimeout(() => (last ? $('[name="pw"]', b) : $('[name="name"]', b)).focus(), 300);
  $('[data-eye]', b).onclick = () => { const p = $('[name="pw"]', b); p.type = p.type === 'password' ? 'text' : 'password'; };
  $('form', b).onsubmit = async e => {
    e.preventDefault();
    const name = $('[name="name"]', b).value, pw = $('[name="pw"]', b).value;
    if (!name.trim() || !pw) { err.textContent = 'Upiši ime i šifru.'; err.hidden = false; return; }
    const go = $('[data-go]', b); go.disabled = true; go.textContent = 'Prijava…'; err.hidden = true;
    try {
      await cloud.login(name, pw);
      await sh.close();
      await afterLogin();
      onDone && onDone(true);
    } catch (x) {
      err.textContent = x.message; err.hidden = false;
      go.disabled = false; go.innerHTML = `${icon('key')} Prijavi se`;
    }
  };
  $('[data-local]', b).onclick = async () => { localStorage.setItem('beta.localOnly', '1'); await sh.close(); onDone && onDone(false); };
}

async function afterLogin() {
  const me = cloud.member();
  if (me.mustChange) await openNewPassword(true);
  let keep = false;
  const n = cloud.localDays();
  if (cloud.canWrite() && n > 0) {
    const v = await choiceBox('Podaci na ovom telefonu', `Na telefonu već postoji <b>${n}</b> dana unosa. Da li da ih pošaljem na server i spojim sa porodičnim dnevnikom?`, [
      { v: true, label: 'Pošalji na server (spoji)', cls: 'primary' }, { v: false, label: 'Ne — koristi samo podatke sa servera', cls: 'danger' }]);
    keep = v !== false;
  }
  toast(`Zdravo, ${me.name}!`);
  await cloud.startFresh(keep);
  cloud.loadActivity();
  if (await cloud.pushState() === 'off') setTimeout(() => offerPush(), 500);
}

export function openNewPassword(locked = false) {
  return new Promise(resolve => {
    const sh = openSheet({ title: 'Tvoja nova šifra', locked });
    sh.setBody(`<p class="muted" style="margin-top:0">${locked ? 'Ovo je prva prijava — izaberi svoju šifru (najmanje 8 znakova). Privremena šifra posle toga više ne važi.' : 'Upiši novu šifru (najmanje 8 znakova).'}</p>
      <div class="stack">
        <label class="field"><span>Nova šifra</span><input class="input" type="password" name="p1" autocomplete="new-password"></label>
        <label class="field"><span>Ponovi šifru</span><input class="input" type="password" name="p2" autocomplete="new-password"></label>
        <div class="alert crit" id="perr" hidden></div>
      </div>`);
    sh.setFoot(`<button class="btn primary block" data-ok>${icon('check')} Sačuvaj šifru</button>`);
    const err = $('#perr', sh.body);
    sh.foot.querySelector('[data-ok]').onclick = async () => {
      const p1 = $('[name="p1"]', sh.body).value, p2 = $('[name="p2"]', sh.body).value;
      if (p1.length < 8) { err.textContent = 'Šifra mora imati najmanje 8 znakova.'; err.hidden = false; return; }
      if (p1 !== p2) { err.textContent = 'Šifre se ne poklapaju.'; err.hidden = false; return; }
      try { await cloud.changePassword(p1); await sh.close(); toast('Šifra je sačuvana.'); resolve(true); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
    };
  });
}

// ---------------------------------------------------------------- push
const ROLE_PUSH = {
  unos: 'Stižu ti podsetnici za doze, merenje posle obroka, ponovno merenje 15 min posle hipoglikemije i poruke od porodice.',
  prati: 'Stižu ti alarmi (nizak ili visok šećer, ketoni, nema kontrole posle hipoglikemije), upozorenje kad doza nije upisana na vreme i večernji sažetak u 21 h.',
  admin: 'Stiže ti sve: podsetnici, alarmi, propušteni unosi, večernji sažetak i svaki novi unos (za testiranje).',
};
export function offerPush() {
  const me = cloud.member();
  if (!me) return;
  const sh = openSheet({ title: 'Uključi obaveštenja' });
  sh.setBody(`<div class="push-offer">${tile('bellRing', 'bell', 'lg')}<div><b>Obaveštenja i kad je Beta zatvorena</b><p class="small muted">${ROLE_PUSH[me.role]}</p></div></div>
    ${/iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches ? `<div class="alert warn">${icon('alert')}<div class="small">Na iPhone-u obaveštenja rade tek kad Beta dodaš na početni ekran (Podeli → Dodaj na početni ekran) i otvoriš je sa ikonice.</div></div>` : ''}`);
  sh.setFoot(`<div class="btn-row"><button class="btn" data-no>Kasnije</button><button class="btn primary" data-yes>${icon('bell')} Uključi</button></div>`);
  sh.foot.querySelector('[data-no]').onclick = () => sh.close();
  sh.foot.querySelector('[data-yes]').onclick = async () => {
    try { await cloud.enablePush(); await sh.close(); toast('Obaveštenja su uključena.'); }
    catch (x) { toast(x.message, { ms: 6000 }); }
  };
}

// ---------------------------------------------------------------- podsetnik
const QUICK = ['Izmeri šećer i upiši 🙂', 'Vreme je za insulin 💉', 'Upiši šta si jeo/la 🍽️', 'Javi se kad stigneš ❤️'];
export function openNudge() {
  const who = cloud.patient();
  const sh = openSheet({ title: 'Pošalji podsetnik' });
  sh.setBody(`<p class="muted" style="margin-top:0">${esc(who)} odmah dobija obaveštenje na telefonu.</p>
    <div class="stack">${QUICK.map((q, i) => `<button class="btn block nudge-q" data-q="${i}">${esc(q)}</button>`).join('')}
    <label class="field"><span>Ili napiši svoju poruku</span><input class="input" name="t" maxlength="160" placeholder="Poruka…"></label></div>`);
  sh.setFoot(`<button class="btn primary block" data-send>${icon('send')} Pošalji</button>`);
  const send = async text => {
    try {
      const r = await cloud.nudge(text);
      await sh.close();
      toast(r && r.sent ? `Poslato (${r.sent} ${r.sent === 1 ? 'uređaj' : 'uređaja'}).` : `Sačuvano, ali ${who} još nema uključena obaveštenja.`, { ms: 4500 });
    } catch (x) { toast(x.message); }
  };
  $$('[data-q]', sh.body).forEach(b => b.onclick = () => send(QUICK[+b.dataset.q]));
  sh.foot.querySelector('[data-send]').onclick = () => { const t = $('[name="t"]', sh.body).value.trim(); if (!t) { toast('Izaberi ili napiši poruku.'); return; } send(t); };
}

// ---------------------------------------------------------------- porodica i nalog
export function openFamily() {
  const sh = openSheet({ title: 'Porodica i nalog', full: true });
  const off = cloud.onUpdate(w => { if (w !== 'status' && !sh.closed) render(); });
  const _close = sh._remove.bind(sh);
  sh._remove = () => { off(); _close(); };

  async function render() {
    const me = cloud.member();
    if (!cloud.configured()) {
      sh.setBody(`<div class="empty-state">${icon('cloud')}<p><b>Server još nije povezan.</b><br>Kad bude spreman, ovde se prijavljuješ i biraš obaveštenja.</p></div>`);
      return;
    }
    if (!me) {
      sh.setBody(`<section class="card"><div class="push-offer">${tile('users', 'fam', 'lg')}<div><b>Porodični nalog</b><p class="small muted">Prijavi se da bi se dnevnik delio sa porodicom: ko unosi podatke, i ko prati i dobija obaveštenja.</p></div></div>
        <button class="btn primary block" data-login>${icon('key')} Prijavi se</button></section>`);
      $('[data-login]', sh.body).onclick = async () => { await sh.close(); localStorage.removeItem('beta.localOnly'); openLogin({}); };
      return;
    }
    const ps = await cloud.pushState();
    const p = cloud.prefs();
    const st = cloud.syncStatus();
    const stTxt = { ok: 'sinhronizovano', sync: 'sinhronizacija…', offline: 'bez interneta — šalje se kad se povežeš', error: 'greška u sinhronizaciji', off: '' }[st];
    const pushTxt = { on: 'Uključeno na ovom telefonu', off: 'Isključeno na ovom telefonu', denied: 'Blokirano u podešavanjima telefona', unsupported: 'Nije podržano u ovom pregledaču' }[ps];
    const toggles = [
      ['reminders', 'Podsetnici za doze i merenja', 'U vreme doze, 2 h posle obroka i 15 min posle hipoglikemije', me.role !== 'prati'],
      ['alarms', 'Alarmi', 'Nizak (ispod 4) ili visok (14+) šećer, ketoni, nema kontrole posle hipoglikemije', true],
      ['missed', 'Propušten unos', 'Doza nije upisana 1 h posle termina', me.role !== 'unos'],
      ['summary', 'Večernji sažetak', 'U 21 h: merenja, prosek, doze, hipoglikemije', me.role !== 'unos'],
      ['every', 'Svaki novi unos', 'Kratak pregled posle svakog upisa', me.role !== 'unos'],
    ].filter(t => t[3]);
    const q = p.quiet;
    sh.setBody(`
      <section class="card acct">
        <div class="acct-row">${avatar(me, 'lg')}<div class="tx"><b>${esc(me.name)}</b><span>${esc(cloud.ROLE[me.role])} · <i class="sdot s-${st}"></i>${stTxt}</span></div></div>
        <div class="btn-row"><button class="btn sm" data-pw>${icon('key')} Promeni šifru</button><button class="btn sm" data-sync>${icon('refresh')} Sinhronizuj</button><button class="btn sm danger" data-out>${icon('logout')} Odjavi se</button></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${tile('bellRing', 'bell', 'xs')} Obaveštenja</h2><span class="pill ${ps === 'on' ? 'st-good' : ''}">${ps === 'on' ? 'uključeno' : 'isključeno'}</span></div>
        <p class="small muted" style="margin-top:0">${pushTxt}. ${ROLE_PUSH[me.role]}</p>
        <div class="btn-row">${ps === 'on' ? `<button class="btn sm" data-test>${icon('bell')} Probno obaveštenje</button><button class="btn sm" data-poff>Isključi</button>` : ps === 'off' ? `<button class="btn primary sm" data-pon>${icon('bell')} Uključi obaveštenja</button>` : ''}</div>
        <div class="toggles">${toggles.map(([k, t, s]) => `<label class="setting"><div class="tx"><b>${t}</b><span>${s}</span></div><span class="toggle"><input type="checkbox" data-pref="${k}" ${p[k] ? 'checked' : ''}><span></span></span></label>`).join('')}</div>
        <div class="quiet">
          <label class="setting"><div class="tx"><b>${icon('moon', 'ic-inline')} Tihi sati</b><span>Tada stižu samo hitna obaveštenja: nizak šećer, hipoglikemija i kontrola posle nje, umereni i veliki ketoni. Ostalo stiže kad prođu, u jednom zbirnom obaveštenju.</span></div><span class="toggle"><input type="checkbox" data-quiet ${q.on ? 'checked' : ''}><span></span></span></label>
          <div class="grid2 quiet-times" ${q.on ? '' : 'hidden'}>
            <label class="field"><span>Od</span><input class="input" type="time" data-qfrom value="${esc(q.from)}"></label>
            <label class="field"><span>Do</span><input class="input" type="time" data-qto value="${esc(q.to)}"></label>
          </div>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${tile('users', 'fam', 'xs')} Porodica</h2>${me.role !== 'unos' ? `<button class="link" data-nudge>${icon('bellRing', 'ic-inline')} Podseti</button>` : ''}</div>
        <div class="list">${cloud.team().map(m => `<div class="item">${avatar(m)}<span class="tx"><b>${esc(m.name)}${m.id === me.id ? ' <small class="faint">(ti)</small>' : ''}</b><span>${esc(cloud.ROLE[m.role])} · ${seen(m.last_seen)}</span></span></div>`).join('')}</div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${tile('pulse', 'ther', 'xs')} Aktivnost</h2></div>
        ${activityList(cloud.feed(), 25)}
      </section>`);
    const b = sh.body;
    $('[data-pw]', b).onclick = () => openNewPassword(false);
    $('[data-sync]', b).onclick = async () => { await cloud.sync({ full: true }); await cloud.refreshMembers(); await cloud.loadActivity(); toast(cloud.syncStatus() === 'ok' ? 'Sve je sinhronizovano.' : 'Sinhronizacija nije uspela.'); };
    $('[data-out]', b).onclick = async () => {
      const v = await choiceBox('Odjava', 'Posle odjave ovaj telefon više ne dobija obaveštenja za tvoj nalog.', [{ v: true, label: 'Odjavi se', cls: 'danger' }]);
      if (!v) return;
      await cloud.logout(); await sh.close(); toast('Odjavljen/a.'); openLogin({});
    };
    const pon = $('[data-pon]', b);
    if (pon) pon.onclick = async () => { try { await cloud.enablePush(); toast('Obaveštenja su uključena.'); render(); } catch (x) { toast(x.message, { ms: 6000 }); } };
    const poff = $('[data-poff]', b);
    if (poff) poff.onclick = async () => { await cloud.unsubscribePush(); toast('Obaveštenja isključena na ovom telefonu.'); render(); };
    const tb = $('[data-test]', b);
    if (tb) tb.onclick = async () => {
      tb.disabled = true;
      try { const r = await cloud.testPush(); toast(r.sent ? `Poslato na ${r.sent} ${r.sent === 1 ? 'uređaj' : 'uređaja'} — stiže za par sekundi.` : `Nije poslato (${(r.errors || []).join(', ') || 'nema uređaja'}).`, { ms: 5000 }); }
      catch (x) { toast(x.message); }
      tb.disabled = false;
    };
    $$('[data-pref]', b).forEach(c => c.onchange = async () => {
      const np = { ...(me.prefs || {}), [c.dataset.pref]: c.checked };
      try { await cloud.savePrefs(np); toast('Sačuvano.'); } catch (x) { c.checked = !c.checked; toast(x.message); }
    });
    const qOn = $('[data-quiet]', b), qFrom = $('[data-qfrom]', b), qTo = $('[data-qto]', b);
    const saveQuiet = async () => {
      const nq = { on: qOn.checked, from: qFrom.value || '23:00', to: qTo.value || '07:00' };
      $('.quiet-times', b).hidden = !nq.on;
      if (nq.on && nq.from === nq.to) { toast('Početak i kraj tihih sati moraju da se razlikuju.'); return; }
      try { await cloud.savePrefs({ ...(me.prefs || {}), quiet: nq }); toast(nq.on ? `Tihi sati: ${nq.from}–${nq.to}.` : 'Tihi sati isključeni.'); }
      catch (x) { toast(x.message); }
    };
    qOn.onchange = saveQuiet; qFrom.onchange = saveQuiet; qTo.onchange = saveQuiet;
    const nb = $('[data-nudge]', b);
    if (nb) nb.onclick = () => openNudge();
  }
  render();
  cloud.refreshMembers();
  cloud.loadActivity();
}

// Kartica na ekranu Danas
export function familyCard() {
  const me = cloud.member();
  if (!me) return '';
  const items = cloud.feed();
  const nudge = me.role !== 'unos';
  return `<section class="card fam-card">
    <div class="card-head"><h2>${tile('users', 'fam', 'xs')} Porodica</h2><button class="link" data-family>Sve ${icon('right', 'ic-inline')}</button></div>
    <div class="fam-avatars">${cloud.team().map(m => `<span title="${esc(m.name)}">${avatar(m, 'sm')}</span>`).join('')}<span class="small muted">${esc(cloud.ROLE[me.role])}</span></div>
    ${activityList(items, 4)}
    ${nudge ? `<button class="btn soft block" data-nudge style="margin-top:12px">${icon('bellRing')} Pošalji podsetnik</button>` : ''}
  </section>`;
}
export function bindFamilyCard(root = document) {
  const f = $('[data-family]', root); if (f) f.onclick = () => openFamily();
  const n = $('[data-nudge]', root); if (n) n.onclick = () => openNudge();
}
