import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, Pencil, Trash2, Plus, Phone, Mail, MapPin, Car, Wrench, QrCode, FileText, Building2, CalendarPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSync } from '../contexts/SyncContext';
import { EmptyState, StatusBadge, useToast } from '../components/ui';
import { formatDate, formatMoney, invoiceNumber } from '../lib/format';
import { vehicleName } from '../lib/vehicle';
import { L } from '../lib/i18n';
import { useWorkshopTax } from '../lib/tax';
import { CAR_FIELDS, readCache, writeCache } from '../lib/workshop';
import ClientForm from '../components/ClientForm';
import VehicleForm, { engineLabel } from '../components/VehicleForm';

// One client: contact details, their vehicles (add / edit / delete) and their jobs.
export default function ClientProfile() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isOnline, addToQueue } = useSync();
  const toast = useToast();
  const tax = useWorkshopTax();

  const [client, setClient] = useState(null);
  const [allClients, setAllClients] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [currency, setCurrency] = useState('€');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [carForm, setCarForm] = useState(searchParams.get('addCar') ? 'new' : null); // null | 'new' | car

  useEffect(() => { fetchData(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);

  function fromCache() {
    const list = readCache('sonic_clients_cache', []);
    setAllClients(list);
    setClient(list.find(c => c.id === id) || null);
    setJobs(readCache('sonic_services_cache', []).filter(s => list.find(c => c.id === id)?.cars?.some(car => car.id === s.car_id)));
  }

  async function fetchData() {
    setLoading(true);
    if (!isOnline) { fromCache(); setLoading(false); return; }
    try {
      const { data, error } = await supabase.from('clients').select(`*, cars(${CAR_FIELDS})`).eq('id', id).maybeSingle();
      if (error) throw error;
      setClient(data);
      if (data) {
        const carIds = (data.cars || []).map(c => c.id);
        const [jobRes, listRes, shopRes] = await Promise.all([
          carIds.length
            ? supabase.from('services').select('id, car_id, service_date, created_at, description, status, cost, regular_number')
              .in('car_id', carIds).order('service_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
            : Promise.resolve({ data: [] }),
          supabase.from('clients').select('id, full_name, phone').eq('workshop_id', data.workshop_id).order('full_name'),
          supabase.from('workshops').select('currency').eq('id', data.workshop_id).single(),
        ]);
        setJobs(jobRes.data || []);
        setAllClients(listRes.data || []);
        setCurrency(shopRes.data?.currency || '€');
      }
    } catch (error) {
      console.error('Fetch error (fallback to cache):', error);
      fromCache();
    }
    setLoading(false);
  }

  // Keep the offline list in step with what is on screen
  function storeClient(next) {
    setClient(next);
    const list = readCache('sonic_clients_cache', []);
    writeCache('sonic_clients_cache', list.some(c => c.id === next.id) ? list.map(c => (c.id === next.id ? next : c)) : [next, ...list]);
  }

  function closeCarForm() {
    setCarForm(null);
    if (searchParams.get('addCar')) setSearchParams({}, { replace: true });
  }

  function handleCarSaved(car) {
    const others = (client.cars || []).filter(c => c.id !== car.id);
    const cars = car.client_id === client.id ? [...others, car] : others; // moved to another owner
    storeClient({ ...client, cars });
    // Jobs, appointments and the QR page read vehicles from this cache when offline
    const cached = readCache('sonic_cars_cache', []);
    const owner = allClients.find(c => c.id === car.client_id) || client;
    const row = { ...car, clients: { full_name: owner.full_name, phone: owner.phone } };
    writeCache('sonic_cars_cache', [row, ...cached.filter(c => c.id !== car.id)]);
    closeCarForm();
  }

  async function handleDeleteCar(car) {
    if (!window.confirm(L(`Fshi veturën ${car.plate}?`, `Delete vehicle ${car.plate}?`, `Supprimer le véhicule ${car.plate} ?`))) return;
    if (!isOnline) {
      addToQueue('cars', 'DELETE', { id: car.id });
      toast.info(L('Offline: u fshi lokalisht, do të sinkronizohet.', 'Offline: deleted locally, will sync.', 'Hors ligne : supprimé localement, sera synchronisé.'));
    } else {
      const { error } = await supabase.from('cars').delete().eq('id', car.id);
      if (error) {
        return toast.error(/foreign key/i.test(error.message)
          ? L('Kjo veturë ka punë ose fatura. Fshini ato së pari.', 'This vehicle still has jobs or invoices. Remove those first.', 'Ce véhicule a encore des interventions ou des factures. Supprimez-les d’abord.')
          : L('Gabim gjatë fshirjes: ', 'Error deleting: ', 'Erreur lors de la suppression : ') + error.message);
      }
      toast.success(L('Vetura u fshi.', 'Vehicle deleted.', 'Véhicule supprimé.'));
    }
    storeClient({ ...client, cars: client.cars.filter(c => c.id !== car.id) });
    writeCache('sonic_cars_cache', readCache('sonic_cars_cache', []).filter(c => c.id !== car.id));
  }

  async function handleDeleteClient() {
    if ((client.cars || []).length > 0) {
      return toast.error(L('Ky klient ka vetura. Fshini ose kaloni veturat së pari.', 'This client still has vehicles. Delete or move them first.', 'Ce client a encore des véhicules. Supprimez-les ou transférez-les d’abord.'));
    }
    if (!window.confirm(L(`Fshi klientin “${client.full_name}”?`, `Delete client “${client.full_name}”?`, `Supprimer le client « ${client.full_name} » ?`))) return;
    if (!isOnline) {
      addToQueue('clients', 'DELETE', { id: client.id });
      toast.info(L('Offline: u fshi lokalisht, do të sinkronizohet.', 'Offline: deleted locally, will sync.', 'Hors ligne : supprimé localement, sera synchronisé.'));
    } else {
      const { error } = await supabase.from('clients').delete().eq('id', client.id);
      if (error) {
        return toast.error(/foreign key/i.test(error.message)
          ? L('Ky klient ka vetura ose fatura. Fshini ato së pari.', 'This client still has vehicles or invoices. Remove those first.', 'Ce client a encore des véhicules ou des factures. Supprimez-les d’abord.')
          : L('Gabim gjatë fshirjes: ', 'Error deleting: ', 'Erreur lors de la suppression : ') + error.message);
      }
      toast.success(L('Klienti u fshi.', 'Client deleted.', 'Client supprimé.'));
    }
    writeCache('sonic_clients_cache', readCache('sonic_clients_cache', []).filter(c => c.id !== client.id));
    navigate('/clients');
  }

  const carsById = useMemo(() => Object.fromEntries((client?.cars || []).map(c => [c.id, c])), [client]);
  const allCars = useMemo(() => readCache('sonic_clients_cache', []).flatMap(c => c.cars || []), [client]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return (
    <div className="page max-w-5xl space-y-3"><div className="skeleton h-8 w-60" /><div className="skeleton h-40 w-full" /><div className="skeleton h-40 w-full" /></div>
  );
  if (!client) return (
    <div className="page max-w-5xl">
      <Link to="/clients" className="btn btn-ghost -ml-2 mb-3"><ArrowLeft size={16} /> {L('Klientët & veturat', 'Clients & vehicles', 'Clients et véhicules')}</Link>
      <div className="card empty-state">{L('Klienti nuk u gjet.', 'Client not found.', 'Client introuvable.')}</div>
    </div>
  );

  const cars = [...(client.cars || [])].sort((a, b) => String(a.plate).localeCompare(String(b.plate)));
  const french = tax.tax_country === 'FR';
  const bizRows = client.is_business ? [
    [L('Nr. fiskal', 'Fiscal no.', 'N° fiscal'), client.fiscal_number],
    [L('Nr. unik', 'Unique no.', 'N° unique'), client.unique_number],
    ['SIREN', client.siren],
    [french ? L('Nr. TVA', 'VAT no.', 'N° de TVA') : L('Nr. TVSH', 'VAT no.', 'N° de TVA'), client.vat_number],
  ].filter(([, v]) => v) : [];
  const total = jobs.reduce((a, j) => a + (Number(j.cost) || 0), 0);

  return (
    <div className="page max-w-5xl">
      <Link to="/clients" className="btn btn-ghost -ml-2 mb-2"><ArrowLeft size={16} /> {L('Klientët & veturat', 'Clients & vehicles', 'Clients et véhicules')}</Link>

      {editing ? (
        <ClientForm client={client} taxCountry={tax.tax_country}
          onSaved={saved => { storeClient({ ...saved, cars: client.cars }); setEditing(false); }}
          onCancel={() => setEditing(false)} />
      ) : (
        <div className="card mb-5">
          <div className="p-4 md:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight text-gray-900 flex items-center gap-2">
                {client.is_business && <Building2 size={18} className="text-gray-400" />}{client.full_name}
              </h1>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-600">
                {client.phone && <a href={`tel:${client.phone}`} className="flex items-center gap-1.5 hover:text-blue-700"><Phone size={14} className="text-gray-400" />{client.phone}</a>}
                {client.email && <a href={`mailto:${client.email}`} className="flex items-center gap-1.5 hover:text-blue-700"><Mail size={14} className="text-gray-400" />{client.email}</a>}
                {(client.address || client.country) && <span className="flex items-center gap-1.5"><MapPin size={14} className="text-gray-400" />{[client.address, client.country].filter(Boolean).join(', ')}</span>}
              </div>
              {bizRows.length > 0 && (
                <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  {bizRows.map(([k, v]) => <div key={k} className="flex gap-1.5"><dt className="text-gray-500">{k}:</dt><dd className="font-code text-gray-900">{v}</dd></div>)}
                </dl>
              )}
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Link to={`/appointments?client=${client.id}`} className="btn btn-primary"><CalendarPlus size={15} /> {L('Lër termin', 'New appointment', 'Prendre rendez-vous')}</Link>
              <button onClick={() => setEditing(true)} className="btn btn-secondary"><Pencil size={15} /> {L('Ndrysho', 'Edit', 'Modifier')}</button>
              <button onClick={handleDeleteClient} className="btn-icon-danger" title={L('Fshi klientin', 'Delete client', 'Supprimer le client')}><Trash2 size={16} /></button>
            </div>
          </div>
        </div>
      )}

      {/* Vehicles */}
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Car size={16} className="text-gray-400" /> {L('Veturat', 'Vehicles', 'Véhicules')} ({cars.length})</h2>
        {carForm === null && (
          <button onClick={() => setCarForm('new')} className="btn btn-primary"><Plus size={16} /> {L('Shto veturë', 'Add vehicle', 'Ajouter un véhicule')}</button>
        )}
      </div>

      {carForm !== null && (
        <div className="mb-4">
          <VehicleForm key={carForm === 'new' ? 'new' : carForm.id} car={carForm === 'new' ? null : carForm} clientId={client.id}
            clients={allClients} allCars={allCars} onSaved={handleCarSaved} onCancel={closeCarForm} />
        </div>
      )}

      {cars.length === 0 && carForm === null ? (
        <div className="card mb-6">
          <EmptyState icon={Car} title={L('Ky klient nuk ka vetura ende', 'This client has no vehicles yet', 'Ce client n’a pas encore de véhicule')}
            description={L('Shtoni veturën e parë të këtij klienti.', 'Add this client’s first vehicle.', 'Ajoutez le premier véhicule de ce client.')} />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
          {cars.map(car => (
            <div key={car.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="plate">{car.plate || '—'}</span>
                  <p className="mt-1.5 font-medium text-gray-900">{vehicleName(car.make, car.model)}{car.year ? ` · ${car.year}` : ''}</p>
                  <p className="text-xs text-gray-500">{engineLabel(car.engine_type)}{car.vin ? <> · <span className="font-code">{car.vin}</span></> : ''}</p>
                </div>
                <div className="flex gap-0.5 shrink-0">
                  <button onClick={() => setCarForm(car)} className="btn-icon" title={L('Ndrysho', 'Edit', 'Modifier')}><Pencil size={15} /></button>
                  <button onClick={() => handleDeleteCar(car)} className="btn-icon-danger" title={L('Fshi', 'Delete', 'Supprimer')}><Trash2 size={15} /></button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={`/services?new=1&car=${car.id}`} className="btn btn-secondary btn-sm"><Wrench size={14} /> {L('Punë e re', 'New job', 'Nouvelle intervention')}</Link>
                <Link to={`/appointments?client=${client.id}&car=${car.id}`} className="btn btn-secondary btn-sm"><CalendarPlus size={14} /> {L('Termin', 'Appointment', 'Rendez-vous')}</Link>
                <Link to={`/maintenance?car=${car.id}`} className="btn btn-ghost btn-sm"><QrCode size={14} /> {L('Servisimi & QR', 'Maintenance & QR', 'Entretien et QR')}</Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Jobs */}
      <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2 mb-2"><Wrench size={16} className="text-gray-400" /> {L('Punët dhe faturat', 'Jobs & invoices', 'Interventions et factures')} ({jobs.length})</h2>
      <div className="card overflow-hidden">
        {jobs.length === 0 ? (
          <EmptyState icon={FileText} title={L('Nuk ka punë ende', 'No jobs yet', 'Aucune intervention')}
            description={L('Punët e veturave të këtij klienti shfaqen këtu.', 'Jobs for this client’s vehicles show up here.', 'Les interventions sur les véhicules de ce client apparaissent ici.')} />
        ) : (
          <div className="table-scroll">
            <table className="table min-w-[620px]">
              <thead>
                <tr>
                  <th>{L('Data', 'Date', 'Date')}</th>
                  <th>{L('Vetura', 'Vehicle', 'Véhicule')}</th>
                  <th>{L('Shërbimi', 'Work', 'Travaux')}</th>
                  <th>{L('Statusi', 'Status', 'Statut')}</th>
                  <th className="text-right">{L('Totali', 'Total', 'Total')}</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map(j => (
                  <tr key={j.id} className="cursor-pointer" onClick={() => navigate(`/invoices/${j.id}`)}>
                    <td className="whitespace-nowrap text-gray-600">{formatDate(j.service_date || j.created_at)}</td>
                    <td><span className="plate">{carsById[j.car_id]?.plate || '—'}</span></td>
                    <td className="text-gray-700 max-w-[260px] truncate">
                      {j.description || '—'}
                      {j.regular_number && <span className="ml-2 text-xs font-code text-gray-500">{invoiceNumber(j)}</span>}
                    </td>
                    <td><StatusBadge status={j.status} /></td>
                    <td className="text-right font-mono font-medium text-gray-900 whitespace-nowrap">{formatMoney(j.cost, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {jobs.length > 0 && (
        <p className="mt-2 text-xs text-gray-500">{L('Totali', 'Total', 'Total')} {formatMoney(total, currency)}</p>
      )}
    </div>
  );
}
