import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Plus, Users, Phone, Mail, ChevronRight, Wand2, Car } from 'lucide-react';
import { useSync } from '../contexts/SyncContext';
import { useLanguage } from '../LanguageContext';
import { translations } from '../translations';
import { PageHeader, SearchInput, EmptyState, TableSkeleton, useToast } from '../components/ui';
import { matches } from '../lib/format';
import { vehicleName, canonicalMake, tidyModel } from '../lib/vehicle';
import { L } from '../lib/i18n';
import { useWorkshopTax } from '../lib/tax';
import { CAR_FIELDS, readCache, writeCache } from '../lib/workshop';
import ClientForm from '../components/ClientForm';

// Clients and their vehicles in one place: pick a client to see and manage their vehicles.
export default function Clients() {
  const navigate = useNavigate();
  const { isOnline } = useSync();
  const { language } = useLanguage();
  const t = translations[language] || translations.en;
  const toast = useToast();
  const tax = useWorkshopTax();

  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [tidying, setTidying] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => { fetchData(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function fetchData() {
    setLoading(true);
    if (!isOnline) { setClients(readCache('sonic_clients_cache', [])); setLoading(false); return; }
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { data: profile } = await supabase.from('profiles').select('workshop_id').eq('id', user.id).single();
      if (profile) {
        const { data, error } = await supabase.from('clients').select(`*, cars(${CAR_FIELDS})`)
          .eq('workshop_id', profile.workshop_id).order('full_name');
        if (error) throw error;
        setClients(data || []);
        writeCache('sonic_clients_cache', data || []);
      }
    } catch (error) {
      console.error('Fetch error (fallback to cache):', error);
      setClients(readCache('sonic_clients_cache', []));
    }
    setLoading(false);
  }

  function handleSaved(client, offline) {
    setShowForm(false);
    if (offline) {
      const next = [client, ...clients.filter(c => c.id !== client.id)];
      setClients(next);
      writeCache('sonic_clients_cache', next);
    }
    navigate(`/clients/${client.id}?addCar=1`); // straight on to the client's vehicles
  }

  const allCars = useMemo(() => clients.flatMap(c => c.cars || []), [clients]);
  const untidy = allCars.filter(c => (
    (c.make || '') !== canonicalMake(c.make || '') || (c.model || '') !== tidyModel(c.model || '') ||
    (c.plate || '') !== (c.plate || '').toUpperCase().replace(/\s+/g, '')
  ));

  async function handleTidyNames() {
    const msg = L(
      `Rregullo drejtshkrimin e ${untidy.length} veturave (p.sh. “Wolswagen” → “Volkswagen”, targa me shkronja të mëdha)?`,
      `Fix the spelling of ${untidy.length} vehicle(s) (e.g. “Wolswagen” → “Volkswagen”, upper-case plates)?`,
      `Corriger l’orthographe de ${untidy.length} véhicule(s) (ex. « Wolswagen » → « Volkswagen », immatriculations en majuscules) ?`);
    if (!window.confirm(msg)) return;
    setTidying(true);
    try {
      for (const c of untidy) {
        const { error } = await supabase.from('cars').update({
          make: canonicalMake(c.make || ''), model: tidyModel(c.model || ''),
          plate: (c.plate || '').toUpperCase().replace(/\s+/g, ''),
        }).eq('id', c.id);
        if (error) throw error;
      }
      toast.success(L('Emrat u rregulluan.', 'Vehicle names tidied.', 'Noms des véhicules corrigés.'));
      fetchData();
    } catch (error) {
      toast.error(L('Gabim: ', 'Error: ', 'Erreur : ') + error.message);
    } finally {
      setTidying(false);
    }
  }

  const filtered = useMemo(() => clients.filter(c => matches(
    search, c.full_name, c.phone, c.email, c.address, c.fiscal_number, c.unique_number, c.siren, c.vat_number,
    ...(c.cars || []).flatMap(car => [car.plate, car.vin, car.make, car.model, `${car.make} ${car.model}`]),
  )), [clients, search]);

  return (
    <div className="page">
      <PageHeader title={t.page_title_clients} subtitle={t.page_desc_clients}>
        {isOnline && untidy.length > 0 && !showForm && (
          <button onClick={handleTidyNames} disabled={tidying} className="btn btn-secondary"
            title={L('Njëso drejtshkrimin e markave dhe targave', 'Make brand names and plates consistent', 'Uniformiser les marques et les immatriculations')}>
            <Wand2 size={16} /> {L(`Rregullo emrat (${untidy.length})`, `Tidy names (${untidy.length})`, `Corriger les noms (${untidy.length})`)}
          </button>
        )}
        {!showForm && (
          <button onClick={() => setShowForm(true)} className="btn btn-primary"><Plus size={16} /> {t.add_client}</button>
        )}
      </PageHeader>

      {showForm && (
        <ClientForm taxCountry={tax.tax_country} onSaved={handleSaved} onCancel={() => setShowForm(false)} />
      )}

      <SearchInput
        className="mb-3 md:max-w-md"
        value={search}
        onChange={setSearch}
        placeholder={L('Kërko: emri, telefoni, targa, VIN, marka…', 'Search: name, phone, plate, VIN, make…', 'Rechercher : nom, téléphone, immatriculation, VIN, marque…')}
      />

      <div className="card overflow-hidden">
        {loading ? <TableSkeleton rows={6} cols={4} /> : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title={L('Asnjë klient nuk u gjet', 'No clients found', 'Aucun client trouvé')}
            description={search
              ? L(`Asgjë nuk përputhet me “${search}”.`, `Nothing matches “${search}”.`, `Aucun résultat pour « ${search} ».`)
              : L('Shtoni klientin e parë, pastaj veturat e tij.', 'Add your first client, then their vehicles.', 'Ajoutez votre premier client, puis ses véhicules.')}
          />
        ) : (
          <div className="table-scroll">
            <table className="table min-w-[680px]">
              <thead>
                <tr>
                  <th>{L('Klienti', 'Client', 'Client')}</th>
                  <th>{L('Kontakti', 'Contact', 'Contact')}</th>
                  <th>{L('Veturat', 'Vehicles', 'Véhicules')}</th>
                  <th className="w-10"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} className="cursor-pointer" onClick={() => navigate(`/clients/${c.id}`)}>
                    <td>
                      <p className="font-medium text-gray-900">{c.full_name}</p>
                      {(c.is_business || c.address) && (
                        <p className="text-xs text-gray-500">
                          {[c.is_business && L('Biznes', 'Business', 'Professionnel'), c.address].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      <div className="space-y-0.5 text-[13px]">
                        {c.phone ? <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 text-gray-700 hover:text-blue-700"><Phone size={12} className="text-gray-400" />{c.phone}</a> : null}
                        {c.email ? <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 text-gray-500 hover:text-blue-700"><Mail size={12} className="text-gray-400" />{c.email}</a> : null}
                        {!c.phone && !c.email && <span className="text-gray-300">—</span>}
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {(c.cars || []).length === 0
                          ? <span className="inline-flex items-center gap-1 text-xs text-amber-700"><Car size={12} /> {L('Pa veturë', 'No vehicle', 'Aucun véhicule')}</span>
                          : c.cars.map(car => (
                            <span key={car.id} className="inline-flex items-center gap-1.5">
                              <span className="plate">{car.plate}</span>
                              <span className="text-xs text-gray-500 whitespace-nowrap">{vehicleName(car.make, car.model)}</span>
                            </span>
                          ))}
                      </div>
                    </td>
                    <td className="text-right text-gray-300"><ChevronRight size={16} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!loading && clients.length > 0 && (
        <p className="mt-2 text-xs text-gray-500">
          {L(`${filtered.length} nga ${clients.length} klientë · ${allCars.length} vetura`,
            `Showing ${filtered.length} of ${clients.length} clients · ${allCars.length} vehicles`,
            `${filtered.length} sur ${clients.length} clients · ${allCars.length} véhicules`)}
        </p>
      )}
    </div>
  );
}
