import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  Save, Upload, Loader2, Download, RotateCcw, FileJson, FileSpreadsheet,
  ShieldCheck, AlertTriangle, CheckCircle2, Package,
} from 'lucide-react';
import { useLanguage } from '../LanguageContext';
import { PageHeader, useToast } from '../components/ui';
import { formatDate } from '../lib/format';
import { currentLanguage } from '../lib/i18n';
import { FR_VAT_RATES, rememberWorkshopTax } from '../lib/tax';
import {
  createBackup, downloadBackup, createStockBackup, downloadStockBackup,
  getLastBackupAt, readBackupFile, restoreBackup, exportCSV, RESTORE_GROUPS,
} from '../lib/backup';
import { L } from '../lib/i18n';

const FISCAL_FIELDS = [
  'business_name', 'unique_number', 'fiscal_number', 'vat_number', 'email', 'website',
  'bank_name', 'bank_account_name', 'bank_account', 'siren', 'siret', 'legal_mentions',
];

const TABLE_LABELS = {
  en: {
    clients: 'Clients', cars: 'Vehicles', inventory: 'Stock items', services: 'Invoices / jobs',
    service_items: 'Invoice lines', expenses: 'Expenses', appointments: 'Appointments', inspections: 'Inspections',
  },
  al: {
    clients: 'Klientët', cars: 'Veturat', inventory: 'Artikujt në stok', services: 'Faturat / punët',
    service_items: 'Rreshtat e faturave', expenses: 'Shpenzimet', appointments: 'Terminet', inspections: 'Inspektimet',
  },
};

const GROUP_LABELS = {
  en: {
    clients: ['Clients & vehicles', 'Customer records and their cars'],
    inventory: ['Stock', 'Parts, part numbers, quantities and prices'],
    invoices: ['Invoices', 'Jobs with all their line items'],
    expenses: ['Expenses', 'Shop costs'],
    appointments: ['Appointments', 'Calendar bookings'],
    inspections: ['Inspections', 'Inspection reports'],
  },
  al: {
    clients: ['Klientët & veturat', 'Të dhënat e klientëve dhe veturat e tyre'],
    inventory: ['Stoku', 'Pjesët, numrat e pjesëve, sasitë dhe çmimet'],
    invoices: ['Faturat', 'Punët me të gjithë artikujt'],
    expenses: ['Shpenzimet', 'Kostot e ofiçinës'],
    appointments: ['Terminet', 'Rezervimet në kalendar'],
    inspections: ['Inspektimet', 'Raportet e inspektimit'],
  },
  fr: {
    clients: ['Clients et véhicules', 'Fiches clients et leurs véhicules'],
    inventory: ['Stock', 'Pièces, références, quantités et prix'],
    invoices: ['Factures', 'Interventions avec toutes leurs lignes'],
    expenses: ['Dépenses', 'Frais de l’atelier'],
    appointments: ['Rendez-vous', 'Réservations du calendrier'],
    inspections: ['Contrôles', 'Rapports de contrôle'],
  },
};

function Section({ title, description, children }) {
  return (
    <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-8 py-6 border-b border-gray-200 last:border-0">
      <div>
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      </div>
      <div className="lg:col-span-2">{children}</div>
    </section>
  );
}

function BackupRestore({ al }) {
  const toast = useToast();
  const lang = currentLanguage();
  const fileRef = useRef(null);

  const [busy, setBusy] = useState(null); // 'backup' | 'restore' | 'csv'
  const [progress, setProgress] = useState('');
  const [lastBackup, setLastBackup] = useState(getLastBackupAt());
  const [pending, setPending] = useState(null); // parsed backup waiting for confirmation
  const [groups, setGroups] = useState(RESTORE_GROUPS.map(g => g.key));
  const [result, setResult] = useState(null);

  const label = tb => TABLE_LABELS[lang][tb] || tb;

  async function handleBackup() {
    setBusy('backup'); setResult(null);
    try {
      const backup = await createBackup(tb => setProgress(`${L('Duke lexuar', 'Reading', 'Lecture')} ${label(tb).toLowerCase()}…`));
      downloadBackup(backup);
      setLastBackup(backup.created_at);
      const total = Object.values(backup.counts).reduce((a, b) => a + b, 0);
      toast.success(L(`Kopja rezervë u shkarkua (${total} rreshta).`, `Backup downloaded (${total} records).`, `Sauvegarde téléchargée (${total} enregistrements).`));
    } catch (err) {
      toast.error((L('Kopja rezervë dështoi: ', 'Backup failed: ', 'Échec de la sauvegarde : ')) + err.message);
    } finally {
      setBusy(null); setProgress('');
    }
  }

  async function handleStockBackup() {
    setBusy('stock'); setResult(null);
    try {
      const backup = await createStockBackup(() => setProgress(L('Duke lexuar stokun…', 'Reading stock…', 'Lecture du stock…')));
      downloadStockBackup(backup);
      const n = backup.counts.inventory || 0;
      toast.success(L(`Kopja e stokut u shkarkua (${n} artikuj).`, `Stock backup downloaded (${n} items).`, `Sauvegarde du stock téléchargée (${n} articles).`));
    } catch (err) {
      toast.error((L('Kopja e stokut dështoi: ', 'Stock backup failed: ', 'Échec de la sauvegarde du stock : ')) + err.message);
    } finally {
      setBusy(null); setProgress('');
    }
  }

  async function handleCSV(kind) {
    setBusy('csv');
    try {
      const backup = await createBackup(() => {});
      exportCSV(kind, backup);
    } catch (err) {
      toast.error((L('Eksporti dështoi: ', 'Export failed: ', 'Échec de l’export : ')) + err.message);
    } finally {
      setBusy(null);
    }
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setResult(null);
    try {
      const backup = await readBackupFile(file);
      setPending({ backup, fileName: file.name });
      // Pre-select only groups that actually have data in the file
      setGroups(RESTORE_GROUPS.filter(g => g.tables.some(tb => (backup.data[tb] || []).length > 0)).map(g => g.key));
    } catch (err) {
      const msgs = {
        INVALID_JSON: L('Skedari nuk është JSON i vlefshëm.', 'The file is not valid JSON.', 'Le fichier n’est pas un JSON valide.'),
        NOT_A_BACKUP: L('Ky skedar nuk është kopje rezervë e GarageData.', 'This file is not a GarageData backup.', 'Ce fichier n’est pas une sauvegarde GarageData.'),
        NEWER_VERSION: L('Kjo kopje është krijuar nga një version më i ri i aplikacionit.', 'This backup was made by a newer version of the app.', 'Cette sauvegarde provient d’une version plus récente de l’application.'),
      };
      toast.error(msgs[err.message] || err.message);
    }
  }

  async function handleRestore() {
    if (!pending || groups.length === 0) return;
    const ok = window.confirm(L('Të dhënat nga kopja do të shtohen dhe do të mbishkruajnë të dhënat ekzistuese me të njëjtin ID. Të dhënat e reja nuk fshihen. Vazhdo?', 'Records from the backup will be added and will overwrite existing records with the same ID. Newer records are not deleted. Continue?', 'Les enregistrements de la sauvegarde seront ajoutés et remplaceront ceux qui ont le même identifiant. Les enregistrements plus récents ne sont pas supprimés. Continuer ?'));
    if (!ok) return;

    setBusy('restore');
    try {
      const written = await restoreBackup(pending.backup, groups, tb => setProgress(`${L('Duke rikthyer', 'Restoring', 'Restauration')} ${label(tb).toLowerCase()}…`));
      setResult(written);
      setPending(null);
      toast.success(L('Rikthimi përfundoi.', 'Restore complete.', 'Restauration terminée.'));
    } catch (err) {
      toast.error((L('Rikthimi dështoi: ', 'Restore failed: ', 'Échec de la restauration : ')) + err.message);
    } finally {
      setBusy(null); setProgress('');
    }
  }

  const daysSince = lastBackup ? Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86400000) : null;
  const stale = daysSince === null || daysSince >= 7;

  return (
    <div className="space-y-4">
      {/* Status */}
      <div className={`flex items-start gap-3 rounded-md border px-3.5 py-3 text-sm ${stale ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
        {stale ? <AlertTriangle size={17} className="shrink-0 mt-px" /> : <ShieldCheck size={17} className="shrink-0 mt-px" />}
        <div>
          {lastBackup
            ? L(`Kopja e fundit në këtë pajisje: ${formatDate(lastBackup)} (${daysSince === 0 ? 'sot' : `para ${daysSince} ditësh`}).`,
                `Last backup on this device: ${formatDate(lastBackup)} (${daysSince === 0 ? 'today' : `${daysSince} day${daysSince === 1 ? '' : 's'} ago`}).`,
                `Dernière sauvegarde sur cet appareil : ${formatDate(lastBackup)} (${daysSince === 0 ? 'aujourd’hui' : `il y a ${daysSince} jour${daysSince === 1 ? '' : 's'}`}).`)
            : (L('Nuk është bërë asnjë kopje rezervë nga kjo pajisje.', 'No backup has been made from this device yet.', 'Aucune sauvegarde n’a encore été faite depuis cet appareil.'))}
          {stale && <span className="block mt-0.5 text-amber-800">{L('Rekomandohet një kopje rezervë çdo javë.', 'We recommend making a backup every week.', 'Nous vous conseillons une sauvegarde chaque semaine.')}</span>}
        </div>
      </div>

      {/* Backup */}
      <div className="card">
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 shrink-0 flex items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-gray-500"><FileJson size={18} /></div>
            <div>
              <p className="text-sm font-medium text-gray-900">{L('Kopje rezervë e plotë', 'Full backup', 'Sauvegarde complète')}</p>
              <p className="text-sm text-gray-500">{L('Stoku, klientët, veturat, faturat, shpenzimet, terminet dhe inspektimet në një skedar .json.', 'Stock, clients, vehicles, invoices, expenses, appointments and inspections in one .json file.', 'Stock, clients, véhicules, factures, dépenses, rendez-vous et contrôles dans un seul fichier .json.')}</p>
            </div>
          </div>
          <button onClick={handleBackup} disabled={!!busy} className="btn btn-primary shrink-0">
            {busy === 'backup' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            {L('Shkarko kopjen', 'Download backup', 'Télécharger la sauvegarde')}
          </button>
        </div>
        <div className="px-4 py-3 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 shrink-0 flex items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-gray-500"><Package size={18} /></div>
            <div>
              <p className="text-sm font-medium text-gray-900">{L('Vetëm stoku (.json)', 'Stock only (.json)', 'Stock uniquement (.json)')}</p>
              <p className="text-sm text-gray-500">{L('Një skedar i vogël vetëm me stokun, që mund të rikthehet në një llogari tjetër.', 'A small file with just your stock, that can be restored into another account.', 'Un petit fichier avec seulement votre stock, restaurable dans un autre compte.')}</p>
            </div>
          </div>
          <button onClick={handleStockBackup} disabled={!!busy} className="btn btn-secondary shrink-0">
            {busy === 'stock' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            {L('Shkarko stokun', 'Download stock', 'Télécharger le stock')}
          </button>
        </div>
        <div className="px-4 py-3 border-t border-gray-200 bg-gray-50 flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500 mr-1 flex items-center gap-1.5"><FileSpreadsheet size={14} /> {L('Eksporto për Excel (CSV, jo për rikthim):', 'Export for Excel (CSV, not for restore):', 'Export pour Excel (CSV, non restaurable) :')}</span>
          <button onClick={() => handleCSV('inventory')} disabled={!!busy} className="btn btn-secondary btn-sm">{L('Stoku', 'Stock', 'Stock')}</button>
          <button onClick={() => handleCSV('clients')} disabled={!!busy} className="btn btn-secondary btn-sm">{L('Klientët', 'Clients', 'Clients')}</button>
          <button onClick={() => handleCSV('invoices')} disabled={!!busy} className="btn btn-secondary btn-sm">{L('Faturat', 'Invoices', 'Factures')}</button>
          {busy === 'csv' && <Loader2 size={14} className="animate-spin text-gray-400" />}
        </div>
      </div>

      {/* Restore */}
      <div className="card">
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 shrink-0 flex items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-gray-500"><RotateCcw size={18} /></div>
            <div>
              <p className="text-sm font-medium text-gray-900">{L('Rikthe nga kopja', 'Restore from backup', 'Restaurer une sauvegarde')}</p>
              <p className="text-sm text-gray-500">{L('Zgjidh një skedar kopjeje dhe çfarë dëshiron të rikthesh.', 'Choose a backup file and what you want to restore.', 'Choisissez un fichier de sauvegarde et ce que vous voulez restaurer.')}</p>
            </div>
          </div>
          <button onClick={() => fileRef.current?.click()} disabled={!!busy} className="btn btn-secondary shrink-0">
            <Upload size={16} /> {L('Zgjidh skedarin', 'Choose file', 'Choisir un fichier')}
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json,application/octet-stream,text/plain,text/json" className="hidden" onChange={handleFile} />
        </div>

        {pending && (
          <div className="border-t border-gray-200 p-4 space-y-4 animate-fade-in">
            <div className="text-sm">
              <p className="font-medium text-gray-900 break-all">{pending.fileName}</p>
              <p className="text-gray-500">
                {pending.backup.workshop?.name ? `${pending.backup.workshop.name} · ` : ''}
                {L('krijuar më', 'created', 'créée le')} {formatDate(pending.backup.created_at)}{' '}
                {new Date(pending.backup.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {RESTORE_GROUPS.map(g => {
                const count = (pending.backup.data[g.tables[0]] || []).length;
                const [title, desc] = GROUP_LABELS[lang][g.key];
                const checked = groups.includes(g.key);
                return (
                  <label key={g.key} className={`flex items-start gap-3 rounded-md border px-3 py-2.5 cursor-pointer transition-colors ${checked ? 'border-blue-300 bg-blue-50/50' : 'border-gray-200 hover:bg-gray-50'} ${count === 0 ? 'opacity-50' : ''}`}>
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 rounded-sm border-gray-300 accent-blue-600"
                      checked={checked}
                      disabled={count === 0}
                      onChange={e => setGroups(e.target.checked ? [...groups, g.key] : groups.filter(k => k !== g.key))}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-gray-900">{title}</span>
                        <span className="text-xs font-mono text-gray-500">{count}</span>
                      </span>
                      <span className="block text-xs text-gray-500">{desc}</span>
                    </span>
                  </label>
                );
              })}
            </div>

            <p className="text-xs text-gray-500">
              {L('Rikthimi shton të dhënat që mungojnë dhe mbishkruan ato që ekzistojnë me të njëjtin ID. Asgjë e krijuar pas kopjes nuk fshihet. Faturat rikthehen bashkë me veturat dhe klientët e tyre.', 'Restore adds missing records and overwrites records with the same ID. Nothing created after the backup is deleted. Invoices are restored together with their vehicles and clients.', 'La restauration ajoute les enregistrements manquants et remplace ceux qui ont le même identifiant. Rien de ce qui a été créé après la sauvegarde n’est supprimé. Les factures sont restaurées avec leurs véhicules et leurs clients.')}
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button onClick={() => setPending(null)} disabled={busy === 'restore'} className="btn btn-secondary">{L('Anulo', 'Cancel', 'Annuler')}</button>
              <button onClick={handleRestore} disabled={!!busy || groups.length === 0} className="btn btn-primary">
                {busy === 'restore' ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
                {L('Rikthe të zgjedhurat', 'Restore selected', 'Restaurer la sélection')}
              </button>
            </div>
          </div>
        )}

        {result && (
          <div className="border-t border-gray-200 p-4 text-sm animate-fade-in">
            <p className="flex items-center gap-2 font-medium text-emerald-700"><CheckCircle2 size={16} /> {L('U rikthyen:', 'Restored:', 'Restauré :')}</p>
            <ul className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-1 text-gray-600">
              {Object.entries(result).map(([tb, n]) => (
                <li key={tb} className="flex justify-between gap-2"><span>{label(tb)}</span><span className="font-mono">{n}</span></li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {progress && <p className="text-xs text-gray-500 flex items-center gap-2"><Loader2 size={12} className="animate-spin" /> {progress}</p>}
    </div>
  );
}

export default function Settings() {
  const { language } = useLanguage();
  const al = language === 'al';
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workshopId, setWorkshopId] = useState(null);
  const [formData, setFormData] = useState({
    name: '', address: '', phone: '', country: '', currency: '€', logo_url: '', vat_rate: 0,
    tax_country: 'XK', vat_franchise: false,
    ...Object.fromEntries(FISCAL_FIELDS.map(k => [k, ''])),
  });
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);

  useEffect(() => { fetchSettings(); }, []);

  useEffect(() => {
    if (!logoFile) { setLogoPreview(null); return; }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  async function fetchSettings() {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: workshop, error } = await supabase.from('workshops').select('*').eq('owner_id', user.id).single();
      if (error) throw error;
      if (workshop) {
        setWorkshopId(workshop.id);
        setFormData({
          name: workshop.name || '', address: workshop.address || '', phone: workshop.phone || '',
          country: workshop.country || '', currency: workshop.currency || '€', logo_url: workshop.logo_url || '',
          vat_rate: workshop.vat_rate || 0,
          tax_country: workshop.tax_country || 'XK', vat_franchise: !!workshop.vat_franchise,
          ...Object.fromEntries(FISCAL_FIELDS.map(k => [k, workshop[k] || ''])),
        });
      }
    } catch (error) { console.error(error); } finally { setLoading(false); }
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      let finalLogoUrl = formData.logo_url;
      if (logoFile) {
        const { data: { user } } = await supabase.auth.getUser();
        const fileName = `${user.id}-${Date.now()}.${logoFile.name.split('.').pop()}`;
        const { error: uploadError } = await supabase.storage.from('logos').upload(fileName, logoFile);
        if (uploadError) throw uploadError;
        finalLogoUrl = supabase.storage.from('logos').getPublicUrl(fileName).data.publicUrl;
      }
      const { error } = await supabase.from('workshops').update({
        name: formData.name, address: formData.address, phone: formData.phone,
        country: formData.country, currency: formData.currency, logo_url: finalLogoUrl, vat_rate: formData.vat_rate,
        tax_country: formData.tax_country, vat_franchise: formData.tax_country === 'FR' && formData.vat_franchise,
        ...Object.fromEntries(FISCAL_FIELDS.map(k => [k, formData[k].trim()])),
      }).eq('id', workshopId);
      if (error) throw error;
      setFormData(f => ({ ...f, logo_url: finalLogoUrl }));
      setLogoFile(null);
      rememberWorkshopTax(formData);
      toast.success(L('Cilësimet u ruajtën.', 'Settings saved.', 'Paramètres enregistrés.'));
    } catch (error) {
      toast.error((L('Gabim gjatë ruajtjes: ', 'Error saving settings: ', 'Erreur lors de l’enregistrement des paramètres : ')) + error.message);
    } finally { setSaving(false); }
  }

  const set = key => e => setFormData({ ...formData, [key]: e.target.value });
  const french = formData.tax_country === 'FR';

  return (
    <div className="page max-w-5xl">
      <PageHeader
        title={L('Cilësimet', 'Settings', 'Paramètres')}
        subtitle={L('Të dhënat e biznesit, logoja dhe kopjet rezervë.', 'Business details, branding and backups.', 'Informations de l’entreprise, logo et sauvegardes.')}
      />

      {loading ? (
        <div className="space-y-3"><div className="skeleton h-5 w-40" /><div className="skeleton h-9 w-full" /><div className="skeleton h-9 w-full" /></div>
      ) : (
        <>
          <form onSubmit={handleSave}>
            <Section title={L('Logoja', 'Branding', 'Identité visuelle')} description={L('Shfaqet në faturat dhe raportet tuaja.', 'Shown on your invoices and reports.', 'Affiché sur vos factures et rapports.')}>
              <div className="flex items-center gap-4">
                <div className="h-20 w-20 shrink-0 rounded-md border border-gray-200 bg-white flex items-center justify-center overflow-hidden">
                  {logoPreview || formData.logo_url
                    ? <img src={logoPreview || formData.logo_url} alt="Logo" className="h-full w-full object-contain p-1" />
                    : <span className="text-xs text-gray-400">{L('Pa logo', 'No logo', 'Aucun logo')}</span>}
                </div>
                <div className="min-w-0">
                  <label className="btn btn-secondary cursor-pointer">
                    <Upload size={16} /> {L('Ngarko logon', 'Upload logo', 'Ajouter un logo')}
                    <input type="file" className="hidden" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => { const f = e.target.files[0]; if (f && f.size > 2 * 1024 * 1024) { toast.error(L('Logoja duhet të jetë më e vogël se 2 MB.', 'The logo must be smaller than 2 MB.', 'Le logo doit faire moins de 2 Mo.')); e.target.value = ''; return; } setLogoFile(f); }} />
                  </label>
                  <p className="mt-1.5 text-xs text-gray-500 truncate">{logoFile ? logoFile.name : 'PNG / JPG, ' + (L('mundësisht me sfond transparent', 'ideally with a transparent background', 'idéalement sur fond transparent'))}</p>
                </div>
              </div>
            </Section>

            <Section
              title={L('Shteti dhe taksat', 'Country & taxes', 'Pays et fiscalité')}
              description={L('Rregullat e TVSH-së dhe të faturimit për këtë biznes. Faturat ekzistuese nuk ndryshojnë. Gjuha zgjidhet veç, në menu.', 'VAT and invoicing rules for this business. Existing invoices do not change. The language is chosen separately, in the menu.', 'Règles de TVA et de facturation de cette entreprise. Les factures existantes ne changent pas. La langue se choisit à part, dans le menu.')}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup">
                {[
                  ['XK', L('Kosovë', 'Kosovo', 'Kosovo'), L('TVSH dhe faturat si deri tani', 'VAT and invoices as before', 'TVA et factures comme jusqu’à présent')],
                  ['FR', L('Francë', 'France', 'France'), L('TVA franceze, SIREN/SIRET, HT · TVA · TTC', 'French VAT, SIREN/SIRET, HT · TVA · TTC', 'TVA française, SIREN/SIRET, HT · TVA · TTC')],
                ].map(([code, name, hint]) => (
                  <label key={code} className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 ${formData.tax_country === code ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600' : 'border-gray-200 hover:bg-gray-50'}`}>
                    <input type="radio" name="tax_country" className="mt-1" checked={formData.tax_country === code}
                      onChange={() => setFormData(f => ({ ...f, tax_country: code, ...(code === 'FR' ? { currency: '€' } : {}) }))} />
                    <span><span className="block text-sm font-medium text-gray-900">{name}</span><span className="block text-xs text-gray-500">{hint}</span></span>
                  </label>
                ))}
              </div>

              {french ? (
                <div className="mt-4 space-y-3">
                  <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer select-none">
                    <input type="checkbox" className="mt-0.5 h-4 w-4" checked={formData.vat_franchise}
                      onChange={e => setFormData(f => ({ ...f, vat_franchise: e.target.checked }))} />
                    <span>
                      <span className="font-medium text-gray-900">Franchise en base de TVA</span>
                      <span className="block text-xs text-gray-500">{L('Biznesi nuk faturon TVA. Në faturë shkruhet “TVA non applicable, art. 293 B du CGI”.', 'The business does not charge VAT. The invoice says “TVA non applicable, art. 293 B du CGI”.', 'L’entreprise ne facture pas la TVA. La facture porte la mention « TVA non applicable, art. 293 B du CGI ».')}</span>
                    </span>
                  </label>
                  <div className="overflow-hidden rounded-md border border-gray-200">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{L('Kategoria', 'Category', 'Catégorie')}</th>
                          <th>{L('Në faturë', 'On the invoice', 'Sur la facture')}</th>
                          <th className="text-right">TVA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {FR_VAT_RATES.map(r => (
                          <tr key={r.key}>
                            <td className="text-gray-900">{L(r.sq, r.en, r.fr)}</td>
                            <td className="text-gray-600">{r.line === 'labor' ? L('Punë dore', 'Labour', 'Main-d’œuvre') : L('Pjesë', 'Parts', 'Pièces')}</td>
                            <td className="text-right font-mono">{formData.vat_franchise ? '—' : `${r.rate}%`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-gray-500">{L('Normat standarde të Francës metropolitane. Çmimet në punë shënohen pa TVSH (HT).', 'Standard rates for metropolitan France. Prices on jobs are entered without VAT (HT).', 'Taux normaux de France métropolitaine. Les prix des interventions sont saisis hors taxes (HT).')}</p>
                </div>
              ) : (
                <div className="mt-4 max-w-xs">
                  <label className="label">{L('TVSH', 'VAT rate', 'Taux de TVA')}</label>
                  <select className="input" value={formData.vat_rate} onChange={set('vat_rate')}>
                    <option value="0">0% — {L('nën pragun e TVSH-së', 'below VAT threshold', 'sous le seuil de TVA')}</option>
                    <option value="8">8% — {L('normë e reduktuar', 'reduced rate', 'taux réduit')}</option>
                    <option value="18">18% — {L('normë standarde (Kosovë)', 'standard rate (Kosovo)', 'taux normal (Kosovo)')}</option>
                  </select>
                </div>
              )}
            </Section>

            <Section title={L('Të dhënat e biznesit', 'Business details', 'Informations de l’entreprise')} description={L('Këto të dhëna shfaqen në krye të faturës.', 'These details appear at the top of every invoice.', 'Ces informations figurent en haut de chaque facture.')}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="label">{L('Emri i ofiçinës', 'Workshop name', 'Nom du garage')}</label>
                  <input required className="input" value={formData.name} onChange={set('name')} />
                </div>
                <div>
                  <label className="label">{L('Telefoni', 'Phone', 'Téléphone')}</label>
                  <input className="input" placeholder={french ? '+33 …' : '+383 …'} value={formData.phone} onChange={set('phone')} />
                </div>
                <div>
                  <label className="label">{L('Adresa', 'Address', 'Adresse')}</label>
                  <input className="input" value={formData.address} onChange={set('address')} />
                </div>
                <div>
                  <label className="label">{L('Monedha', 'Currency', 'Devise')}</label>
                  <select className="input" value={formData.currency} onChange={set('currency')}>
                    <option value="€">EUR (€)</option><option value="$">USD ($)</option><option value="£">GBP (£)</option><option value="L">ALL (L)</option>
                  </select>
                </div>
              </div>

              <p className="section-label mt-6">{french ? L('Të dhënat ligjore në faturë (Francë)', 'Legal details on the invoice (France)', 'Mentions obligatoires sur la facture') : L('Për faturë të rregullt', 'For regular (fiscal) invoices', 'Pour les factures numérotées (fiscales)')}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="label">{L('Emri i biznesit (i regjistruar)', 'Registered business name', 'Raison sociale enregistrée')}</label>
                  <input className="input" placeholder={L('p.sh. Alton Islami BI', 'e.g. Alton Islami BI', 'ex. Garage Martin SARL')} value={formData.business_name} onChange={set('business_name')} />
                </div>
                {french ? (
                  <>
                    <div>
                      <label className="label">SIREN</label>
                      <input className="input font-code" inputMode="numeric" placeholder="123 456 789" value={formData.siren} onChange={set('siren')} />
                    </div>
                    <div>
                      <label className="label">SIRET</label>
                      <input className="input font-code" inputMode="numeric" placeholder="123 456 789 00012" value={formData.siret} onChange={set('siret')} />
                    </div>
                    <div>
                      <label className="label">{L('Nr. TVA (ndërkomunitar)', 'VAT number (intra-EU)', 'N° de TVA intracommunautaire')}</label>
                      <input className="input font-code" placeholder="FR12345678901" value={formData.vat_number} onChange={set('vat_number')} />
                      {formData.vat_franchise && <p className="mt-1 text-xs text-gray-500">{L('Me franchise en base zakonisht nuk keni nr. TVA; lëreni bosh.', 'Under the franchise en base you usually have no VAT number; leave it empty.', 'En franchise en base, vous n’avez généralement pas de n° de TVA : laissez vide.')}</p>}
                    </div>
                    <div className="md:col-span-2">
                      <label className="label">{L('Mentione ligjore (forma juridike, kapitali, RCS / RM)', 'Legal mentions (legal form, share capital, RCS / RM)', 'Mentions légales (forme juridique, capital, RCS / RM)')}</label>
                      <textarea rows="2" className="input" placeholder={L('p.sh. SARL au capital de 5 000 € · RCS Lyon 123 456 789', 'e.g. SARL au capital de 5 000 € · RCS Lyon 123 456 789', 'ex. SARL au capital de 5 000 € · RCS Lyon 123 456 789')}
                        value={formData.legal_mentions} onChange={set('legal_mentions')} />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="label">{L('Nr. unik', 'Unique number (Nr. unik)', 'Numéro unique (Nr. unik)')}</label>
                      <input className="input font-code" value={formData.unique_number} onChange={set('unique_number')} />
                    </div>
                    <div>
                      <label className="label">{L('Nr. fiskal', 'Fiscal number', 'Numéro fiscal')}</label>
                      <input className="input font-code" value={formData.fiscal_number} onChange={set('fiscal_number')} />
                    </div>
                    <div>
                      <label className="label">{L('Nr. TVSH', 'VAT number', 'N° de TVA')}</label>
                      <input className="input font-code" value={formData.vat_number} onChange={set('vat_number')} />
                    </div>
                  </>
                )}
                <div>
                  <label className="label">Email</label>
                  <input type="email" className="input" value={formData.email} onChange={set('email')} />
                </div>
                <div>
                  <label className="label">{L('Uebfaqja', 'Website', 'Site web')}</label>
                  <input className="input" placeholder="www…" value={formData.website} onChange={set('website')} />
                </div>
                <div>
                  <label className="label">{L('Emri i bankës', 'Bank name', 'Nom de la banque')}</label>
                  <input className="input" value={formData.bank_name} onChange={set('bank_name')} />
                </div>
                <div>
                  <label className="label">{L('Emri i llogarisë', 'Account name', 'Titulaire du compte')}</label>
                  <input className="input" value={formData.bank_account_name} onChange={set('bank_account_name')} />
                </div>
                <div>
                  <label className="label">{L('Nr. i llogarisë', 'Account number', 'Numéro de compte (IBAN)')}</label>
                  <input className="input font-code" value={formData.bank_account} onChange={set('bank_account')} />
                </div>
              </div>
              <div className="mt-5 flex justify-end">
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {L('Ruaj ndryshimet', 'Save changes', 'Enregistrer les modifications')}
                </button>
              </div>
            </Section>
          </form>

          <Section
            title={L('Kopja rezervë & rikthimi', 'Backup & restore', 'Sauvegarde et restauration')}
            description={L('Shkarko një kopje të të gjitha të dhënave dhe ruaje në kompjuter, USB ose Google Drive. Me të mund t’i rikthesh stokun, klientët dhe faturat.', 'Download a copy of all your data and keep it on your computer, a USB stick or Google Drive. Use it to bring back stock, clients and invoices.', 'Téléchargez une copie de toutes vos données et gardez-la sur votre ordinateur, une clé USB ou Google Drive. Elle permet de récupérer le stock, les clients et les factures.')}
          >
            <BackupRestore al={al} />
          </Section>
        </>
      )}
    </div>
  );
}
