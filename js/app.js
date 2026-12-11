// Beta — glavni deo: rute, ekrani (Danas, Tabela, Grafikoni, Više), pokretanje.
import * as S from './store.js';
import * as G from './guide.js';
import * as C from './calc.js';
import * as N from './notify.js';
import * as CH from './charts.js';
import * as SH from './sheets.js';
import * as cloud from './cloud.js';
import * as F from './family.js';
import { esc, icon, tile, toast, openSheet, longDate, shortDate, numDate, ago, relDay, MONTHS, DAYS_SHORT, $, $$ } from './ui.js';

export const VERSION = '2.2';
S.load();
const st = () => S.get();
const isBolus = d => d && (d.kind === 'kratko' || d.kind === 'brzo');

const TABS = [
  { id: 'danas', label: 'Danas', icon: 'home' },
  { id: 'tabela', label: 'Tabela', icon: 'table' },
  { id: 'unos', label: 'Unos', icon: 'plus', add: true },
  { id: 'grafikoni', label: 'Grafikoni', icon: 'chart' },
  { id: 'vise', label: 'Više', icon: 'more' },
];
const ui = { week: null, period: 14, gmode: 'timeline', installEvt: null };

function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, q] = h.split('?');
  const params = Object.fromEntries(new URLSearchParams(q || ''));
  return { name: TABS.some(t => t.id === name && !t.add) ? name : 'danas', params };
}
function go(name, params = {}) { const q = new URLSearchParams(params).toString(); location.hash = `#/${name}${q ? '?' + q : ''}`; }

function render() {
  const r = route();
  $('#tabbar').innerHTML = TABS.map(t => t.add
    ? (cloud.isFollower() ? `<button class="tab add" data-tab="podseti" aria-label="Pošalji podsetnik"><span class="plus">${icon('bellRing')}</span></button>` : `<button class="tab add" data-tab="unos" aria-label="Novi unos"><span class="plus">${icon('plus')}</span></button>`)
    : `<button class="tab ${r.name === t.id ? 'on' : ''}" data-tab="${t.id}">${icon(t.icon)}<span>${t.label}</span></button>`).join('');
  $$('#tabbar [data-tab]').forEach(b => b.onclick = () => { if (b.dataset.tab === 'unos') SH.openEntry(); else if (b.dataset.tab === 'podseti') F.openNudge(); else go(b.dataset.tab); });
  document.getElementById('app').classList.toggle('wide', r.name === 'tabela');
  const views = { danas: viewToday, tabela: viewTable, grafikoni: viewCharts, vise: viewMore };
  views[r.name](r.params);
}

function topbar(title, sub, right = '') {
  const me = cloud.member();
  const acct = me ? `<button class="acct-btn" data-acct aria-label="Nalog: ${esc(me.name)}">${F.avatar(me, 'sm')}<i class="sdot s-${cloud.syncStatus()}"></i></button>` : '';
  $('#topbar').innerHTML = `<div class="brand"><img class="logo" src="icons/icon-192.png" alt=""><div style="min-width:0"><h1>${esc(title)}</h1><div class="sub">${esc(sub)}</div></div></div>${right}${acct}`;
  const a = $('[data-acct]'); if (a) a.onclick = () => F.openFamily();
}
function themeBtn() {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  return `<button class="icon-btn" data-theme-toggle aria-label="Tema">${icon(dark ? 'sun' : 'moon')}</button>`;
}
function bindTheme() {
  const b = $('[data-theme-toggle]');
  if (!b) return;
  b.onclick = () => {
    const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    setTheme(dark ? 'light' : 'dark');
  };
}
function setTheme(t) {
  st().settings.theme = t;
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  S.save();
}

function statusPill(slot, v, cls = '') {
  const k = C.classify(slot, v);
  if (!k) return '';
  const s = C.STATUS[k];
  return `<span class="pill st-${s.css} ${cls}"><span class="st st-${s.css}"><i>${s.icon}</i></span>${s.label}</span>`;
}

// =====================================================================
// DANAS
// =====================================================================
function viewToday() {
  const t = S.today();
  const name = st().profile.name;
  topbar('Beta', `${longDate(t)}${name ? ' · ' + name : ''}`, themeBtn());
  bindTheme();
  const day = S.day(t);
  const doses = st().therapy.doses;
  const all = S.readings(S.addDays(t, -30), t);
  const last = all[all.length - 1];
  const todayR = all.filter(r => r.date === t);
  const avgToday = todayR.length ? todayR.reduce((a, r) => a + r.v, 0) / todayR.length : null;
  const ins = C.dayInsulinTotal(day);
  const uhToday = Object.values(day.uh).reduce((a, e) => a + (C.num(e && e.v) || 0), 0) + day.extra.filter(x => !x.del && x.type === 'uh').reduce((a, x) => a + (C.num(x.v) || 0), 0);
  const given = doses.filter(d => day.ins[d.id] && day.ins[d.id].v != null).length;
  const tdd = SH.tddNow();
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const next = doses.find(d => !(day.ins[d.id] && day.ins[d.id].v != null) && C.toMin(d.time) + 90 >= nowMin) || null;

  // upozorenja
  const alerts = [];
  const follower = cloud.isFollower();
  if (doses.some(d => C.num(d.dose) === null)) alerts.push(follower ? ['info', 'Šema terapije još nije uneta na serveru.', null, null] : ['crit', 'Šema terapije nije uneta — proračun doze ne radi.', 'terapija', 'Unesi šemu']);
  if (last && last.date === t && last.v < 3.5) alerts.push(['crit', `Poslednja glikemija ${C.fmt1(last.v)} mmol/l — hipoglikemija.`, 'hipo', 'Postupak']);
  else if (last && last.date === t && last.v >= 14) alerts.push(['warn', `Poslednja glikemija ${C.fmt1(last.v)} mmol/l — izmerite ketone u urinu.`, 'bolest', 'Tabela 6']);
  for (const x of st().timers) {
    const min = Math.max(0, Math.round((x.at - Date.now()) / 60000));
    alerts.push(['info', `${x.title} — za ${min} min.`, null, null]);
  }
  const retro = C.retrospective(st().days, S.range(S.addDays(t, -2), 3), st().therapy);
  if (retro.length) alerts.push([retro[0].level === 'crit' ? 'warn' : 'info', `Predlog za razgovor sa lekarom: ${retro[0].text}. ${retro[0].why}`, 'retro', 'Detalji']);
  const hasAny = Object.values(st().days).some(S.hasData);
  const lb = st().settings.lastBackup;
  const lbDays = lb ? Math.floor((Date.now() - Date.parse(lb)) / 86400000) : null;
  if (hasAny && !cloud.member() && (lbDays === null || lbDays >= st().settings.backupEvery)) alerts.push(['info', lb ? `Poslednja rezervna kopija pre ${lbDays} dana.` : 'Još niste napravili rezervnu kopiju podataka.', 'backup', 'Napravi']);
  if (!N.standalone() && !sessionStorage.getItem('td.installHint')) alerts.push(['info', 'Dodajte Beta na početni ekran telefona — radi kao aplikacija, i bez interneta.', 'install', 'Kako']);

  const ring = (() => {
    const pct = doses.length ? given / doses.length : 0;
    const r = 36, c = 2 * Math.PI * r;
    return `<svg class="ring" viewBox="0 0 86 86" role="img" aria-label="Date doze ${given} od ${doses.length}">
      <circle cx="43" cy="43" r="${r}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="8"/>
      <circle cx="43" cy="43" r="${r}" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c * pct} ${c}" transform="rotate(-90 43 43)"/>
      <text x="43" y="42" text-anchor="middle" fill="#fff" font-size="19" font-weight="750">${given}/${doses.length}</text>
      <text x="43" y="58" text-anchor="middle" fill="rgba(255,255,255,.75)" font-size="10" font-weight="600">doza</text></svg>`;
  })();

  const lastSlotLabel = last ? (G.SLOT[last.slot] ? G.SLOT[last.slot].label : 'Dodatno merenje') : '';
  $('#view').innerHTML = `
    <section class="hero">
      <div class="row">
        <div style="min-width:0">
          <div class="eyebrow">Poslednja glikemija</div>
          ${last ? `<div class="big"><b>${C.fmt1(last.v)}</b><span>mmol/l</span></div>
            <div class="meta">${esc(lastSlotLabel)} · ${relDay(last.date)} ${esc(last.time)} · ${ago(last.date, last.time)}</div>
            <div style="margin-top:10px">${statusPill(last.slot, last.v, '')}</div>`
          : `<div class="big"><b style="font-size:2rem">Dobro došli</b></div><div class="meta">Dodajte prvo merenje dugmetom +.</div>`}
        </div>
        ${ring}
      </div>
      <div class="hero-stats">
        <div><b>${avgToday !== null ? C.fmt1(avgToday) : '–'}</b><span>prosek danas</span></div>
        <div><b>${C.fmtN(ins.total, 1)}${tdd ? `<small style="font-size:.7rem;opacity:.75"> / ${C.fmtN(tdd, 0)}</small>` : ''}</b><span>insulin (j)</span></div>
        <div><b>${C.fmtN(uhToday, 0)}</b><span>UH danas (g)</span></div>
      </div>
    </section>
    ${follower ? F.familyCard() : ''}
    ${alerts.length ? `<div class="stack">${alerts.map(([lvl, txt, link, lbl]) => `<div class="alert ${lvl}">${icon(lvl === 'info' ? 'info' : 'alert')}<div>${esc(txt)}${link ? ` <button class="lnk" data-alink="${link}">${esc(lbl)}</button>` : ''}</div></div>`).join('')}</div>` : ''}
    <section class="card">
      <div class="card-head"><h2>${tile('cal', 'ther', 'sm')} Današnji dan</h2>${follower ? '' : `<button class="day-btn" data-day>${icon('sliders')}<span>Ceo dan</span>${icon('right')}</button>`}</div>
      ${SH.dayTags(day)}
      <div class="timeline">${doses.map(d => mealRow(d, day, next)).join('')}
        ${nightRow(day)}
      </div>
    </section>
    ${!follower ? F.familyCard() : ''}
    <section class="card">
      <div class="card-head"><h2>Brzi alati</h2></div>
      <div class="qgrid">
        <button class="qtool" data-q="foods">${tile('apple', 'food')}<b>Namirnice</b><span>Tabela 4 · ugljeni hidrati</span></button>
        <button class="qtool" data-q="extra">${tile('pen', 'ins')}<b>Vanredna doza</b><span>korekcija bez obroka</span></button>
        <button class="qtool" data-q="hipo">${tile('dropLow', 'hypo')}<b>Hipoglikemija</b><span>šta uraditi odmah</span></button>
        <button class="qtool" data-q="bolest">${tile('thermo', 'sick')}<b>Bolest i ketoni</b><span>Tabela 6 · dodatni insulin</span></button>
      </div>
    </section>
    <p class="footer-note">Beta ${VERSION} · pomoć u vođenju dnevnika i računanju prema vodiču; odluku o dozi donosite vi u dogovoru sa lekarom.</p>`;

  $$('[data-meal]').forEach(b => b.onclick = () => SH.openEntry({ date: t, slot: b.dataset.meal }));
  F.bindFamilyCard($('#view'));
  $$('[data-alink]').forEach(b => b.onclick = () => {
    const l = b.dataset.alink;
    if (l === 'terapija') SH.openTherapy(); if (l === 'hipo') SH.openHypo(); if (l === 'bolest') SH.openSick();
    if (l === 'backup') SH.openBackup(); if (l === 'retro') go('grafikoni');
    if (l === 'install') { sessionStorage.setItem('td.installHint', '1'); openInstall(); }
  });
  const dayBtn = $('[data-day]');
  if (dayBtn) dayBtn.onclick = () => SH.openDay(t);
  $$('[data-q]').forEach(b => b.onclick = () => {
    const q = b.dataset.q;
    if (q === 'foods') SH.openFoods(); if (q === 'hipo') SH.openHypo(); if (q === 'bolest') SH.openSick();
    if (q === 'extra') SH.openExtra();
  });
}

function bgChip(day, slot, label) {
  const e = day.bg[slot];
  if (!e || e.v == null) return `<span class="v-chip empty">${icon('drop', 'ic-inline')}${label}</span>`;
  const k = C.classify(slot, e.v), s = C.STATUS[k];
  return `<span class="v-chip pill st-${s.css}" title="${s.label}"><i class="st st-${s.css}" style="font-style:normal;font-size:.7em">${s.icon}</i>${C.fmt1(e.v)} <small>${esc(label)}</small></span>`;
}
function mealRow(d, day, next) {
  const postSlot = { naste: 'posleDor', preRuc: 'posleRuc', preVec: 'posleVec' }[d.slot];
  const i = day.ins[d.id], u = day.uh[d.id];
  const isNext = next && next.id === d.id;
  const given = i && i.v != null;
  const insChip = given
    ? `<span class="v-chip ${isBolus(d) ? 'bolus' : 'basal'}">${icon('pen', 'ic-inline')}${C.fmtN(C.num(i.v), 1)} j</span>`
    : `<span class="v-chip empty">${icon('pen', 'ic-inline')}${d.dose != null ? d.dose + ' ± ' + d.range : '–'} j</span>`;
  const m = C.toMin(d.time);
  const [ic, tone] = m < 660 ? ['sunrise', 'sun'] : m < 960 ? ['sun', 'food'] : m < 1260 ? ['sunset', 'eve'] : ['moon', 'night'];
  return `<button class="meal ${isNext ? 'next' : ''} ${given ? 'done' : ''}" data-meal="${d.slot}">
    ${tile(ic, tone)}
    <div class="mb"><div class="top"><b>${esc(d.meal || d.label)}</b><span class="tm">${esc(d.time)}</span></div>
      <div class="sub">${esc(d.insulin)}${isNext ? ' · <em>sledeće</em>' : given ? ' · <em class="ok">dato</em>' : ''}</div>
      <div class="vals">${bgChip(day, d.slot, d.meal ? 'pre' : 'mereno')}${insChip}${u && u.v ? `<span class="v-chip uh">${icon('food', 'ic-inline')}${C.fmtN(C.num(u.v), 0)} g UH</span>` : ''}${postSlot ? bgChip(day, postSlot, 'posle') : ''}</div></div>
  </button>`;
}
function nightRow(day) {
  const extras = day.extra.filter(x => !x.del);
  return `<button class="meal" data-meal="noc">
    ${tile('moonStar', 'night')}
    <div class="mb"><div class="top"><b>U toku noći</b><span class="tm">00–06</span></div>
      <div class="sub">noćno merenje${extras.length ? ' · ' + extras.length + ' dodatno' : ''}</div>
      <div class="vals">${bgChip(day, 'noc', 'noć')}${extras.map(x => `<span class="v-chip ${x.type === 'ins' ? 'bolus' : x.type === 'uh' ? 'uh' : ''}">${esc(x.t || '')} ${x.type === 'bg' ? C.fmt1(x.v) : x.type === 'ins' ? '+' + C.fmtN(x.v, 1) + ' j' : C.fmtN(x.v, 0) + ' g'}</span>`).join('')}</div></div>
  </button>`;
}

function openInstall() {
  {
    const sh = openSheet({ title: 'Instalacija na telefon', body: `
      ${ui.installEvt ? `<button class="btn primary block" data-install>${icon('download')} Instaliraj Beta</button>` : ''}
      <section class="card doc"><h2>${icon('phone')} iPhone (Safari)</h2><ol class="small"><li>Otvorite stranicu u <b>Safari</b> pregledaču.</li><li>Dodirnite <b>Deli</b> (kvadrat sa strelicom).</li><li>Izaberite <b>Dodaj na početni ekran</b> → Dodaj.</li><li>Pokrećite Beta sa ikonice — tada rade i obaveštenja (iOS 16.4+).</li></ol></section>
      <section class="card doc"><h2>${icon('phone')} Android (Chrome)</h2><ol class="small"><li>Otvorite stranicu u <b>Chrome</b>-u.</li><li>Meni (⋮) → <b>Instaliraj aplikaciju</b> / Dodaj na početni ekran.</li></ol></section>
      <div class="alert info">${icon('info')}<div class="small">Podaci se čuvaju u aplikaciji na telefonu. Instalirana aplikacija radi i bez interneta.</div></div>` });
    const b = sh.body.querySelector('[data-install]');
    if (b) b.onclick = async () => { ui.installEvt.prompt(); await ui.installEvt.userChoice; ui.installEvt = null; sh.close(); };
  }
}

// =====================================================================
// TABELA — nedeljni dnevnik samokontrole (kao na papiru)
// =====================================================================
function viewTable(params) {
  const mon = params.w ? S.monday(params.w) : (ui.week || S.monday(S.today()));
  ui.week = mon;
  const days = S.range(mon, 7);
  const sun = days[6];
  const md = S.parseISO(mon), sd = S.parseISO(sun);
  const monthLabel = md.getMonth() === sd.getMonth() ? `${MONTHS[md.getMonth()]} ${md.getFullYear()}.` : `${MONTHS[md.getMonth()]} / ${MONTHS[sd.getMonth()]} ${sd.getFullYear()}.`;
  topbar('Tabela', `Dnevnik samokontrole · ${monthLabel}`, `<button class="icon-btn" data-print aria-label="Štampa">${icon('print')}</button>`);
  $('[data-print]').onclick = () => window.print();
  const t = S.today();
  const doses = st().therapy.doses;
  const dz = id => doses.find(d => d.id === id);
  // mesec nedelje = mesec njenog četvrtka; spisak svih nedelja tog meseca
  const thu = S.parseISO(S.addDays(mon, 3));
  const first = new Date(thu.getFullYear(), thu.getMonth(), 1);
  const lastDay = S.iso(new Date(thu.getFullYear(), thu.getMonth() + 1, 0));
  const weeks = []; for (let w = S.monday(S.iso(first)); w <= lastDay && weeks.length < 6; w = S.addDays(w, 7)) weeks.push(w);

  const cellBG = (date, slot) => {
    const e = S.day(date).bg[slot];
    if (!e || e.v == null) return `<td class="c" data-cell="${date}|${slot}"></td>`;
    const k = C.classify(slot, e.v), s = C.STATUS[k];
    return `<td class="c st-${s.css}" data-cell="${date}|${slot}" title="${s.label}">${C.fmt1(e.v)}<span class="s">${s.icon} ${esc(e.t || '')}</span></td>`;
  };
  const cellIns = (date, doseId) => {
    const d = dz(doseId), day = S.day(date);
    const e = day.ins[doseId], u = day.uh[doseId];
    const v = e && e.v != null ? C.fmtN(C.num(e.v), 1) : '';
    const basal = d && !isBolus(d);
    const uh = u && u.v ? `<small>${C.fmtN(C.num(u.v), 0)}g</small>` : '';
    return `<td class="i" data-cell="${date}|${d ? d.slot : ''}"><div class="b">${basal ? v : ''}</div><div class="k">${basal ? '' : v}${basal ? '' : uh}</div></td>`;
  };
  const notes = date => {
    const day = S.day(date), m = day.misc, parts = [];
    if (m.nap && m.nap.v) parts.push(esc(m.nap.v));
    if (m.ketoni && m.ketoni.v) parts.push(`Ketoni: ${esc((G.KETONES.find(k => k.id === m.ketoni.v) || {}).label || m.ketoni.v)}`);
    for (const x of day.extra.filter(x => !x.del)) parts.push(`${esc(x.t || '')} ${x.type === 'bg' ? C.fmt1(x.v) + ' mmol/l' : x.type === 'ins' ? '+' + C.fmtN(x.v, 1) + ' j' : C.fmtN(x.v, 0) + ' g UH'}`);
    const fl = m.flags && m.flags.v ? Object.entries(m.flags.v).filter(([, v]) => v).map(([k]) => ({ sport: 'sport', bolest: 'bolest', hipo: 'simptomi hipo', stres: 'stres' })[k]) : [];
    if (fl.length) parts.push(fl.join(', '));
    return parts.join(' · ');
  };
  const wk = st().weeks[mon] || {};
  const basalNames = [...new Set(doses.filter(d => !isBolus(d)).map(d => d.insulin))].join(', ');
  const bolusNames = [...new Set(doses.filter(isBolus).map(d => d.insulin))].join(', ');
  const wr = S.readings(mon, sun);
  const ws = C.stats(wr.map(r => r.v));
  const inTarget = wr.filter(r => C.classify(r.slot, r.v) === 'cilj').length;

  $('#view').innerHTML = `
    <div class="print-only"><h2 style="font-size:14pt;margin:0 0 4mm">Dnevnik samokontrole${st().profile.name ? ' — ' + esc(st().profile.name) : ''}</h2>
      <div style="font-size:10pt;margin-bottom:3mm">Mesec: <b>${monthLabel}</b> &nbsp; Nedelja od <b>${numDate(mon)}</b> do <b>${numDate(sun)}${sd.getFullYear()}.</b></div></div>
    <section class="card no-print">
      <div class="sheet-nav">
        <button class="icon-btn" data-wk="-7" aria-label="Prethodna nedelja">${icon('left')}</button>
        <div class="title"><b>${numDate(mon)} – ${numDate(sun)}${sd.getFullYear()}.</b><span>Nedelja · ${monthLabel}</span></div>
        <button class="icon-btn" data-wk="7" aria-label="Sledeća nedelja">${icon('right')}</button>
      </div>
      <div class="grid2" style="margin-top:12px">
        <label class="field"><span>Mesec</span><input class="input" type="month" name="month" value="${first.getFullYear()}-${S.pad(first.getMonth() + 1)}"></label>
        <label class="field"><span>Idi na datum</span><input class="input" type="date" name="goto" value="${mon}"></label>
      </div>
      <div class="chips" style="margin-top:10px">${weeks.map(w => `<button class="chip ${w === mon ? 'on' : ''}" data-week="${w}">${numDate(w)}–${numDate(S.addDays(w, 6))}</button>`).join('')}<button class="chip" data-week="${S.monday(t)}">Ova nedelja</button></div>
    </section>
    <div class="tbl-wrap">
      <table class="diary">
        <thead>
          <tr class="grp"><th rowspan="2" class="dayh" style="background:var(--surface)"></th>
            <th class="g">Glikemija</th><th class="ins" rowspan="2">Insulin<br><small style="font-weight:600;opacity:.85">${esc(dz('dor') ? dz('dor').time : '')}</small></th>
            <th class="g" colspan="2">Glikemija</th><th class="ins" rowspan="2">Insulin<br><small style="font-weight:600;opacity:.85">${esc(dz('ruc') ? dz('ruc').time : '')}</small></th>
            <th class="g" colspan="2">Glikemija</th><th class="ins" rowspan="2">Insulin<br><small style="font-weight:600;opacity:.85">${esc(dz('vec') ? dz('vec').time : '')}</small></th>
            <th class="g" colspan="2">Glikemija</th><th class="ins" rowspan="2">Insulin<br><small style="font-weight:600;opacity:.85">${esc(dz('noc') ? dz('noc').time : '')}</small></th>
            <th class="g">Glikemija</th><th rowspan="2">Napomene</th><th rowspan="2" class="ins">Glukoza u urinu</th></tr>
          <tr><th>Našte</th><th>Posle doručka</th><th>Pre ručka</th><th>Posle ručka</th><th>Pre večere</th><th>Posle večere</th><th>Pred spavanje</th><th>U toku noći</th></tr>
        </thead>
        <tbody>${days.map(date => {
          const d = S.parseISO(date);
          const m = S.day(date).misc;
          return `<tr class="${date === t ? 'today' : ''}">
            <td class="day">${DAYS_SHORT[d.getDay()]}<small>${numDate(date)}</small></td>
            ${cellBG(date, 'naste')}${cellIns(date, 'dor')}
            ${cellBG(date, 'posleDor')}${cellBG(date, 'preRuc')}${cellIns(date, 'ruc')}
            ${cellBG(date, 'posleRuc')}${cellBG(date, 'preVec')}${cellIns(date, 'vec')}
            ${cellBG(date, 'posleVec')}${cellBG(date, 'predSpav')}${cellIns(date, 'noc')}
            ${cellBG(date, 'noc')}
            <td class="n" data-day="${date}">${notes(date)}</td>
            <td class="u" data-day="${date}">${m.urin && m.urin.v ? esc(m.urin.v === 'neg' ? 'neg.' : m.urin.v) : ''}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>
    <section class="card">
      <div class="grid2">
        <label class="field"><span>Telesna težina (kg)</span><input class="input" name="tezina" inputmode="decimal" value="${esc(wk.tezina ? wk.tezina.v ?? '' : '')}" placeholder="—"></label>
        <label class="field"><span>Krvni pritisak</span><input class="input" name="pritisak" inputmode="text" value="${esc(wk.pritisak ? wk.pritisak.v ?? '' : '')}" placeholder="npr. 115/75"></label>
      </div>
      <div class="legend-row" style="margin-top:12px">
        <span><i class="sw" style="background:var(--basal)"></i>Bazalni insulin / fiksna mešavina: <b>${esc(basalNames || '—')}</b></span>
        <span><i class="sw" style="background:var(--bolus)"></i>Brzo/kratko-delujući insulin: <b>${esc(bolusNames || '—')}</b></span>
        <span class="no-print">Mali broj uz insulin = UH obroka (g)</span>
      </div>
    </section>
    <section class="card no-print">
      <div class="card-head"><h2>Nedelja ukratko</h2><button class="btn sm" data-print2>${icon('print')} Štampa / PDF</button></div>
      <dl class="kv">
        <dt>Merenja</dt><dd>${ws.n || 0}</dd>
        <dt>Prosek glikemije</dt><dd>${ws.n ? C.fmt1(ws.avg) + ' mmol/l' : '–'}</dd>
        <dt>U ciljnom opsegu</dt><dd>${ws.n ? Math.round(inTarget / ws.n * 100) + '%' : '–'}</dd>
        <dt>Najniža / najviša</dt><dd>${ws.n ? C.fmt1(ws.min) + ' / ' + C.fmt1(ws.max) : '–'}</dd>
      </dl>
      <p class="tiny faint" style="margin:10px 0 0">Dodirnite polje u tabeli za unos ili izmenu. Tabela se štampa na A4 položeno, kao list iz dnevnika.</p>
    </section>`;

  $$('[data-wk]').forEach(b => b.onclick = () => go('tabela', { w: S.addDays(mon, +b.dataset.wk) }));
  $$('[data-week]').forEach(b => b.onclick = () => go('tabela', { w: b.dataset.week }));
  $('[name="month"]').onchange = e => { if (e.target.value) go('tabela', { w: S.monday(e.target.value + '-01') }); };
  $('[name="goto"]').onchange = e => { if (e.target.value) go('tabela', { w: S.monday(e.target.value) }); };
  $$('[data-cell]').forEach(c => c.onclick = () => { const [date, slot] = c.dataset.cell.split('|'); SH.openEntry({ date, slot: slot || 'naste' }); });
  $$('td[data-day]').forEach(c => c.onclick = () => SH.openDay(c.dataset.day));
  ['tezina', 'pritisak'].forEach(n => { const i = $(`[name="${n}"]`); i.onchange = () => { S.setWeekVal(mon, n, i.value.trim()); S.save(); toast('Sačuvano.'); }; });
  $('[data-print2]').onclick = () => window.print();
}

// =====================================================================
// GRAFIKONI i statistika
// =====================================================================
function viewCharts() {
  const t = S.today();
  const n = ui.period;
  const from = S.addDays(t, -(n - 1));
  topbar('Grafikoni', `Poslednjih ${n} dana · ${numDate(from)} – ${numDate(t)}`, themeBtn());
  bindTheme();
  const rs = S.readings(from, t);
  const s = C.stats(rs.map(r => r.v));
  const counts = {};
  for (const r of rs) { const k = C.classify(r.slot, r.v); counts[k] = (counts[k] || 0) + 1; }
  const dates = S.range(from, n);
  const insRows = dates.map(date => { const x = C.dayInsulinTotal(S.day(date)); return { date, basal: x.basal, bolus: x.bolus }; });
  const uhRows = dates.map(date => { const d = S.day(date); const v = Object.values(d.uh).reduce((a, e) => a + (C.num(e && e.v) || 0), 0) + d.extra.filter(x => !x.del && x.type === 'uh').reduce((a, x) => a + (C.num(x.v) || 0), 0); return { date, uh: v }; });
  const insDays = insRows.filter(r => r.basal + r.bolus > 0);
  const insAvg = insDays.length ? insDays.reduce((a, r) => a + r.basal + r.bolus, 0) / insDays.length : null;
  const slotRows = G.SLOTS.map(sl => { const v = rs.filter(r => r.slot === sl.id).map(r => r.v); const x = C.stats(v); return { slot: sl.id, label: sl.label, avg: x.n ? x.avg : null, n: x.n, min: x.min, max: x.max }; });
  const retro = C.retrospective(st().days, S.range(S.addDays(t, -2), 3), st().therapy);

  $('#view').innerHTML = `
    <div class="seg" data-seg="period">${[7, 14, 30, 90].map(p => `<button data-v="${p}" class="${p === n ? 'on' : ''}">${p} dana</button>`).join('')}</div>
    <div class="tiles">
      <div class="tile"><div class="k">Prosek glikemije</div><div class="v">${s.n ? C.fmt1(s.avg) : '–'}<small>mmol/l</small></div><div class="d">${s.n ? `SD ${C.fmt1(s.sd)} · ${s.n} merenja` : 'nema merenja'}</div></div>
      <div class="tile"><div class="k">U ciljnom opsegu</div><div class="v">${s.n ? Math.round((counts.cilj || 0) / s.n * 100) : '–'}<small>%</small></div><div class="d">prema Tabeli 2 (ISPAD)</div></div>
      <div class="tile"><div class="k">Procena HbA1c</div><div class="v">${s.n >= 10 ? C.fmtN(s.a1c, 1) : '–'}<small>%</small></div><div class="d">${s.n >= 10 ? 'orijentaciono, iz proseka' : 'potrebno 10+ merenja'}</div></div>
      <div class="tile"><div class="k">Insulin dnevno</div><div class="v">${insAvg ? C.fmtN(insAvg, 1) : '–'}<small>j</small></div><div class="d">prosek dana sa unosom</div></div>
    </div>
    <section class="card"><div class="card-head"><h2>Raspodela merenja</h2></div><div id="ch-dist"></div></section>
    <section class="card">
      <div class="card-head"><h2>Glikemija</h2><div class="seg" data-seg="gmode" style="min-width:190px"><button data-v="timeline" class="${ui.gmode === 'timeline' ? 'on' : ''}">Po danima</button><button data-v="profile" class="${ui.gmode === 'profile' ? 'on' : ''}">Dnevni profil</button></div></div>
      <div id="ch-bg"></div>
      <p class="tiny faint" style="margin:6px 0 0">Zelena traka = 4 – 10 mmol/l. Boja tačke = status po terminu (Tabela 2). Dodirnite tačku za detalje.</p>
    </section>
    <section class="card"><div class="card-head"><h2>Prosek po terminu</h2></div><div id="ch-slot"></div>
      <p class="tiny faint" style="margin:6px 0 0">Na osnovu ovoga se procenjuje koja doza treba korekciju (retrospektivni metod).</p></section>
    <section class="card"><div class="card-head"><h2>Insulin po danima</h2></div>
      <div class="legend" style="margin:-4px 0 8px"><span class="lg"><i class="sw" style="background:var(--series-1)"></i>Bazalni</span><span class="lg"><i class="sw" style="background:var(--series-2)"></i>Pre obroka i vanredni</span></div>
      <div id="ch-ins"></div></section>
    <section class="card"><div class="card-head"><h2>Ugljeni hidrati po danima</h2><span class="small muted">g</span></div><div id="ch-uh"></div></section>
    <section class="card">
      <div class="card-head"><h2>Predlozi — retrospektivni metod</h2></div>
      ${retro.length ? `<div class="stack">${retro.map((r, i) => `<div class="alert ${i === 0 ? (r.level === 'crit' ? 'warn' : 'info') : 'info'}">${icon(r.dir === 'down' ? 'alert' : 'info')}<div><b>${esc(r.text)}</b><br><span class="small">${esc(r.why)} Vrednosti: ${r.values.map(v => C.fmt1(v)).join(', ')} mmol/l.</span></div></div>`).join('')}
        <p class="small muted" style="margin:0">U jednom danu se menja samo jedna doza${retro.length > 1 ? ' — prvo ona prva na listi' : ''}. Promenu dogovorite sa lekarom.</p></div>`
        : '<p class="small muted" style="margin:0">Nema predloga: poslednja 2 – 3 dana nema ponavljanja niskih (&lt; 4) ili visokih (&gt; 9) vrednosti u istom terminu.</p>'}
      <details style="margin-top:10px"><summary class="small muted" style="cursor:pointer">Pravila iz vodiča</summary><ul class="small muted">${G.DOSE_CHANGE_RULES.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>
    </section>`;

  CH.distribution($('#ch-dist'), counts);
  CH.glucose($('#ch-bg'), rs, { from, to: t, mode: ui.gmode });
  CH.slotBars($('#ch-slot'), slotRows);
  CH.dailyColumns($('#ch-ins'), insRows, [{ key: 'basal', label: 'Bazalni', color: 'var(--series-1)' }, { key: 'bolus', label: 'Pre obroka i vanredni', color: 'var(--series-2)' }], { unit: 'j' });
  CH.dailyColumns($('#ch-uh'), uhRows, [{ key: 'uh', label: 'Ugljeni hidrati', color: 'var(--series-3)' }], { unit: 'g', height: 170 });
  $$('[data-seg="period"] button').forEach(b => b.onclick = () => { ui.period = +b.dataset.v; render(); });
  $$('[data-seg="gmode"] button').forEach(b => b.onclick = () => { ui.gmode = b.dataset.v; render(); });
}

// =====================================================================
// VIŠE
// =====================================================================
function viewMore() {
  topbar('Više', 'Podešavanja, vodič, rezervna kopija', '');
  const name = st().profile.name;
  const th = st().therapy;
  const tdd = C.schemeTotal(th);
  const theme = st().settings.theme || 'auto';
  const me = cloud.member();
  const TONE = { family: 'fam', terapija: 'ther', notify: 'bell', backup: 'safe', guide: 'guide', foods: 'food', hipo: 'hypo', bolest: 'sick', install: 'slate' };
  const item = (key, ic, title, sub) => `<button class="item" data-open="${key}">${tile(ic, TONE[key])}<span class="tx"><b>${title}</b><span>${sub}</span></span>${icon('right', 'chev')}</button>`;
  $('#view').innerHTML = `
    <section class="card">
      <div style="display:flex;align-items:center;gap:14px">
        <div style="width:54px;height:54px;border-radius:18px;background:var(--grad);color:#fff;display:grid;place-items:center;font-weight:800;font-size:1.3rem">${esc((name || 'T').trim().charAt(0).toUpperCase())}</div>
        <div style="flex:1;min-width:0"><b style="font-size:1.05rem">${esc(name || 'Bez imena')}</b><div class="small muted">${th.doses.map(d => `${esc(d.time)} ${d.dose ?? '–'} j`).join(' · ')}</div><div class="tiny faint">UDD ${tdd ? C.fmtN(tdd, 1) + ' j' : '–'}</div></div>
      </div>
    </section>
    <section class="card"><div class="list">
      ${item('family', 'users', 'Porodica i nalog', me ? `Prijavljen/a: ${esc(me.name)} · ${cloud.ROLE[me.role]}` : cloud.configured() ? 'Prijava, obaveštenja, aktivnost porodice' : 'Server još nije povezan')}
    </div></section>
    <section class="card"><div class="list">
      ${item('terapija', 'sliders', 'Terapija i proračun', 'Šema lekara, ciljna glikemija, pravila 83 i 500')}
      ${item('notify', 'bellRing', 'Obaveštenja i podsetnici', st().settings.notify.enabled ? 'Uključeno' : 'Isključeno · kalendar (.ics)')}
      ${item('backup', 'shield', 'Rezervna kopija i prenos', st().settings.lastBackup ? 'Poslednja: ' + shortDate(st().settings.lastBackup.slice(0, 10)) : 'Još nije napravljena')}
    </div></section>
    <section class="card"><div class="list">
      ${item('guide', 'book', 'Vodič — tabele i pravila', 'Korekcija, UH, ciljevi, tipovi insulina')}
      ${item('foods', 'apple', 'Tabela 4 — namirnice', 'Sadržaj ugljenih hidrata, UH jedinice')}
      ${item('hipo', 'dropLow', 'Hipoglikemija', 'Simptomi i postupak po stepenu')}
      ${item('bolest', 'thermo', 'Bolest i ketoni', 'Tabela 6 — dodatni insulin')}
    </div></section>
    <section class="card">
      <div class="setting" style="border:0"><div class="tx"><b>Tema</b><span>Svetla, tamna ili kao telefon</span></div></div>
      <div class="seg" data-seg="theme">${[['auto', 'Automatski'], ['light', 'Svetla'], ['dark', 'Tamna']].map(([v, l]) => `<button data-v="${v}" class="${theme === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    </section>
    <section class="card"><div class="list">
      ${item('install', 'install', 'Instalacija na telefon', N.standalone() ? 'Instalirano' : 'Dodaj na početni ekran')}
    </div></section>
    <section class="card doc">
      <h2>O aplikaciji</h2>
      <p>Beta ${VERSION} — dnevnik samokontrole glikemije, insulina i ugljenih hidrata. Proračuni prate vodič: ${esc(G.SOURCE)}</p>
      <p><b>Važno:</b> aplikacija je pomoć u računanju i vođenju dnevnika, ne zamena za lekara. Predlog doze uvek proverite i odluku donesite u dogovoru sa lekarom. ${me ? 'Podaci se čuvaju na telefonu i na porodičnom serveru (EU), dostupni samo članovima porodice.' : 'Podaci ostaju samo na ovom uređaju.'}</p>
    </section>`;
  $$('[data-open]').forEach(b => b.onclick = () => ({
    family: () => F.openFamily(), terapija: () => SH.openTherapy(), notify: () => SH.openNotify(), backup: () => SH.openBackup(),
    guide: () => SH.openGuide(), foods: () => SH.openFoods(), hipo: () => SH.openHypo(), bolest: () => SH.openSick(), install: openInstall,
  })[b.dataset.open]());
  $$('[data-seg="theme"] button').forEach(b => b.onclick = () => setTheme(b.dataset.v));
}

// =====================================================================
// POKRETANJE
// =====================================================================
window.addEventListener('hashchange', render);
S.onChange(() => render());
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ui.installEvt = e; });
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();
S.persist();
N.start();
setInterval(() => { if (!document.hidden && route().name === 'danas' && !document.querySelector('.sheet-wrap')) render(); }, 60000);
// Link „#/danas?unos=<termin>" (iz obaveštenja ili prečice) otvara unos
function openFromLink() {
  const u = route().params.unos;
  if (!u) return false;
  history.replaceState(null, '', '#/danas');
  if (cloud.canWrite()) setTimeout(() => SH.openEntry(G.SLOT[u] ? { slot: u } : {}), 200);
  return true;
}
window.addEventListener('hashchange', openFromLink);
function startFlow() {
  if (!st().profile.accepted && cloud.canWrite()) setTimeout(() => SH.openTherapy({ onboarding: true }), 300);
  else openFromLink();
}
cloud.onUpdate(() => { if (!document.hidden) render(); });
(async () => {
  try { await cloud.init(); } catch (e) { console.warn('cloud', e); }
  render();
  if (cloud.configured() && !cloud.member() && !localStorage.getItem('beta.localOnly')) F.openLogin({ onDone: startFlow });
  else startFlow();
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw && nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Nova verzija je spremna.', { action: 'Osveži', onAction: () => location.reload() });
      });
    });
  }).catch(() => {});
}
