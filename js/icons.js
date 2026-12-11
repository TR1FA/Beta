// Ikonice: jedinstven skup linijskih ikonica (24×24, linija 2), ikonice u obojenim pločicama
// i ikonice namirnica. Stil linijskih ikonica prati otvoreni skup Lucide (ISC licenca).

const P = {
  // navigacija
  home: '<path d="M15 21v-7a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v7"/><path d="M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  table: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 9v12M15 9v12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
  more: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><circle cx="17.5" cy="17.5" r="3.5"/>',
  // dijabetes
  drop: '<path d="M12 2.7s6.6 7 6.6 11.8a6.6 6.6 0 0 1-13.2 0C5.4 9.7 12 2.7 12 2.7z"/>',
  dropLow: '<path d="M12 2.7s6.6 7 6.6 11.8a6.6 6.6 0 0 1-13.2 0C5.4 9.7 12 2.7 12 2.7z"/><path d="M12 10v6.5M9.3 13.8 12 16.5l2.7-2.7"/>',
  dropHigh: '<path d="M12 2.7s6.6 7 6.6 11.8a6.6 6.6 0 0 1-13.2 0C5.4 9.7 12 2.7 12 2.7z"/><path d="M12 17v-6.5M9.3 13.2 12 10.5l2.7 2.7"/>',
  pen: '<g transform="rotate(45 12 12)"><rect x="9" y="1.5" width="6" height="13.5" rx="1.6"/><path d="M9 6h6M11 9h2M10.4 15v2.6h3.2V15M12 17.6v4.9"/></g>',
  syringe: '<path d="m18 2 4 4M17 7l3-3M19 9 8.7 19.3a2 2 0 0 1-2.8 0l-1.2-1.2a2 2 0 0 1 0-2.8L15 5M9 11l4 4M5 19l-3 3M14 4l6 6"/>',
  food: '<path d="M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3zm0 0v7"/>',
  apple: '<path d="M12 20.9c1.5 0 2.8 1.1 4 1.1 3 0 6-8 6-12.2A4.9 4.9 0 0 0 17 5c-2.2 0-4 1.4-5 2-1-.6-2.8-2-5-2a4.9 4.9 0 0 0-5 4.8C2 14 5 22 8 22c1.2 0 2.5-1.1 4-1.1z"/><path d="M10 2c1 .5 2 2 2 5"/>',
  calc: '<rect x="4" y="2" width="16" height="20" rx="2.5"/><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M8 18h.01M12 18h.01M16 14.5V18"/>',
  flask: '<path d="M10 2v7.3L4.7 18.4A2 2 0 0 0 6.4 21.5h11.2a2 2 0 0 0 1.7-3.1L14 9.3V2M8.5 2h7M7.3 15.5h9.4"/>',
  thermo: '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/><path d="M12 15.5v-5"/>',
  heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/><path d="M3.2 12h6.3l.5-1 2 4.5 2-7 1.5 3.5h5.3"/>',
  candy: '<circle cx="12" cy="12" r="4"/><path d="m8 8-4-1 1-3 3 4M16 16l4 1-1 3-3-4"/>',
  scale: '<circle cx="12" cy="5" r="3"/><path d="M6.5 8a2 2 0 0 0-1.9 1.5L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.9-2.5L19.4 9.5A2 2 0 0 0 17.5 8z"/>',
  pulse: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  // doba dana
  sunrise: '<path d="M12 2v6M4.9 10.9l1.4 1.4M2 18h2M20 18h2M19.1 10.9l-1.4 1.4M22 22H2M8 6l4-4 4 4M16 18a4 4 0 0 0-8 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  sunset: '<path d="M12 10V2M4.9 10.9l1.4 1.4M2 18h2M20 18h2M19.1 10.9l-1.4 1.4M22 22H2M16 6l-4 4-4-4M16 18a4 4 0 0 0-8 0"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  moonStar: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/><path d="M19 3v4M21 5h-4"/>',
  // opšte
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  bellRing: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0M2 8c0-2.2.7-4.3 2-6M22 8a10 10 0 0 0-2-6"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.7 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  book: '<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  phone: '<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M11 18h2"/>',
  install: '<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M12 7v7M9 11l3 3 3-3M11 18h2"/>',
  bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  sparkle: '<path d="M9.9 15.5A2 2 0 0 0 8.5 14l-6.1-1.6a.5.5 0 0 1 0-1L8.5 9.9A2 2 0 0 0 9.9 8.5l1.6-6.1a.5.5 0 0 1 1 0l1.6 6.1a2 2 0 0 0 1.4 1.4l6.1 1.6a.5.5 0 0 1 0 1L15.5 14a2 2 0 0 0-1.4 1.4l-1.6 6.1a.5.5 0 0 1-1 0z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 0 0 0 20 2 2 0 0 0 2-2v-.5a2 2 0 0 1 2-2h1.5A4.5 4.5 0 0 0 22 13 10 10 0 0 0 12 2z"/>',
};

export function icon(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

// Ikonica u obojenoj pločici. tone: glu, ins, bas, food, sun, eve, night, hypo, sick, guide, safe, bell, ther, slate, good
export function tile(name, tone = 'ther', size = '') {
  return `<span class="gt t-${tone} ${size}">${icon(name)}</span>`;
}

// Termini dana → ikonica i boja pločice
export const SLOT_ICON = {
  dor: ['sunrise', 'sun'], ruc: ['sun', 'food'], vec: ['sunset', 'eve'], noc: ['moon', 'night'], night: ['moonStar', 'night'],
};

// ---------------- namirnice ----------------
// Kategorije iz Tabele 4: ikonica + boja pločice
export const FOOD_CAT = {
  'Moje namirnice': { e: '⭐', c: 'my' },
  'Namirnice sa skrobom': { e: '🍞', c: 'starch' },
  'Mleko i mlečni proizvodi': { e: '🥛', c: 'milk' },
  'Voće': { e: '🍎', c: 'fruit' },
  'Povrće': { e: '🥦', c: 'veg' },
  'Slatkiši': { e: '🍫', c: 'sweet' },
  'Gotova jela': { e: '🍲', c: 'dish' },
  'Testenine': { e: '🍝', c: 'pasta' },
  'Brza hrana': { e: '🍔', c: 'fast' },
};

// Ključne reči u nazivu → ikonica (prvo poklapanje pobeđuje, zato su posebni slučajevi gore)
const FOOD_RULES = [
  ['supa', '🍲'], ['čorba', '🍲'], ['paprikaš', '🍲'], ['pita', '🥧'],
  ['šejk', '🥤'], ['sladoled', '🍦'], ['čokoladno mleko', '🥛'], ['čokoladne bombone', '🍬'], ['čokolad', '🍫'],
  ['nuggets', '🍗'], ['mcchicken', '🍔'], ['burger', '🍔'], ['big mac', '🍔'], ['fish mac', '🍔'],
  ['pomfrit', '🍟'], ['čips', '🥔'], ['krompir', '🥔'], ['kokice', '🍿'], ['kesten', '🌰'],
  ['zemička', '🥖'], ['hleb', '🍞'], ['kukuruz', '🌽'], ['zrna', '🌾'], ['brašno', '🌾'],
  ['musli', '🥣'], ['pahuljice', '🥣'], ['griz', '🥣'], ['sutlijaš', '🍮'], ['puding', '🍮'], ['pirinač', '🍚'],
  ['pica', '🍕'], ['ravioli', '🥟'], ['testenin', '🍝'],
  ['paradajz', '🍅'], ['sok', '🧃'], ['sirup', '🧃'],
  ['ananas', '🍍'], ['banana', '🍌'], ['breskv', '🍑'], ['nektarin', '🍑'], ['trešnje', '🍒'], ['višnje', '🍒'],
  ['dinja', '🍈'], ['lubenica', '🍉'], ['grejpfrut', '🍊'], ['pomorandž', '🍊'], ['grožđe', '🍇'],
  ['kruška', '🍐'], ['jabuk', '🍎'], ['jagod', '🍓'], ['malin', '🍓'], ['kivi', '🥝'], ['šljiv', '🫐'],
  ['tikvic', '🥒'], ['blitva', '🥬'], ['spanać', '🥬'], ['zelje', '🥬'], ['salata', '🥬'], ['brokoli', '🥦'], ['karfiol', '🥦'],
  ['luk', '🧅'], ['šargarep', '🥕'], ['paprika', '🫑'], ['šampinjon', '🍄'], ['grašak', '🥗'], ['boranija', '🥗'], ['cvekla', '🥗'],
  ['jogurt', '🥛'], ['mleko', '🥛'], ['kefir', '🥛'],
  ['marmelad', '🍯'], ['džem', '🍯'], ['med', '🍯'], ['kakao', '🍫'], ['bombon', '🍬'], ['kafa', '☕'],
  ['palačink', '🥞'], ['krofna', '🍩'], ['sarma', '🥬'],
];

export function foodEmoji(f) {
  const n = (f.name || f.n || '').toLowerCase();
  for (const [k, e] of FOOD_RULES) if (n.includes(k)) return e;
  return (FOOD_CAT[f.cat] || { e: '🍽️' }).e;
}
export function foodTone(f) { return (FOOD_CAT[f.cat] || { c: 'my' }).c; }
export function foodTile(f, size = '') {
  return `<span class="ft fc-${foodTone(f)} ${size}" aria-hidden="true">${foodEmoji(f)}</span>`;
}
