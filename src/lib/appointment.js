// An appointment is linked to a vehicle / client, or only carries what was said on the phone (guest_*).
import { MAKES, canonicalMake, tidyModel, vehicleName } from './vehicle.js';
import { parseVehicle } from './prices/vehicles.js';

export const aptName = a => a.cars?.clients?.full_name || a.clients?.full_name || a.guest_name || '';
export const aptPhone = a => a.cars?.clients?.phone || a.clients?.phone || a.guest_phone || '';
export const aptPlate = a => a.cars?.plate || a.guest_plate || '';
export const aptVehicle = a => (a.cars ? vehicleName(a.cars.make, a.cars.model) : a.guest_vehicle || '');
// "Arben – BMW 520D"
export const aptTitle = a => [aptName(a), aptVehicle(a)].filter(Boolean).join(' – ');

// The column has no time zone: "2026-12-23T09:00:00" is 09:00 at the garage. Never go through UTC.
export const datePart = v => String(v || '').slice(0, 10);
export const timePart = v => String(v || '').slice(11, 16);

// "BMW 520D 2016" -> make, model and year for the vehicle form
export function splitVehicle(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { make: '', model: '', year: '' };
  const parsed = parseVehicle(text);
  const year = parsed.year ? String(parsed.year) : '';
  let rest = words;
  let make = '';
  for (const n of [2, 1]) {
    const m = canonicalMake(words.slice(0, n).join(' '));
    if (words.length >= n && MAKES.includes(m)) { make = m; rest = words.slice(n); break; }
  }
  if (!make && parsed.make) {
    make = parsed.make;
    // A misspelled make is dropped; "Golf 7" is a model and stays
    const first = parseVehicle(words[0]);
    if (first.make && !first.model) rest = words.slice(1);
  }
  if (year) {
    const at = rest.lastIndexOf(year);
    if (at >= 0) rest = rest.filter((_, i) => i !== at);
  }
  return make ? { make, model: tidyModel(rest.join(' ')), year } : { make: '', model: tidyModel(rest.join(' ')), year };
}
