// Proračuni prema vodiču (strane 14–16, 24, 27–29). Čiste funkcije, bez UI-ja.
import { SLOT, TABLE6_DOSES, RETRO_MAP } from './guide.js';

export const UHJ = 15; // 1 ugljeno-hidratna jedinica = 15 g UH

export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

// Ukupna dnevna doza (UDD): zbir doza iz šeme ili prosek stvarno datih doza.
export function schemeTotal(therapy) {
  let s = 0;
  for (const d of therapy.doses) { const v = num(d.dose); if (v === null) return null; s += v; }
  return s;
}

export function averageTotal(days, dates) {
  const totals = [];
  for (const date of dates) {
    const day = days[date];
    if (!day) continue;
    const t = dayInsulinTotal(day);
    if (t.count >= 4) totals.push(t.total);
  }
  if (totals.length < 3) return null;
  return totals.reduce((a, b) => a + b, 0) / totals.length;
}

export function dayInsulinTotal(day) {
  let total = 0, count = 0, basal = 0, bolus = 0;
  for (const [id, e] of Object.entries(day.ins || {})) {
    const v = num(e && e.v);
    if (v === null) continue;
    total += v; count++;
    if (e.kind === 'bazalni' || e.kind === 'srednje') basal += v; else bolus += v;
  }
  for (const x of day.extra || []) {
    if (x.del || x.type !== 'ins') continue;
    const v = num(x.v); if (v === null) continue;
    total += v; bolus += v;
  }
  return { total, count, basal, bolus };
}

export function effectiveTDD(therapy, days, recentDates) {
  if (therapy.tddSource === 'prosek') {
    const avg = averageTotal(days, recentDates);
    if (avg) return { value: avg, source: 'prosek' };
  }
  const s = schemeTotal(therapy);
  return s ? { value: s, source: 'sema' } : null;
}

// Faktor osetljivosti — „Pravilo 83": za koliko mmol/l 1 j insulina snižava glikemiju
export function sensitivity(therapy, tdd) {
  const o = num(therapy.isfOverride);
  if (o) return { value: o, source: 'lekar' };
  if (!tdd) return null;
  return { value: (num(therapy.isfRule) || 83) / tdd, source: 'pravilo' };
}

// Insulinsko-ugljenohidratni odnos — „Pravilo 500" (300 za malu decu): g UH na 1 j
export function carbRatio(therapy, tdd) {
  const o = num(therapy.icrOverride);
  if (o) return { value: o, source: 'lekar' };
  if (!tdd) return null;
  return { value: (num(therapy.icrRule) || 500) / tdd, source: 'pravilo' };
}

export function roundDose(x, step = 1, mode = 'nanize') {
  if (x <= 0) return 0;
  const k = x / step;
  const r = mode === 'najblize' ? Math.round(k) : Math.floor(k + 1e-9);
  return Math.max(0, +(r * step).toFixed(2));
}

// Kada jesti posle injekcije (str. 4): regularni insulin — obrok najranije posle 30 min;
// glikemija < 4,0 → obrok odmah; > 8,0 → tek posle 45 min. Brzo-delujući analog — neposredno pre obroka.
export function mealTiming(bg, kind) {
  if (kind === 'brzo') return { minutes: 0, text: 'Obrok neposredno posle injekcije (brzo-delujući analog).' };
  if (kind !== 'kratko') return null;
  if (bg !== null && bg < 4) return { minutes: 0, text: 'Glikemija ispod 4,0 — obrok se uzima odmah posle injekcije.' };
  if (bg !== null && bg > 8) return { minutes: 45, text: 'Glikemija iznad 8,0 — obrok tek 45 minuta posle injekcije.' };
  return { minutes: 30, text: 'Obrok najranije 30 minuta posle injekcije.' };
}

// Predlog doze pre obroka.
// method 'sema': uobičajena doza iz šeme + korekciona doza
// method 'uh':   UH obroka / (g UH po 1 j) + korekciona doza
export function bolusSuggestion({ bg, carbs, dose, therapy, tdd }) {
  const out = { lines: [], warnings: [], notes: [], ok: true };
  const target = num(therapy.target) || 7;
  const step = num(therapy.step) || 1;
  const base = num(dose.dose);
  const range = num(dose.range) ?? 2;
  const isf = sensitivity(therapy, tdd);
  const icr = carbRatio(therapy, tdd);
  const method = therapy.method === 'uh' ? 'uh' : 'sema';
  out.method = method; out.target = target; out.isf = isf; out.icr = icr; out.tdd = tdd;

  let raw = 0;
  if (method === 'sema') {
    if (base === null) { out.ok = false; out.warnings.push({ level: 'crit', text: 'Doza iz šeme nije uneta (Podešavanja → Terapija).' }); return out; }
    raw = base;
    out.lines.push({ label: 'Uobičajena doza (šema lekara)', value: base, fmt: 'j' });
  } else {
    const c = num(carbs);
    if (c === null) { out.ok = false; out.warnings.push({ level: 'info', text: 'Unesite ugljene hidrate obroka (g) za proračun po UH.' }); return out; }
    if (!icr) { out.ok = false; out.warnings.push({ level: 'crit', text: 'Nedostaje ukupna dnevna doza za „Pravilo 500".' }); return out; }
    const carbDose = c / icr.value;
    raw = carbDose;
    out.lines.push({ label: `Obrok: ${fmt1(c)} g ÷ ${fmt1(icr.value)} g/j`, value: carbDose, fmt: 'j' });
  }

  let corr = 0;
  if (bg === null) {
    out.notes.push('Bez izmerene glikemije nema korekcione doze.');
  } else if (!isf) {
    out.warnings.push({ level: 'warn', text: 'Nedostaje ukupna dnevna doza za „Pravilo 83" — korekcija nije uračunata.' });
  } else {
    corr = (bg - target) / isf.value;
    out.lines.push({ label: `Korekcija: (${fmt1(bg)} − ${fmt1(target)}) ÷ ${fmt2(isf.value)}`, value: corr, fmt: 'j', signed: true });
  }
  out.correction = corr;
  raw = Math.max(0, raw + corr);
  out.raw = raw;
  out.rounded = roundDose(raw, step, therapy.rounding);

  let sug = out.rounded;
  if (base !== null) {
    out.min = Math.max(0, base - range); out.max = base + range;
    if (sug > out.max) {
      if (therapy.clamp !== false) {
        out.warnings.push({ level: 'warn', text: `Proračun daje ${fmtU(out.rounded)}, a lekar je propisao najviše ${fmtU(out.max)} (${fmtU(base)} ± ${range}). Predlog je ograničen na ${fmtU(out.max)} — za veću dozu posavetujte se sa lekarom.` });
        sug = out.max; out.clamped = true;
      } else {
        out.warnings.push({ level: 'warn', text: `Predlog je iznad opsega koji je propisao lekar (${fmtU(out.min)} – ${fmtU(out.max)}).` });
      }
    } else if (sug < out.min) {
      out.notes.push(`Predlog je ispod opsega ${fmtU(out.min)} – ${fmtU(out.max)} zbog niže glikemije — po vodiču se tada daje manja doza od redovne.`);
    }
  }
  out.suggestion = sug;

  if (bg !== null) {
    if (bg < 3.5) out.warnings.unshift({ level: 'crit', text: 'Glikemija ispod 3,5 mmol/l — prvo primenite postupak za hipoglikemiju!', link: 'hipo' });
    else if (bg < 4) out.warnings.unshift({ level: 'warn', text: 'Glikemija ispod 4,0 — daje se manja doza od redovne, obrok odmah posle injekcije.' });
    if (bg >= 14) out.warnings.push({ level: 'warn', text: 'Glikemija 14 mmol/l ili više — izmerite ketone u urinu (Tabela 6).', link: 'bolest' });
    if (corr > 0.5) out.notes.push('Ako nemate dovoljno iskustva sa korekcionom dozom, povećajte dozu manje nego što je izračunato (vodič, str. 16).');
  }
  out.timing = mealTiming(bg, dose.kind);
  return out;
}

// Vanredna korekciona doza (bez obroka): ne treba da pređe 1/10 ukupne dnevne doze (str. 24).
export function extraCorrection({ bg, therapy, tdd, kind }) {
  const out = { warnings: [], notes: [], lines: [] };
  const target = num(therapy.target) || 7;
  const isf = sensitivity(therapy, tdd);
  if (bg === null || !isf) { out.ok = false; return out; }
  out.ok = true;
  const corr = (bg - target) / isf.value;
  out.lines.push({ label: `Korekcija: (${fmt1(bg)} − ${fmt1(target)}) ÷ ${fmt2(isf.value)}`, value: corr, fmt: 'j', signed: true });
  if (corr <= 0) { out.suggestion = 0; out.notes.push('Glikemija nije iznad ciljne — vanredna doza nije potrebna.'); return out; }
  const cap = tdd ? tdd / 10 : null;
  let s = roundDose(corr, num(therapy.step) || 1, 'nanize');
  if (cap !== null && s > cap) {
    out.warnings.push({ level: 'warn', text: `Vanredna doza ne treba da pređe 1/10 ukupne dnevne doze (${fmt1(cap)} j). Predlog je ograničen.` });
    s = roundDose(cap, num(therapy.step) || 1, 'nanize');
  }
  out.suggestion = s; out.cap = cap;
  out.notes.push('Pre vanredne doze proverite ketone u urinu — ako su pozitivni, pogledajte Tabelu 6 (bolest).');
  if (kind !== 'brzo') out.notes.push('Naredni obrok tek 45 minuta posle injekcije.');
  return out;
}

// Tabela 6 — dodatni insulin tokom akutne bolesti
export function sickDay(bg, ketones, tdd) {
  const pos = ketones && ketones !== 'neg';
  const strong = ketones === 'umer' || ketones === 'velik';
  const row = TABLE6_DOSES.find(r => (tdd || 0) <= r.max) || TABLE6_DOSES[TABLE6_DOSES.length - 1];
  const res = { row, step: 0, level: 'info', todo: [] };
  if (bg === null || !ketones) return null;
  if (bg > 15 && !strong) {
    res.step = 1; res.level = 'warn';
    res.todo = [`Preduzmite PRVI korak: dodatno ${row.step1} j kratko-delujućeg insulina.`, 'Proverite glikemiju i ketone u mokraći ponovo za 2 sata.'];
  } else if (bg > 15 && strong) {
    res.step = 2; res.level = 'crit';
    res.todo = [`Preduzmite DRUGI korak: dodatno ${row.step2} j kratko-delujućeg insulina.`, 'Proverite glikemiju i ketone u mokraći ponovo za 2 sata.'];
  } else if (bg <= 4 && !strong) {
    res.level = 'crit';
    res.todo = ['Dajte slatke napitke i zovite lekara za savet u vezi doze insulina.'];
  } else if (bg <= 4 && strong) {
    res.level = 'crit';
    res.todo = ['Dajte slatke napitke i zovite lekara za savet u vezi doze insulina.',
      'Vanredne količine insulina su neophodne da bi ketonurija nestala, ali je prijem u bolnicu neophodan ako dete ne podnosi tečnost (odbija ili povraća).'];
  } else if (bg <= 15 && !pos) {
    res.level = 'good';
    res.todo = ['Nemojte davati dodatnu količinu insulina.', 'Proverite glikemiju i ketone u mokraći ponovo za 2 sata.'];
  } else {
    res.level = 'warn';
    res.todo = ['Ova kombinacija (glikemija 4 – 15 uz pozitivne ketone) nije pokrivena tabelom — pozovite lekara za savet.',
      'Proverite glikemiju i ketone u mokraći ponovo za 2 sata.'];
  }
  return res;
}

// Klasifikacija glikemije po Tabeli 2 i pragu za hipoglikemiju (3,5 mmol/l).
export const STATUS = {
  hipo:  { label: 'Hipoglikemija', icon: '▼▼', css: 'crit' },
  nisko: { label: 'Nisko', icon: '▼', css: 'serious' },
  cilj:  { label: 'U cilju', icon: '●', css: 'good' },
  pov:   { label: 'Povišeno', icon: '▲', css: 'warn' },
  visok: { label: 'Visoko', icon: '▲▲', css: 'crit' },
};
export function classify(slotId, v) {
  v = num(v);
  if (v === null) return null;
  const kind = (SLOT[slotId] && SLOT[slotId].kind) || 'pre';
  if (v < 3.5) return 'hipo';
  if (kind === 'noc') {
    if (v < 3.6) return 'nisko';
    if (v <= 9) return 'cilj';
    if (v <= 11) return 'pov';
    return 'visok';
  }
  if (v < 4) return 'nisko';
  if (kind === 'post') {
    if (v <= 11) return 'cilj';
    if (v <= 14) return 'pov';
    return 'visok';
  }
  if (v <= 7) return 'cilj';
  if (v <= 9) return 'pov';
  return 'visok';
}

// Procena HbA1c iz proseka (ADAG): A1c(%) = (prosek mmol/l + 2,59) / 1,59 — orijentaciono.
export function estimateA1c(avg) { return avg ? (avg + 2.59) / 1.59 : null; }

export function stats(values) {
  const n = values.length;
  if (!n) return { n: 0 };
  const avg = values.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
  return { n, avg, sd, min: Math.min(...values), max: Math.max(...values), a1c: estimateA1c(avg) };
}

// „Retrospektivni metod" (str. 14): ako 2–3 uzastopna dana u isto doba dana glikemija
// bude niska (< 4) ili visoka (> 9), predlaže se promena odgovarajuće doze.
// dates: uzastopni datumi, najnoviji poslednji.
export function retrospective(days, dates, therapy) {
  const out = [];
  for (const [slot, map] of Object.entries(RETRO_MAP)) {
    const series = dates.map(d => num(days[d] && days[d].bg && days[d].bg[slot] && days[d].bg[slot].v));
    // poslednji uzastopni niz merenja (prekida ga dan bez merenja)
    const run = [];
    for (let i = series.length - 1; i >= 0; i--) {
      const v = series[i];
      if (v === null) break;
      run.unshift(v);
      if (run.length >= 3) break;
    }
    // uzastopno od poslednjeg dana
    const tailLow = countTail(run, v => v < 4), tailHigh = countTail(run, v => v > 9);
    const dose = therapy.doses.find(d => d.id === map.dose);
    const dv = num(dose && dose.dose);
    const delta = dv === null ? null : (dv < 10 ? 1 : Math.min(2, Math.max(1, Math.round(dv * 0.1))));
    if (slot === 'noc' && tailLow >= 1) {
      // Hipoglikemija tokom noći → smanjiti večernju dozu bazalnog insulina za 10%
      out.push({ slot, dir: 'down', level: 'crit', days: tailLow, values: run.slice(-tailLow), dose: map.dose,
        text: 'Smanjiti večernju dozu bazalnog insulina za 10%' + (dv ? ` (≈ ${Math.max(1, Math.round(dv * 0.1))} j)` : ''),
        why: 'Niska glikemija tokom noći.', priority: 0 });
    } else if (tailLow >= 2) {
      out.push({ slot, dir: 'down', level: 'crit', days: tailLow, values: run.slice(-tailLow), dose: map.dose,
        text: `Smanjiti dozu ${map.text}` + (delta ? ` za ${delta} j (≈10%)` : ' za 1 – 2 j (10%)'),
        why: `${tailLow} uzastopna dana niska glikemija (${SLOT[slot].label.toLowerCase()}).`, priority: 0 });
    } else if (tailHigh >= 2) {
      const vh = run.slice(-tailHigh).some(v => v > 12);
      out.push({ slot, dir: 'up', level: 'warn', days: tailHigh, values: run.slice(-tailHigh), dose: map.dose,
        text: `Povećati dozu ${map.text}` + (delta ? ` za ${delta} j (≈10%)` : ' za 1 – 2 j (10%)'),
        why: `${tailHigh} uzastopna dana visoka glikemija (${SLOT[slot].label.toLowerCase()}).` + (vh ? ' Vrednosti iznad 12 — potražiti uzrok.' : ''),
        priority: 1 });
    }
  }
  // Niske vrednosti imaju prednost; menja se samo jedna doza dnevno.
  out.sort((a, b) => a.priority - b.priority);
  const seen = new Set();
  return out.filter(x => (seen.has(x.dose) ? false : (seen.add(x.dose), true)));
}
function countTail(arr, pred) { let c = 0; for (let i = arr.length - 1; i >= 0 && pred(arr[i]); i--) c++; return c; }

export function slotForTime(hhmm) {
  // Termini po vremenu (šema 07 / 13 / 19 / 22 h)
  const m = toMin(hhmm);
  if (m < toMin('04:30')) return 'noc';
  if (m < toMin('08:30')) return 'naste';
  if (m < toMin('11:30')) return 'posleDor';
  if (m < toMin('14:00')) return 'preRuc';
  if (m < toMin('17:30')) return 'posleRuc';
  if (m < toMin('20:00')) return 'preVec';
  if (m < toMin('21:30')) return 'posleVec';
  return 'predSpav';
}
export function toMin(hhmm) { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }

export function fmt1(v) { return v === null || v === undefined || Number.isNaN(v) ? '–' : (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); }
export function fmt2(v) { return v === null || v === undefined ? '–' : (Math.round(v * 100) / 100).toFixed(2).replace('.', ','); }
export function fmtU(v) { if (v === null || v === undefined) return '–'; const s = Number.isInteger(v) ? String(v) : String(+v.toFixed(1)).replace('.', ','); return s + ' j'; }
export function fmtN(v, d = 1) { if (v === null || v === undefined || Number.isNaN(v)) return '–'; const r = +v.toFixed(d); return String(r).replace('.', ','); }
