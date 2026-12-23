import { useState } from 'react';
import { Search, X, Check, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSync } from '../contexts/SyncContext';
import { useToast } from './ui';
import { L } from '../lib/i18n';
import { MAKES, canonicalMake, tidyModel } from '../lib/vehicle';
import { resolveWorkshopId } from '../lib/workshop';

export const ENGINE_TYPES = ['Diesel', 'Petrol', 'Hybrid', 'Electric', 'Other'];
export const engineLabel = e => ({
  Diesel: L('Naftë', 'Diesel', 'Diesel'), Petrol: L('Benzinë', 'Petrol', 'Essence'), Hybrid: L('Hibrid', 'Hybrid', 'Hybride'),
  Electric: L('Elektrik', 'Electric', 'Électrique'), Other: L('Tjetër', 'Other', 'Autre'),
}[e] || e || '—');

const normPlate = p => String(p || '').toUpperCase().replace(/\s+/g, '').trim();

// New / edit vehicle of a client. `clients` lets an existing vehicle move to another owner. `initial` fills in a new one (from an appointment).
export default function VehicleForm({ car, initial, clientId, clients = [], allCars = [], onSaved, onCancel }) {
  const { isOnline, addToQueue } = useSync();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [isDecoding, setIsDecoding] = useState(false);
  const [form, setForm] = useState(() => ({
    client_id: car?.client_id || clientId || '', make: car?.make || '', model: car?.model || '',
    year: car?.year || '', plate: car?.plate || '', vin: car?.vin || '', engine_type: car?.engine_type || 'Diesel',
    ...(car ? {} : initial),
  }));
  const set = key => e => setForm({ ...form, [key]: e.target.value });

  async function handleDecodeVIN() {
    if (!form.vin || form.vin.length < 11) {
      return toast.error(L('Shënoni një VIN të vlefshëm (të paktën 11 karaktere).', 'Enter a valid VIN (at least 11 characters).', 'Saisissez un VIN valide (au moins 11 caractères).'));
    }
    setIsDecoding(true);
    try {
      const response = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/decodevin/${form.vin}?format=json`);
      const data = await response.json();
      const get = name => data.Results.find(r => r.Variable === name)?.Value || '';
      const make = get('Make'), model = get('Model'), year = get('Model Year'), fuel = get('Fuel Type - Primary').toLowerCase();

      let engineType = form.engine_type;
      if (fuel.includes('gasoline') || fuel.includes('petrol')) engineType = 'Petrol';
      else if (fuel.includes('diesel')) engineType = 'Diesel';
      else if (fuel.includes('electric')) engineType = 'Electric';
      else if (fuel.includes('hybrid')) engineType = 'Hybrid';

      if (!make && !model) throw new Error('empty');
      setForm(prev => ({
        ...prev,
        make: make && make !== 'null' ? canonicalMake(make) : prev.make,
        model: model && model !== 'null' ? tidyModel(model) : prev.model,
        year: year && year !== 'null' ? year : prev.year,
        engine_type: engineType,
      }));
      toast.success(L('VIN u dekodua.', 'VIN decoded.', 'VIN décodé.'));
    } catch {
      toast.error(L('Ky VIN nuk u dekodua. Shkruani detajet manualisht.', 'Could not decode this VIN. Please enter the details manually.', 'Impossible de décoder ce VIN. Saisissez les informations manuellement.'));
    }
    setIsDecoding(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.client_id) return toast.error(L('Zgjidhni pronarin.', 'Please select the owner.', 'Veuillez sélectionner le propriétaire.'));

    const plate = normPlate(form.plate);
    const dup = allCars.find(c => c.id !== car?.id && normPlate(c.plate) === plate);
    if (dup && !window.confirm(L(`Targa ${plate} ekziston tashmë. Të ruhet gjithsesi?`, `Plate ${plate} already exists. Save anyway?`, `L’immatriculation ${plate} existe déjà. Enregistrer quand même ?`))) return;

    setSaving(true);
    try {
      const workshopId = await resolveWorkshopId(isOnline);
      if (!workshopId) throw new Error(L('Nuk u gjet ID e ofiçinës. Lidhuni me internet.', 'Workshop ID not found. Please connect to the internet.', 'Identifiant du garage introuvable. Connectez-vous à Internet.'));

      const payload = {
        ...form,
        make: canonicalMake(form.make),
        model: tidyModel(form.model),
        plate,
        vin: form.vin.trim().toUpperCase(),
        year: form.year === '' ? null : form.year,
        workshop_id: workshopId,
      };
      const id = car?.id || crypto.randomUUID();

      if (!isOnline) {
        addToQueue('cars', car ? 'UPDATE' : 'INSERT', { id, ...payload });
        toast.info(L('Offline: u ruajt lokalisht, do të sinkronizohet.', 'Offline: saved locally, will sync.', 'Hors ligne : enregistré localement, sera synchronisé.'));
        onSaved({ ...car, id, ...payload }, true);
        return;
      }

      const { data, error } = car
        ? await supabase.from('cars').update(payload).eq('id', id).select().single()
        : await supabase.from('cars').insert([{ id, ...payload }]).select().single();
      if (error) throw error;
      toast.success(car ? L('Vetura u përditësua.', 'Vehicle updated.', 'Véhicule mis à jour.') : L('Vetura u shtua.', 'Vehicle added.', 'Véhicule ajouté.'));
      onSaved(data, false);
    } catch (error) {
      toast.error(L('Gabim gjatë ruajtjes: ', 'Save error: ', 'Erreur d’enregistrement : ') + error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card animate-fade-in">
      <div className="card-header">
        <h2 className="card-title">{car ? L('Ndrysho veturën', 'Edit vehicle', 'Modifier le véhicule') : L('Veturë e re', 'New vehicle', 'Nouveau véhicule')}</h2>
        <button type="button" onClick={onCancel} className="btn-icon" aria-label={L('Mbyll', 'Close', 'Fermer')}><X size={16} /></button>
      </div>
      <div className="p-4 md:p-5 grid grid-cols-1 md:grid-cols-6 gap-4">
        <div className={car && clients.length > 1 ? 'md:col-span-3' : 'md:col-span-6'}>
          <label className="label">{L('Targa', 'License plate', 'Immatriculation')} *</label>
          <input required autoFocus placeholder={L('05-242-HA', '05-242-HA', 'AB-123-CD')} className="input font-code uppercase" value={form.plate}
            onChange={e => setForm({ ...form, plate: e.target.value.toUpperCase() })} />
        </div>
        {car && clients.length > 1 && (
          <div className="md:col-span-3">
            <label className="label">{L('Pronari', 'Owner', 'Propriétaire')} *</label>
            <select required className="input" value={form.client_id} onChange={set('client_id')}>
              {clients.map(c => <option key={c.id} value={c.id}>{c.full_name}{c.phone ? ` · ${c.phone}` : ''}</option>)}
            </select>
          </div>
        )}

        <div className="md:col-span-6">
          <label className="label">{L('Numri i shasisë (VIN)', 'VIN', 'Numéro de série (VIN)')}</label>
          <div className="flex gap-2">
            <input placeholder={L('17 karaktere', '17 characters', '17 caractères')} maxLength={17} className="input font-code uppercase"
              value={form.vin} onChange={e => setForm({ ...form, vin: e.target.value.toUpperCase() })} />
            <button type="button" onClick={handleDecodeVIN} disabled={isDecoding} className="btn btn-secondary shrink-0">
              {isDecoding ? <RefreshCw className="animate-spin" size={15} /> : <Search size={15} />} {L('Dekodo', 'Decode', 'Décoder')}
            </button>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="label">{L('Marka', 'Make', 'Marque')} *</label>
          <input required list="car-makes" placeholder={L('Volkswagen', 'Volkswagen', 'Renault')} className="input" value={form.make} onChange={set('make')}
            onBlur={e => setForm(f => ({ ...f, make: canonicalMake(e.target.value) }))} />
          <datalist id="car-makes">{MAKES.map(m => <option key={m} value={m} />)}</datalist>
        </div>
        <div className="md:col-span-2">
          <label className="label">{L('Modeli', 'Model', 'Modèle')} *</label>
          <input required placeholder={L('Golf', 'Golf', 'Clio')} className="input" value={form.model} onChange={set('model')} />
        </div>
        <div>
          <label className="label">{L('Viti', 'Year', 'Année')}</label>
          <input type="number" min="1950" max={new Date().getFullYear() + 1} placeholder="2015" className="input font-mono" value={form.year} onChange={set('year')} />
        </div>
        <div>
          <label className="label">{L('Motori', 'Engine', 'Motorisation')}</label>
          <select className="input" value={form.engine_type} onChange={set('engine_type')}>
            {ENGINE_TYPES.map(e => <option key={e} value={e}>{engineLabel(e)}</option>)}
          </select>
        </div>
      </div>
      <div className="px-4 md:px-5 py-3 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn btn-secondary">{L('Anulo', 'Cancel', 'Annuler')}</button>
        <button type="submit" disabled={saving} className="btn btn-primary"><Check size={16} /> {L('Ruaj veturën', 'Save vehicle', 'Enregistrer le véhicule')}</button>
      </div>
    </form>
  );
}
