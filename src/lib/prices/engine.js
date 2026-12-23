// The price search. Everything shown comes from saved invoice lines: nothing is estimated,
// and a part maker is only named when it is written on the invoice.
import { fold, tokenize } from './text.js';
import { CONCEPTS, conceptById, makerId, wordId } from './lexicon.js';
import { parseVehicle, parseCar, compareVehicle, hasVehicle, vehicleLabel } from './vehicles.js';

const VISCOSITY = /^\d{1,2}w\d{2}$/;
const IGNORED = new Set(['stop', 'work', 'repair', 'front', 'rear', 'hand']);
const ENDINGS = /(ave|eve|ve|it|in|et|at|es|se|ut|un|i|e|a|t|s)$/;
const stem = w => (w.length > 5 ? w.replace(ENDINGS, '') : w);

/* ---------------- reading one description ---------------- */

// Words -> known word ids; words nobody has listed stay as they are, so they remain searchable
function readWords(words, { query = false, typing = false } = {}) {
  const out = { ids: new Set(), unknown: [], viscosity: null, curved: false, makers: [], front: false, rear: false, work: false, repair: false };
  words.forEach((w, i) => {
    if (VISCOSITY.test(w)) { out.viscosity = w.toUpperCase(); return; } // 5W30 is always oil, see below
    let id = wordId(w, { fuzzy: false });
    if (!id) {
      const maker = makerId(w);
      if (maker) { if (!out.makers.includes(maker)) out.makers.push(maker); return; }
      id = wordId(w);
      // Shortened or still being typed: "filt", "amort"
      if (!id && query && (w.length >= 4 || (typing && i === words.length - 1))) id = wordId(w, { prefix: true, fuzzy: false });
    }
    if (id === 'front') out.front = true;
    else if (id === 'rear') out.rear = true;
    else if (id === 'curved') out.curved = true;
    else if (id === 'work') out.work = true;
    else if (id === 'repair') out.repair = true;
    else if (id === 'stop') return;
    else if (id) out.ids.add(id);
    else if (/[a-z]{3}/.test(w) && !(typing && i === words.length - 1 && w.length < 3)) out.unknown.push(stem(w));
  });
  // "puna e dores" is hand work, not the handbrake
  if (out.ids.has('hand') && !out.ids.has('brake')) { out.ids.delete('hand'); out.work = true; }
  if (out.ids.has('hand') && out.work) out.ids.delete('hand');
  // "BMW 5W30 TwinPower Turbo" and "Long life 0W20" are oils even without the word
  if (out.viscosity && !out.ids.has('transmission')) {
    if (!out.ids.has('oil')) out.ids.delete('turbo');
    out.ids.add('oil');
  }
  out.position = out.front && out.rear ? 'both' : out.front ? 'front' : out.rear ? 'rear' : null;
  return out;
}

function findConcepts(ids, labor, work, unknown = 0) {
  const left = new Set(ids);
  const found = [];
  for (const rule of CONCEPTS) {
    if (left.size === 0) break;
    if (rule.laborOnly && !labor) continue;
    if (!rule.need.every(alts => alts.some(a => left.has(a)))) continue;
    if (rule.not.some(n => (n === 'work' ? work : left.has(n)))) continue;
    // "Head" words (pipe, sensor, cable…) next to other known words: keep the words, do not guess
    if (rule.head && left.size + unknown > rule.need.length + rule.takes.filter(w => left.has(w)).length) return found;
    rule.need.flat().concat(rule.takes).forEach(w => left.delete(w));
    if (!found.includes(rule.id)) found.push(rule.id);
  }
  return found;
}

const SINGLE_PRODUCTS = new Set(['filter_oil', 'filter_air', 'filter_cabin', 'filter_fuel', 'antifreeze', 'engine_oil']);

export function readLine(item) {
  const text = item.description || '';
  // Leave out the car when it is written in the line ("FILTER AJRI BMW BOSCH")
  const words = parseLineWords(text);
  const r = readWords(words);
  let labor = item.category === 'labor';
  // Lines saved under the wrong type: "Puna dores…" as a part, or a bottle of oil as labour
  if (!labor && r.work) labor = true;
  else if (labor && !r.work && !r.repair) {
    const as = findConcepts(r.ids, false, false, r.unknown.length);
    if (item.unit === 'L' || r.makers.length > 0 || (as.length === 1 && SINGLE_PRODUCTS.has(as[0]))) labor = false;
  }
  const concepts = findConcepts(r.ids, labor, r.work, r.unknown.length);
  const generic = labor && concepts.length === 0 && r.ids.size === 0 && r.unknown.length === 0;
  const allWords = new Set([...r.ids, ...r.unknown]);
  return { ...r, labor, concepts, generic, words: allWords };
}

function parseLineWords(text) {
  const words = tokenize(text);
  const kept = new Set(parseVehicle(text).rest);
  return words.filter(w => kept.has(w) || VISCOSITY.test(w) || wordId(w, { fuzzy: false }) || makerId(w, { fuzzy: false }));
}

/* ---------------- the index: built from the invoices, again after each load ---------------- */

const tidy = s => {
  const v = String(s || '').trim().replace(/\s+/g, ' ');
  return v ? v[0].toUpperCase() + (v === v.toUpperCase() ? v.slice(1).toLowerCase() : v.slice(1)) : v;
};
const dateOf = s => String(s.service_date || s.created_at || '').slice(0, 10);

export function buildIndex(services) {
  const lines = [];
  const invoices = services.map(s => {
    const invoice = { ...s, date: dateOf(s), car: parseCar(s.cars), lines: [] };
    for (const item of s.service_items || []) {
      const read = readLine(item);
      const total = (Number(item.price) || 0) * (Number(item.quantity ?? 1) || 1);
      // "Filtera 4 × 10" and "Filterat 1 × 40" are the same set: compare what the set cost
      const asSet = !read.labor && read.concepts[0] === 'filter_set';
      const price = asSet ? total : Number(item.price) || 0;
      const quantity = asSet ? 1 : Number(item.quantity ?? 1) || 1;
      const line = {
        ...read, invoice, price, quantity, unit: item.unit || 'pcs', total,
        description: tidy(item.description), maker: read.labor ? null : read.makers.join(' + ') || null,
      };
      const what = read.concepts.length ? [...read.concepts].sort().join('+') : `w:${[...read.words].sort().join(' ')}`;
      const attrs = [read.position, read.curved && 'curved', read.concepts.includes('engine_oil') && read.viscosity, read.labor && read.repair && 'repair'];
      line.what = what;
      line.key = [read.labor ? 'L' : 'P', what, ...attrs.map(a => a || ''), line.maker || ''].join('|');
      invoice.lines.push(line);
      lines.push(line);
    }
    return invoice;
  });
  return { invoices, lines };
}

/* ---------------- the question ---------------- */

export function readQuery(text) {
  const vehicle = parseVehicle(text);
  // Still typing unless the text ends with a space
  const r = readWords(vehicle.rest, { query: true, typing: !/\s$/.test(text) });
  const wantsLabor = r.work || r.repair || r.ids.has('service');
  const concepts = findConcepts(r.ids, false, false, r.unknown.length);
  const laborConcepts = findConcepts(r.ids, true, r.work, r.unknown.length);
  const words = new Set([...r.ids, ...r.unknown]);
  return { ...r, vehicle, wantsLabor, concepts, laborConcepts, words, hasSubject: words.size > 0 || wantsLabor || r.makers.length > 0 || !!r.viscosity };
}

const covers = id => conceptById.get(id)?.covers || [];
const related = id => conceptById.get(id)?.related || [];

// 3 = exactly this, 2 = includes it, 1 = close (a set that contains it), 0 = no
function fits(q, line) {
  if (q.words.size === 0) return 3;
  const wholeService = q.words.has('filters') || q.words.has('service');
  const wanted = line.labor || (wholeService && !q.concepts.length) ? [...new Set([...q.laborConcepts, ...q.concepts])] : q.concepts;
  if (wanted.length > 0) {
    if (line.concepts.some(id => wanted.includes(id))) {
      return line.concepts.length === 1 && [q.concepts.length, q.laborConcepts.length].includes(1) ? 3 : 2;
    }
    if (line.concepts.some(id => covers(id).some(x => wanted.includes(x)))) return 2;
    // "nderrimi i vajit dhe filterave" is made of these parts, "frena" of pads, discs and fluid
    const asked = line.labor ? wanted : [...q.concepts, ...(wholeService ? q.laborConcepts : [])];
    if (asked.some(id => [...covers(id), ...related(id)].some(x => line.concepts.includes(x)))) return 2;
    if (line.concepts.some(id => related(id).some(x => wanted.includes(x)))) return 1;
    return 0;
  }
  // No known part in the question: compare word by word
  const words = [...q.words];
  const hits = words.filter(w => line.words.has(w) || (w.length >= 4 && [...line.words].some(x => x.startsWith(w)))).length;
  return hits === words.length ? 3 : 0;
}

function summarize(lines) {
  const sorted = [...lines].sort((a, b) => b.invoice.date.localeCompare(a.invoice.date) || String(b.invoice.created_at).localeCompare(String(a.invoice.created_at)));
  const prices = sorted.map(l => l.price);
  const first = sorted[0];
  return {
    key: first.key, labor: first.labor, generic: first.generic, concepts: first.concepts, maker: first.maker, position: first.position,
    curved: first.curved, viscosity: first.concepts.includes('engine_oil') ? first.viscosity : null, repair: first.repair,
    description: first.description, unit: sorted.some(l => l.unit === 'L') ? 'L' : first.unit, quantity: first.quantity,
    last: prices[0], average: prices.reduce((a, p) => a + p, 0) / prices.length,
    min: Math.min(...prices), max: Math.max(...prices), count: sorted.length,
    lastDate: first.invoice.date, lastInvoice: first.invoice, history: sorted,
  };
}

function matchLines(index, q, compared) {
  const matched = [];
  const onlyLabor = q.wantsLabor && q.words.size === 0;
  for (const line of index.lines) {
    if (line.price <= 0) continue;
    // "puna dores caddy": only then is labour without a description an answer
    if (onlyLabor ? !line.labor : line.generic) continue;
    const fit = fits(q, line);
    if (!fit) continue;
    if (q.makers.length) {
      if (line.labor ? q.words.size === 0 : !q.makers.some(m => line.makers.includes(m))) continue;
    }
    // "5W30" never shows 5W40; "para" never shows a line written "mbrapa", but one without a side stays
    if (q.viscosity && !line.labor && line.viscosity !== q.viscosity) continue;
    if (q.position && q.position !== 'both' && line.position && line.position !== 'both' && line.position !== q.position) continue;
    matched.push({ line, fit, cmp: compared.get(line.invoice) });
  }
  return matched;
}

const MAX_JOBS = 30;

// -> { query, sections: [{ level, parts, labor }], jobs, onlySets, missing }
// missing: 'maker' / 'position' when nothing was sold with it and other prices are shown instead
export function search(index, text) {
  const q = readQuery(text);
  if (!hasVehicle(q.vehicle) && !q.hasSubject) return { query: q, sections: [], jobs: [], total: 0, missing: [] };

  const compared = new Map(index.invoices.map(inv => [inv, compareVehicle(q.vehicle, inv.car)]));
  const missing = [];
  let asked = q;
  let matched = matchLines(index, asked, compared);
  const noParts = () => !matched.some(m => !m.line.labor);
  if (q.makers.length && q.words.size && noParts()) {
    const wider = matchLines(index, { ...asked, makers: [] }, compared);
    if (wider.some(m => !m.line.labor)) { asked = { ...asked, makers: [] }; matched = wider; missing.push('maker'); }
  }
  if (q.position && noParts() && !q.wantsLabor) {
    const wider = matchLines(index, { ...asked, position: null }, compared);
    if (wider.some(m => !m.line.labor)) { matched = wider; missing.push('position'); }
  }

  // A set or a combined line is only offered when the part itself was never sold alone
  const direct = labor => matched.some(m => m.line.labor === labor && m.fit >= 2);
  const directPart = direct(false);
  const directLabor = direct(true);
  const usable = matched.filter(m => m.fit >= 2 || !(m.line.labor ? directLabor : directPart));

  const levels = new Map();
  for (const m of usable) {
    const level = levels.get(m.cmp.level) || new Map();
    levels.set(m.cmp.level, level);
    const group = level.get(m.line.key) || { lines: [], fit: 0, score: Infinity };
    level.set(m.line.key, group);
    group.lines.push(m.line);
    group.fit = Math.max(group.fit, m.fit);
    group.score = Math.min(group.score, m.cmp.score);
  }
  const wish = g => (q.position && g.position === q.position ? 1 : 0) + (q.curved && g.curved ? 1 : 0) + (q.viscosity && g.viscosity === q.viscosity ? 1 : 0);
  const sections = [...levels].sort((a, b) => a[0] - b[0]).map(([level, groups]) => {
    const list = [...groups.values()]
      .map(g => ({ ...summarize(g.lines), fit: g.fit, score: g.score, notes: vehicleNotes(g.lines, compared) }))
      .sort((a, b) => b.fit - a.fit || wish(b) - wish(a) || a.score - b.score || b.count - a.count || b.lastDate.localeCompare(a.lastDate));
    return { level, parts: list.filter(g => !g.labor), labor: list.filter(g => g.labor) };
  });

  return { query: q, sections, jobs: findJobs(index, q, usable, compared), total: usable.length, onlySets: !directPart && usable.some(m => !m.line.labor && m.fit === 1), missing };
}

// Why a group is only "similar": every difference that applies to its invoices
function vehicleNotes(lines, compared) {
  const seen = new Map();
  for (const l of lines) for (const n of compared.get(l.invoice).notes) seen.set(`${n.kind}|${n.value || ''}`, n);
  return [...seen.values()];
}

// Whole repairs: what the parts and the labour came to on the same invoice
function findJobs(index, q, usable, compared) {
  const byInvoice = new Map();
  for (const m of usable) {
    if (!byInvoice.has(m.line.invoice)) byInvoice.set(m.line.invoice, []);
    byInvoice.get(m.line.invoice).push(m.line);
  }
  const jobs = [];
  const partAsked = q.makers.length > 0 && usable.some(m => !m.line.labor);
  for (const [invoice, hits] of byInvoice) {
    if (partAsked && !hits.some(l => !l.labor)) continue; // "… Bosch": only invoices with that maker
    const whole = q.words.size === 0; // only a car was searched: the invoice is the repair
    let labor = whole ? invoice.lines.filter(l => l.labor) : hits.filter(l => l.labor);
    // One labour price for "vaji dhe filterat" belongs with the oil and the filters
    const paidFor = new Set(labor.flatMap(l => l.concepts.flatMap(id => [id, ...covers(id), ...related(id)])));
    const parts = invoice.lines.filter(l => !l.labor && (whole || hits.includes(l) || l.concepts.some(id => paidFor.has(id))));
    // "Puna dores 20 €" does not say what for: use it, but say so
    let generalLabor = false;
    if (labor.length === 0) {
      labor = invoice.lines.filter(l => l.labor && l.generic);
      generalLabor = labor.length > 0;
    }
    if (labor.length === 0 && !whole) continue; // no labour recorded: nothing to add up
    const sum = list => list.reduce((a, l) => a + l.total, 0);
    const cmp = compared.get(invoice);
    jobs.push({
      invoice, parts, labor, generalLabor, level: cmp.level, score: cmp.score, notes: cmp.notes,
      partsTotal: sum(parts), laborTotal: sum(labor), total: sum(parts) + sum(labor),
      otherLines: invoice.lines.length - parts.length - labor.length,
    });
  }
  return jobs
    .sort((a, b) => a.level - b.level || a.generalLabor - b.generalLabor || (b.parts.length > 0) - (a.parts.length > 0)
      || a.score - b.score || b.invoice.date.localeCompare(a.invoice.date))
    .slice(0, MAX_JOBS);
}

/* ---------------- suggestions while typing ---------------- */

const MAX_SUGGESTIONS = 6;

// Only suggests cars, parts and makers that are on the invoices. `labelOf(conceptId)` gives the name shown.
export function suggest(index, text, labelOf) {
  const typed = text.trimStart();
  if (typed.length < 2) return [];
  const q = readQuery(typed);
  const endsWord = /\s$/.test(typed);
  const typedWords = typed.trim().split(/\s+/);
  const last = tokenize(typedWords[typedWords.length - 1]).join(' ');
  const count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const out = [];
  const add = value => { if (fold(value) !== fold(typed.trim()) && !out.includes(value)) out.push(value); };

  // Which parts were sold for this car (or for any car, when none is written yet)
  const near = hasVehicle(q.vehicle)
    ? index.lines.filter(l => compareVehicle(q.vehicle, l.invoice.car).level <= 1) : index.lines;
  const pool = near.length ? near : index.lines;

  // The last word starts the name of a car
  if (!endsWord && !q.concepts.length) {
    const cars = new Map();
    for (const { car } of index.invoices) {
      const name = vehicleLabel(car);
      if (car.model || car.other) count(cars, name);
      if (car.year && car.model) count(cars, `${name} ${car.year}`);
    }
    const wanted = tokenize(typed);
    [...cars].filter(([name]) => {
      const words = tokenize(name);
      return wanted.every(w => words.some(x => x.startsWith(w)));
    }).sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([name]) => add(name));
  }

  const concepts = new Map();
  for (const l of pool) for (const id of l.concepts) if (l.concepts.length === 1) count(concepts, id);
  const ranked = [...concepts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (!q.words.size && hasVehicle(q.vehicle)) {
    // A car and nothing else: its usual parts
    ranked.slice(0, MAX_SUGGESTIONS).forEach(id => add(`${typed.trim()} ${labelOf(id)}`));
  } else if (q.words.size && last) {
    // Replace the part words typed so far with the full name
    const start = [...typedWords.filter(w => !q.vehicle.rest.some(r => tokenize(w).includes(r))), q.wantsLabor ? typedWords.find(w => ['work', 'repair'].includes(wordId(tokenize(w)[0] || ''))) : ''].filter(Boolean).join(' ');
    const wanted = q.vehicle.rest.filter(w => !IGNORED.has(wordId(w)));
    ranked.filter(id => {
      const words = tokenize(labelOf(id));
      const ids = words.map(w => wordId(w)).filter(Boolean);
      return wanted.length > 0 && wanted.every(w => words.some(x => x.startsWith(w)) || ids.includes(wordId(w, { prefix: true })));
    }).slice(0, 4).forEach(id => add([start, labelOf(id)].filter(Boolean).join(' ')));

    // The part is known: add the makers it was sold from
    if (q.concepts.length === 1 && !q.makers.length && !q.unknown.length) {
      const makers = new Map();
      for (const l of pool) if (!l.labor && l.concepts.includes(q.concepts[0])) l.makers.forEach(m => count(makers, m));
      [...makers].sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([m]) => add(`${typed.trim()} ${m}`));
    }
  }
  // The start of a maker's name: "bos" -> "Bosch"
  if (!endsWord && last.length >= 2) {
    const makers = new Map();
    for (const l of pool) if (!l.labor && (!q.concepts.length || l.concepts.some(id => q.concepts.includes(id)))) l.makers.forEach(m => count(makers, m));
    [...makers].filter(([m]) => tokenize(m)[0]?.startsWith(last)).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .forEach(([m]) => add([...typedWords.slice(0, -1), m].join(' ')));
  }
  return out.slice(0, MAX_SUGGESTIONS);
}
