// Grafikoni u čistom SVG-u (bez biblioteka, rade i bez interneta).
// Boje dolaze iz CSS promenljivih (--series-*, --st-*) pa svetla/tamna tema radi sama.
import { STATUS, classify, fmt1, toMin } from './calc.js';
import { SLOT } from './guide.js';
import { parseISO } from './store.js';

const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'];
const dlabel = s => { const d = parseISO(s); return `${d.getDate()}. ${MONTHS[d.getMonth()]}`; };

function frame(el, h) {
  el.innerHTML = '';
  el.classList.add('chart');
  const w = Math.max(280, el.clientWidth || 340);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', h);
  svg.setAttribute('role', 'img');
  el.appendChild(svg);
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  el.appendChild(tip);
  return { svg, tip, w, h };
}
function node(parent, tag, attrs, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}
function showTip(el, tip, x, y, html) {
  tip.innerHTML = html;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let left = x + 12, top = y - th - 10;
  if (left + tw > r.width) left = x - tw - 12;
  if (left < 0) left = 4;
  if (top < 0) top = y + 14;
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
}
function statusHTML(st) { if (!st) return ''; const s = STATUS[st]; return `<span class="st st-${s.css}"><i>${s.icon}</i> ${s.label}</span>`; }

// Glikemija kroz vreme (mode 'timeline') ili dnevni profil po satu (mode 'profile')
export function glucose(el, pts, { from, to, mode = 'timeline', band = [4, 10] } = {}) {
  const { svg, tip, w, h } = frame(el, 240);
  const L = 34, R = 10, T = 12, B = 26;
  const pw = w - L - R, ph = h - T - B;
  const maxV = Math.max(16, ...pts.map(p => p.v)) + 0.5;
  const yv = v => T + ph - (Math.min(v, maxV) / maxV) * ph;
  const t0 = parseISO(from).getTime(), t1 = parseISO(to).getTime() + 86400000;
  const xt = p => {
    const m = toMin(p.time);
    if (mode === 'profile') return L + (m / 1440) * pw;
    return L + ((parseISO(p.date).getTime() + m * 60000 - t0) / (t1 - t0)) * pw;
  };
  // ciljni opseg
  node(svg, 'rect', { x: L, y: yv(band[1]), width: pw, height: yv(band[0]) - yv(band[1]), fill: 'var(--st-good)', opacity: 0.1 });
  // mreža
  for (const v of [0, 4, 7, 10, 14, 20].filter(v => v <= maxV)) {
    node(svg, 'line', { x1: L, x2: L + pw, y1: yv(v), y2: yv(v), stroke: v === 0 ? 'var(--axis)' : 'var(--grid)', 'stroke-width': 1 });
    node(svg, 'text', { x: L - 6, y: yv(v) + 4, 'text-anchor': 'end', class: 'tick' }, String(v));
  }
  // x oznake
  if (mode === 'profile') {
    for (const hh of [0, 6, 12, 18, 24]) node(svg, 'text', { x: L + (hh / 24) * pw, y: h - 8, 'text-anchor': hh === 0 ? 'start' : hh === 24 ? 'end' : 'middle', class: 'tick' }, `${String(hh).padStart(2, '0')}h`);
  } else {
    const days = Math.round((t1 - t0) / 86400000);
    const stepD = days <= 7 ? 1 : days <= 14 ? 2 : days <= 31 ? 7 : 14;
    for (let i = 0; i < days; i += stepD) {
      const d = new Date(t0 + i * 86400000 + 43200000);
      const x = L + ((i + 0.5) / days) * pw;
      node(svg, 'text', { x, y: h - 8, 'text-anchor': 'middle', class: 'tick' }, `${d.getDate()}.${d.getMonth() + 1}.`);
    }
  }
  if (!pts.length) {
    node(svg, 'text', { x: L + pw / 2, y: T + ph / 2, 'text-anchor': 'middle', class: 'empty' }, 'Nema merenja u ovom periodu');
    return;
  }
  // linija (samo na vremenskoj osi); prekida se između dana da ne spaja noć i jutro
  if (mode === 'timeline' && pts.length > 1) {
    let d = '', prev = null;
    for (const p of pts) {
      const t = parseISO(p.date).getTime() + toMin(p.time) * 60000;
      d += `${prev !== null && t - prev < 8 * 3600000 ? 'L' : 'M'}${xt(p).toFixed(1)},${yv(p.v).toFixed(1)}`;
      prev = t;
    }
    node(svg, 'path', { d, fill: 'none', stroke: 'var(--series-1)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.45 });
  }
  const dots = pts.map(p => {
    const st = classify(p.slot, p.v) || 'cilj';
    const c = node(svg, 'circle', { cx: xt(p), cy: yv(p.v), r: 4.5, fill: `var(--st-${STATUS[st].css})`, stroke: 'var(--surface)', 'stroke-width': 2 });
    return { p, c, st, x: xt(p), y: yv(p.v) };
  });
  // hover / dodir: najbliža tačka
  const hit = node(svg, 'rect', { x: L, y: 0, width: pw, height: h, fill: 'transparent' });
  let active = null;
  const move = ev => {
    const r = svg.getBoundingClientRect();
    const sx = (ev.clientX - r.left) * (w / r.width), sy = (ev.clientY - r.top) * (h / r.height);
    let best = null, bd = Infinity;
    for (const d of dots) { const dd = (d.x - sx) ** 2 + ((d.y - sy) * 0.35) ** 2; if (dd < bd) { bd = dd; best = d; } }
    if (!best) return;
    if (active) active.c.setAttribute('r', 4.5);
    active = best; best.c.setAttribute('r', 7);
    const slot = SLOT[best.p.slot] ? SLOT[best.p.slot].label : 'Dodatno merenje';
    showTip(el, tip, best.x * (r.width / w), best.y * (r.height / h),
      `<b>${fmt1(best.p.v)} mmol/l</b><span>${dlabel(best.p.date)} · ${esc(best.p.time)}</span><span>${esc(slot)}</span>${statusHTML(best.st)}`);
  };
  const leave = () => { tip.hidden = true; if (active) active.c.setAttribute('r', 4.5); active = null; };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', leave);
}

// Prosek po terminu — horizontalne trake
export function slotBars(el, rows) {
  const rowH = 34;
  const { svg, tip, w, h } = frame(el, rows.length * rowH + 8);
  const L = 112, R = 44;
  const pw = w - L - R;
  const max = Math.max(14, ...rows.map(r => r.avg || 0));
  rows.forEach((r, i) => {
    const y = 4 + i * rowH;
    const st = r.avg ? classify(r.slot, r.avg) : null;
    node(svg, 'text', { x: 0, y: y + rowH / 2 + 4, class: 'lbl' }, r.label);
    node(svg, 'line', { x1: L, x2: L, y1: y + 4, y2: y + rowH - 4, stroke: 'var(--axis)' });
    if (!r.avg) { node(svg, 'text', { x: L + 8, y: y + rowH / 2 + 4, class: 'tick' }, 'nema merenja'); return; }
    const bw = Math.max(4, (r.avg / max) * pw), bh = 16, by = y + (rowH - bh) / 2;
    // traka: kvadratna na osnovi, zaobljena (4px) na kraju
    const p = `M${L},${by} h${bw - 4} a4,4 0 0 1 4,4 v${bh - 8} a4,4 0 0 1 -4,4 h${-(bw - 4)} z`;
    const bar = node(svg, 'path', { d: p, fill: `var(--st-${STATUS[st].css})` });
    node(svg, 'text', { x: L + bw + 6, y: y + rowH / 2 + 4, class: 'val' }, fmt1(r.avg));
    const hitR = node(svg, 'rect', { x: 0, y, width: w, height: rowH, fill: 'transparent' });
    const show = ev => {
      const rr = svg.getBoundingClientRect();
      showTip(el, tip, ((L + bw) / w) * rr.width, ((y + rowH / 2) / h) * rr.height,
        `<b>${esc(r.label)}: ${fmt1(r.avg)} mmol/l</b><span>${r.n} merenja · min ${fmt1(r.min)} · max ${fmt1(r.max)}</span>${statusHTML(st)}`);
      bar.setAttribute('opacity', 0.85);
    };
    hitR.addEventListener('pointerenter', show);
    hitR.addEventListener('pointerdown', show);
    hitR.addEventListener('pointerleave', () => { tip.hidden = true; bar.removeAttribute('opacity'); });
  });
}

// Kolone po danima. series: [{key, label, color}] — složene (stacked) ako ih je više.
export function dailyColumns(el, rows, series, { unit = '', height = 200 } = {}) {
  const { svg, tip, w, h } = frame(el, height);
  const L = 30, R = 6, T = 10, B = 24;
  const pw = w - L - R, ph = h - T - B;
  const totals = rows.map(r => series.reduce((a, s) => a + (r[s.key] || 0), 0));
  const maxT = Math.max(1, ...totals);
  const stepV = niceStep(maxT / 4);
  const top = Math.ceil(maxT / stepV) * stepV;
  const yv = v => T + ph - (v / top) * ph;
  for (let v = 0; v <= top + 1e-9; v += stepV) {
    node(svg, 'line', { x1: L, x2: L + pw, y1: yv(v), y2: yv(v), stroke: v === 0 ? 'var(--axis)' : 'var(--grid)' });
    node(svg, 'text', { x: L - 5, y: yv(v) + 4, 'text-anchor': 'end', class: 'tick' }, String(Math.round(v)));
  }
  const n = rows.length, band = pw / n, bw = Math.min(24, Math.max(3, band - 4));
  const labelEvery = n <= 10 ? 1 : n <= 16 ? 2 : Math.ceil(n / 8);
  rows.forEach((r, i) => {
    const cx = L + band * (i + 0.5), x = cx - bw / 2;
    if (i % labelEvery === 0) { const d = parseISO(r.date); node(svg, 'text', { x: cx, y: h - 8, 'text-anchor': 'middle', class: 'tick' }, `${d.getDate()}.${d.getMonth() + 1}.`); }
    let acc = 0;
    const segs = series.filter(s => r[s.key] > 0);
    segs.forEach((s, si) => {
      const v = r[s.key];
      const y0 = yv(acc), y1 = yv(acc + v);
      const gap = si > 0 ? 2 : 0; // 2px razmak između segmenata
      const hgt = Math.max(1, y0 - y1 - gap);
      const isTop = si === segs.length - 1;
      const rr = isTop ? Math.min(4, hgt, bw / 2) : 0;
      const yTop = y0 - gap - hgt;
      const d = `M${x},${y0 - gap} v${-(hgt - rr)} ${rr ? `a${rr},${rr} 0 0 1 ${rr},${-rr}` : ''} h${bw - 2 * rr} ${rr ? `a${rr},${rr} 0 0 1 ${rr},${rr}` : ''} v${hgt - rr} z`;
      node(svg, 'path', { d, fill: s.color });
      acc += v;
      void yTop;
    });
    const hit = node(svg, 'rect', { x: L + band * i, y: T, width: band, height: ph, fill: 'transparent' });
    const show = () => {
      const rr = svg.getBoundingClientRect();
      const parts = series.map(s => `<span><i class="sw" style="background:${s.color}"></i>${esc(s.label)}: ${fmtNum(r[s.key])} ${unit}</span>`).join('');
      showTip(el, tip, (cx / w) * rr.width, (yv(totals[i]) / h) * rr.height,
        `<b>${dlabel(r.date)}${series.length > 1 ? ` · ukupno ${fmtNum(totals[i])} ${unit}` : ''}</b>${parts}`);
    };
    hit.addEventListener('pointerenter', show);
    hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; });
  });
}
function fmtNum(v) { return v ? String(+v.toFixed(1)).replace('.', ',') : '0'; }
function niceStep(x) { const p = 10 ** Math.floor(Math.log10(Math.max(x, 1e-9))); const f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }

// Raspodela po statusu — segmentirana traka sa procentima
export function distribution(el, counts) {
  const order = ['hipo', 'nisko', 'cilj', 'pov', 'visok'];
  const total = order.reduce((a, k) => a + (counts[k] || 0), 0);
  if (!total) { el.innerHTML = '<p class="muted small">Nema merenja.</p>'; return; }
  const parts = order.filter(k => counts[k]).map(k => ({ k, n: counts[k], pct: counts[k] / total * 100 }));
  el.innerHTML = `<div class="segbar" role="img" aria-label="${parts.map(p => `${STATUS[p.k].label} ${Math.round(p.pct)}%`).join(', ')}">
    ${parts.map(p => `<div class="part st-bg-${STATUS[p.k].css}" style="flex:${p.pct}" title="${STATUS[p.k].label}: ${p.n} (${Math.round(p.pct)}%)">${p.pct >= 12 ? `<span>${Math.round(p.pct)}%</span>` : ''}</div>`).join('')}
  </div>
  <div class="legend">${order.map(k => `<span class="lg"><i class="dot st-bg-${STATUS[k].css}"></i>${STATUS[k].icon} ${STATUS[k].label} <b>${counts[k] ? Math.round(counts[k] / total * 100) + '%' : '0%'}</b></span>`).join('')}</div>`;
}
