// Podaci iz vodiča: „Osnovni principi terapije insulinom kod dece i mladih
// sa dijabetesom melitusom tipa 1 — Vodič za decu i roditelje", 2. prošireno
// izdanje (Zdravković, Milenković, Plavšić, Živanović), Institut „Dr Vukan Čupić",
// Beograd 2006. Brojevi su preneti iz tabela tog vodiča bez izmena.

export const SOURCE = 'Vodič „Osnovni principi terapije insulinom kod dece i mladih sa DM tip 1", 2. izdanje, IZZZMD „Dr Vukan Čupić", Beograd 2006.';

// Termini merenja — isti kao kolone u dnevniku samokontrole (Crtež 2).
// kind: pre = našte / pre obroka, post = 1,5–2 h posle obroka, noc = tokom noći.
// dose = koja injekcija ide uz to merenje.
export const SLOTS = [
  { id: 'naste',    label: 'Našte',         long: 'Našte (pre doručka)', short: 'Našte',     kind: 'pre',  from: '04:30', dose: 'dor' },
  { id: 'posleDor', label: 'Posle doručka', long: 'Posle doručka',       short: 'Posle dor.', kind: 'post', from: '08:30' },
  { id: 'preRuc',   label: 'Pre ručka',     long: 'Pre ručka',           short: 'Pre ručka',  kind: 'pre',  from: '11:30', dose: 'ruc' },
  { id: 'posleRuc', label: 'Posle ručka',   long: 'Posle ručka',         short: 'Posle ruč.', kind: 'post', from: '14:00' },
  { id: 'preVec',   label: 'Pre večere',    long: 'Pre večere',          short: 'Pre več.',   kind: 'pre',  from: '17:30', dose: 'vec' },
  { id: 'posleVec', label: 'Posle večere',  long: 'Posle večere',        short: 'Posle več.', kind: 'post', from: '20:00' },
  { id: 'predSpav', label: 'Pred spavanje', long: 'Pred spavanje',       short: 'Spavanje',   kind: 'pre',  from: '21:30', dose: 'noc' },
  { id: 'noc',      label: 'U toku noći',   long: 'U toku noći',         short: 'Noć',        kind: 'noc',  from: '00:00' },
];
export const SLOT = Object.fromEntries(SLOTS.map(s => [s.id, s]));

// Injekcije (redosled kolona „Insulin" u dnevniku). Doze se unose u aplikaciji
// prema nalazu lekara — ovde su samo vremena i nazivi kao početni predlog.
export const DOSE_IDS = ['dor', 'ruc', 'vec', 'noc'];
export const DEFAULT_DOSES = [
  { id: 'dor', label: 'Pre doručka',   meal: 'Doručak',  time: '07:00', insulin: 'Actrapid FlexPen',      kind: 'kratko',  dose: null, range: 2, slot: 'naste' },
  { id: 'ruc', label: 'Pre ručka',     meal: 'Ručak',    time: '13:00', insulin: 'Actrapid FlexPen',      kind: 'kratko',  dose: null, range: 2, slot: 'preRuc' },
  { id: 'vec', label: 'Pre večere',    meal: 'Večera',   time: '19:00', insulin: 'Actrapid FlexPen',      kind: 'kratko',  dose: null, range: 2, slot: 'preVec' },
  { id: 'noc', label: 'Pred spavanje', meal: null,       time: '22:00', insulin: 'Tresiba FlexTouch 100', kind: 'bazalni', dose: null, range: 2, slot: 'predSpav' },
];

export const INSULIN_KINDS = {
  brzo:    { label: 'Brzo-delujući analog', note: 'NovoRapid, Fiasp, Humalog… — daje se neposredno pre obroka.', bolus: true },
  kratko:  { label: 'Kratko-delujući (regularni)', note: 'Actrapid, Humulin R… — obrok najranije 30 min posle injekcije.', bolus: true },
  srednje: { label: 'Srednje-delujući (NPH)', note: 'Insulatard, Humulin N…', bolus: false },
  bazalni: { label: 'Dugo-delujući analog (bazalni)', note: 'Tresiba, Levemir, Lantus… — pokriva bazalne potrebe.', bolus: false },
};

// Tabela 1. Tipovi insulinskih preparata (delovanje u satima)
export const TABLE1 = [
  { group: 'Brzo-delujući analozi', name: 'Insulin aspart, insulin lispro', start: '0,15 – 0,35', peak: '1 – 3', total: '3 – 5' },
  { group: 'Kratko-delujući', name: 'Regularni insulin', start: '0,5 – 1', peak: '2 – 4', total: '5 – 8' },
  { group: 'Srednje-delujući', name: 'Izofan (NPH)', start: '2 – 4', peak: '4 – 12', total: '12 – 24' },
  { group: 'Srednje-delujući', name: 'Insulin lente', start: '3 – 4', peak: '6 – 15', total: '18 – 24' },
  { group: 'Dugo-delujući', name: 'Analozi', start: '2 – 4', peak: 'ne postoji', total: '24' },
];

// Tabela 2. Pokazatelji uspešnosti glikemijske kontrole (ISPAD 2000), mmol/l
export const TABLE2 = [
  { what: 'Glikemija našte ili pre obroka', opt: '4,0 – 7,0', sub: '> 8,0', risk: '> 9,0' },
  { what: 'Glikemija 1,5 h posle obroka', opt: '5,0 – 11,0*', sub: '11,1 – 14,0', risk: '> 14,0' },
  { what: 'Glikemija tokom noći', opt: '3,6 – 9,0', sub: '< 3,6 ili > 9,0', risk: '< 3,0 ili > 11,0' },
  { what: 'Hemoglobin A1c (%)', opt: '< 7,6', sub: '7,6 – 9,0', risk: '> 9,0' },
];

// Tabela 3. „Klizajuća skala": za koliko 1 j kratko-delujućeg insulina smanjuje glukozu
export const TABLE3 = [
  [20, 4.2], [30, 2.8], [40, 2.1], [50, 1.7], [60, 1.4], [70, 1.2], [80, 1.0], [90, 0.9],
];

// „Retrospektivni metod" — koja doza utiče na koje merenje
export const RETRO_MAP = {
  naste:    { dose: 'noc', text: 'večernjeg bazalnog insulina' },
  noc:      { dose: 'noc', text: 'večernjeg bazalnog insulina' },
  preRuc:   { dose: 'dor', text: 'insulina pre doručka' },
  preVec:   { dose: 'ruc', text: 'insulina pre ručka' },
  predSpav: { dose: 'vec', text: 'insulina pre večere' },
};
export const RETRO_RULES = [
  { when: '4 – 8 mmol/l (glukoza u urinu negativna)', what: 'Dati istu dozu insulina' },
  { when: '< 4 mmol/l (sa ili bez znakova hipoglikemije)', what: 'Smanjiti dozu insulina za 1 – 2 jedinice (10%)' },
  { when: '> 9 mmol/l (ili pozitivna glukoza u urinu)', what: 'Povećati dozu insulina za 1 – 2 jedinice (10%)' },
  { when: '> 12 mmol/l', what: 'Potražiti uzrok' },
  { when: 'Hipoglikemija tokom noći', what: 'Smanjiti večernju dozu bazalnog insulina za 10%' },
];
export const DOSE_CHANGE_RULES = [
  'Da dete tog dana sve obroke uzme u uobičajeno doba i ne uzima vanredne obroke.',
  'Da se u jednom danu ne menja više od jedne doze insulina.',
  'Da se doza promeni tek kada se tokom dva do tri uzastopna dana u isto doba dana registruje niska ili visoka glikemija.',
  'Da dete tog dana ne dobija vanredne injekcije insulina.',
  'Bez velikih promena: doze manje od 10 j menjaju se za ½ – 1 j, a veće od 10 j za najviše 2 j.',
];

// Tabela 6. Dodatne količine insulina tokom akutne bolesti
export const KETONES = [
  { id: 'neg',  label: 'Negativni' },
  { id: 'trag', label: 'U tragu' },
  { id: 'mali', label: 'Mali (+)' },
  { id: 'umer', label: 'Umereni (++)' },
  { id: 'velik', label: 'Veliki (+++)' },
];
export const TABLE6_DOSES = [
  { max: 10, label: 'Do 10 j', step1: 1, step2: 2 },
  { max: 20, label: '11 – 20 j', step1: 2, step2: 4 },
  { max: 30, label: '21 – 30 j', step1: 3, step2: 6 },
  { max: 40, label: '31 – 40 j', step1: 4, step2: 8 },
  { max: Infinity, label: 'Više od 40 j', step1: 5, step2: 10 },
];
export const CALL_DOCTOR = [
  'Povraćanje je često i obilno',
  'Glikemija je stalno ispod 4 mmol/l',
  'Glikemija je stalno iznad 15 mmol/l i pored dodatnog insulina',
  'Ketoni u urinu i pored dodatnih količina insulina',
  'Opšte stanje se pogoršava ili se dete čudno ponaša',
  'Uzrok tegoba je nejasan',
  'Jak ili neobičan bol u trbuhu',
  'Velika zabrinutost ili strah i ne znate šta treba da radite',
];

// Hipoglikemija
export const HYPO_SYMPTOMS = [
  'Glad', 'Drhtanje ruku i nogu', 'Lupanje srca', 'Uznemirenost', 'Bledilo', 'Znojenje',
  'Izmenjeno ponašanje', 'Razdražljivost', 'Vrtoglavica', 'Glavobolja', 'Poremećaj orijentacije',
  'Konvulzije (grčevi ruku i nogu)', 'Gubitak svesti',
];
export const HYPO_STEPS = [
  { grade: 'I stepen — blaga', crit: 'Ima simptome, ali je svestan i može sam sebi da pomogne.',
    todo: ['Uzeti nešto ranije (do 30 minuta) predstojeći obrok ili vanrednu užinu (šolja mleka, kriška hleba ili voće).'] },
  { grade: 'II stepen — umereno teška', crit: 'Ne može sam sebi da pomogne, ali šećer unet na usta uspešno popravlja hipoglikemiju.',
    todo: ['Dati 5 – 15 g šećera (tri kocke) ili čašu voćnog soka ili čašu zaslađenog čaja.'] },
  { grade: 'III stepen — teška', crit: 'Poremećene svesti, ne može da unosi tečnost ni hranu na usta.',
    todo: ['Odmah duboko potkožno injekcija glukagona (GlucaGen Hypokit): mlađi od 12 god. ½ mg, stariji od 12 god. 1 mg.',
      'Odmah posle oporavka dati obrok ugljenih hidrata (šolja mleka, kriška hleba).',
      'Ako se svest ne oporavi za 10 minuta — pozvati hitnu pomoć (194) radi intravenske primene glukoze.'] },
];

// Domaće mere (str. 18)
export const HOUSE_MEASURES = [
  'Jedna čaša = plastična čaša za jogurt = jedna šolja = 200 ml',
  'Jedna supena kašika = 15 g; maksimalno puna supena kašika = 20 g',
  'Jedna (čajna) kašičica = 5 g',
  'Jedna ugljeno-hidratna jedinica (UHJ) = količina namirnice sa oko 15 g ugljenih hidrata',
];

// Tabela 5. Glikemijski indeks
export const TABLE5 = {
  nizak: ['Jabuke', 'Pomorandže', 'Kruške', 'Breskve', 'Grašak, sočivo', 'Testenine', 'Ječam', 'Ovsena kaša'],
  srednji: ['Pirinač', 'Med', 'Džem', 'Sladoled', 'Krompir'],
  visok: ['Šećer', 'Beli hleb', 'Kornfleks', 'Kuvan krompir', 'Izgnječen krompir'],
};

// Tabela 4. Sadržaj ugljenih hidrata (UH) u namirnicama.
// [naziv, domaća mera, količina, UH g]
const T4 = {
  'Namirnice sa skrobom': [
    ['Ražana zrna', '2 kašike', '25 g', 15], ['Ječmena zrna', '2 kašike', '25 g', 15],
    ['Kukuruzna zrna', '2 kašike', '20 g', 15], ['Pšenična zrna', '2 kašike', '25 g', 15],
    ['Ovsena zrna', '2 kašike', '25 g', 15], ['Kokice', '2 kašike', '20 g', 15],
    ['Kesten', '6 komada', '45 g', 15], ['Beli hleb', '1 tanja kriška', '20 g', 15],
    ['Polubeli hleb', '1 kriška', '25 g', 15], ['Crni hleb', '1 kriška', '30 g', 15],
    ['Ražani hleb', '1 kriška', '30 g', 15], ['Integralni hleb', '1 kriška', '30 g', 15],
    ['Kukuruzni hleb', '1 kriška', '30 g', 15], ['Ovseni hleb', '1 kriška', '25 g', 15],
    ['Zemička graham', '1 mala', '30 g', 15], ['Zemička bela', '½ srednje', '25 g', 15],
    ['Krompir pečen ili kuvan', '1 srednje veličine', '80 g', 15], ['Krompir pire', '½ šolje', '', 15],
    ['Pomfrit', '16 – 25 komada', '35 g', 15], ['Čips', '12 – 18 komada', '30 g', 15],
    ['Belo brašno tip 500', '1 kašika', '20 g', 15], ['Crno brašno tip 1000', '1 kašika', '20 g', 15],
    ['Ovseno brašno', '1 kašika', '20 g', 15], ['Pšenične pahuljice', '½ šolje', '', 15],
    ['Pšenični griz', '½ šolje', '', 15], ['Musli', '2 kašike', '20 g', 15],
    ['Glazirani pirinač', '1 kašika', '20 g', 15], ['Neglazirani pirinač', '1 kašika', '20 g', 15],
    ['Testenina', '1 kašika', '20 g', 15], ['Testenina kuvana', '½ šolje', '60 g', 15],
  ],
  'Mleko i mlečni proizvodi': [
    ['Jogurt bifidus', '1 čaša', '150 g', 15], ['Jogurt 3,2% mlečne masti', '1 čaša', '200 g', 15],
    ['Jogurt 1% mlečne masti', '1,5 čaša', '300 g', 15], ['Kiselo mleko 3,2% masti', '1 čaša', '180 g', 15],
    ['Kefir 3,2% mlečne masti', '1 čaša', '180 g', 15], ['Punomasno mleko (3,2%)', '1 šolja', '200 ml', 15],
    ['Obrano mleko (1,6%)', '1 šolja', '200 ml', 15], ['Čokoladno mleko', '1 šolja', '200 ml', 30],
    ['Sladoled mlečni', '½ šolje', '100 ml', 15], ['Voćni jogurt „light"', '1 šolja', '200 ml', 15],
  ],
  'Voće': [
    ['Ananas svež', '1,5 tanje kriške', '150 g', 15], ['Sok od ananasa', '½ čaše', '100 ml', 15],
    ['Banana', '1 manja', '100 g', 15], ['Breskva', '1 komad', '160 g', 15],
    ['Sok od breskve', '½ čaše', '100 ml', 15], ['Trešnje', '12 komada', '90 g', 15],
    ['Dinja', '1,5 tanja kriška', '225 g', 15], ['Lubenica', '1 manja kriška', '', 15],
    ['Grejpfrut', '1 srednje veličine', '300 g', 15], ['Sok od grejpfruta', '½ čaše', '100 ml', 15],
    ['Belo grožđe', '15 zrna', '80 g', 15], ['Crno grožđe', '17 zrna', '90 g', 15],
    ['Kruška', '1 srednje veličine', '150 g', 15], ['Jabuka', '1 manja', '100 g', 15],
    ['Sok od jabuke', '½ čaše', '100 ml', 15], ['Jagode', '1,5 šolja', '210 g', 15],
    ['Kivi', '2 komada', '130 g', 15], ['Maline', '1,5 šolja', '180 g', 15],
    ['Nektarine', '1 srednje velika', '120 g', 15], ['Pomorandža', '1 srednje velika', '150 g', 15],
    ['Šljive', '6 komada', '100 g', 15], ['Višnje', '12 komada', '100 g', 15],
  ],
  'Povrće': [
    ['Tikvice', '1 šolja', '100 g', 5], ['Blitva sveža', '4 šolje', '100 g', 5],
    ['Blitva kuvana', '1 šolja', '100 g', 5], ['Brokoli', '1,5 šolja', '100 g', 5],
    ['Brokoli kuvani', '1 šolja', '100 g', 5], ['Karfiol svež', '1,5 šolja', '100 g', 5],
    ['Kuvan karfiol', '1 šolja', '100 g', 5], ['Crni luk', '1 manji', '100 g', 5],
    ['Grašak', '¼ šolje', '40 g', 5], ['Šargarepa', '1 veća', '100 g', 5],
    ['Zelje', '1 šolja', '100 g', 5], ['Paradajz', '2 manja', '150 g', 5],
    ['Sok od paradajza', '½ šolje', '', 5], ['Paprika', '2 komada', '150 g', 5],
    ['Cvekla', '1 manja', '100 g', 5], ['Spanać svež', '4 šolje', '100 g', 5],
    ['Kuvan spanać', '1 šolja', '100 g', 5], ['Šampinjoni sveži', '2 šolje', '150 g', 5],
    ['Šampinjoni kuvani', '1 šolja', '100 g', 5], ['Zelena salata', '1 veza', '200 g', 5],
    ['Zelena boranija sveža', '1 šolja', '100 g', 5], ['Zelena boranija kuvana', '½ šolje', '150 g', 5],
  ],
  'Slatkiši': [
    ['Dijet marmelada', '2 kašike', '15 g', 15], ['Džem', '2 kašike', '15 g', 15],
    ['Kakao', '1 kašika', '15 g', 12], ['Med', '2 kašike', '15 g', 10],
    ['Puding u prahu', '1 i po kašika', '15 g', 15], ['Bombone', '2 komada', '10 g', 10],
    ['Dijet čokolada', '2 kockice', '20 g', 15], ['Dijet čokoladne bombone', '2 komada', '20 g', 15],
    ['Mlečna čokolada', '2 kockice', '', 15], ['Čokoladno mleko (napitak)', '1 šolja', '200 ml', 15],
    ['Bela kafa', '1 šolja', '200 ml', 15], ['Puding sa obranim mlekom', '½ šolje', '100 ml', 15],
    ['Palačinke', '1 komad', '10 cm', 15], ['Sutlijaš', '½ šolje', '100 g', 15],
    ['Krofna', 'srednje veličine', '60 g', 22], ['Pita sa jabukama', '1/3 parčeta', '20 g', 15],
    ['Sirup od maline', '2 kašike', '30 g', 15],
  ],
  'Gotova jela': [
    ['Čorba od praziluka', '1 tanjir', '200 ml', 3], ['Goveđa supa', '1 tanjir', '200 ml', 10],
    ['Goveđa supa sa knedlama', '1 tanjir', '200 ml', 15], ['Goveđa supa sa rezancima', '1 tanjir', '200 ml', 15],
    ['Teleća supa', '1 tanjir', '200 ml', 15], ['Pileća supa s povrćem', '1,5 tanjir', '300 ml', 15],
    ['Krompir-čorba', '1 tanjir', '200 ml', 20], ['Sarma', '1 porcija', '65 g', 15],
    ['Punjena paprika', '1 porcija', '70 g', 15], ['Paprikaš', '½ šolje', '100 g', 10],
  ],
  'Testenine': [
    ['Testenina „karbonara"', '1 porcija', '80 g', 15], ['Testenina „bolonjeze"', '1 porcija', '110 g', 15],
    ['Pica (35 cm)', '1/8 pice', '', 46], ['Ravioli', '1 porcija', '100 g', 15],
  ],
  'Brza hrana': [
    ['Hamburger', '1 porcija', '105 g', 30], ['Čizburger', '1 porcija', '119 g', 40],
    ['Big Mac', '1 porcija', '215 g', 45], ['Fish Mac', '1 porcija', '144 g', 40],
    ['Chicken McNuggets — mali', '1 porcija', '104 g', 15], ['Chicken McNuggets — srednji', '1 porcija', '156 g', 25],
    ['Chicken McNuggets — veliki', '1 porcija', '347 g', 50], ['McChicken', '1 porcija', '160 g', 40],
    ['Pomfrit — mali', '1 porcija', '100 g', 40], ['Pita sa jabukama (porcija)', '1 porcija', '80 g', 25],
    ['Mlečni šejk od jagode — veliki', '1 porcija', '500 g', 90], ['Mlečni šejk od vanile', '1 porcija', '500 g', 90],
    ['Mlečni šejk od čokolade', '1 porcija', '500 g', 90], ['Sladoled sa karamelom', '1 porcija', '218 g', 65],
  ],
};

export const FOODS = [];
for (const [cat, rows] of Object.entries(T4)) {
  rows.forEach(([name, measure, qty, uh], i) => {
    const m = /^([\d.,]+)\s*(g|ml)$/.exec(qty);
    FOODS.push({
      id: 't4-' + cat.slice(0, 3).toLowerCase() + '-' + i,
      cat, name, measure, qty, uh,
      grams: m ? parseFloat(m[1].replace(',', '.')) : null,
      unit: m ? m[2] : null,
    });
  });
}
export const FOOD_CATS = Object.keys(T4);
