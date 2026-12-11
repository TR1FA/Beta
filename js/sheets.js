// Prozori: unos, namirnice, terapija, obaveštenja, rezervna kopija, vodič, hipoglikemija, bolest.
import * as S from './store.js';
import * as G from './guide.js';
import * as C from './calc.js';
import * as N from './notify.js';
import { FOOD_CAT } from './icons.js';
import * as cloud from './cloud.js';
import { esc, icon, tile, foodTile, openSheet, toast, confirmBox, choiceBox, promptBox, shareFile, pickFile, longDate, shortDate, MONTHS, DAYS, $, $$ } from './ui.js';

const st = () => S.get();
const doseById = id => st().therapy.doses.find(d => d.id === id);
const doseForSlot = slot => st().therapy.doses.find(d => d.slot === slot);
const isBolus = d => d && (d.kind === 'kratko' || d.kind === 'brzo');
const recentDates = (n = 7) => S.range(S.addDays(S.today(), -n), n);

// Podrazumevano vreme termina: vreme injekcije iz šeme; posle obroka = injekcija + 2 h
export function slotDefaultTime(slot) {
  const t = id => { const d = doseById(id); return d && d.time ? d.time : null; };
  const plus = (hm, min) => { if (!hm) return null; const m = C.toMin(hm) + min; return `${S.pad(Math.floor(m / 60) % 24)}:${S.pad(m % 60)}`; };
  const map = { naste: t('dor'), posleDor: plus(t('dor'), 120), preRuc: t('ruc'), posleRuc: plus(t('ruc'), 120), preVec: t('vec'), posleVec: plus(t('vec'), 120), predSpav: t('noc'), noc: '02:00' };
  return map[slot] || G.SLOT[slot].from;
}

export function tddNow() { const t = C.effectiveTDD(st().therapy, st().days, recentDates(7)); return t ? t.value : null; }

function statusPill(slot, v) {
  const k = C.classify(slot, v);
  if (!k) return '';
  const s = C.STATUS[k];
  return `<span class="pill st-${s.css}"><span class="st st-${s.css}"><i>${s.icon}</i></span>${s.label}</span>`;
}
function alertHTML(level, text, link) {
  const ic = level === 'crit' || level === 'warn' ? 'alert' : level === 'good' ? 'checkCircle' : 'info';
  return `<div class="alert ${level}">${icon(ic)}<div>${esc(text)}${link ? ` <button class="lnk" data-link="${link}">${link === 'hipo' ? 'Postupak' : link === 'bolest' ? 'Tabela 6' : 'Otvori'}</button>` : ''}</div></div>`;
}
function bindLinks(root) {
  $$('[data-link]', root).forEach(b => b.onclick = () => { const l = b.dataset.link; if (l === 'hipo') openHypo(); if (l === 'bolest') openSick(); if (l === 'terapija') openTherapy(); });
}
function numInput(name, value, { unit, step = 0.1, placeholder = '', big = true } = {}) {
  return `<div class="bignum">
    <button type="button" class="step-btn" data-step="${name}" data-d="${-step}" aria-label="Manje">−</button>
    <input class="input num" name="${name}" inputmode="decimal" autocomplete="off" placeholder="${placeholder}" value="${value ?? ''}" ${big ? '' : 'style="font-size:1.5rem;min-height:56px"'}>
    <button type="button" class="step-btn" data-step="${name}" data-d="${step}" aria-label="Više">+</button>
    <span class="unit">${unit}</span>
  </div>`;
}
function bindSteppers(root, onInput) {
  $$('[data-step]', root).forEach(b => b.onclick = () => {
    const inp = root.querySelector(`input[name="${b.dataset.step}"]`);
    const d = parseFloat(b.dataset.d);
    const cur = C.num(inp.value) ?? (inp.name === 'bg' ? 7 : 0);
    const dec = Math.abs(d) < 1 ? 1 : 0;
    inp.value = Math.max(0, cur + d).toFixed(dec).replace('.', ',');
    onInput && onInput(inp);
  });
}
const fmtIn = v => v === null || v === undefined || v === '' ? '' : String(v).replace('.', ',');

// ---- ketoni i glukoza u urinu: pločice sa bojom ozbiljnosti (ponovni dodir poništava) ----
const LV_SET = {
  ketoni: { name: 'Ketoni u urinu', ic: 'flask', opts: [
    { v: 'neg', sym: '−', l: 'negativni', tone: 'good' }, { v: 'trag', sym: '±', l: 'u tragu', tone: 'warn' },
    { v: 'mali', sym: '+', l: 'mali', tone: 'serious' }, { v: 'umer', sym: '++', l: 'umereni', tone: 'crit' },
    { v: 'velik', sym: '+++', l: 'veliki', tone: 'crit' }] },
  urin: { name: 'Glukoza u urinu', ic: 'drop', opts: [
    { v: 'neg', sym: '−', l: 'negativna', tone: 'good' }, { v: '+', sym: '+', l: 'slabo poz.', tone: 'warn' },
    { v: '++', sym: '++', l: 'umereno', tone: 'serious' }, { v: '+++', sym: '+++', l: 'jako poz.', tone: 'crit' }] },
};
function levelPick(key, value) {
  const set = LV_SET[key];
  const cur = set.opts.find(o => o.v === value);
  return `<div class="lvl-field" data-lvlf="${key}">
    <div class="lvl-head"><span>${icon(set.ic)} ${set.name}</span>${cur
      ? `<span class="lvl-cur"><span class="pill st-${cur.tone}">${esc(cur.sym)} ${esc(cur.l)}</span><button type="button" class="lnk-x" data-lvclear="${key}">Poništi</button></span>`
      : '<span class="lvl-cur faint">nije mereno</span>'}</div>
    <div class="lvl" style="--n:${set.opts.length}" role="radiogroup" aria-label="${set.name}">${set.opts.map(o => `<button type="button" role="radio" aria-checked="${o.v === value}" data-lvl="${key}" data-v="${esc(o.v)}" class="lv-${o.tone}${o.v === value ? ' on' : ''}"><b>${esc(o.sym)}</b><small>${esc(o.l)}</small></button>`).join('')}</div>
  </div>`;
}
function bindLevels(root, onChange) {
  const wire = el => {
    $$('[data-lvl]', el).forEach(btn => btn.onclick = () => change(btn.dataset.lvl, btn.classList.contains('on') ? null : btn.dataset.v));
    $$('[data-lvclear]', el).forEach(btn => btn.onclick = () => change(btn.dataset.lvclear, null));
  };
  const change = (key, v) => {
    const el = root.querySelector(`[data-lvlf="${key}"]`);
    const tmp = document.createElement('div');
    tmp.innerHTML = levelPick(key, v);
    const nw = tmp.firstElementChild;
    el.replaceWith(nw); wire(nw);
    onChange(key, v);
  };
  $$('[data-lvlf]', root).forEach(wire);
}
// ---- oznake dana ----
const FLAGS = [['sport', 'Fizička aktivnost', 'bolt'], ['bolest', 'Bolest / infekcija', 'thermo'], ['hipo', 'Simptomi hipoglikemije', 'dropLow'], ['stres', 'Stres', 'pulse']];
const flagChips = flags => `<div class="flagchips">${FLAGS.map(([k, l, ic]) => `<button type="button" class="fl ${flags[k] ? 'on' : ''}" data-flag="${k}" aria-pressed="${!!flags[k]}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>`;
const cleanFlags = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v));
function bindFlags(root, flags) {
  $$('[data-flag]', root).forEach(c => c.onclick = () => {
    const k = c.dataset.flag;
    if (flags[k]) delete flags[k]; else flags[k] = true;
    c.classList.toggle('on', !!flags[k]); c.setAttribute('aria-pressed', String(!!flags[k]));
  });
}

// =====================================================================
// UNOS: glikemija + kalkulator doze + UH + dodatno
// =====================================================================
// Član porodice koji samo prati ne menja podatke
function readOnly() {
  if (cloud.canWrite()) return false;
  toast(`Pregled — podatke unosi ${cloud.patient()}. Možeš da mu pošalješ podsetnik.`, { ms: 4000 });
  return true;
}

export function openEntry({ date = S.today(), slot = null, time = null } = {}) {
  if (readOnly()) return;
  const now = S.nowHM();
  const f = {
    date, time: time || (date === S.today() ? now : null),
    slot: slot || C.slotForTime(now),
    bg: null, carbs: null, items: [], given: null, givenTouched: false,
    extraOn: false, extraDose: null,
    ketoni: null, urin: null, nap: '', flags: {},
    method: st().therapy.method,
  };
  const sh = openSheet({ title: 'Unos', full: true, foot: `<div class="btn-row"><button class="btn primary block" data-save>${icon('check')} Sačuvaj</button></div>` });

  function loadSlot() {
    const d = S.day(f.date);
    const b = d.bg[f.slot];
    f.bg = b && b.v != null ? b.v : null;
    const nowT = S.nowHM();
    const defT = slotDefaultTime(f.slot);
    // danas: trenutni termin ili termin čije vreme još nije došlo → sada; ranije danas → vreme iz šeme
    f.time = b && b.t ? b.t : (f.date === S.today() && (C.slotForTime(nowT) === f.slot || defT > nowT) ? nowT : defT);
    const dose = doseForSlot(f.slot);
    if (dose) {
      const u = d.uh[dose.id], i = d.ins[dose.id];
      f.carbs = u && u.v != null ? u.v : null;
      f.items = (u && u.items) || [];
      f.given = i && i.v != null ? i.v : null;
      f.givenTouched = f.given !== null;
      // bazalni: prikazana doza iz šeme je ono što se čuva (može da se izmeni ili obriše)
      if (!isBolus(dose) && f.given === null) f.given = C.num(dose.dose);
    } else { f.carbs = null; f.items = []; f.given = null; f.givenTouched = false; }
    const m = d.misc;
    f.ketoni = m.ketoni ? m.ketoni.v : null;
    f.urin = m.urin ? m.urin.v : null;
    f.nap = m.nap && m.nap.v ? m.nap.v : '';
    f.flags = cleanFlags(m.flags && m.flags.v); // kopija — ne menjati sačuvani objekat pre „Sačuvaj"
    f.extraOn = false; f.extraDose = null;
  }
  loadSlot();

  function render() {
    const d = S.day(f.date);
    const dose = doseForSlot(f.slot);
    const slotInfo = G.SLOT[f.slot];
    sh.setBody(`
      <div class="grid2">
        <label class="field"><span>Datum</span><input class="input" type="date" name="date" value="${f.date}" max="${S.addDays(S.today(), 1)}"></label>
        <label class="field"><span>Vreme</span><input class="input" type="time" name="time" value="${f.time || ''}"></label>
      </div>
      <div>
        <div class="eyebrow" style="margin-bottom:8px">Termin — ${esc(longDate(f.date))}</div>
        <div class="chips" id="slots">${G.SLOTS.map(s => `<button type="button" class="chip ${s.id === f.slot ? 'on' : ''}" data-slot="${s.id}">${esc(s.label)}${d.bg[s.id] && d.bg[s.id].v != null ? '<i class="dot-done"></i>' : ''}</button>`).join('')}</div>
      </div>
      <section class="card">
        <div class="card-head"><h2>${tile('drop', 'glu', 'xs')} Glikemija</h2><span id="bgst">${statusPill(f.slot, f.bg)}</span></div>
        ${numInput('bg', fmtIn(f.bg), { unit: 'mmol/l', step: 0.1, placeholder: '0,0' })}
        <p class="small faint" style="margin:8px 0 0">${slotInfo.kind === 'post' ? 'Meri se 1,5 – 2 sata posle obroka.' : slotInfo.kind === 'noc' ? 'Noćno merenje (najčešće između ponoći i 2 h, ili rano ujutro).' : 'Meri se pre obroka / injekcije.'}</p>
      </section>
      ${dose ? doseSection(dose) : ''}
      ${!dose || !isBolus(dose) ? extraSection() : ''}
      <details class="card" ${f.ketoni || f.urin || f.nap ? 'open' : ''}>
        <summary class="card-head" style="margin:0;cursor:pointer"><h2>${tile('flask', 'sick', 'xs')} Dodatno za dan</h2><span class="small faint">ketoni, urin, napomena</span></summary>
        <div class="stack" style="margin-top:12px">
          ${levelPick('ketoni', f.ketoni)}
          ${levelPick('urin', f.urin)}
          ${flagChips(f.flags)}
          <label class="field"><span>Napomena (za ceo dan)</span><textarea class="input" name="nap" placeholder="npr. rođendan, trening, prehlada…">${esc(f.nap)}</textarea></label>
        </div>
      </details>
      <p class="footer-note">Predlog doze je pomoć u računanju prema vodiču i šemi lekara. Konačnu odluku donosite vi, u dogovoru sa lekarom.</p>
    `);
    bind();
    updateCalc();
  }

  function doseSection(dose) {
    if (!isBolus(dose)) {
      return `<section class="card">
        <div class="card-head"><h2>${tile('pen', 'bas', 'xs')} Bazalni insulin</h2><span class="pill">${esc(dose.time)}</span></div>
        <div class="dose-row" style="padding-top:0;border:0"><div class="dose-badge ${dose.kind}">${dose.dose ?? '–'}<small>j ± ${dose.range}</small></div>
        <div><b>${esc(dose.insulin)}</b><div class="small muted">${esc(G.INSULIN_KINDS[dose.kind].label)} — uobičajena doza iz šeme, bez korekcije za trenutnu glikemiju.</div></div></div>
        <label class="field"><span>Dato (jedinica) — obrišite ako insulin još nije dat</span>${numInput('given', fmtIn(f.given), { unit: 'j', step: 1, big: false })}</label>
        <div id="basalnote"></div>
      </section>`;
    }
    const uhj = C.num(f.carbs) ? (C.num(f.carbs) / C.UHJ) : null;
    return `
      <section class="card">
        <div class="card-head"><h2>${tile('food', 'food', 'xs')} Obrok — ${esc(dose.meal || dose.label)}</h2><button class="link" data-foods>${icon('search', 'ic-inline')} Namirnice</button></div>
        ${numInput('carbs', fmtIn(f.carbs), { unit: 'g UH', step: 5, placeholder: '0', big: false })}
        <p class="small muted" style="margin:8px 0 0" id="uhj">${uhj ? `≈ ${C.fmtN(uhj, 1)} UHJ (1 UHJ = 15 g)` : 'Ugljeni hidrati obroka — upišite ili izaberite namirnice iz Tabele 4.'}</p>
        ${f.items.length ? `<div class="basket">${f.items.map((i, k) => `<span class="bitem">${foodTile(foodOf(i), 'xs')}<span class="bt">${esc(i.n)}<small>×${C.fmtN(i.q, 1)} · ${C.fmtN(i.uh, 0)} g UH</small></span><button type="button" data-rmitem="${k}" aria-label="Ukloni ${esc(i.n)}">${icon('x')}</button></span>`).join('')}</div>` : ''}
        <div class="quick-foods"><div class="eyebrow">Brzo dodaj porciju</div>
          <div class="chips">${frequentFoods().map(x => `<button type="button" class="fchip" data-qf="${x.id}">${foodTile(x, 'xs')}<span>${esc(x.name.replace(/ \(.*\)$/, ''))}<small>${x.measure} · ${x.uh} g</small></span></button>`).join('')}</div></div>
      </section>
      <section class="calc">
        <div class="card-head" style="margin-bottom:8px"><h2>${tile('calc', 'ther', 'xs')} Kalkulator doze</h2><span class="pill">${esc(dose.insulin)}</span></div>
        <div class="seg" data-seg="method"><button type="button" data-v="sema" class="${f.method === 'sema' ? 'on' : ''}">Šema lekara</button><button type="button" data-v="uh" class="${f.method === 'uh' ? 'on' : ''}">Prema UH</button></div>
        <div id="calcout"></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${tile('pen', 'ins', 'xs')} Dato insulina</h2><button class="link" data-usesug>Upiši predlog</button></div>
        ${numInput('given', fmtIn(f.given), { unit: 'j', step: 1, placeholder: '0', big: false })}
        <p class="small faint" style="margin:8px 0 0">Upišite stvarno datu dozu — ona ide u dnevnik.</p>
      </section>`;
  }

  function extraSection() {
    return `<details class="card" ${f.extraOn ? 'open' : ''} id="extrasec">
      <summary class="card-head" style="margin:0;cursor:pointer"><h2>${tile('pen', 'ins', 'xs')} Vanredna doza</h2><span class="small faint">korekcija bez obroka</span></summary>
      <div class="stack" style="margin-top:12px">
        <div id="extraout"></div>
        <label class="field"><span>Vanredna doza (j) — upisuje se kao dodatna injekcija</span>${numInput('extraDose', fmtIn(f.extraDose), { unit: 'j', step: 1, placeholder: '0', big: false })}</label>
      </div>
    </details>`;
  }

  let lastSug = null;
  function updateCalc() {
    const dose = doseForSlot(f.slot);
    const bg = C.num(f.bg);
    const out = sh.body.querySelector('#calcout');
    const tdd = tddNow();
    $('#bgst', sh.body).innerHTML = statusPill(f.slot, bg);
    if (bg !== null && (bg < 1 || bg > 35)) $('#bgst', sh.body).innerHTML = '<span class="pill st-warn">Proverite vrednost</span>';
    if (out && dose) {
      const r = C.bolusSuggestion({ bg, carbs: f.carbs, dose, therapy: { ...st().therapy, method: f.method }, tdd });
      lastSug = r.ok ? r.suggestion : null;
      if (!r.ok) { out.innerHTML = `<div class="stack" style="margin-top:12px">${r.warnings.map(w => alertHTML(w.level, w.text, w.text.includes('Podešavanja') ? 'terapija' : null)).join('')}</div>`; bindLinks(out); return; }
      const lo = Math.max(0, (r.min ?? 0) - 3), hi = (r.max ?? r.suggestion) + 3;
      const pos = v => ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * 100).toFixed(1);
      out.innerHTML = `
        <div class="rows">
          ${r.lines.map(l => `<div class="r"><span>${esc(l.label)}</span><b>${l.signed && l.value > 0 ? '+' : ''}${C.fmtN(l.value, 1)} j</b></div>`).join('')}
          <div class="r total"><span>Ukupno (pre zaokruživanja)</span><b>${C.fmtN(r.raw, 1)} j</b></div>
        </div>
        <div class="suggest"><div><div class="lbl">Predlog</div><div class="small muted">${st().therapy.rounding === 'najblize' ? 'zaokruženo' : 'zaokruženo naniže'}${r.clamped ? ' · ograničeno na šemu' : ''}</div></div><div class="val">${C.fmtN(r.suggestion, 1)}<small>j</small></div></div>
        ${r.min !== undefined ? `<div class="rangebar" aria-label="Opseg lekara ${r.min} do ${r.max} j">
          <div class="ok" style="left:${pos(r.min)}%;right:${100 - pos(r.max)}%"></div>
          <div class="mk" style="left:${pos(r.suggestion)}%"></div>
          <span class="t" style="left:${pos(r.min)}%">${r.min} j</span><span class="t" style="left:${pos(r.max)}%">${r.max} j</span>
        </div>` : ''}
        <div class="stack">
          ${r.warnings.map(w => alertHTML(w.level, w.text, w.link)).join('')}
          ${r.timing ? alertHTML('info', r.timing.text) : ''}
          ${r.notes.map(n => `<p class="small muted" style="margin:0">• ${esc(n)}</p>`).join('')}
        </div>
        <details style="margin-top:10px"><summary class="small muted" style="cursor:pointer">Kako je izračunato</summary>
          <dl class="kv small" style="margin-top:8px">
            <dt>Ukupna dnevna doza (UDD)</dt><dd>${r.tdd ? C.fmtN(r.tdd, 1) + ' j' : '–'}</dd>
            <dt>Faktor osetljivosti (${r.isf && r.isf.source === 'lekar' ? 'lekar' : (st().therapy.isfRule || 83) + ' ÷ UDD'})</dt><dd>${r.isf ? C.fmt2(r.isf.value) + ' mmol/l po j' : '–'}</dd>
            <dt>1 j pokriva (${r.icr && r.icr.source === 'lekar' ? 'lekar' : (st().therapy.icrRule || 500) + ' ÷ UDD'})</dt><dd>${r.icr ? C.fmtN(r.icr.value, 1) + ' g UH' : '–'}</dd>
            <dt>Ciljna glikemija</dt><dd>${C.fmt1(r.target)} mmol/l</dd>
          </dl>
        </details>`;
      bindLinks(out);
      if (!f.givenTouched && lastSug !== null) { const gi = sh.body.querySelector('input[name="given"]'); if (gi) { gi.value = fmtIn(lastSug); f.given = lastSug; } }
    }
    const bn = sh.body.querySelector('#basalnote');
    if (bn) bn.innerHTML = bg !== null && bg < 4 ? alertHTML('warn', 'Niska glikemija pred spavanje — obrok pred spavanje treba da sadrži veću količinu ugljenih hidrata i proteina od uobičajene (vodič, str. 7–8).') : bg !== null && bg < 3.5 ? alertHTML('crit', 'Hipoglikemija!', 'hipo') : '';
    const eo = sh.body.querySelector('#extraout');
    if (eo) {
      const dz = st().therapy.doses.find(isBolus);
      const r = C.extraCorrection({ bg, therapy: st().therapy, tdd, kind: dz ? dz.kind : 'kratko' });
      eo.innerHTML = !r.ok ? '<p class="small muted" style="margin:0">Upišite glikemiju za proračun vanredne doze.</p>' : `
        <div class="calc" style="padding:12px">
          ${r.lines.map(l => `<div class="r small" style="display:flex;justify-content:space-between"><span class="muted">${esc(l.label)}</span><b>${l.value > 0 ? '+' : ''}${C.fmtN(l.value, 1)} j</b></div>`).join('')}
          <div class="suggest" style="margin-top:10px"><div class="lbl">Predlog</div><div class="val">${C.fmtN(r.suggestion, 1)}<small>j</small></div></div>
          <div class="stack" style="margin-top:10px">${r.warnings.map(w => alertHTML(w.level, w.text)).join('')}${r.notes.map(n => `<p class="small muted" style="margin:0">• ${esc(n)}</p>`).join('')}</div>
        </div>`;
    }
  }

  function bind() {
    const b = sh.body;
    b.querySelector('input[name="date"]').onchange = e => { if (!e.target.value) return; f.date = e.target.value; f.time = f.date === S.today() ? S.nowHM() : null; loadSlot(); render(); };
    b.querySelector('input[name="time"]').onchange = e => { f.time = e.target.value; };
    $$('[data-slot]', b).forEach(c => c.onclick = () => { readInputs(); f.slot = c.dataset.slot; loadSlot(); render(); });
    $$('[data-seg]', b).forEach(seg => $$('button', seg).forEach(btn => btn.onclick = () => {
      $$('button', seg).forEach(x => x.classList.toggle('on', x === btn));
      const k = seg.dataset.seg, v = btn.dataset.v;
      if (k === 'method') { f.method = v; updateCalc(); }
    }));
    bindLevels(b, (k, v) => { f[k] = v; });
    bindFlags(b, f.flags);
    const onIn = inp => {
      if (inp.name === 'bg') f.bg = C.num(inp.value);
      if (inp.name === 'carbs') { f.carbs = C.num(inp.value); const u = $('#uhj', b); if (u) u.textContent = f.carbs ? `≈ ${C.fmtN(f.carbs / C.UHJ, 1)} UHJ (1 UHJ = 15 g)` : ''; }
      if (inp.name === 'given') { f.given = C.num(inp.value); f.givenTouched = true; }
      if (inp.name === 'extraDose') f.extraDose = C.num(inp.value);
      if (inp.name !== 'given' && inp.name !== 'extraDose') updateCalc();
    };
    $$('input.num', b).forEach(inp => inp.addEventListener('input', () => onIn(inp)));
    bindSteppers(b, onIn);
    const fb = b.querySelector('[data-foods]');
    if (fb) fb.onclick = () => openFoods({ items: f.items, onDone: (total, items) => { readInputs(); f.carbs = total; f.items = items; render(); } });
    $$('[data-qf]', b).forEach(btn => btn.onclick = () => {
      readInputs();
      const fd = G.FOODS.find(x => x.id === btn.dataset.qf);
      if (!fd) return;
      const it = f.items.find(i => i.id === fd.id);
      if (it) { it.q += 1; it.uh += fd.uh; } else f.items.push({ id: fd.id, n: fd.name, q: 1, uh: fd.uh, custom: false, per: fd.uh });
      f.carbs = Math.round((C.num(f.carbs) || 0) + fd.uh);
      render();
    });
    $$('[data-rmitem]', b).forEach(btn => btn.onclick = () => {
      readInputs();
      const it = f.items.splice(+btn.dataset.rmitem, 1)[0];
      if (it) { const left = Math.round((C.num(f.carbs) || 0) - it.uh); f.carbs = left > 0 ? left : null; }
      render();
    });
    const us = b.querySelector('[data-usesug]');
    if (us) us.onclick = () => { if (lastSug === null) return; const gi = b.querySelector('input[name="given"]'); gi.value = fmtIn(lastSug); f.given = lastSug; f.givenTouched = true; };
    const ex = b.querySelector('#extrasec');
    if (ex) ex.addEventListener('toggle', () => { f.extraOn = ex.open; });
  }
  function readInputs() {
    const b = sh.body;
    const g = n => { const i = b.querySelector(`[name="${n}"]`); return i ? i.value : null; };
    if (g('nap') !== null) f.nap = g('nap');
  }

  sh.foot.querySelector('[data-save]').onclick = async () => {
    readInputs();
    const dose = doseForSlot(f.slot);
    const bg = C.num(f.bg);
    if (bg !== null && (bg < 1 || bg > 35)) { toast('Glikemija mora biti između 1 i 35 mmol/l.'); return; }
    const given = C.num(f.given);
    if (given !== null && (given < 0 || given > 80)) { toast('Proverite dozu insulina.'); return; }
    const t = f.time || G.SLOT[f.slot].from;
    S.setVal(f.date, 'bg', f.slot, bg, { t });
    if (dose) {
      if (isBolus(dose)) S.setVal(f.date, 'uh', dose.id, C.num(f.carbs), { t, items: f.items });
      const prev = S.day(f.date).ins[dose.id];
      if (given !== null || prev) S.setVal(f.date, 'ins', dose.id, given, { t, kind: dose.kind, insulin: dose.insulin, sug: isBolus(dose) ? lastSug : null, method: f.method });
    }
    if (f.extraOn && C.num(f.extraDose)) {
      const dz = st().therapy.doses.find(isBolus);
      S.addExtra(f.date, { type: 'ins', t, v: C.num(f.extraDose), slot: f.slot, insulin: dz ? dz.insulin : '', note: 'vanredna doza' });
    }
    const m = S.day(f.date).misc;
    if ((m.ketoni ? m.ketoni.v : null) !== f.ketoni) S.setVal(f.date, 'misc', 'ketoni', f.ketoni);
    if ((m.urin ? m.urin.v : null) !== f.urin) S.setVal(f.date, 'misc', 'urin', f.urin);
    if ((m.nap && m.nap.v ? m.nap.v : '') !== f.nap) S.setVal(f.date, 'misc', 'nap', f.nap.trim() || null);
    if (JSON.stringify(cleanFlags(m.flags && m.flags.v)) !== JSON.stringify(cleanFlags(f.flags))) S.setVal(f.date, 'misc', 'flags', cleanFlags(f.flags));
    S.save();
    await sh.close();
    const r = dose && isBolus(dose) ? C.mealTiming(bg, dose.kind) : null;
    if (r && r.minutes > 0 && given && f.date === S.today()) {
      toast(`Sačuvano. Obrok za ${r.minutes} min.`, { action: 'Podseti me', onAction: async () => {
        try { if (N.permission() !== 'granted') await N.enable(); } catch (e) { toast(e.message); }
        N.addTimer(r.minutes, `Vreme za ${(dose.meal || 'obrok').toLowerCase()}`, `Prošlo je ${r.minutes} min od injekcije — prijatno!`);
        toast(`Podsetnik za ${r.minutes} min je uključen.`);
      } });
    } else toast('Sačuvano.');
    if (bg !== null && bg < 3.5) openHypo();
  };
  render();
  return sh;
}

// =====================================================================
// VANREDNA DOZA (korekcija hiperglikemije van obroka, str. 24)
// =====================================================================
export function openExtra() {
  if (readOnly()) return;
  const f = { date: S.today(), time: S.nowHM(), bg: null, dose: null, touched: false };
  const dz = st().therapy.doses.find(isBolus);
  const sh = openSheet({ title: 'Vanredna doza', full: true, foot: `<button class="btn primary block" data-save>${icon('check')} Sačuvaj</button>` });
  let sug = null;
  function render() {
    sh.setBody(`
      <div class="grid2">
        <label class="field"><span>Datum</span><input class="input" type="date" name="date" value="${f.date}"></label>
        <label class="field"><span>Vreme</span><input class="input" type="time" name="time" value="${f.time}"></label>
      </div>
      <section class="card"><div class="card-head"><h2>${tile('drop', 'glu', 'xs')} Glikemija</h2><span id="bgst"></span></div>${numInput('bg', fmtIn(f.bg), { unit: 'mmol/l', step: 0.1, placeholder: '0,0' })}</section>
      <div id="out"></div>
      <section class="card"><div class="card-head"><h2>${tile('pen', 'ins', 'xs')} Dato insulina</h2><span class="pill">${esc(dz ? dz.insulin : '')}</span></div>${numInput('dose', fmtIn(f.dose), { unit: 'j', step: 1, placeholder: '0', big: false })}</section>
      <div class="alert info">${icon('info')}<div class="small">Bez kliničkih znakova i bez ketona u urinu daje se vanredna injekcija koja ne prelazi 1/10 ukupne dnevne doze. Sa ketonima — pogledajte <button class="lnk" data-link="bolest">Tabelu 6</button>.</div></div>`);
    const b = sh.body;
    const upd = () => {
      const bg = C.num(f.bg);
      $('#bgst', b).innerHTML = statusPill('preRuc', bg);
      const r = C.extraCorrection({ bg, therapy: st().therapy, tdd: tddNow(), kind: dz ? dz.kind : 'kratko' });
      sug = r.ok ? r.suggestion : null;
      $('#out', b).innerHTML = !r.ok ? '' : `<section class="calc">
        ${r.lines.map(l => `<div class="r small" style="display:flex;justify-content:space-between"><span class="muted">${esc(l.label)}</span><b>${l.value > 0 ? '+' : ''}${C.fmtN(l.value, 1)} j</b></div>`).join('')}
        <div class="suggest" style="margin-top:10px"><div><div class="lbl">Predlog</div>${r.cap ? `<div class="small muted">najviše ${C.fmtN(r.cap, 1)} j (1/10 UDD)</div>` : ''}</div><div class="val">${C.fmtN(r.suggestion, 1)}<small>j</small></div></div>
        <div class="stack" style="margin-top:10px">${r.warnings.map(w => alertHTML(w.level, w.text)).join('')}${r.notes.map(n => `<p class="small muted" style="margin:0">• ${esc(n)}</p>`).join('')}</div></section>`;
      if (!f.touched && sug !== null) { b.querySelector('[name="dose"]').value = fmtIn(sug); f.dose = sug; }
    };
    const onIn = inp => { if (inp.name === 'bg') { f.bg = C.num(inp.value); upd(); } else { f.dose = C.num(inp.value); f.touched = true; } };
    $$('input.num', b).forEach(i => i.addEventListener('input', () => onIn(i)));
    bindSteppers(b, onIn);
    b.querySelector('[name="date"]').onchange = e => { f.date = e.target.value || f.date; };
    b.querySelector('[name="time"]').onchange = e => { f.time = e.target.value || f.time; };
    bindLinks(b);
    upd();
  }
  sh.foot.querySelector('[data-save]').onclick = async () => {
    const bg = C.num(f.bg), dose = C.num(f.dose);
    if (bg === null && !dose) { toast('Upišite glikemiju ili dozu.'); return; }
    const slot = C.slotForTime(f.time);
    if (bg !== null) {
      const cur = S.day(f.date).bg[slot];
      if (!cur || cur.v == null) S.setVal(f.date, 'bg', slot, bg, { t: f.time });
      else S.addExtra(f.date, { type: 'bg', v: bg, t: f.time, slot, note: 'pre vanredne doze' });
    }
    if (dose) S.addExtra(f.date, { type: 'ins', v: dose, t: f.time, slot, insulin: dz ? dz.insulin : '', note: 'vanredna doza', sug });
    S.save(); await sh.close();
    toast(dose && dz && dz.kind !== 'brzo' ? 'Sačuvano. Obrok najranije za 45 min.' : 'Sačuvano.');
  };
  render();
}

// =====================================================================
// DAN: pregled dana, merenja van termina, urin, oznake, napomena
// =====================================================================
const EXTRA_T = {
  bg: { label: 'Merenje', title: 'Dodatno merenje', ic: 'drop', tone: 'glu', unit: 'mmol/l', step: 0.1, ph: '0,0', note: 'dodatno merenje', min: 1, max: 35 },
  ins: { label: 'Vanredna doza', title: 'Vanredna doza', ic: 'pen', tone: 'ins', unit: 'j', step: 1, ph: '0', note: 'vanredna doza', min: 0.5, max: 40 },
  uh: { label: 'Užina', title: 'Užina', ic: 'apple', tone: 'food', unit: 'g UH', step: 5, ph: '0', note: 'užina', min: 1, max: 300 },
};
const extraVal = x => x.type === 'bg' ? C.fmt1(x.v) : x.type === 'ins' ? C.fmtN(x.v, 1) : C.fmtN(x.v, 0);

// Oznake dana (ketoni, urin, oznake, napomena) — za karticu „Današnji dan"
export function dayTags(day) {
  const m = (day && day.misc) || {}, out = [];
  for (const k of ['ketoni', 'urin']) {
    const v = m[k] && m[k].v, o = v && LV_SET[k].opts.find(x => x.v === v);
    if (o) out.push(`<span class="dtag st-${o.tone}">${icon(LV_SET[k].ic)}<span>${k === 'ketoni' ? 'Ketoni' : 'Glukoza u urinu'}: ${esc(o.sym)} ${esc(o.l)}</span></span>`);
  }
  const fl = cleanFlags(m.flags && m.flags.v);
  for (const [k, l, ic] of FLAGS) if (fl[k]) out.push(`<span class="dtag">${icon(ic)}<span>${l}</span></span>`);
  if (m.nap && m.nap.v) out.push(`<span class="dtag note">${icon('edit')}<span>${esc(m.nap.v)}</span></span>`);
  return out.length ? `<div class="dtags">${out.join('')}</div>` : '';
}

function openAddExtra(date, type, onDone) {
  const f = { type, v: null, t: date === S.today() ? S.nowHM() : '12:00' };
  const sh = openSheet({ title: 'Dodatni unos', foot: `<button class="btn primary block" data-addx>${icon('plus')} Dodaj</button>` });
  function render() {
    const T = EXTRA_T[f.type];
    sh.setBody(`
      <div class="xtype" role="radiogroup" aria-label="Vrsta unosa">${Object.entries(EXTRA_T).map(([k, o]) => `<button type="button" role="radio" aria-checked="${k === f.type}" data-xt="${k}" class="${k === f.type ? 'on' : ''}">${tile(o.ic, o.tone, 'sm')}<span>${o.label}</span></button>`).join('')}</div>
      <section class="card"><div class="card-head"><h2>${tile(T.ic, T.tone, 'xs')} ${T.title}</h2><span id="xst"></span></div>
        ${numInput(f.type === 'bg' ? 'bg' : 'xv', fmtIn(f.v), { unit: T.unit, step: T.step, placeholder: T.ph })}</section>
      <label class="field"><span>Vreme — ${esc(shortDate(date))}</span><input class="input" type="time" name="xtime" value="${f.t}"></label>`);
    const b = sh.body;
    $$('[data-xt]', b).forEach(x => x.onclick = () => { f.type = x.dataset.xt; f.v = null; render(); });
    const inp = b.querySelector('input.num');
    const upd = () => { f.v = C.num(inp.value); $('#xst', b).innerHTML = f.type === 'bg' ? statusPill('preRuc', f.v) : ''; };
    inp.addEventListener('input', upd);
    bindSteppers(b, upd);
    b.querySelector('[name="xtime"]').onchange = e => { f.t = e.target.value || f.t; };
    upd();
    setTimeout(() => inp.focus(), 250);
  }
  sh.foot.querySelector('[data-addx]').onclick = async () => {
    const T = EXTRA_T[f.type];
    if (f.v === null || f.v < T.min || f.v > T.max) { toast(`Upiši vrednost između ${C.fmtN(T.min, 1)} i ${T.max} ${T.unit}.`); return; }
    const t = f.t || S.nowHM();
    S.addExtra(date, { type: f.type, v: f.v, t, slot: C.slotForTime(t), note: T.note });
    S.save(); await sh.close(); toast('Dodato.');
    onDone && onDone();
    if (f.type === 'bg' && f.v < 3.5) openHypo();
  };
  render();
}

export function openDay(date) {
  if (readOnly()) return;
  let p; // izmene koje još nisu sačuvane (čuvaju se i pri zatvaranju i pri prelasku na drugi dan)
  const load = () => {
    const m = S.day(date).misc;
    p = { nap: m.nap && m.nap.v || '', ketoni: m.ketoni ? m.ketoni.v : null, urin: m.urin ? m.urin.v : null, flags: cleanFlags(m.flags && m.flags.v) };
  };
  const fkey = o => Object.keys(cleanFlags(o)).sort().join();
  const commit = () => {
    const m = S.day(date).misc, nap = p.nap.trim();
    let n = 0;
    if ((m.nap && m.nap.v || '') !== nap) { S.setVal(date, 'misc', 'nap', nap || null); n++; }
    for (const k of ['ketoni', 'urin']) if ((m[k] ? m[k].v : null) !== p[k]) { S.setVal(date, 'misc', k, p[k]); n++; }
    if (fkey(m.flags && m.flags.v) !== fkey(p.flags)) { S.setVal(date, 'misc', 'flags', cleanFlags(p.flags)); n++; }
    if (n) S.save();
    return n;
  };
  const sh = openSheet({ title: 'Pregled dana', full: true, foot: `<button class="btn primary block" data-save>${icon('check')} Sačuvaj</button>`,
    onClose: () => { if (commit()) toast('Sačuvano.'); } });

  function render() {
    const d = S.day(date);
    const dt = new Date(date + 'T12:00:00');
    const rs = S.readings(date, date);
    const avg = rs.length ? rs.reduce((a, r) => a + r.v, 0) / rs.length : null;
    const insT = C.dayInsulinTotal(d).total;
    const uhT = Object.values(d.uh).reduce((a, e) => a + (C.num(e && e.v) || 0), 0) + d.extra.filter(x => !x.del && x.type === 'uh').reduce((a, x) => a + (C.num(x.v) || 0), 0);
    const extras = d.extra.filter(x => !x.del).sort((a, b) => (a.t || '').localeCompare(b.t || ''));
    const rel = date === S.today() ? 'danas' : date === S.addDays(S.today(), -1) ? 'juče' : '';
    sh.setBody(`
      <section class="dayhero">
        <div class="dh-top">
          <button class="dh-nav" data-nav="-1" aria-label="Prethodni dan">${icon('left')}</button>
          <div class="dh-date"><b>${dt.getDate()}</b><div><span class="dh-m">${MONTHS[dt.getMonth()]} ${dt.getFullYear()}.</span><span class="dh-w">${DAYS[dt.getDay()]}${rel ? ` <em>${rel}</em>` : ''}</span></div></div>
          <button class="dh-nav" data-nav="1" ${date < S.today() ? '' : 'disabled'} aria-label="Sledeći dan">${icon('right')}</button>
        </div>
        <div class="dh-stats">
          <div><b>${rs.length}</b><span>merenja</span></div>
          <div><b>${avg !== null ? C.fmt1(avg) : '–'}</b><span>prosek</span></div>
          <div><b>${C.fmtN(insT, 1)}</b><span>insulin (j)</span></div>
          <div><b>${C.fmtN(uhT, 0)}</b><span>UH (g)</span></div>
        </div>
      </section>
      <button class="act-main" data-entry>${tile('plus', 'ther', 'lg')}<div class="am-tx"><b>Unos za ovaj dan</b><small>glikemija · insulin · obrok po terminu</small></div>${icon('right', 'chev')}</button>
      <section class="card">
        <div class="card-head"><h2>${tile('clock', 'slate', 'xs')} Dodatna merenja i injekcije</h2>${extras.length ? `<span class="pill">${extras.length}</span>` : ''}</div>
        ${extras.length ? `<div class="xlist">${extras.map(x => {
          const T = EXTRA_T[x.type] || EXTRA_T.bg;
          const k = x.type === 'bg' ? C.classify('preRuc', x.v) : null;
          return `<div class="xitem"><span class="xt">${esc(x.t || '–')}</span>${tile(T.ic, T.tone, 'sm')}
            <div class="tx"><b>${extraVal(x)} <small>${T.unit}</small></b><span>${esc(x.note || T.note)}</span></div>
            ${k ? `<span class="pill st-${C.STATUS[k].css}">${C.STATUS[k].label}</span>` : ''}
            <button class="icon-btn sm" data-del="${x.id}" aria-label="Obriši">${icon('trash')}</button></div>`;
        }).join('')}</div>`
          : `<div class="empty-x">${icon('sparkle')}<span>Merenja van termina, vanredne doze i užine.</span></div>`}
        <div class="xadd">${Object.entries(EXTRA_T).map(([k, o]) => `<button type="button" data-add="${k}">${tile(o.ic, o.tone, 'sm')}<b>${o.label}</b></button>`).join('')}</div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${tile('flask', 'sick', 'xs')} Urin</h2><button class="link" data-sick>${icon('book', 'ic-inline')} Tabela 6</button></div>
        <div class="stack lv-stack">${levelPick('ketoni', p.ketoni)}${levelPick('urin', p.urin)}</div>
        <div id="ketnote"></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${tile('edit', 'guide', 'xs')} Napomena i oznake</h2></div>
        ${flagChips(p.flags)}
        <textarea class="input" name="nap" rows="3" placeholder="npr. rođendan, trening, prehlada…" style="margin-top:12px">${esc(p.nap)}</textarea>
      </section>`);
    const b = sh.body;
    b.querySelector('[data-entry]').onclick = async () => { commit(); await sh.close(); openEntry({ date }); };
    $$('[data-nav]', b).forEach(x => x.onclick = () => {
      if (commit()) toast('Sačuvano.');
      date = S.addDays(date, +x.dataset.nav);
      load(); render();
      sh.el.querySelector('.sheet').scrollTop = 0;
    });
    $$('[data-del]', b).forEach(x => x.onclick = () => { S.delExtra(date, x.dataset.del); S.save(); render(); toast('Obrisano.'); });
    $$('[data-add]', b).forEach(x => x.onclick = () => openAddExtra(date, x.dataset.add, render));
    b.querySelector('[data-sick]').onclick = () => openSick();
    bindLevels(b, (k, v) => { p[k] = v; ketNote(); });
    bindFlags(b, p.flags);
    b.querySelector('[name="nap"]').oninput = e => { p.nap = e.target.value; };
    ketNote();
  }
  function ketNote() {
    const el = sh.body.querySelector('#ketnote');
    el.innerHTML = ['mali', 'umer', 'velik'].includes(p.ketoni)
      ? `<div class="alert warn" style="margin-top:12px">${icon('alert')}<div class="small">Ketoni u urinu — pogledaj <button class="lnk" data-link="bolest">Tabelu 6</button> (dodatni insulin) i javi se lekaru ako rastu.</div></div>` : '';
    bindLinks(el);
  }
  sh.foot.querySelector('[data-save]').onclick = async () => { commit(); await sh.close(); toast('Sačuvano.'); };
  load(); render();
}

// =====================================================================
// NAMIRNICE (Tabela 4) — računanje UH obroka
// =====================================================================
function foodOf(item) {
  return G.FOODS.find(x => x.id === item.id) || st().foods.find(x => x.id === item.id) || { name: item.n, cat: 'Moje namirnice' };
}
// Najčešće birane namirnice (iz dnevnika), dopunjene uobičajenim izborom
const DEFAULT_QUICK = ['Beli hleb', 'Jabuka', 'Banana', 'Punomasno mleko (3,2%)', 'Testenina kuvana', 'Krompir pečen ili kuvan', 'Jogurt 3,2% mlečne masti', 'Pomorandža'];
function frequentFoods(n = 8) {
  const count = new Map();
  for (const d of Object.values(st().days)) {
    for (const e of Object.values(d.uh || {})) for (const i of (e && e.items) || []) if (!i.custom) count.set(i.id, (count.get(i.id) || 0) + 1);
  }
  const out = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => G.FOODS.find(x => x.id === id)).filter(Boolean);
  for (const nm of DEFAULT_QUICK) { const x = G.FOODS.find(y => y.name === nm); if (x && !out.includes(x)) out.push(x); }
  return out.slice(0, n);
}

export function openFoods({ items = [], onDone = null } = {}) {
  // u sačuvanim stavkama uh = ukupno; ovde radimo sa UH po porciji
  const sel = new Map(items.map(i => [i.id, { ...i, uh: i.custom ? i.uh : (i.per ?? i.uh / (i.q || 1)) }]));
  let q = '', cat = '';
  const sh = openSheet({ title: onDone ? 'Ugljeni hidrati obroka' : 'Tabela 4 — namirnice', full: true });
  const all = () => [...st().foods.map(f => ({ ...f, cat: 'Moje namirnice' })), ...G.FOODS];
  function total() { let t = 0; for (const i of sel.values()) t += i.uh * (i.custom ? 1 : i.q); return t; }
  function render() {
    const list = all().filter(f => (!cat || f.cat === cat) && (!q || f.name.toLowerCase().includes(q)));
    const cats = ['Moje namirnice', ...G.FOOD_CATS].filter(c => c !== 'Moje namirnice' || st().foods.length);
    let html = `
      <div style="position:sticky;top:58px;z-index:2;background:var(--bg);padding-bottom:6px">
        <input class="input" type="search" name="q" placeholder="Pretraga namirnica…" value="${esc(q)}" autocomplete="off">
        <div class="chips" style="margin-top:8px"><button class="chip ${!cat ? 'on' : ''}" data-cat="">Sve</button>${cats.map(c => `<button class="chip ${cat === c ? 'on' : ''}" data-cat="${esc(c)}"><span class="ce">${(FOOD_CAT[c] || {}).e || ''}</span>${esc(c)}</button>`).join('')}</div>
      </div>
      <button class="btn soft block" data-custom>${icon('file')} Sa deklaracije (UH na 100 g)</button>`;
    let lastCat = null;
    for (const f of list) {
      if (f.cat !== lastCat) { html += `<div class="cat-h"><span class="ce">${(FOOD_CAT[f.cat] || {}).e || ''}</span>${esc(f.cat)}<small>${list.filter(x => x.cat === f.cat).length}</small></div>`; lastCat = f.cat; }
      const s = sel.get(f.id);
      html += `<div class="food ${s ? 'sel' : ''}">
        ${foodTile(f)}
        <div class="tx"><b>${esc(f.name)}</b><span>${esc(f.measure)}${f.qty ? ' · ' + esc(f.qty) : ''}</span></div>
        ${onDone ? `<div class="uh-col"><span class="uhb">${f.uh} g</span><div class="qty"><button data-dec="${f.id}" aria-label="Manje">−</button><span class="q">${s ? C.fmtN(s.q, 1) : '0'}</span><button data-inc="${f.id}" aria-label="Više">+</button></div></div>` : `<span class="uhb">${f.uh} g UH</span>`}
      </div>`;
    }
    if (!list.length) html += '<p class="muted small">Nema rezultata.</p>';
    html += `<p class="footer-note">Izvor: Tabela 4 iz vodiča. Za fabričku hranu koristite podatak sa deklaracije.</p>`;
    sh.setBody(html);
    if (onDone) {
      const t = total();
      const custom = [...sel.values()].filter(i => i.custom);
      sh.setFoot(`<div style="display:flex;align-items:center;gap:12px">
        <div style="flex:1"><div class="eyebrow">Ukupno</div><b style="font-size:1.4rem">${C.fmtN(t, 0)} g UH</b> <span class="small muted">≈ ${C.fmtN(t / 15, 1)} UHJ${custom.length ? ` · ${custom.length} sa deklaracije` : ''}</span></div>
        <button class="btn primary" data-apply>${icon('check')} Primeni</button></div>`);
      sh.foot.querySelector('[data-apply]').onclick = async () => {
        const items = [...sel.values()].filter(i => i.q > 0).map(i => ({ id: i.id, n: i.n, q: i.q, uh: i.custom ? i.uh : i.uh * i.q, custom: i.custom || false, ...(i.custom ? {} : { per: i.per }) }));
        const tt = items.reduce((a, i) => a + i.uh, 0);
        await sh.close(); onDone(Math.round(tt), items);
      };
    }
    bind();
  }
  function bind() {
    const b = sh.body;
    const qi = b.querySelector('[name="q"]');
    qi.oninput = () => { q = qi.value.trim().toLowerCase(); const pos = qi.selectionStart; render(); const n = sh.body.querySelector('[name="q"]'); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-cat]', b).forEach(c => c.onclick = () => { cat = c.dataset.cat; render(); });
    $$('[data-inc],[data-dec]', b).forEach(btn => btn.onclick = () => {
      const id = btn.dataset.inc || btn.dataset.dec;
      const f = all().find(x => x.id === id);
      const s = sel.get(id) || { id, n: f.name, q: 0, uh: f.uh, per: f.uh, custom: false };
      s.uh = f.uh; s.per = f.uh;
      s.q = Math.max(0, s.q + (btn.dataset.inc ? 0.5 : -0.5));
      if (s.q === 0) sel.delete(id); else sel.set(id, s);
      render();
    });
    b.querySelector('[data-custom]').onclick = async () => {
      const name = await promptBox('Sa deklaracije', 'Naziv (npr. voćni jogurt)', { placeholder: 'Naziv' });
      if (!name) return;
      const per100 = C.num(await promptBox(name, 'Ugljeni hidrati na 100 g (sa deklaracije)', { placeholder: 'npr. 19' }));
      if (per100 === null) return;
      const grams = C.num(await promptBox(name, 'Količina koju jedete (g ili ml)', { placeholder: 'npr. 150' }));
      if (grams === null) return;
      const uh = Math.round(per100 * grams / 100 * 10) / 10;
      if (onDone) { const cid = 'c-' + S.uid(); sel.set(cid, { id: cid, n: `${name} ${C.fmtN(grams, 0)} g`, q: 1, uh, custom: true }); }
      if (!st().foods.some(f => f.name.toLowerCase() === name.toLowerCase())) {
        st().foods.push({ id: 'my-' + S.uid(), name, measure: '100 g', qty: '100 g', uh: per100, grams: 100, unit: 'g' });
        S.markDirty('docs', 'foods');
        S.save();
      }
      toast(`${name}: ${C.fmtN(uh, 1)} g UH`);
      render();
    };
  }
  render();
}

// =====================================================================
// TERAPIJA i proračun
// =====================================================================
export function openTherapy({ onboarding = false } = {}) {
  const th = JSON.parse(JSON.stringify(st().therapy));
  const prof = { ...st().profile };
  const sh = openSheet({ title: onboarding ? 'Dobro došli' : 'Terapija i proračun', full: true });
  function summary() {
    const tdd = C.schemeTotal(th);
    const isf = C.sensitivity(th, tdd), icr = C.carbRatio(th, tdd);
    return `<dt>Ukupna dnevna doza (UDD)</dt><dd>${tdd !== null ? C.fmtN(tdd, 1) + ' j' : '–'}</dd>
          <dt>Faktor osetljivosti</dt><dd>${isf ? C.fmt2(isf.value) + ' mmol/l / j' : '–'}</dd>
          <dt>1 j insulina pokriva</dt><dd>${icr ? C.fmtN(icr.value, 1) + ' g UH' : '–'}</dd>
          <dt>Tabela 3 (orijentaciono)</dt><dd>${tdd ? '≈ ' + C.fmtN(table3(tdd), 1) + ' mmol/l / j' : '–'}</dd>`;
  }
  // osvežava samo izračunate vrednosti — polja se ne iscrtavaju ponovo (fokus i tastatura ostaju)
  function refresh() {
    const tdd = C.schemeTotal(th);
    const p = sh.body.querySelector('#udd'); if (p) p.textContent = 'UDD ' + (tdd !== null ? C.fmtN(tdd, 1) + ' j' : '–');
    const k = sh.body.querySelector('#calcsum'); if (k) k.innerHTML = summary();
    $$('.dose-badge', sh.body).forEach((b, i) => { b.className = 'dose-badge ' + th.doses[i].kind; b.firstChild.textContent = th.doses[i].time; });
  }
  function render() {
    const tdd = C.schemeTotal(th);
    sh.setBody(`
      ${onboarding ? `<section class="hero"><div class="row"><div><div class="eyebrow">Beta</div><h2 style="font-size:1.5rem;margin-top:6px">Dnevnik samokontrole</h2>
        <p class="meta" style="margin:8px 0 0">Glikemija, insulin i ugljeni hidrati na jednom mestu — sa proračunom doze po vodiču i nedeljnom tabelom kao na papiru.</p></div></div></section>
        <div class="alert info">${icon('lock')}<div>Svi podaci ostaju samo na ovom telefonu. Rezervnu kopiju pravite vi (Više → Rezervna kopija).</div></div>` : ''}
      <section class="card stack">
        <h2>Profil</h2>
        <label class="field"><span>Ime (prikazuje se na štampanoj tabeli)</span><input class="input" name="name" value="${esc(prof.name)}" placeholder="Ime i prezime" autocomplete="off"></label>
      </section>
      <section class="card">
        <div class="card-head"><h2>Šema terapije (nalaz lekara)</h2><span class="pill" id="udd">UDD ${tdd !== null ? C.fmtN(tdd, 1) + ' j' : '–'}</span></div>
        <p class="small muted" style="margin-top:-6px">Prepišite doze iz izveštaja lekara (npr. „15 ± 2 ij pre doručka").</p>
        ${th.doses.map((d, i) => `<div class="dose-row edit">
          <div class="dose-badge ${d.kind}">${esc(d.time)}<small>${esc(d.label)}</small></div>
          <div class="stack">
            <div class="grid3">
              <label class="field"><span>Doza (j)</span><input class="input num" data-i="${i}" name="dose" inputmode="decimal" value="${fmtIn(d.dose)}" placeholder="0"></label>
              <label class="field"><span>± (j)</span><input class="input num" data-i="${i}" name="range" inputmode="decimal" value="${fmtIn(d.range)}"></label>
              <label class="field"><span>Vreme</span><input class="input" data-i="${i}" name="time" type="time" value="${esc(d.time)}"></label>
            </div>
            <label class="field"><span>Insulin</span><input class="input" data-i="${i}" name="insulin" value="${esc(d.insulin)}"></label>
            <label class="field"><span>Vrsta</span><select class="input" data-i="${i}" name="kind">${Object.entries(G.INSULIN_KINDS).map(([k, v]) => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
          </div></div>`).join('')}
      </section>
      <section class="card stack">
        <h2>Proračun (vodič, str. 14–16)</h2>
        <dl class="kv" id="calcsum">${summary()}</dl>
        <label class="field"><span>Ciljna glikemija (mmol/l)</span><input class="input num" name="target" inputmode="decimal" value="${fmtIn(th.target)}"></label>
        <div class="field"><span>Podrazumevani način računanja doze</span><div class="seg" data-seg="method"><button data-v="sema" class="${th.method === 'sema' ? 'on' : ''}">Šema + korekcija</button><button data-v="uh" class="${th.method === 'uh' ? 'on' : ''}">Prema UH + korekcija</button></div></div>
        <div class="field"><span>UDD za proračun</span><div class="seg" data-seg="tddSource"><button data-v="sema" class="${th.tddSource !== 'prosek' ? 'on' : ''}">Iz šeme</button><button data-v="prosek" class="${th.tddSource === 'prosek' ? 'on' : ''}">Prosek 7 dana</button></div></div>
        <div class="grid2">
          <label class="field"><span>„Pravilo" za osetljivost</span><input class="input num" name="isfRule" inputmode="decimal" value="${fmtIn(th.isfRule)}"></label>
          <label class="field"><span>„Pravilo" za UH (500 / 300)</span><input class="input num" name="icrRule" inputmode="decimal" value="${fmtIn(th.icrRule)}"></label>
          <label class="field"><span>Osetljivost po lekaru (mmol/l/j)</span><input class="input num" name="isfOverride" inputmode="decimal" value="${fmtIn(th.isfOverride)}" placeholder="prazno = pravilo"></label>
          <label class="field"><span>g UH na 1 j po lekaru</span><input class="input num" name="icrOverride" inputmode="decimal" value="${fmtIn(th.icrOverride)}" placeholder="prazno = pravilo"></label>
        </div>
        <div class="field"><span>Zaokruživanje predloga</span><div class="seg" data-seg="rounding"><button data-v="nanize" class="${th.rounding !== 'najblize' ? 'on' : ''}">Naniže (sigurnije)</button><button data-v="najblize" class="${th.rounding === 'najblize' ? 'on' : ''}">Najbliže</button></div></div>
        <div class="field"><span>Korak brizgalice</span><div class="seg" data-seg="step"><button data-v="1" class="${+th.step !== 0.5 ? 'on' : ''}">1 j</button><button data-v="0.5" class="${+th.step === 0.5 ? 'on' : ''}">0,5 j</button></div></div>
        <div class="setting"><div class="tx"><b>Ograniči predlog na opseg lekara</b><span>Predlog neće preći dozu + opseg (npr. 15 + 2 j). Niže doze zbog niske glikemije se ne podižu.</span></div><label class="toggle"><input type="checkbox" name="clamp" ${th.clamp !== false ? 'checked' : ''}><span></span></label></div>
      </section>
      ${onboarding ? `<label class="alert warn" style="cursor:pointer"><input type="checkbox" name="accept" style="width:22px;height:22px;flex:none;margin:0"><div>Razumem da je Beta pomoć za vođenje dnevnika i računanje prema vodiču i šemi lekara, a da konačnu odluku o dozi donosimo mi, u dogovoru sa lekarom.</div></label>` : ''}
    `);
    sh.setFoot(`<button class="btn primary block" data-save>${icon('check')} ${onboarding ? 'Počni' : 'Sačuvaj'}</button>`);
    bind();
  }
  function table3(tdd) {
    const T = G.TABLE3;
    if (tdd <= T[0][0]) return T[0][1];
    for (let i = 1; i < T.length; i++) if (tdd <= T[i][0]) { const [a, va] = T[i - 1], [b, vb] = T[i]; return va + (vb - va) * (tdd - a) / (b - a); }
    return T[T.length - 1][1];
  }
  function bind() {
    const b = sh.body;
    $$('[data-i]', b).forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
      const d = th.doses[+inp.dataset.i];
      d[inp.name] = ['dose', 'range'].includes(inp.name) ? C.num(inp.value) : inp.value;
      refresh();
    }));
    ['target', 'isfRule', 'icrRule', 'isfOverride', 'icrOverride'].forEach(n => { const i = b.querySelector(`[name="${n}"]`); i.addEventListener('input', () => { th[n] = C.num(i.value); refresh(); }); });
    $$('[data-seg]', b).forEach(seg => $$('button', seg).forEach(btn => btn.onclick = () => {
      th[seg.dataset.seg] = seg.dataset.seg === 'step' ? +btn.dataset.v : btn.dataset.v;
      $$('button', seg).forEach(x => x.classList.toggle('on', x === btn));
    }));
    b.querySelector('[name="clamp"]').onchange = e => { th.clamp = e.target.checked; };
    b.querySelector('[name="name"]').oninput = e => { prof.name = e.target.value; };
    sh.foot.querySelector('[data-save]').onclick = async () => {
      // pokupi i nepromenjena polja (change se ne okida ako se nije izašlo iz polja)
      $$('[data-i]', b).forEach(inp => { const d = th.doses[+inp.dataset.i]; d[inp.name] = ['dose', 'range'].includes(inp.name) ? C.num(inp.value) : inp.value; });
      if (th.doses.some(d => C.num(d.dose) === null)) { toast('Upišite sve doze iz šeme lekara.'); return; }
      if (onboarding && !b.querySelector('[name="accept"]').checked) { toast('Potvrdite napomenu na dnu.'); return; }
      if (readOnly()) return;
      th.u = Date.now();
      st().therapy = th;
      S.markDirty('docs', 'therapy'); S.markDirty('docs', 'profile');
      st().profile.name = prof.name.trim();
      if (onboarding) st().profile.accepted = true;
      S.save();
      await sh.close();
      toast(onboarding ? 'Spremno! Dodajte prvi unos.' : 'Terapija sačuvana.');
    };
  }
  render();
}

// =====================================================================
// OBAVEŠTENJA
// =====================================================================
export function openNotify() {
  const sh = openSheet({ title: 'Obaveštenja i podsetnici', full: true });
  function render() {
    const n = st().settings.notify;
    const perm = N.permission();
    const plan = N.plan(st());
    sh.setBody(`
      <section class="card">
        <div class="setting"><div class="tx"><b>Podsetnici za terapiju</b><span>${perm === 'granted' ? 'Dozvoljeno na ovom uređaju.' : perm === 'denied' ? 'Blokirano — uključite u podešavanjima telefona.' : perm === 'unsupported' ? 'Pregledač ne podržava obaveštenja.' : 'Potrebna je dozvola.'}</span></div><label class="toggle"><input type="checkbox" name="enabled" ${n.enabled && perm === 'granted' ? 'checked' : ''}><span></span></label></div>
        <div class="setting"><div class="tx"><b>Podseti ranije</b><span>Koliko minuta pre vremena iz šeme</span></div>
          <select class="input" name="before" style="width:auto">${[0, 5, 10, 15, 30].map(m => `<option value="${m}" ${+n.before === m ? 'selected' : ''}>${m ? m + ' min' : 'tačno'}</option>`).join('')}</select></div>
        <div class="setting"><div class="tx"><b>Merenje posle obroka</b><span>Podsetnik za glikemiju posle obroka</span></div><label class="toggle"><input type="checkbox" name="postMeal" ${n.postMeal ? 'checked' : ''}><span></span></label></div>
        <div class="setting ${n.postMeal ? '' : 'hide'}"><div class="tx"><b>Posle koliko</b><span>od vremena injekcije</span></div>
          <select class="input" name="postMealAfter" style="width:auto">${[90, 120, 150].map(m => `<option value="${m}" ${+n.postMealAfter === m ? 'selected' : ''}>${m / 60} h</option>`).join('')}</select></div>
      </section>
      <section class="card">
        <h2>Raspored</h2>
        <div class="list">${plan.sort((a, b) => a.at - b.at).map(r => `<div class="item">${tile('bell', 'bell', 'sm')}<div class="tx"><b>${String(Math.floor(r.at / 60) % 24).padStart(2, '0')}:${String(r.at % 60).padStart(2, '0')} — ${esc(r.title)}</b><span>${esc(r.body)}</span></div></div>`).join('')}</div>
        <div class="btn-row" style="margin-top:10px"><button class="btn sm" data-test>${icon('bell')} Probno obaveštenje</button></div>
      </section>
      <section class="card stack">
        <h2>Pouzdani podsetnici preko kalendara</h2>
        <p class="small muted" style="margin:0">Bez porodičnog naloga Beta može da napravi kalendar sa dnevnim alarmima za svaku dozu — telefon ih zvoni i kada aplikacija nije otvorena.</p>
        <button class="btn primary block" data-ics>${icon('cal')} Dodaj podsetnike u kalendar (.ics)</button>
        <p class="tiny faint" style="margin:0">iPhone: otvorite preuzeti fajl → „Dodaj sve". Android: otvorite fajl u Google kalendaru. Ako promenite vremena u šemi, ponovo izvezite.</p>
      </section>
      <div class="alert info">${icon('info')}<div class="small">Obaveštenja iz same aplikacije stižu dok je aplikacija otvorena ili nedavno korišćena. ${N.isIOS() ? 'Na iPhone-u (iOS 16.4+) rade samo kada je Beta dodata na početni ekran.' : 'Na Androidu instalirajte aplikaciju (meni → Instaliraj aplikaciju).'} Prava push obaveštenja, i kad je aplikacija zatvorena, uključuju se u <b>Više → Porodica i nalog</b>.</div></div>`);
    const b = sh.body;
    b.querySelector('[name="enabled"]').onchange = async e => {
      if (e.target.checked) { try { await N.enable(); n.enabled = true; toast('Podsetnici uključeni.'); } catch (er) { e.target.checked = false; n.enabled = false; toast(er.message); } }
      else n.enabled = false;
      S.save(); render();
    };
    b.querySelector('[name="before"]').onchange = e => { n.before = +e.target.value; S.save(); render(); };
    b.querySelector('[name="postMeal"]').onchange = e => { n.postMeal = e.target.checked; S.save(); render(); };
    const pm = b.querySelector('[name="postMealAfter"]'); if (pm) pm.onchange = e => { n.postMealAfter = +e.target.value; S.save(); render(); };
    b.querySelector('[data-test]').onclick = async () => {
      try { if (N.permission() !== 'granted') await N.enable(); const ok = await N.show('Beta', 'Obaveštenja rade. 👍', 'test'); toast(ok ? 'Poslato.' : 'Nije uspelo.'); } catch (er) { toast(er.message); }
    };
    b.querySelector('[data-ics]').onclick = async () => {
      if (st().therapy.doses.some(d => !d.time)) { toast('Upišite vremena u šemi terapije.'); return; }
      await shareFile('Beta-podsetnici.ics', N.ics(st()), 'text/calendar');
    };
  }
  render();
}

// =====================================================================
// REZERVNA KOPIJA, izvoz, uvoz
// =====================================================================
export function openBackup() {
  const sh = openSheet({ title: 'Rezervna kopija i prenos', full: true });
  async function render() {
    const s = st().settings;
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => null) : null;
    const nDays = Object.keys(st().days).filter(k => S.hasData(st().days[k])).length;
    sh.setBody(`
      <section class="card">
        <div class="card-head"><h2>Stanje</h2><span class="pill ${s.lastBackup ? 'st-good' : 'st-warn'}">${s.lastBackup ? 'Kopija: ' + shortDate(s.lastBackup.slice(0, 10)) : 'Bez kopije'}</span></div>
        <dl class="kv small">
          <dt>Dana sa unosima</dt><dd>${nDays}</dd>
          <dt>Trajno čuvanje na uređaju</dt><dd>${persisted ? 'uključeno' : 'nije potvrđeno'}</dd>
          ${est ? `<dt>Zauzeto</dt><dd>${(est.usage / 1024).toFixed(0)} KB</dd>` : ''}
        </dl>
      </section>
      <section class="card stack">
        <h2>Napravi rezervnu kopiju</h2>
        <p class="small muted" style="margin:0">Sačuvajte fajl na Google Drive / iCloud, pošaljite sebi mejlom ili preko Vibera. Sa njim se podaci vraćaju na novi telefon.</p>
        <div class="setting"><div class="tx"><b>Zaštiti lozinkom</b><span>AES-256 šifrovanje — bez lozinke se fajl ne može pročitati</span></div><label class="toggle"><input type="checkbox" name="enc"><span></span></label></div>
        <button class="btn primary block" data-export>${icon('save')} Sačuvaj / podeli kopiju</button>
      </section>
      <section class="card stack">
        <h2>Vrati iz rezervne kopije</h2>
        <p class="small muted" style="margin:0">Spajanje zadržava novije unose sa oba mesta. Zamena briše sve sa ovog telefona i upisuje kopiju.</p>
        <button class="btn block" data-import>${icon('upload')} Izaberi fajl kopije</button>
      </section>
      <section class="card stack">
        <h2>Izvoz i uvoz podataka</h2>
        <button class="btn block" data-csv>${icon('download')} Izvoz za Excel (CSV)</button>
        <button class="btn block" data-meter>${icon('drop')} Uvoz merenja sa glukometra (CSV)</button>
        <p class="tiny faint" style="margin:0">Uvoz prepoznaje CSV izvoz iz aplikacija glukometara/senzora (datum, vreme, glukoza u mmol/l ili mg/dl). Merenja idu u termin po vremenu; ako je termin zauzet, upisuju se kao dodatna merenja.</p>
      </section>
      <section class="card stack">
        <h2>Opasna zona</h2>
        <button class="btn danger block" data-wipe>${icon('trash')} Obriši sve podatke sa ovog telefona</button>
      </section>`);
    const b = sh.body;
    b.querySelector('[data-export]').onclick = async () => {
      let pw = null;
      if (b.querySelector('[name="enc"]').checked) {
        pw = await promptBox('Lozinka za kopiju', 'Lozinka (zapamtite je — bez nje nema povratka)', { type: 'password' });
        if (!pw) return;
        const pw2 = await promptBox('Ponovite lozinku', 'Lozinka još jednom', { type: 'password' });
        if (pw !== pw2) { toast('Lozinke se ne poklapaju.'); return; }
      }
      const { name, text } = await S.exportFile(pw);
      const r = await shareFile(name, text);
      if (r !== 'aborted') { st().settings.lastBackup = new Date().toISOString(); S.save(); toast(r === 'shared' ? 'Kopija podeljena.' : 'Kopija preuzeta.'); render(); }
    };
    b.querySelector('[data-import]').onclick = async () => {
      const file = await pickFile('.json,application/json');
      if (!file) return;
      const text = await file.text();
      let data;
      try { data = await S.parseBackup(text); }
      catch (e) {
        if (!e.needPassword) { toast(e.message); return; }
        const pw = await promptBox('Šifrovana kopija', 'Lozinka', { type: 'password' });
        if (!pw) return;
        try { data = await S.parseBackup(text, pw); } catch (e2) { toast(e2.message); return; }
      }
      if (readOnly()) return;
      const n = Object.keys(data.days || {}).length;
      const how = await choiceBox('Kako da vratim?', `Kopija ima ${n} dana. <b>Spoji</b> zadržava i postojeće unose sa ovog telefona (preporučeno).`, [
        { v: 'merge', label: 'Spoji (preporučeno)', cls: 'primary' }, { v: 'replace', label: 'Zameni sve', cls: 'danger' }]);
      if (how === 'merge') { const r = S.merge(data, 'merge'); toast(`Spojeno (${r.changed} izmena).`); }
      else if (how === 'replace' && await confirmBox('Zameni sve?', 'Svi podaci sa ovog telefona biće zamenjeni sadržajem kopije.', { ok: 'Zameni sve', danger: true })) { S.merge(data, 'replace'); toast('Podaci zamenjeni.'); }
      render();
    };
    b.querySelector('[data-csv]').onclick = () => shareFile(`Beta-izvoz-${S.today()}.csv`, S.toCSV(), 'text/csv');
    b.querySelector('[data-meter]').onclick = async () => {
      const file = await pickFile('.csv,.txt,text/csv');
      if (!file || readOnly()) return;
      let rows;
      try { rows = S.parseMeterCSV(await file.text()); } catch (e) { toast(e.message); return; }
      if (!await confirmBox('Uvoz merenja', `Pronađeno ${rows.length} merenja (${shortDate(rows[0].date)} – ${shortDate(rows[rows.length - 1].date)}). Uvesti?`, { ok: 'Uvezi' })) return;
      let slots = 0, extras = 0, same = 0;
      for (const r of rows) {
        const slot = C.slotForTime(r.time);
        const d = S.day(r.date, true);
        const cur = d.bg[slot];
        if (cur && cur.v != null) {
          if (Math.abs(cur.v - r.v) < 0.05 && cur.t === r.time) { same++; continue; }
          if (d.extra.some(x => !x.del && x.type === 'bg' && x.t === r.time && Math.abs(x.v - r.v) < 0.05)) { same++; continue; }
          S.addExtra(r.date, { type: 'bg', v: r.v, t: r.time, slot, note: 'uvoz sa glukometra' }); extras++;
        } else { S.setVal(r.date, 'bg', slot, r.v, { t: r.time, src: 'uvoz' }); slots++; }
      }
      S.save();
      toast(`Uvezeno: ${slots} u termine, ${extras} dodatnih${same ? `, ${same} već postoji` : ''}.`);
    };
    b.querySelector('[data-wipe]').onclick = async () => {
      if (!await confirmBox('Obrisati sve?', 'Brišu se svi unosi i podešavanja sa ovog telefona. Ovo se ne može vratiti bez rezervne kopije.', { ok: 'Obriši', danger: true })) return;
      const w = await promptBox('Potvrda', 'Upišite OBRIŠI', { placeholder: 'OBRIŠI' });
      if ((w || '').trim().toUpperCase() !== 'OBRIŠI') { toast('Brisanje otkazano.'); return; }
      localStorage.removeItem('tabledata.v1'); localStorage.removeItem('beta.dirty'); localStorage.removeItem('beta.sync');
      location.reload();
    };
  }
  render();
}

// =====================================================================
// HIPOGLIKEMIJA
// =====================================================================
export function openHypo() {
  openSheet({ title: 'Hipoglikemija — postupak', full: true, body: `
    <div class="alert crit">${icon('alert')}<div><b>Glikemija ispod 3,5 mmol/l</b> — sa ili bez znakova: primeniti postupak za lakšu hipoglikemiju. Merenje glukoze je jedini pouzdan način potvrde.</div></div>
    ${G.HYPO_STEPS.map((s, i) => `<section class="card">
      <div class="card-head"><h2>${esc(s.grade)}</h2><span class="pill ${i === 2 ? 'st-crit' : i === 1 ? 'st-serious' : 'st-warn'}">${['I', 'II', 'III'][i]}</span></div>
      <p class="small muted" style="margin:0 0 8px">${esc(s.crit)}</p>
      <ul class="small" style="margin:0;padding-left:18px">${s.todo.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>`).join('')}
    <section class="card"><h2>Simptomi i znaci</h2><div class="chips wrap" style="margin-top:10px">${G.HYPO_SYMPTOMS.map(s => `<span class="v-chip">${esc(s)}</span>`).join('')}</div></section>
    <section class="card doc"><h2>Posle hipoglikemije</h2><ul>
      <li>Ako je pad nastao bez jasnog uzroka (fizička aktivnost, premalo hrane), narednog dana smanjiti za oko 10% dozu insulina u čijem je delovanju nastala hipoglikemija.</li>
      <li>Posle teške hipoglikemije, naročito rano ujutro, prva naredna doza regularnog insulina treba da bude znatno manja ili odložena do pregleda kod lekara.</li>
      <li>Ako treba dati redovnu dozu, a glikemija je ispod 4,0 — dati manju dozu (korekciona doza se oduzima).</li>
    </ul></section>
    <p class="footer-note">Izvor: ${esc(G.SOURCE)}</p>` });
}

// =====================================================================
// BOLEST i ketoni (Tabela 6)
// =====================================================================
export function openSick() {
  const f = { bg: null, ket: null };
  const sh = openSheet({ title: 'Bolest i ketoni — Tabela 6', full: true });
  function render() {
    const tdd = tddNow();
    const r = C.sickDay(C.num(f.bg), f.ket, tdd);
    sh.setBody(`
      <section class="card stack">
        <label class="field"><span>Glikemija</span>${numInput('bg', fmtIn(f.bg), { unit: 'mmol/l', step: 0.1, placeholder: '0,0', big: false })}</label>
        <div class="field"><span>Ketoni u urinu</span><div class="seg" data-seg="ket">${G.KETONES.map(k => `<button data-v="${k.id}" class="${f.ket === k.id ? 'on' : ''}">${k.label.replace(/ \(.*\)/, '')}</button>`).join('')}</div></div>
        <p class="tiny faint" style="margin:0">Ukupna dnevna doza: <b>${tdd ? C.fmtN(tdd, 1) + ' j' : '–'}</b> → dodatna doza kratko-delujućeg insulina: prvi korak <b>${r ? r.row.step1 : C.sickDay(20, 'neg', tdd).row.step1} j</b>, drugi korak <b>${r ? r.row.step2 : C.sickDay(20, 'neg', tdd).row.step2} j</b>.</p>
      </section>
      <div id="res">${r ? `<div class="alert ${r.level}">${icon(r.level === 'good' ? 'checkCircle' : 'alert')}<div><ul style="margin:0;padding-left:16px">${r.todo.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div></div>` : '<p class="small muted">Upišite glikemiju i ketone.</p>'}</div>
      <section class="card"><h2>Tabela 6 — dodatni kratko-delujući insulin</h2>
        <table class="simple" style="margin-top:8px"><thead><tr><th>Ukupna dnevna doza</th><th class="r">Prvi korak</th><th class="r">Drugi korak</th></tr></thead>
        <tbody>${G.TABLE6_DOSES.map(x => `<tr ${r && r.row === x ? 'style="background:var(--accent-soft)"' : ''}><td>${x.label}</td><td class="r">${x.step1} j</td><td class="r">${x.step2} j</td></tr>`).join('')}</tbody></table>
        <p class="small muted">Dodatna doza se daje na svaka 2 – 4 sata sve dok glikemija ne padne ispod 15 mmol/l. Redovne injekcije se ne izostavljaju; kod izražene hiperglikemije i ketonurije najbolje je davati regularni insulin, a prvu narednu dozu NPH izostaviti.</p>
      </section>
      <section class="card doc"><h2>Pozovite lekara ili dovedite dete u bolnicu ako:</h2><ul>${G.CALL_DOCTOR.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>
      <section class="card doc"><h2>Ishrana tokom bolesti</h2><p>Ishrana što bliža uobičajenoj; česti manji obroci bogati ugljenim hidratima. Ako dete ne može da jede — slatki napici da se spreči hipoglikemija, uz dosta nezaslađenih napitaka. Glikemiju meriti na 2 – 3 sata.</p></section>
      ${r ? `<button class="btn block" data-log>${icon('save')} Upiši ketone u dnevnik (danas)</button>` : ''}
      <p class="footer-note">Tumačenje: „Mali (+)" odgovara „umereno pozitivnim / u tragu" ketonima iz tabele. Ako ste u dilemi, pozovite odeljenje.</p>`);
    const b = sh.body;
    const inp = b.querySelector('input[name="bg"]');
    inp.addEventListener('change', () => { f.bg = C.num(inp.value); render(); });
    bindSteppers(b, () => { f.bg = C.num(inp.value); render(); });
    $$('[data-seg] button', b).forEach(btn => btn.onclick = () => { f.ket = btn.dataset.v; f.bg = C.num(b.querySelector('input[name="bg"]').value); render(); });
    const lg = b.querySelector('[data-log]');
    if (lg) lg.onclick = () => { S.setVal(S.today(), 'misc', 'ketoni', f.ket); if (C.num(f.bg) !== null) S.addExtra(S.today(), { type: 'bg', v: C.num(f.bg), t: S.nowHM(), note: 'bolest — Tabela 6' }); S.save(); toast('Upisano u današnji dan.'); };
  }
  render();
}

// =====================================================================
// VODIČ — sažetak tabela
// =====================================================================
export function openGuide() {
  openSheet({ title: 'Vodič — tabele i pravila', full: true, body: `
    <section class="card doc">
      <h2>Korekciona doza — „Pravilo 83"</h2>
      <p><b>Faktor osetljivosti</b> = 83 : ukupna dnevna doza (za koliko mmol/l 1 j snižava glikemiju).<br>
      <b>Korekciona doza</b> = (izmerena − željena glikemija, obično 7) : faktor osetljivosti.</p>
      <p>Ako je glikemija visoka, korekcija se <b>dodaje</b> uobičajenoj dozi; ako je niska, <b>oduzima</b> se. Bez iskustva — povećati manje nego što je izračunato.</p>
      <p class="small">Primer iz vodiča: UDD 42 j, glikemija pre ručka 18 → 83 : 42 = 1,98; (18 − 7) : 1,98 ≈ 5,6 → oko 6 j više (12 + 6 = 18 j).</p>
      <h3>Tabela 3 — „klizajuća skala"</h3>
      <table class="simple"><thead><tr><th>Ukupna dnevna doza (j)</th><th class="r">Očekivani pad glukoze (mmol/l po 1 j)</th></tr></thead>
      <tbody>${G.TABLE3.map(([a, b]) => `<tr><td>${a}</td><td class="r">${String(b).replace('.', ',')}</td></tr>`).join('')}</tbody></table>
    </section>
    <section class="card doc">
      <h2>Doza prema ugljenim hidratima — „Pravilo 500"</h2>
      <p><b>g UH na 1 j</b> = 500 (kod male i predškolske dece 300) : ukupna dnevna doza.<br><b>Bolus pre obroka</b> = UH obroka (g) : g UH na 1 j (+ korekciona doza ako je glikemija van cilja).</p>
      <p class="small">Primer: UDD 62 j → 500 : 62 = 8 g; obrok 75 g → 75 : 8 ≈ 9 j.</p>
    </section>
    <section class="card doc">
      <h2>Kada jesti posle injekcije</h2>
      <ul><li>Regularni (kratko-delujući) insulin: obrok najranije 30 minuta posle injekcije.</li><li>Glikemija ispod 4,0 mmol/l — obrok odmah posle injekcije.</li><li>Glikemija iznad 8,0 mmol/l — obrok tek 45 minuta posle injekcije.</li><li>Brzo-delujući analog — neposredno pre (ili posle) obroka.</li></ul>
    </section>
    <section class="card doc">
      <h2>Tabela 2 — ciljevi (ISPAD)</h2>
      <table class="simple"><thead><tr><th></th><th>Optimalno</th><th>Suboptimalno</th><th>Visok rizik</th></tr></thead>
      <tbody>${G.TABLE2.map(r => `<tr><td>${esc(r.what)}</td><td>${r.opt}</td><td>${r.sub}</td><td>${r.risk}</td></tr>`).join('')}</tbody></table>
      <p class="tiny faint">*Kod adolescenata može strožije: do 9 mmol/l.</p>
    </section>
    <section class="card doc">
      <h2>Promena doza — retrospektivni metod</h2>
      <table class="simple"><thead><tr><th>Glukoza u krvi</th><th>Postupak</th></tr></thead><tbody>${G.RETRO_RULES.map(r => `<tr><td>${esc(r.when)}</td><td>${esc(r.what)}</td></tr>`).join('')}</tbody></table>
      <h3>Koja doza utiče na koje merenje</h3>
      <table class="simple"><tbody>
        <tr><td>Pre doručka ili tokom noći</td><td>večernji srednje/dugo-delujući (bazalni)</td></tr>
        <tr><td>Pre ručka</td><td>kratko-delujući pre doručka</td></tr>
        <tr><td>Pre večere</td><td>kratko-delujući pre ručka</td></tr>
        <tr><td>Pred spavanje</td><td>kratko-delujući pre večere</td></tr></tbody></table>
      <h3>Osnovna pravila</h3><ul>${G.DOSE_CHANGE_RULES.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    </section>
    <section class="card doc">
      <h2>Tabela 1 — tipovi insulina (delovanje u satima)</h2>
      <table class="simple"><thead><tr><th>Insulin</th><th class="r">Početak</th><th class="r">Vrhunac</th><th class="r">Trajanje</th></tr></thead>
      <tbody>${G.TABLE1.map(r => `<tr><td><b>${esc(r.group)}</b><br><span class="small">${esc(r.name)}</span></td><td class="r">${r.start}</td><td class="r">${r.peak}</td><td class="r">${r.total}</td></tr>`).join('')}</tbody></table>
    </section>
    <section class="card doc">
      <h2>Tabela 5 — glikemijski indeks</h2>
      <div class="grid3 small"><div><b>Nizak (do 55)</b><ul>${G.TABLE5.nizak.map(x => `<li>${x}</li>`).join('')}</ul></div><div><b>Srednji (55–70)</b><ul>${G.TABLE5.srednji.map(x => `<li>${x}</li>`).join('')}</ul></div><div><b>Visok (> 70)</b><ul>${G.TABLE5.visok.map(x => `<li>${x}</li>`).join('')}</ul></div></div>
    </section>
    <section class="card doc"><h2>Domaće mere</h2><ul>${G.HOUSE_MEASURES.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <button class="btn soft block" data-t4>${icon('food')} Tabela 4 — sadržaj UH u namirnicama</button></section>
    <section class="card doc"><h2>Kada meriti ketone u urinu</h2><ul><li>Kada je dete bolesno, npr. prehlada sa povišenom temperaturom.</li><li>Kada je glikemija viša od 13 – 14 mmol/l duže od nekoliko sati.</li><li>Kada postoje simptomi ketoacidoze (mučnina, povraćanje, bol u trbuhu).</li><li>Kada se dete ne oseća dobro.</li></ul></section>
    <p class="footer-note">${esc(G.SOURCE)}</p>` }).body.querySelector('[data-t4]').onclick = () => openFoods();
}
