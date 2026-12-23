import { useMemo, useState } from 'react';
import { SearchInput } from './ui';
import { matches } from '../lib/format';
import { vehicleName } from '../lib/vehicle';
import { L } from '../lib/i18n';

const MAX_RESULTS = 30;

// Registered clients, with or without vehicles. Search by name, phone, plate or vehicle.
export default function ClientPicker({ clients, cars, onPick }) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const byClient = {};
    for (const c of cars) (byClient[c.client_id] ??= []).push(c);
    return clients
      .map(client => ({ client, cars: byClient[client.id] || [] }))
      .filter(r => matches(q, r.client.full_name, r.client.phone, ...r.cars.flatMap(c => [c.plate, vehicleName(c.make, c.model)])))
      .sort((a, b) => String(a.client.full_name).localeCompare(String(b.client.full_name)));
  }, [clients, cars, q]);

  return (
    <div>
      <SearchInput value={q} onChange={setQ} placeholder={L('Emri, telefoni ose targa…', 'Name, phone or plate…', 'Nom, téléphone ou immatriculation…')} />
      <ul className="mt-2 max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200 bg-white">
        {rows.slice(0, MAX_RESULTS).map(({ client, cars: own }) => (
          <li key={client.id}>
            <button type="button" onClick={() => onPick(client)} className="min-h-[48px] w-full px-3 py-2 text-left hover:bg-blue-50">
              <span className="block truncate text-sm font-medium text-gray-900">{client.full_name}</span>
              <span className="block truncate text-xs text-gray-500">
                {[client.phone, ...own.map(c => [vehicleName(c.make, c.model), c.plate].filter(Boolean).join(' '))].filter(Boolean).join(' · ') || L('pa veturë', 'no vehicle', 'sans véhicule')}
              </span>
            </button>
          </li>
        ))}
        {rows.length === 0 && <li className="px-3 py-3 text-sm text-gray-500">{L('Asnjë klient nuk u gjet.', 'No client found.', 'Aucun client trouvé.')}</li>}
        {rows.length > MAX_RESULTS && <li className="px-3 py-2 text-xs text-gray-500">{L('Shkruani për të ngushtuar kërkimin.', 'Type to narrow the search.', 'Tapez pour affiner la recherche.')}</li>}
      </ul>
    </div>
  );
}
