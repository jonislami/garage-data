import test from 'node:test';
import assert from 'node:assert/strict';
import { splitVehicle, aptTitle, timePart } from './appointment.js';

test('splits what was said on the phone into make, model and year', () => {
  const s = t => Object.values(splitVehicle(t));
  assert.deepEqual(s('BMW'), ['BMW', '', '']);
  assert.deepEqual(s('bmw 520D 2016'), ['BMW', '520D', '2016']);
  assert.deepEqual(s('golf 7'), ['Volkswagen', 'golf 7', '']);
  assert.deepEqual(s('mercedes benz C200'), ['Mercedes-Benz', 'C200', '']);
  assert.deepEqual(s('Alfa Romeo 159'), ['Alfa Romeo', '159', '']);
  assert.deepEqual(s('Wolsvagen Caddy'), ['Volkswagen', 'Caddy', '']);
  assert.deepEqual(s('Peugeot 2008 2020'), ['Peugeot', '2008', '2020']);
  assert.deepEqual(s('kamioni i bardhe'), ['', 'kamioni i bardhe', '']);
});

test('titles with a name, a vehicle or both; linked profiles win', () => {
  assert.equal(aptTitle({ guest_name: 'Arben' }), 'Arben');
  assert.equal(aptTitle({ guest_vehicle: 'BMW' }), 'BMW');
  assert.equal(aptTitle({ guest_name: 'Arben', guest_vehicle: 'BMW 520D' }), 'Arben – BMW 520D');
  assert.equal(aptTitle({ guest_name: 'Arben', cars: { make: 'BMW', model: '520D', clients: { full_name: 'Arben Krasniqi' } } }), 'Arben Krasniqi – BMW 520D');
});

test('the hour is kept as booked', () => assert.equal(timePart('2026-12-23T09:30:00'), '09:30'));
