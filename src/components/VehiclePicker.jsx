import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X, Car, UserPlus } from 'lucide-react';
import { normalize } from '../lib/format';
import { vehicleName } from '../lib/vehicle';
import { L } from '../lib/i18n';

const MAX_RESULTS = 50;

// Every word typed must appear in the plate, owner, phone, VIN, make or model ("golf arben" works)
function score(car, words) {
  const plate = normalize(car.plate);
  const fields = [
    plate, normalize(car.clients?.full_name), normalize(car.clients?.phone), normalize(car.vin),
    normalize(car.make), normalize(car.model), normalize(`${car.make} ${car.model}`),
  ];
  let total = 0;
  for (const w of words) {
    if (!fields.some(f => f.includes(w))) return -1;
    total += plate.startsWith(w) ? 0 : plate.includes(w) ? 1 : 2; // plate matches first
  }
  return total;
}

// Search-as-you-type vehicle field for the job form
export default function VehiclePicker({ cars, value, onChange, autoFocus }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const selected = cars.find(c => c.id === value);

  const results = useMemo(() => {
    const words = q.split(/\s+/).map(normalize).filter(Boolean);
    if (words.length === 0) return cars.slice(0, MAX_RESULTS);
    return cars
      .map(c => [c, score(c, words)])
      .filter(([, s]) => s >= 0)
      .sort((a, b) => a[1] - b[1] || String(a[0].plate).localeCompare(String(b[0].plate)))
      .slice(0, MAX_RESULTS)
      .map(([c]) => c);
  }, [cars, q]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function pick(car) {
    onChange(car.id);
    setQ('');
    setOpen(false);
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { if (open && results[active]) { e.preventDefault(); pick(results[active]); } }
    else if (e.key === 'Escape') setOpen(false);
  }

  if (selected && !open) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-gray-300 bg-white px-2.5 min-h-[38px] py-1">
        <span className="plate shrink-0">{selected.plate || '—'}</span>
        <span className="min-w-0 flex-1 truncate text-sm">
          <span className="text-gray-900">{vehicleName(selected.make, selected.model)}</span>
          <span className="text-gray-500"> · {selected.clients?.full_name || L('Pa pronar', 'No owner', 'Sans propriétaire')}</span>
        </span>
        <button type="button" className="btn-icon" aria-label={L('Ndrysho veturën', 'Change vehicle', 'Changer de véhicule')}
          onClick={() => { onChange(''); setOpen(true); setTimeout(() => inputRef.current?.focus(), 0); }}>
          <X size={15} />
        </button>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          className="input pl-8"
          value={q}
          onChange={e => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={L('Kërko: targa, klienti, telefoni, VIN, marka, modeli…', 'Search: plate, client, phone, VIN, make, model…', 'Rechercher : immatriculation, client, téléphone, VIN, marque, modèle…')}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
        />
      </div>
      {open && (
        <div ref={listRef} role="listbox" className="absolute z-30 mt-1 w-full max-h-80 overflow-y-auto card shadow-lg">
          {results.length === 0 ? (
            <div className="px-3 py-3 text-sm text-gray-500">
              <p>{L(`Asnjë veturë nuk përputhet me “${q}”.`, `No vehicle matches “${q}”.`, `Aucun véhicule ne correspond à « ${q} ».`)}</p>
              <Link to="/clients" className="mt-2 inline-flex items-center gap-1.5 text-blue-700 hover:underline">
                <UserPlus size={14} /> {L('Shto klient dhe veturë', 'Add a client and vehicle', 'Ajouter un client et un véhicule')}
              </Link>
            </div>
          ) : results.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={i === active}
              data-i={i}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(c)}
              className={`w-full text-left px-3 py-2 flex items-center gap-3 border-b border-gray-100 last:border-0 ${i === active ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
            >
              <span className="plate shrink-0">{c.plate || '—'}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-gray-900 truncate">{vehicleName(c.make, c.model)}{c.year ? ` · ${c.year}` : ''}</span>
                <span className="block text-xs text-gray-500 truncate">
                  {c.clients?.full_name || L('Pa pronar', 'No owner', 'Sans propriétaire')}
                  {c.clients?.phone ? ` · ${c.clients.phone}` : ''}
                  {c.vin ? <> · <span className="font-code">{c.vin}</span></> : ''}
                </span>
              </span>
            </button>
          ))}
          {results.length === MAX_RESULTS && (
            <p className="px-3 py-2 text-xs text-gray-400 flex items-center gap-1.5"><Car size={12} /> {L('Shkruani më shumë për të ngushtuar kërkimin.', 'Type more to narrow the search.', 'Tapez davantage pour affiner la recherche.')}</p>
          )}
        </div>
      )}
    </div>
  );
}
