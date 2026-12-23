import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Link2, Trash2, UserPlus, Wrench, X } from 'lucide-react';
import ClientForm from './ClientForm';
import VehicleForm from './VehicleForm';
import ClientPicker from './ClientPicker';
import { useToast } from './ui';
import { formatDate, normalize, todayISO } from '../lib/format';
import { vehicleName } from '../lib/vehicle';
import { aptTitle, datePart, splitVehicle, timePart } from '../lib/appointment';
import { parseVehicle } from '../lib/prices/vehicles';
import { useWorkshopTax } from '../lib/tax';
import { L } from '../lib/i18n';

const HOURS = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];
const MAX_MATCHES = 3;

function inDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return todayISO(d);
}

const startsWord = (text, q) => normalize(text).startsWith(q) || String(text || '').split(/\s+/).some(w => normalize(w).startsWith(q));

// Known clients and vehicles that fit what is typed. Only offered, never chosen automatically.
function findMatches(name, vehicle, cars, clients) {
  const n = normalize(name);
  const v = normalize(vehicle);
  if (n.length < 2 && v.length < 3) return [];
  const byName = c => startsWord(c?.full_name, n) || (/\d{3}/.test(n) && normalize(c?.phone).includes(n));
  const byVehicle = c => normalize(c.plate).includes(v) || normalize(`${c.make} ${c.model}`).includes(v) || normalize(c.model).startsWith(v);
  const found = cars.filter(c => (n.length < 2 || byName(c.clients)) && (!v || byVehicle(c)));
  // A vehicle alone ("BMW") fits half the garage: only a plate or a clear hit helps
  if (n.length < 2 && found.length > MAX_MATCHES) return [];
  const rows = found.map(c => ({ key: c.id, car: c }));
  if (n.length >= 2) {
    const shown = new Set(found.map(c => c.client_id));
    clients.filter(c => byName(c) && !shown.has(c.id)).forEach(c => rows.push({ key: c.id, client: c }));
  }
  return rows.slice(0, MAX_MATCHES);
}

const text = v => (v || '').trim();

// A registered client; the vehicle too when there is only one
function fromClient(client, cars) {
  const own = cars.filter(c => c.client_id === client.id);
  const car = own.length === 1 ? own[0] : null;
  return { client_id: client.id, name: client.full_name, car_id: car?.id || '', ...(car ? { vehicle: vehicleName(car.make, car.model) } : {}) };
}

// Booking in a few seconds: a name or a vehicle, a day and an hour. Everything else is optional.
export default function AppointmentForm({ appointment, initialDate, initialClient, initialCar, appointments, cars, clients, onSave, onLink, onDelete, onCancel, onProfilesChanged }) {
  const toast = useToast();
  const { tax_country } = useWorkshopTax();
  const a = appointment;
  const [form, setForm] = useState(() => ({
    car_id: a?.car_id || '', client_id: a?.client_id || '',
    name: a?.guest_name || '', vehicle: a?.guest_vehicle || '', phone: a?.guest_phone || '',
    plate: a?.guest_plate || '', vin: a?.guest_vin || '', engine: a?.guest_engine || '',
    date: a ? datePart(a.appointment_date) : initialDate || todayISO(), time: a ? timePart(a.appointment_date) : '',
    description: a?.description || '', status: a?.status || 'Scheduled',
    ...(!a && initialClient ? fromClient(initialClient, initialCar ? [initialCar] : cars) : {}),
  }));
  const [more, setMore] = useState(!!a);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(null); // 'client' | 'vehicle': creating the profiles on arrival
  const [picking, setPicking] = useState(false); // choosing a registered client
  const patch = values => setForm(f => ({ ...f, ...values }));
  const set = key => e => patch({ [key]: e.target.value });

  const car = cars.find(c => c.id === form.car_id) || (form.car_id && a?.car_id === form.car_id ? a.cars : null);
  const client = clients.find(c => c.id === form.client_id) || (form.client_id && a?.client_id === form.client_id ? a.clients : null);
  const linkedClientOnly = !form.car_id && !!form.client_id;

  const matches = useMemo(() => {
    if (form.car_id) return [];
    if (form.client_id) return cars.filter(c => c.client_id === form.client_id).map(c => ({ key: c.id, car: c }));
    return findMatches(form.name, form.vehicle, cars, clients);
  }, [form.car_id, form.client_id, form.name, form.vehicle, cars, clients]);

  const booked = useMemo(() => {
    const map = {};
    for (const x of appointments) {
      if (x.id === a?.id || x.status === 'Cancelled' || datePart(x.appointment_date) !== form.date) continue;
      (map[timePart(x.appointment_date).slice(0, 2)] ??= []).push(`${timePart(x.appointment_date)} ${aptTitle(x)}`);
    }
    return map;
  }, [appointments, form.date, a?.id]);

  function choose(m) {
    patch(m.car ? { car_id: m.car.id, client_id: m.car.client_id || '', name: m.car.clients?.full_name || form.name, vehicle: vehicleName(m.car.make, m.car.model) } : { client_id: m.client.id, name: m.client.full_name });
  }

  function chooseClient(c) {
    patch(fromClient(c, cars));
    if (a) setPicking(false);
  }

  function unlink() {
    patch({
      car_id: '', client_id: '',
      name: form.name || car?.clients?.full_name || client?.full_name || '',
      vehicle: form.vehicle || (car ? vehicleName(car.make, car.model) : ''),
    });
  }

  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    if (!a && picking && !form.car_id && !form.client_id) {
      return toast.error(L('Zgjidhni klientin nga lista.', 'Choose the client from the list.', 'Choisissez le client dans la liste.'));
    }
    if (!form.car_id && !form.client_id && !text(form.name) && !text(form.vehicle)) {
      return toast.error(L('Shkruani emrin e klientit ose veturën.', 'Enter the client’s name or the vehicle.', 'Saisissez le nom du client ou le véhicule.'));
    }
    if (!form.date || !form.time) return toast.error(L('Zgjidhni datën dhe orën.', 'Choose the date and time.', 'Choisissez la date et l’heure.'));
    setSaving(true);
    await onSave({
      car_id: form.car_id || null, client_id: form.client_id || null,
      guest_name: text(form.name) || null, guest_vehicle: text(form.vehicle) || null, guest_phone: text(form.phone) || null,
      guest_plate: text(form.plate).toUpperCase() || null, guest_vin: text(form.vin).toUpperCase() || null, guest_engine: text(form.engine) || null,
      appointment_date: `${form.date}T${form.time}:00`, description: text(form.description), status: form.status,
    }, { car, client });
    setSaving(false);
  }

  /* ---------- the client is here: create the real profiles, with what we already know ---------- */
  if (step === 'client') {
    return (
      <div className="mx-auto max-w-3xl">
        <p className="mb-2 text-sm text-gray-500">{L('Hapi 1 nga 2 · Klienti', 'Step 1 of 2 · Client', 'Étape 1 sur 2 · Client')}</p>
        <ClientForm initial={{ full_name: text(form.name), phone: text(form.phone) }} taxCountry={tax_country} onCancel={() => setStep(null)}
          onSaved={async saved => {
            onProfilesChanged({ client: saved });
            patch({ client_id: saved.id });
            await onLink(a.id, { client_id: saved.id }, { client: saved });
            setStep('vehicle');
          }} />
      </div>
    );
  }
  if (step === 'vehicle') {
    const fuel = parseVehicle(`${form.vehicle} ${form.engine}`).fuel;
    return (
      <div className="mx-auto max-w-3xl">
        <p className="mb-2 text-sm text-gray-500">{L('Vetura e klientit', 'The client’s vehicle', 'Véhicule du client')}: <b>{client?.full_name}</b></p>
        <VehicleForm clientId={form.client_id} allCars={cars} onCancel={() => setStep(null)}
          initial={{ ...splitVehicle(form.vehicle), plate: text(form.plate).toUpperCase(), vin: text(form.vin).toUpperCase(), engine: text(form.engine), ...(fuel ? { engine_type: fuel } : {}) }}
          onSaved={async saved => {
            const full = { ...saved, clients: { full_name: client?.full_name, phone: client?.phone } };
            onProfilesChanged({ car: full });
            patch({ car_id: saved.id });
            await onLink(a.id, { car_id: saved.id, client_id: form.client_id }, { car: full, client });
            setStep(null);
          }} />
      </div>
    );
  }

  const showPicker = picking && !form.car_id && !form.client_id;

  return (
    <form onSubmit={submit} noValidate className="card mx-auto mb-8 max-w-2xl animate-fade-in">
      <div className="card-header">
        <h2 className="card-title">{a ? L('Termini', 'Appointment', 'Rendez-vous') : L('Termin i ri', 'New appointment', 'Nouveau rendez-vous')}</h2>
        <button type="button" onClick={onCancel} className="btn-icon" aria-label={L('Mbyll', 'Close', 'Fermer')}><X size={18} /></button>
      </div>

      <div className="space-y-4 p-4 md:p-5">
        {(car || linkedClientOnly) && (
          <div className="flex items-center gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2">
            <Link2 size={16} className="shrink-0 text-emerald-700" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium text-gray-900">{car?.clients?.full_name || client?.full_name || L('Pa pronar', 'No owner', 'Sans propriétaire')}</p>
              {car && <p className="text-gray-600">{vehicleName(car.make, car.model)} {car.plate && <span className="plate ml-1">{car.plate}</span>}</p>}
            </div>
            <button type="button" onClick={unlink} className="btn-icon h-10 w-10" aria-label={L('Hiq lidhjen', 'Unlink', 'Dissocier')}><X size={16} /></button>
          </div>
        )}

        {!a && !form.car_id && !form.client_id && (
          <div className="flex gap-2">
            {[[false, L('Klient i ri', 'New client', 'Nouveau client')], [true, L('Klient i regjistruar', 'Registered client', 'Client enregistré')]].map(([on, label]) => (
              <button key={label} type="button" aria-pressed={picking === on} onClick={() => setPicking(on)}
                className={`btn h-10 flex-1 px-2 ${picking === on ? 'border-blue-600 bg-blue-50 text-blue-800' : 'btn-secondary'}`}>{label}</button>
            ))}
          </div>
        )}
        {showPicker && !a && <ClientPicker clients={clients} cars={cars} onPick={chooseClient} />}

        {!form.car_id && !(showPicker && !a) && (
          <div className={`keep-cols grid gap-3 ${linkedClientOnly ? '' : 'grid-cols-2'}`}>
            {!linkedClientOnly && (
              <div>
                <label className="label" htmlFor="apt-name">{L('Emri i klientit', 'Client name', 'Nom du client')}</label>
                <input id="apt-name" autoFocus={!a} autoComplete="off" autoCapitalize="words" className="input h-11 text-base" placeholder="Arben" value={form.name} onChange={set('name')} />
              </div>
            )}
            <div>
              <label className="label" htmlFor="apt-vehicle">{L('Vetura', 'Vehicle', 'Véhicule')}</label>
              <input id="apt-vehicle" autoComplete="off" className="input h-11 text-base" placeholder="BMW 520D" value={form.vehicle} onChange={set('vehicle')} />
            </div>
            {!linkedClientOnly && <p className="-mt-1 col-span-2 text-xs text-gray-500">{L('Mjafton njëra: emri ose vetura.', 'One is enough: name or vehicle.', 'Un seul suffit : nom ou véhicule.')}</p>}
          </div>
        )}

        {matches.length > 0 && !showPicker && (
          <div>
            <p className="label">{form.client_id
              ? L('Veturat e klientit – prek për ta zgjedhur', 'The client’s vehicles – tap to choose', 'Véhicules du client – touchez pour choisir')
              : L('Janë në sistem – prek për ta zgjedhur', 'Already in the system – tap to choose', 'Déjà enregistrés – touchez pour choisir')}</p>
            <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
              {matches.map(m => (
                <li key={m.key}>
                  <button type="button" onClick={() => choose(m)} className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-blue-50">
                    <span className="min-w-0 flex-1 truncate">
                      <b className="font-medium text-gray-900">{(m.car ? m.car.clients?.full_name : m.client.full_name) || L('Pa pronar', 'No owner', 'Sans propriétaire')}</b>
                      <span className="text-gray-500"> · {m.car ? vehicleName(m.car.make, m.car.model) : m.client.phone || L('pa veturë', 'no vehicle', 'sans véhicule')}</span>
                    </span>
                    {m.car?.plate && <span className="plate shrink-0">{m.car.plate}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <label className="label" htmlFor="apt-date">{L('Data', 'Date', 'Date')} *</label>
          <div className="flex gap-2">
            {[[L('Sot', 'Today', 'Aujourd’hui'), inDays(0)], [L('Nesër', 'Tomorrow', 'Demain'), inDays(1)]].map(([label, d]) => (
              <button key={d} type="button" aria-pressed={form.date === d} onClick={() => patch({ date: d })} className={`btn h-11 ${form.date === d ? 'btn-primary' : 'btn-secondary'}`}>{label}</button>
            ))}
            <input id="apt-date" type="date" required className="input h-11 min-w-0 flex-1 text-base" value={form.date} onChange={set('date')} />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="apt-time">{L('Ora', 'Time', 'Heure')} *</label>
          <div className="keep-cols grid grid-cols-5 gap-2">
            {HOURS.map(h => {
              const taken = booked[h.slice(0, 2)];
              return (
                <button key={h} type="button" aria-pressed={form.time === h} onClick={() => patch({ time: h })} title={taken?.join('\n')}
                  className={`btn relative h-11 px-0 tabular ${form.time === h ? 'btn-primary' : 'btn-secondary'}`}>
                  {h}
                  {taken && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500"><span className="sr-only">{L('ka termin', 'has an appointment', 'déjà un rendez-vous')}</span></span>}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-3">
            <input id="apt-time" type="time" required className="input h-11 w-32 shrink-0 text-base" value={form.time} onChange={set('time')} />
            <p className="min-w-0 text-xs text-gray-500">
              {booked[form.time.slice(0, 2)]
                ? <span className="text-amber-700">{L('Në këtë orë', 'At this hour', 'À cette heure')}: {booked[form.time.slice(0, 2)].join(', ')}</span>
                : Object.keys(booked).length > 0 && L('Pika tregon se ka termin në atë orë.', 'A dot means there is an appointment at that hour.', 'Un point indique un rendez-vous à cette heure.')}
            </p>
          </div>
        </div>

        {a && !form.car_id && (
          <div className="rounded-md border border-blue-200 bg-blue-50 p-3">
            <p className="text-sm font-medium text-gray-900">{L('Klienti erdhi? Lidhe terminin me profilin', 'Client arrived? Link the appointment to a profile', 'Le client est là ? Associez le rendez-vous à un profil')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => setStep(form.client_id ? 'vehicle' : 'client')} className="btn btn-primary h-10">
                <UserPlus size={16} /> {form.client_id ? L('Shto veturën', 'Add the vehicle', 'Ajouter le véhicule') : L('Krijo klient dhe veturë', 'Create client and vehicle', 'Créer client et véhicule')}
              </button>
              {!form.client_id && <button type="button" onClick={() => setPicking(p => !p)} className="btn btn-secondary h-10"><Link2 size={16} /> {L('Klient i regjistruar', 'Registered client', 'Client enregistré')}</button>}
            </div>
            {showPicker && <div className="mt-2"><ClientPicker clients={clients} cars={cars} onPick={chooseClient} /></div>}
          </div>
        )}
        {a?.car_id && a.car_id === form.car_id && (
          <div className="flex flex-wrap gap-2">
            <Link to={`/services?new=1&car=${a.car_id}`} className="btn btn-primary h-10"><Wrench size={16} /> {L('Krijo punën', 'Create job', 'Créer l’intervention')}</Link>
            {form.client_id && <Link to={`/clients/${form.client_id}`} className="btn btn-secondary h-10">{L('Hap profilin', 'Open profile', 'Ouvrir le profil')}</Link>}
          </div>
        )}

        <button type="button" onClick={() => setMore(m => !m)} aria-expanded={more} className="flex h-10 items-center gap-1.5 text-sm text-blue-700">
          <ChevronDown size={16} className={`transition-transform ${more ? 'rotate-180' : ''}`} /> {L('Të dhëna të tjera (opsionale)', 'More details (optional)', 'Autres informations (facultatif)')}
        </button>
        {more && (
          <div className="grid gap-3 sm:grid-cols-2">
            {!form.car_id && (
              <>
                {!form.client_id && <Field id="apt-phone" type="tel" label={L('Telefoni', 'Phone', 'Téléphone')} value={form.phone} onChange={set('phone')} />}
                <Field id="apt-plate" label={L('Targa', 'License plate', 'Immatriculation')} className="font-code uppercase" value={form.plate} onChange={set('plate')} />
                <Field id="apt-engine" label={L('Motorizimi', 'Engine', 'Motorisation')} placeholder="2.0 TDI" value={form.engine} onChange={set('engine')} />
                <Field id="apt-vin" label="VIN" maxLength={17} className="font-code uppercase" value={form.vin} onChange={set('vin')} />
              </>
            )}
            <div className="sm:col-span-2">
              <label className="label" htmlFor="apt-desc">{L('Përshkrimi i shërbimit', 'Service description', 'Description de l’intervention')}</label>
              <textarea id="apt-desc" rows="2" className="input text-base" value={form.description} onChange={set('description')} />
            </div>
            <div>
              <label className="label" htmlFor="apt-status">{L('Statusi', 'Status', 'Statut')}</label>
              <select id="apt-status" className="input h-11 text-base" value={form.status} onChange={set('status')}>
                <option value="Scheduled">{L('E planifikuar', 'Scheduled', 'Planifié')}</option>
                <option value="In Progress">{L('Në proces', 'In progress', 'En cours')}</option>
                <option value="Completed">{L('Përfunduar', 'Completed', 'Terminé')}</option>
                <option value="Cancelled">{L('Anuluar', 'Cancelled', 'Annulé')}</option>
              </select>
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3 md:px-5">
        {a && <button type="button" onClick={() => onDelete(a.id)} className="btn btn-danger h-11" aria-label={L('Fshi', 'Delete', 'Supprimer')}><Trash2 size={16} /></button>}
        <button type="submit" disabled={saving} className="btn btn-primary h-11 flex-1">
          <Check size={16} /> {L('Ruaj terminin', 'Save appointment', 'Enregistrer le rendez-vous')}{form.date && form.time ? ` · ${formatDate(form.date).slice(0, 6)} ${form.time}` : ''}
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, className = '', ...props }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" className={`input h-11 text-base ${className}`} {...props} />
    </div>
  );
}
