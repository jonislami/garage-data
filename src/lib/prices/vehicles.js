// Reads make, model, generation, year and engine out of free text ("golf7 2.0 tdi", "BMW F10 520d").
// The same reader is used for what is typed and for the cars on the invoices.
import { makeLookup, tokenize } from './text.js';
import { wordId } from './lexicon.js';

const makeLookupFn = makeLookup({
  'Alfa Romeo': 'alfa romeo', Audi: 'audi audi', BMW: 'bmw bmv', Chevrolet: 'chevrolet', Citroën: 'citroen citroën sitroen', Dacia: 'dacia daqia',
  Dodge: 'dodge', Fiat: 'fiat', Ford: 'ford', Honda: 'honda', Hyundai: 'hyundai hundai hyndai', Iveco: 'iveco', Jaguar: 'jaguar', Jeep: 'jeep',
  Kia: 'kia', 'Land Rover': 'landrover rover', Lexus: 'lexus', Mazda: 'mazda', 'Mercedes-Benz': 'mercedes marcedes mercedez benz mercedesit merc',
  Mini: 'mini', Mitsubishi: 'mitsubishi', Nissan: 'nissan nisan', Opel: 'opel ople', Peugeot: 'peugeot pegueot pezho pegeot peugot', Porsche: 'porsche',
  Renault: 'renault renalult reno', Seat: 'seat', Škoda: 'skoda shkoda', Smart: 'smart', Subaru: 'subaru', Suzuki: 'suzuki', Tesla: 'tesla',
  Toyota: 'toyota', Volkswagen: 'volkswagen vw wolsvagen wolswagen wolswaugen wolkswagen folksvagen', Volvo: 'volvo',
});

// model word -> [make, spellings]
const MODELS = {
  golf: ['Volkswagen', 'golf'], passat: ['Volkswagen', 'passat pasat'], polo: ['Volkswagen', 'polo'], caddy: ['Volkswagen', 'caddy cady kady'],
  tiguan: ['Volkswagen', 'tiguan'], touareg: ['Volkswagen', 'touareg tuareg taruteg toareg'], touran: ['Volkswagen', 'touran turan'],
  transporter: ['Volkswagen', 'transporter transportet'], crafter: ['Volkswagen', 'crafter krafter'], jetta: ['Volkswagen', 'jetta'], arteon: ['Volkswagen', 'arteon'],
  sharan: ['Volkswagen', 'sharan'], troc: ['Volkswagen', 'troc'], scirocco: ['Volkswagen', 'scirocco'], pickup: ['Volkswagen', 'pickup'],
  octavia: ['Škoda', 'octavia oktavia'], fabia: ['Škoda', 'fabia'], superb: ['Škoda', 'superb'], rapid: ['Škoda', 'rapid'], kodiaq: ['Škoda', 'kodiaq kodiak'], karoq: ['Škoda', 'karoq'], yeti: ['Škoda', 'yeti'],
  leon: ['Seat', 'leon'], ibiza: ['Seat', 'ibiza'], altea: ['Seat', 'altea'], arona: ['Seat', 'arona'], ateca: ['Seat', 'ateca'], toledo: ['Seat', 'toledo'],
  astra: ['Opel', 'astra'], corsa: ['Opel', 'corsa korsa'], zafira: ['Opel', 'zafira'], vivaro: ['Opel', 'vivaro'], insignia: ['Opel', 'insignia'], combo: ['Opel', 'combo'], antara: ['Opel', 'antara'], vectra: ['Opel', 'vectra vektra'], meriva: ['Opel', 'meriva'], mokka: ['Opel', 'mokka'],
  punto: ['Fiat', 'punto'], scudo: ['Fiat', 'scudo skudo'], ducato: ['Fiat', 'ducato dukato'], doblo: ['Fiat', 'doblo'], panda: ['Fiat', 'panda'], bravo: ['Fiat', 'bravo'], tipo: ['Fiat', 'tipo'],
  fiesta: ['Ford', 'fiesta'], focus: ['Ford', 'focus fokus'], transit: ['Ford', 'transit tranzit'], mondeo: ['Ford', 'mondeo'], kuga: ['Ford', 'kuga'],
  clio: ['Renault', 'clio klio'], megane: ['Renault', 'megane megan'], trafic: ['Renault', 'trafic trafik'], master: ['Renault', 'master'], kangoo: ['Renault', 'kangoo kango'], captur: ['Renault', 'captur'], scenic: ['Renault', 'scenic senik'], qm6: ['Renault', 'qm6 koleos'], kadjar: ['Renault', 'kadjar'],
  sandero: ['Dacia', 'sandero sander'], duster: ['Dacia', 'duster'], logan: ['Dacia', 'logan'],
  tucson: ['Hyundai', 'tucson tuscon tukson'], i40: ['Hyundai', 'i40'], i30: ['Hyundai', 'i30'], i20: ['Hyundai', 'i20'], santafe: ['Hyundai', 'santafe'],
  sportage: ['Kia', 'sportage'], carens: ['Kia', 'carens karens'], ceed: ['Kia', 'ceed'], sorento: ['Kia', 'sorento'],
  qashqai: ['Nissan', 'qashqai kashkai'], juke: ['Nissan', 'juke'], navara: ['Nissan', 'navara'], kingcab: ['Nissan', 'king'],
  cherokee: ['Jeep', 'cherokee'], compass: ['Jeep', 'compass'], renegade: ['Jeep', 'renegade'], challenger: ['Dodge', 'challenger'],
  berlingo: ['Citroën', 'berlingo'], jumpy: ['Citroën', 'jumpy'], partner: ['Peugeot', 'partner'], boxer: ['Peugeot', 'boxer'], expert: ['Peugeot', 'expert'],
  vito: ['Mercedes-Benz', 'vito'], sprinter: ['Mercedes-Benz', 'sprinter'], viano: ['Mercedes-Benz', 'viano'],
  yaris: ['Toyota', 'yaris'], corolla: ['Toyota', 'corolla'], avensis: ['Toyota', 'avensis'], rav4: ['Toyota', 'rav4'], auris: ['Toyota', 'auris'], cayenne: ['Porsche', 'cayenne'], macan: ['Porsche', 'macan'],
};
const modelLookupFn = makeLookup(Object.fromEntries(Object.entries(MODELS).map(([id, [, words]]) => [id, words])));

// An exact name always counts; a misspelled one only when it is not the name of a part ("korpa" is not Corsa)
const strict = lookup => w => lookup(w, { fuzzy: false }) || (wordId(w) ? null : lookup(w));
const modelId = strict(modelLookupFn);
const makeId = w => (modelLookupFn(w, { fuzzy: false }) ? null : strict(makeLookupFn)(w));

// Chassis codes: make, model, production years
const CHASSIS = {
  w203: ['C', 2000, 2007], w204: ['C', 2007, 2014], w205: ['C', 2014, 2021], w206: ['C', 2021, 2030],
  w210: ['E', 1995, 2002], w211: ['E', 2002, 2009], w212: ['E', 2009, 2016], w213: ['E', 2016, 2023],
  w221: ['S', 2005, 2013], w222: ['S', 2013, 2020], w169: ['A', 2004, 2012], w176: ['A', 2012, 2018], w177: ['A', 2018, 2030],
  w245: ['B', 2005, 2011], w246: ['B', 2011, 2018], w164: ['ML', 2005, 2011], w166: ['ML', 2011, 2019], w639: ['vito', 2003, 2014], w447: ['vito', 2014, 2030],
  e46: ['3', 1998, 2006], e90: ['3', 2005, 2012], e91: ['3', 2005, 2012], e92: ['3', 2006, 2013], f30: ['3', 2011, 2019], f31: ['3', 2012, 2019], g20: ['3', 2018, 2030],
  e39: ['5', 1995, 2004], e60: ['5', 2003, 2010], e61: ['5', 2003, 2010], f10: ['5', 2010, 2017], f11: ['5', 2010, 2017], g30: ['5', 2016, 2023], g31: ['5', 2017, 2024],
  e87: ['1', 2004, 2012], f20: ['1', 2011, 2019], e65: ['7', 2001, 2008], f01: ['7', 2008, 2015], g11: ['7', 2015, 2022],
  e84: ['X1', 2009, 2015], f48: ['X1', 2015, 2022], e83: ['X3', 2003, 2010], f25: ['X3', 2010, 2017], g01: ['X3', 2017, 2024],
  f26: ['X4', 2014, 2018], g02: ['X4', 2018, 2025], e53: ['X5', 1999, 2006], e70: ['X5', 2006, 2013], f15: ['X5', 2013, 2018], g05: ['X5', 2018, 2030], e71: ['X6', 2008, 2014],
};
// Generations written as a number, with the years used when only a year is known
const GENERATIONS = {
  golf: { 3: [1991, 1997], 4: [1997, 2003], 5: [2004, 2008], 6: [2009, 2012], 7: [2013, 2019], 8: [2020, 2030] },
};

const ROMAN = { iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8 };
const PLATFORM = /^(b[4-9]|c[4-8]|\d[a-z]|mk\d)$/; // Passat B8 / 3C, A6 C7
const BODY = new Set('karavan caravan combi kombi variant avant touring sedan limuzine hiri hirt bardh bardhe zi zeze kaft kaltert kuq kuqe maxi quatro 4matic 4matix xdrive sdrive 4motion automatik manual cab 4wd facelift'.split(' '));
const DIESEL = new Set('tdi cdi hdi bluehdi tdci dci cdti crdi jtd jtdm multijet dizel diesel dizell d4d sdi'.split(' '));
const PETROL = new Set('tsi tfsi fsi mpi gti benzin benzine benzina petrol gasoline'.split(' '));
const CURRENT_YEAR = new Date().getFullYear();
const isYear = n => n >= 1980 && n <= CURRENT_YEAR + 1;

// -> { make, model, variant, gen, years, year, cc, fuel, rest: [words that are not the vehicle] }
export function parseVehicle(text) {
  const words = tokenize(String(text ?? '').replace(/\b(golf)\s+(viii|vii|vi|iv|v|iii)\b/i, (_, name, n) => `${name} ${ROMAN[n.toLowerCase()]}`))
    .flatMap(w => { const m = /^(golf|passat|astra|corsa|polo)(\d)$/.exec(w); return m ? [m[1], m[2]] : [w]; });
  const v = { make: null, model: null, variant: null, code: null, gen: null, years: null, year: null, cc: null, fuel: null };
  const rest = [];
  const setModel = (make, model, variant) => { v.make ??= make; v.model = model; if (variant) v.variant = variant; };

  // The make first, wherever it stands: it decides how "308", "2008" or "C3" is read.
  v.make = words.map(makeId).find(Boolean) || null;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = words[i + 1] || '';
    let m;
    if (makeId(w)) continue;
    if (BODY.has(w)) continue;
    if (DIESEL.has(w)) { v.fuel = 'Diesel'; continue; }
    if (PETROL.has(w)) { v.fuel = 'Petrol'; continue; }
    if (/^\d\.\d$/.test(w) && Number(w) >= 0.8 && Number(w) <= 6.5) { v.cc = w; if (/^(d|l|i)$/.test(next)) { if (next === 'd') v.fuel = 'Diesel'; i++; } continue; }

    if (!v.model || (v.model === '5' && CHASSIS[w])) {
      if (CHASSIS[w] && (!v.make || v.make === 'BMW' || v.make === 'Mercedes-Benz')) {
        setModel(w[0] === 'w' ? 'Mercedes-Benz' : 'BMW', CHASSIS[w][0]);
        v.years = CHASSIS[w].slice(1); v.chassis = w.toUpperCase();
        continue;
      }
      if (v.make === 'Peugeot' && /^([1-8]0[1-9]|[1-8]00[1-9])$/.test(w)) { setModel(v.make, w); continue; }
      if (v.make === 'Mazda' && /^([2356]|cx\d)$/.test(w)) { setModel(v.make, w); continue; }
      if ((v.make === 'BMW' || !v.make) && (m = /^([1-8])([1-5]\d)([di])?$/.exec(w)) && (v.make || m[3])) {
        setModel('BMW', m[1], m[1] + m[2]);
        const f = m[3] || (/^[di]$/.test(next) ? (i++, next) : '');
        if (f) v.fuel = f === 'd' ? 'Diesel' : 'Petrol';
        continue;
      }
      if (v.make === 'BMW' && /^seri/.test(w) && /^[1-8]$/.test(next)) { setModel('BMW', next); i++; continue; }
      if ((!v.make || v.make === 'BMW') && (m = /^(x[1-7])$/.exec(w))) { setModel('BMW', m[1].toUpperCase()); continue; }
      if ((!v.make || v.make === 'Audi') && (m = /^((?:a|q|s|rs|sq)[1-8]|tt)$/.exec(w))) { setModel('Audi', m[1].toUpperCase()); continue; }
      if (v.make !== 'Mercedes-Benz' && (m = /^(c[1-8]|ds[3-7])$/.exec(w))) { setModel('Citroën', m[1].toUpperCase()); continue; }
      if ((!v.make || v.make === 'Mercedes-Benz')) {
        if ((m = /^(cla|cls|clk|gla|glb|glc|gle|gls|glk|ml|slk|sl|a|b|c|e|s|v)(\d{3})?(cdi|d)?$/.exec(w))) {
          const num = m[2] || (/^\d{3}(cdi|d)?$/.test(next) ? next.slice(0, 3) : null);
          const known = m[1].length > 1 || num || (v.make && /^(klas|class|clas|klase|klasa)/.test(next));
          if (known) {
            setModel('Mercedes-Benz', m[1].toUpperCase(), num);
            if (m[3] || (num && !m[2] && /\D$/.test(next))) v.fuel = 'Diesel';
            if ((num && !m[2]) || /^(klas|clas)/.test(next)) i++;
            continue;
          }
        }
      }
      if ((m = /^t([4-7])$/.exec(w)) && (!v.make || v.make === 'Volkswagen')) { setModel('Volkswagen', 'transporter'); v.gen = m[1]; continue; }
      const id = modelId(w);
      if (id && (!v.make || v.make === MODELS[id][0])) { 
        setModel(MODELS[id][0], id);
        const gen = /^\d$/.test(next) ? next : /^mk\d$/.test(next) ? next[2] : null;
        if (gen) { v.gen = gen; i++; }
        continue;
      }
    } else {
      if (CHASSIS[w] && CHASSIS[w][0] === v.model) { v.years = CHASSIS[w].slice(1); v.chassis = w.toUpperCase(); continue; }
      if (v.make === 'BMW' && !v.variant && (m = /^([1-8][1-5]\d)([di])?$/.exec(w)) && w[0] === v.model) { v.variant = m[1]; if (m[2]) v.fuel = m[2] === 'd' ? 'Diesel' : 'Petrol'; continue; }
      if ((m = /^(\d{2})([di])$/.exec(w)) || (v.make === 'Mercedes-Benz' && (m = /^(\d{3})(d|cdi)$/.exec(w)))) { v.variant ??= m[1]; if (m[2] !== 'i') v.fuel = 'Diesel'; continue; }
      if (v.make === 'Mercedes-Benz' && !v.variant && /^\d{3}$/.test(w)) { v.variant = w; continue; }
      if (!v.code && PLATFORM.test(w)) { v.code = w.toUpperCase(); continue; }
    }
    if (/^\d{4}$/.test(w) && isYear(Number(w))) { v.year = Number(w); continue; }
    if (/^(d|i|l)$/.test(w) && rest.length === 0) continue;
    rest.push(w);
  }

  const gens = GENERATIONS[v.model];
  if (gens && !v.gen && v.year) v.gen = Object.keys(gens).find(g => v.year >= gens[g][0] && v.year <= gens[g][1]) || null;
  v.rest = rest;
  return v;
}

export function parseCar(car) {
  if (!car) return parseVehicle('');
  const v = parseVehicle(`${car.make || ''} ${car.model || ''} ${car.engine || ''}`);
  // The year has its own field; obvious typing mistakes (16, 20010) stay unknown
  const y = Number(car.year);
  v.year = isYear(y) ? y : null;
  if (v.model === 'golf' && !v.gen && v.year) {
    v.gen = Object.keys(GENERATIONS.golf).find(g => v.year >= GENERATIONS.golf[g][0] && v.year <= GENERATIONS.golf[g][1]) || null;
  }
  if (/diesel|dizel/i.test(car.engine_type || '')) v.fuel = 'Diesel';
  else if (/petrol|benzin/i.test(car.engine_type || '')) v.fuel = 'Petrol';
  if (!v.model) v.other = v.rest.filter(w => w.length > 1).join(' ') || null; // a model we have no name for
  return v;
}

// "BMW 520", "Volkswagen Golf 7", "Mercedes-Benz C 250"
export function vehicleLabel(v) {
  const model = v.make === 'BMW' && v.variant?.length === 3 ? v.variant
    : [v.model && (/^[a-z]{3,}/.test(v.model) ? v.model[0].toUpperCase() + v.model.slice(1) : v.model), v.gen,
      v.make === 'Mercedes-Benz' ? v.variant : null].filter(Boolean).join(' ');
  return [v.make, model || v.other].filter(Boolean).join(' ');
}

export const hasVehicle = v => !!(v.make || v.model);

// How well an invoice's car fits the vehicle searched for.
// 0 = everything asked for matches, 1 = same model but something differs or is not recorded,
// 2 = same make, 3 = another vehicle. `notes` says why it is not exact.
export function compareVehicle(q, car) {
  if (!hasVehicle(q)) return { level: 0, score: 0, notes: [] };
  if (q.make && q.make !== car.make) return { level: 3, score: 0, notes: [] };
  if (!q.model) return { level: q.year ? (q.year === car.year ? 0 : 2) : 0, score: q.year && car.year ? Math.abs(q.year - car.year) : 0, notes: [] };
  if (q.model !== car.model) return { level: 2, score: 0, notes: [] };

  const notes = [];
  let score = 0;
  const check = (asked, got, kind, weight) => {
    if (asked == null) return;
    if (got == null) { notes.push({ kind, missing: true }); score += weight / 3; }
    else if (String(asked) !== String(got)) { notes.push({ kind, value: got }); score += weight; }
  };
  check(q.variant, car.variant, 'variant', 6);
  check(q.gen, car.gen, 'gen', 9);
  check(q.code, car.code, 'gen', 4);
  check(q.fuel, car.fuel, 'fuel', 9);
  check(q.cc, car.cc, 'cc', 3);
  if (q.year) {
    if (!car.year) { notes.push({ kind: 'year', missing: true }); score += 3; }
    else if (car.year !== q.year) { notes.push({ kind: 'year', value: car.year }); score += Math.min(8, Math.abs(car.year - q.year)); }
  } else if (q.years) {
    if (!car.year) { notes.push({ kind: 'year', missing: true }); score += 3; }
    else if (car.year < q.years[0] || car.year > q.years[1]) { notes.push({ kind: 'year', value: car.year }); score += 8; }
  }
  return { level: notes.length ? 1 : 0, score, notes };
}
