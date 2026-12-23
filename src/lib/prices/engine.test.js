// npm test – made-up invoices, written the way real ones are
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, search, suggest, readLine } from './engine.js';
import { parseVehicle, parseCar } from './vehicles.js';
import { conceptById } from './lexicon.js';

let n = 0;
const invoice = (make, model, year, date, lines, engine_type = 'Diesel') => ({
  id: `inv-${++n}`, service_date: date, created_at: `${date}T10:00:00Z`, cars: { make, model, year, engine_type },
  service_items: lines.map(([category, description, price, quantity = 1, unit = 'pcs']) => ({ category, description, price, quantity, unit })),
});
const index = buildIndex([
  invoice('Volkswagen', 'Golf 7', 2015, '2026-01-10', [['part', 'Filter vaji bosch', 13], ['part', 'FILTERI I VAJIT MANN', 17], ['labor', 'Nderrimi i vajit dhe filterave', 20]]),
  invoice('Wolsvagen', 'golf 7', 2014, '2026-05-02', [['part', 'FILTER VAJIT BOSH', 15], ['part', 'Vaj kastroll 5w-30', 12, 5, 'L'], ['labor', 'Puna dores', 25]]),
  invoice('Volkswagen', 'Golf 4', 2001, '2026-06-02', [['part', 'Filter vaji bosch', 5]]),
  invoice('BMW', '520', 2012, '2026-03-01', [['part', 'Komplet zingjiri Febi', 350], ['labor', 'Nderrimi i zingjirit', 200], ['part', 'Antifriz', 3, 4, 'L']]),
  invoice('BMW', '520D', 2016, '2026-04-01', [['part', 'Gumicat e velusheks lakune', 35, 2], ['part', 'Gurtnet e para brembo', 54], ['part', 'GURNET MBRAPA', 30]]),
  invoice('Marcedes', 'C250', 2012, '2026-04-05', [['part', 'Amortizeret mbrapa', 60, 2], ['part', 'Filtera', 10, 4], ['labor', 'Nderrimi i velushkes', 0]]),
]);
const parts = (text, level) => search(index, text).sections.filter(s => level === undefined || s.level === level).flatMap(s => s.parts);

test('reads the vehicle from free text', () => {
  const golf = parseVehicle('golf7 2.0TDI filter vaji Bosch');
  assert.deepEqual([golf.make, golf.model, golf.gen, golf.cc, golf.fuel, golf.rest.join(' ')], ['Volkswagen', 'golf', '7', '2.0', 'Diesel', 'filter vaji bosch']);
  const bmw = parseVehicle('nderrimi zingjirit F10 bmw 520d');
  assert.deepEqual([bmw.model, bmw.variant, bmw.years], ['5', '520', [2010, 2017]]);
  assert.equal(parseVehicle('Mercedes W204').model, 'C');
  assert.equal(parseVehicle('golf VII').gen, '7');
  const p = parseVehicle('peugeot 2008 2020');
  assert.deepEqual([p.model, p.year], ['2008', 2020]);
  assert.equal(parseCar({ make: 'Golf', model: '4', year: 2001 }).gen, '4');
  assert.equal(parseCar({ make: 'Mercedes-Benz', model: 'C250', year: 20010 }).year, null);
});

test('groups spellings, keeps makers apart, puts the last price first', () => {
  const [bosch, mann] = parts('Golf 7 filter vaji', 0);
  assert.deepEqual([bosch.maker, bosch.last, bosch.average, bosch.min, bosch.max, bosch.count], ['Bosch', 15, 14, 13, 15, 2]);
  assert.deepEqual([mann.maker, mann.last], ['Mann', 17]);
});

test('typos, missing accents, word order and short forms give the same answer', () => {
  const want = parts('Golf 7 filter vaji bosch', 0).map(g => g.key);
  for (const text of ['bosch filtër vaji golf 7', 'GOLF7 flter vajit bosh', 'filt vaj golf 7 bosch']) {
    assert.deepEqual(parts(text, 0).map(g => g.key), want, text);
  }
});

test('another generation, year or unrecorded engine is never called exact', () => {
  assert.ok(parts('Golf 7 filter vaji', 0).every(g => g.lastInvoice.cars.model.endsWith('7')));
  const r = search(index, 'BMW 520D 2012 gumic e velushkes lakune');
  assert.equal(r.sections[0].level, 1);
  assert.deepEqual(r.sections[0].parts[0].notes, [{ kind: 'year', value: 2016 }]);
  assert.ok(parts('Golf 7 2.0 TDI filter vaji', 0).length === 0);
});

test('front and rear are not mixed', () => {
  assert.deepEqual(parts('bmw 520 gurtne para').map(g => g.position), ['front']);
  assert.deepEqual(parts('bmw gurtnet mbrapa').map(g => g.last), [30]);
});

test('labour and parts of a repair are shown apart', () => {
  const [job] = search(index, 'BMW 520D 2012 ndërrimi i zinxhirit').jobs;
  assert.deepEqual([job.partsTotal, job.laborTotal, job.total, job.generalLabor, job.otherLines], [350, 200, 550, false, 1]);
  const general = search(index, 'golf 7 2014 filter vaji').jobs.find(j => j.invoice.cars.year === 2014);
  assert.equal(general.generalLabor, true);
});

test('never invents a maker or a price', () => {
  assert.equal(parts('c250 amortizator')[0].maker, null);
  const r = search(index, 'golf 7 filter vaji mahle');
  assert.deepEqual(r.missing, ['maker']);
  assert.ok(!r.sections.some(s => s.parts.some(g => g.maker === 'Mahle')));
  assert.equal(search(index, 'golf 7 injektor').total, 0);
  assert.equal(search(index, 'velushka').total, 0); // the only line costs 0
});

test('a set counts as one price, and only stands in for a part never sold alone', () => {
  assert.equal(parts('c250 filtera')[0].last, 40);
  assert.equal(search(index, 'filter klime').onlySets, true);
});

test('words that only name another part do not count as oil', () => {
  const what = d => readLine({ description: d, category: 'part' }).concepts;
  assert.deepEqual(what('Vaj transmisioni'), ['transmission_oil']);
  assert.deepEqual(what('Ftohesi i vajit'), ['oil_cooler']);
  assert.deepEqual(what('Gumicat e bazes se filterit te vajit'), ['filter_base_seal']);
  assert.deepEqual(what('Long life 0W20'), ['engine_oil']);
});

test('suggests only what is on the invoices', () => {
  const name = id => conceptById.get(id).label[0];
  assert.ok(suggest(index, 'gol', name).includes('Volkswagen Golf 7'));
  assert.ok(suggest(index, 'golf 7 fil', name).includes('golf 7 Filtër vaji'));
  assert.deepEqual(suggest(index, 'golf 7 filter vaji bos', name), ['golf 7 filter vaji Bosch']);
});
