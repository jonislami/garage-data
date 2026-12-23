import { useState } from 'react';
import { X, Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSync } from '../contexts/SyncContext';
import { useToast } from './ui';
import { L } from '../lib/i18n';
import { resolveWorkshopId } from '../lib/workshop';

const EMPTY = {
  full_name: '', phone: '', email: '', address: '',
  is_business: false, fiscal_number: '', unique_number: '', vat_number: '', siren: '', country: '',
};

// New / edit client. `initial` fills in a new one (from an appointment). French workshops ask for SIREN + VAT number, Kosovo ones for fiscal / unique / VAT number.
export default function ClientForm({ client, initial, taxCountry = 'XK', onSaved, onCancel }) {
  const { isOnline, addToQueue } = useSync();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => (client ? {
    full_name: client.full_name || '', phone: client.phone || '', email: client.email || '', address: client.address || '',
    is_business: !!client.is_business, fiscal_number: client.fiscal_number || '', unique_number: client.unique_number || '',
    vat_number: client.vat_number || '', siren: client.siren || '', country: client.country || '',
  } : { ...EMPTY, ...initial }));
  const french = taxCountry === 'FR';
  const set = key => e => setForm({ ...form, [key]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const workshopId = await resolveWorkshopId(isOnline);
      if (!workshopId) throw new Error(L('Nuk u gjet ID e ofiçinës. Lidhuni me internet.', 'Workshop ID not found. Please connect to the internet.', 'Identifiant du garage introuvable. Connectez-vous à Internet.'));

      // Business fields of the other country are kept as they are
      const biz = form.is_business;
      const payload = {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        is_business: biz,
        fiscal_number: biz ? form.fiscal_number.trim() : '',
        unique_number: biz ? form.unique_number.trim() : '',
        vat_number: biz ? form.vat_number.trim() : '',
        siren: biz ? form.siren.replace(/\s+/g, '') : '',
        country: form.country.trim(),
        workshop_id: workshopId,
      };
      const id = client?.id || crypto.randomUUID();

      if (!isOnline) {
        addToQueue('clients', client ? 'UPDATE' : 'INSERT', { id, ...payload });
        toast.info(L('Offline: u ruajt lokalisht, do të sinkronizohet.', 'Offline: saved locally, will sync.', 'Hors ligne : enregistré localement, sera synchronisé.'));
        onSaved({ ...client, id, ...payload, cars: client?.cars || [], created_at: client?.created_at || new Date().toISOString() }, true);
        return;
      }

      const { data, error } = client
        ? await supabase.from('clients').update(payload).eq('id', id).select().single()
        : await supabase.from('clients').insert([{ id, ...payload }]).select().single();
      if (error) throw error;
      toast.success(client
        ? L('Klienti u përditësua.', 'Client updated.', 'Client mis à jour.')
        : L('Klienti u shtua. Tani shtoni veturat e tij.', 'Client added. Now add their vehicles.', 'Client ajouté. Ajoutez maintenant ses véhicules.'));
      onSaved({ ...client, ...data, cars: client?.cars || [] }, false);
    } catch (error) {
      toast.error(L('Gabim gjatë ruajtjes: ', 'Save error: ', 'Erreur d’enregistrement : ') + error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card mb-5 max-w-3xl animate-fade-in">
      <div className="card-header">
        <h2 className="card-title">{client ? L('Ndrysho klientin', 'Edit client', 'Modifier le client') : L('Klient i ri', 'New client', 'Nouveau client')}</h2>
        <button type="button" onClick={onCancel} className="btn-icon" aria-label={L('Mbyll', 'Close', 'Fermer')}><X size={16} /></button>
      </div>
      <div className="p-4 md:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="sm:col-span-2 flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
          <input type="checkbox" className="h-4 w-4" checked={form.is_business}
            onChange={e => setForm({ ...form, is_business: e.target.checked })} />
          {french
            ? L('Klient biznes (SIREN dhe nr. TVA në faturë)', 'Business client (SIREN and VAT number on the invoice)', 'Client professionnel (SIREN et n° de TVA sur la facture)')
            : L('Klient biznes (për faturë të rregullt)', 'Business client (for regular invoices)', 'Client professionnel (pour factures numérotées)')}
        </label>
        <div className="sm:col-span-2">
          <label className="label">{form.is_business ? L('Emri i biznesit', 'Business name', 'Raison sociale') : L('Emri i plotë', 'Full name', 'Nom complet')} *</label>
          <input required autoFocus={!client} className="input" value={form.full_name} onChange={set('full_name')} />
        </div>
        <div>
          <label className="label">{L('Telefoni', 'Phone', 'Téléphone')}</label>
          <input type="tel" className="input" placeholder={french ? '+33 6 xx xx xx xx' : '+383 4x xxx xxx'} value={form.phone} onChange={set('phone')} />
        </div>
        <div>
          <label className="label">Email</label>
          <input type="email" className="input" value={form.email} onChange={set('email')} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">{L('Adresa', 'Address', 'Adresse')}</label>
          <input className="input" value={form.address} onChange={set('address')} />
        </div>
        <div>
          <label className="label">{L('Shteti', 'Country', 'Pays')}</label>
          <input className="input" placeholder={french ? 'France' : L('Kosovë', 'Kosovo', 'Kosovo')} value={form.country} onChange={set('country')} />
        </div>
        {form.is_business && (french ? (
          <>
            <div>
              <label className="label">SIREN</label>
              <input className="input font-code" inputMode="numeric" placeholder="123 456 789" value={form.siren} onChange={set('siren')} />
            </div>
            <div>
              <label className="label">{L('Nr. TVA (ndërkomunitar)', 'VAT number (intra-EU)', 'N° de TVA intracommunautaire')}</label>
              <input className="input font-code" placeholder="FR12345678901" value={form.vat_number} onChange={set('vat_number')} />
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="label">{L('Nr. fiskal', 'Fiscal number', 'Numéro fiscal')}</label>
              <input className="input font-code" value={form.fiscal_number} onChange={set('fiscal_number')} />
            </div>
            <div>
              <label className="label">{L('Nr. unik', 'Unique number (Nr. unik)', 'Numéro unique (Nr. unik)')}</label>
              <input className="input font-code" value={form.unique_number} onChange={set('unique_number')} />
            </div>
            <div>
              <label className="label">{L('Nr. TVSH', 'VAT number', 'N° de TVA')}</label>
              <input className="input font-code" value={form.vat_number} onChange={set('vat_number')} />
            </div>
          </>
        ))}
      </div>
      <div className="px-4 md:px-5 py-3 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn btn-secondary">{L('Anulo', 'Cancel', 'Annuler')}</button>
        <button type="submit" disabled={saving} className="btn btn-primary"><Check size={16} /> {L('Ruaj klientin', 'Save client', 'Enregistrer le client')}</button>
      </div>
    </form>
  );
}
