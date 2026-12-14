import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Printer, ArrowLeft, MessageCircle, FileCheck2, Hash, Trash2 } from 'lucide-react';
import { ChangeNumberDialog, DeleteRegularDialog, ConvertToNormalDialog } from '../components/RegularInvoiceDialogs';
import { useSync } from '../contexts/SyncContext'; 
import { useLanguage } from '../LanguageContext'; // SHTUAR: Importo Context-in e gjuhës
import { translations } from '../translations';
import { useToast } from '../components/ui';
import { formatMoney, formatDate, invoiceNumber } from '../lib/format';
import { vehicleName } from '../lib/vehicle';
import { fileName, usePrintTitle } from '../lib/print';
import { L } from '../lib/i18n';
import { isFrenchRegime, frenchTotals } from '../lib/tax';
import FrenchInvoice from '../components/FrenchInvoice';

export default function Invoice() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isOnline, addToQueue } = useSync();

  // SHTUAR: Lexo gjuhën dhe fjalorin
  const { language } = useLanguage();
  const t = translations[language] || translations.en;
  const toast = useToast();
  const al = language === 'al';

  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState('€');
  const [vatRate, setVatRate] = useState(0);
  const [regular, setRegular] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [dialog, setDialog] = useState(null); // 'number' | 'delete'

  function applyInvoice(data) {
    setInvoice(data);
    setRegular(!!data.is_regular_invoice);
    setPaymentMethod(data.payment_method || '');
  }

  useEffect(() => {
    async function fetchInvoice() {
      setLoading(true);

      if (!isOnline) {
        const cachedInvoice = localStorage.getItem(`sonic_invoice_${id}`);
        if (cachedInvoice) {
          const parsedData = JSON.parse(cachedInvoice);
          applyInvoice(parsedData);
          setCurrency(parsedData.workshops?.currency || '€');
          setVatRate(Number(parsedData.workshops?.vat_rate || 0));
        } else {
          toast.error(L('Jeni offline dhe kjo faturë nuk është ruajtur ende në pajisje.', "You are offline and this invoice hasn't been cached yet.", "Vous êtes hors ligne et cette facture n’est pas encore enregistrée sur l’appareil."));
        }
        setLoading(false);
        return;
      }

      try {
        const { data: { user } } = await supabase.auth.getUser();
        const { data: profile } = await supabase.from('profiles').select('workshop_id').eq('id', user.id).single();

        if (profile) {
          const { data: shop } = await supabase.from('workshops').select('*').eq('id', profile.workshop_id).single();
          setCurrency(shop?.currency || '€');
          setVatRate(Number(shop?.vat_rate || 0)); 

          const { data, error } = await supabase
            .from('services')
            .select(`*, workshops ( * ), cars ( make, model, year, plate, vin, clients ( * ) ), service_items ( description, category, price, quantity, unit )`)
            .eq('id', id).single();

          if (!error && data) {
            applyInvoice(data);
            localStorage.setItem(`sonic_invoice_${id}`, JSON.stringify(data));
          }
        }
      } catch (error) {
        console.error("Fetch error:", error);
      }
      setLoading(false);
    }
    fetchInvoice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isOnline]);

  // PDF file name starts with the client, so saved invoices are easy to find
  usePrintTitle(invoice && fileName(
    invoice.cars?.clients?.full_name || (L('Klient', 'Client', 'Client')),
    `${L('Fatura', 'Invoice', 'Facture')} ${invoiceNumber(invoice).replace(/^#/, '')}`,
    invoice.cars?.plate,
    formatDate(invoice.service_date || invoice.created_at),
  ));

  if (loading) return (
    <div className="page max-w-4xl space-y-3">
      <div className="skeleton h-8 w-40" /><div className="skeleton h-96 w-full" />
    </div>
  );
  if (!invoice) return (
    <div className="page max-w-4xl">
      <div className="card empty-state">{L('Fatura nuk u gjet ose jeni offline.', 'Invoice not found or you are offline.', 'Facture introuvable ou vous êtes hors ligne.')}</div>
    </div>
  );

  const shop = invoice.workshops;
  const car = invoice.cars;
  const client = car?.clients;
  const items = invoice.service_items || [];
  const money = v => formatMoney(v, currency);

  const subtotal = items.reduce((sum, item) => sum + (Number(item.price) * Number(item.quantity || 1)), 0);
  const discount = Number(invoice.discount || 0);
  const afterDiscount = subtotal - discount;
  const vatAmount = afterDiscount * (vatRate / 100);
  const total = afterDiscount + vatAmount;
  // Invoices keep the tax rules they were created under (none = Kosovo layout, as before)
  const regime = invoice.tax_regime || 'XK';
  const french = isFrenchRegime(regime);
  const frTotals = french ? frenchTotals(items, discount, regime) : null;
  const amountDue = french ? frTotals.totalTTC : total;

  function sendWhatsApp() {
    if (!client?.phone) return toast.error(L('Ky klient nuk ka numër telefoni.', 'This client has no phone number saved.', 'Ce client n’a pas de numéro de téléphone enregistré.'));
    const text = L(`Përshëndetje ${client.full_name}, vetura juaj (${vehicleName(car?.make, car?.model)} – ${car?.plate}) është gati. Fatura ${invoiceNumber(invoice)}: ${money(amountDue)}. Faleminderit që zgjodhët ${shop?.name}!`, `Hello ${client.full_name}, your vehicle (${vehicleName(car?.make, car?.model)} – ${car?.plate}) is ready. Invoice ${invoiceNumber(invoice)}: ${money(amountDue)}. Thank you for choosing ${shop?.name}!`, `Bonjour ${client.full_name}, votre véhicule (${vehicleName(car?.make, car?.model)} – ${car?.plate}) est prêt. Facture ${invoiceNumber(invoice)} : ${money(amountDue)}. Merci d’avoir choisi ${shop?.name} !`);
    let phone = client.phone.replace(/\D/g, '');
    if (phone.startsWith('00')) phone = phone.slice(2);
    else if (phone.startsWith('0')) phone = '383' + phone.slice(1); // local Kosovo number
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  }

  // Saves an invoice field (regular flag / payment method) and keeps the offline cache in sync
  async function saveField(field, value) {
    let updated = { ...invoice, [field]: value };
    if (!isOnline) {
      addToQueue('services', 'UPDATE', { id, [field]: value });
    } else {
      // The database assigns the regular number, so read it back
      const { data, error } = await supabase.from('services').update({ [field]: value }).eq('id', id)
        .select('is_regular_invoice, regular_number, regular_seq, regular_period').single();
      if (error) {
        toast.error((L('Gabim gjatë ruajtjes: ', 'Error saving: ', 'Erreur d’enregistrement : ')) + error.message);
        return false;
      }
      updated = { ...updated, ...data };
    }
    setInvoice(updated);
    localStorage.setItem(`sonic_invoice_${id}`, JSON.stringify(updated));
    return true;
  }

  async function toggleRegular() {
    if (regular && invoice.regular_number) return setDialog('normal');
    if (!regular && !window.confirm(L('Kjo faturë do të marrë numrin e radhës së faturave të rregullta. Vazhdo?', 'This invoice will get the next regular invoice number. Continue?', 'Cette facture recevra le prochain numéro de facture numérotée. Continuer ?'))) return;
    const next = !regular;
    if (await saveField('is_regular_invoice', next)) setRegular(next);
  }

  async function changePayment(e) {
    const value = e.target.value;
    if (await saveField('payment_method', value || null)) setPaymentMethod(value);
  }

  const PAYMENT_LABELS = {
    cash: L('Cash', 'Cash', 'Espèces'),
    bank: L('Transfer bankar', 'Bank transfer', 'Virement bancaire'),
    card: L('Kartelë', 'Card', 'Carte bancaire'),
  };
  const paymentLabel = PAYMENT_LABELS[paymentMethod] || paymentMethod;

  const buyerRows = [
    ...(client?.is_business ? [
      [L('Nr. fiskal', 'Fiscal no.', 'N° fiscal'), client?.fiscal_number, true],
      [L('Nr. unik', 'Unique no.', 'N° unique'), client?.unique_number, true],
      [L('Nr. TVSH', 'VAT no.', 'N° de TVA'), client?.vat_number, true],
    ] : []),
    [L('Adresa', 'Address', 'Adresse'), client?.address],
    [L('Shteti', 'Country', 'Pays'), client?.country],
    [L('Telefoni', 'Phone', 'Téléphone'), client?.phone],
  ];

  const unit = u => (u === 'pcs' || !u ? L('copë', 'pcs', 'pce') : u === 'hr' ? L('orë', 'hr', 'h') : u);

  return (
    <div className="page max-w-4xl print:p-0 print:max-w-none">
      {dialog === 'number' && (
        <ChangeNumberDialog invoice={invoice} al={al} isOnline={isOnline} onClose={() => setDialog(null)}
          onChanged={changes => {
            const updated = { ...invoice, ...changes };
            setInvoice(updated);
            localStorage.setItem(`sonic_invoice_${id}`, JSON.stringify(updated));
            setDialog(null);
          }} />
      )}
      {dialog === 'normal' && (
        <ConvertToNormalDialog invoice={invoice} al={al} isOnline={isOnline} onClose={() => setDialog(null)}
          onConverted={() => {
            const updated = { ...invoice, is_regular_invoice: false, regular_number: null, regular_seq: null, regular_period: null };
            setInvoice(updated);
            setRegular(false);
            localStorage.setItem(`sonic_invoice_${id}`, JSON.stringify(updated));
            setDialog(null);
          }} />
      )}
      {dialog === 'delete' && (
        <DeleteRegularDialog invoice={invoice} al={al} isOnline={isOnline} onClose={() => setDialog(null)}
          onDeleted={() => { localStorage.removeItem(`sonic_invoice_${id}`); navigate('/invoices'); }} />
      )}
      <div className="mb-4 flex flex-col sm:flex-row justify-between gap-2 print:hidden">
        <button onClick={() => navigate(-1)} className="btn btn-ghost -ml-2 self-start">
          <ArrowLeft size={16} /> {L('Kthehu', 'Back', 'Retour')}
        </button>
        <div className="flex flex-wrap gap-2">
          <button onClick={toggleRegular} className={`btn ${regular ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={regular}
            title={L('Faturë e rregullt me numrin fiskal dhe të dhënat e biznesit', 'Regular invoice with fiscal number and business details', 'Facture numérotée avec numéro fiscal et coordonnées de l’entreprise')}>
            <FileCheck2 size={16} /> {L('Faturë e rregullt', 'Regular invoice', 'Facture numérotée')}
          </button>
          <select className="input !w-auto" value={paymentMethod} onChange={changePayment} aria-label={L('Metoda e pagesës', 'Payment method', 'Mode de paiement')}>
            <option value="">{L('Metoda e pagesës…', 'Payment method…', 'Mode de paiement…')}</option>
            {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {invoice.regular_number && (
            <>
              <button onClick={() => setDialog('number')} className="btn btn-secondary" title={L('Ndrysho numrin e faturës', 'Change invoice number', 'Modifier le numéro de facture')}>
                <Hash size={16} /> {L('Ndrysho numrin', 'Change number', 'Modifier le numéro')}
              </button>
              <button onClick={() => setDialog('delete')} className="btn-icon-danger" title={L('Fshi faturën', 'Delete invoice', 'Supprimer la facture')}>
                <Trash2 size={16} />
              </button>
            </>
          )}
          <button onClick={sendWhatsApp} className="btn btn-secondary"><MessageCircle size={16} /> WhatsApp</button>
          <button onClick={() => window.print()} className="btn btn-primary"><Printer size={16} /> {L('Printo / PDF', 'Print / PDF', 'Imprimer / PDF')}</button>
        </div>
      </div>

      {french ? (
        <FrenchInvoice invoice={invoice} shop={shop} client={client} car={car} items={items} totals={frTotals} regime={regime}
          money={money} unit={unit} paymentLabel={paymentLabel}
          number={regular && !invoice.regular_number ? L('Numri jepet pas sinkronizimit', 'Number assigned after sync', 'Numéro attribué après synchronisation') : invoiceNumber(invoice)} />
      ) : (
      <div className="bg-white border border-gray-200 rounded-lg p-6 md:p-10 print:border-0 print:rounded-none print:p-0">
        <div className="flex flex-col sm:flex-row justify-between items-start gap-6 pb-6 border-b border-gray-200">
          <div className="flex items-start gap-4">
            {shop?.logo_url && <img src={shop.logo_url} alt="" className="h-14 w-14 object-contain" />}
            <div>
              <p className="text-base font-semibold text-gray-900">{shop?.name}</p>
              {shop?.address && <p className="text-sm text-gray-500">{shop.address}</p>}
              {shop?.phone && <p className="text-sm text-gray-500">{shop.phone}</p>}
              {regular && (
                <>
                  {shop?.website && <p className="text-sm text-gray-500">{shop.website}</p>}
                  {shop?.email && <p className="text-sm text-gray-500">{shop.email}</p>}
                  {shop?.business_name && <p className="text-sm text-gray-500">{L('Emri i biznesit', 'Business name', 'Raison sociale')}: {shop.business_name}</p>}
                  {shop?.unique_number && <p className="text-sm text-gray-500">{L('Nr. unik', 'Unique no.', 'N° unique')}: <span className="font-code">{shop.unique_number}</span></p>}
                  {shop?.fiscal_number && <p className="text-sm text-gray-500">{L('Nr. fiskal', 'Fiscal no.', 'N° fiscal')}: <span className="font-code">{shop.fiscal_number}</span></p>}
                  {shop?.vat_number && <p className="text-sm text-gray-500">{L('Nr. TVSH', 'VAT no.', 'N° de TVA')}: <span className="font-code">{shop.vat_number}</span></p>}
                </>
              )}
            </div>
          </div>
          <div className="sm:text-right">
            <p className="text-2xl font-semibold tracking-tight text-gray-900">{L('Faturë', 'Invoice', 'Facture')}</p>
            {regular && <p className="text-xs uppercase tracking-wide text-gray-500">{L('Faturë e rregullt', 'Regular invoice', 'Facture numérotée')}</p>}
            <dl className="mt-2 grid grid-cols-[auto_auto] sm:justify-end gap-x-4 gap-y-0.5 text-sm">
              <dt className="text-gray-500">{regular ? (L('Fatura #', 'Invoice #', 'Facture n°')) : (L('Numri', 'Number', 'Numéro'))}</dt>
              <dd className="font-code text-gray-900">
                {regular && !invoice.regular_number
                  ? <span className="font-sans text-gray-500">{L('Numri jepet pas sinkronizimit', 'Number assigned after sync', 'Numéro attribué après synchronisation')}</span>
                  : invoiceNumber(invoice)}
              </dd>
              <dt className="text-gray-500">{t.date}</dt>
              <dd className="text-gray-900">{formatDate(invoice.service_date || invoice.created_at)}</dd>
            </dl>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 py-6 keep-cols">
          <div>
            <p className="section-label">{regular ? (L('Blerësi', 'Buyer', 'Acheteur')) : (L('Faturuar për', 'Billed to', 'Facturé à'))}</p>
            <p className="font-medium text-gray-900">{client?.full_name || '—'}</p>
            {regular ? (
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                {buyerRows.map(([label, value, code]) => (
                  <div key={label} className="contents">
                    <dt className="text-gray-500">{label}</dt>
                    <dd className={`text-gray-900 ${code ? 'font-code' : ''}`}>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <>
                {client?.phone && <p className="text-sm text-gray-600">{client.phone}</p>}
                {client?.email && <p className="text-sm text-gray-600">{client.email}</p>}
              </>
            )}
          </div>
          <div>
            <p className="section-label">{L('Vetura', 'Vehicle', 'Véhicule')}</p>
            <p className="font-medium text-gray-900">{vehicleName(car?.make, car?.model)}{car?.year ? ` (${car.year})` : ''}</p>
            <p className="text-sm text-gray-600">{L('Targa', 'Plate', 'Immatriculation')}: <span className="font-code">{car?.plate}</span></p>
          </div>
        </div>

        <table className="table border-y border-gray-200">
          <thead>
            <tr>
              <th className="!bg-white">{t.description}</th>
              {regular && <th className="!bg-white">{L('Njësia', 'Unit', 'Unité')}</th>}
              <th className="!bg-white text-right">{L('Sasia', 'Qty', 'Qté')}</th>
              <th className="!bg-white text-right">{L('Çmimi', 'Unit price', 'Prix unitaire')}</th>
              <th className="!bg-white text-right">{t.total}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const qty = Number(item.quantity || 1);
              return (
                <tr key={idx} className="hover:!bg-transparent">
                  <td className="text-gray-900">{item.description}</td>
                  {regular && <td className="text-gray-600 whitespace-nowrap">{unit(item.unit)}</td>}
                  <td className="text-right font-mono whitespace-nowrap">{qty}{!regular && <> <span className="text-xs text-gray-400">{unit(item.unit)}</span></>}</td>
                  <td className="text-right font-mono text-gray-600 whitespace-nowrap">{money(item.price)}</td>
                  <td className="text-right font-mono whitespace-nowrap">{money(qty * Number(item.price))}</td>
                </tr>
              );
            })}
            {items.length === 0 && <tr><td colSpan={regular ? 5 : 4} className="text-center text-gray-400">—</td></tr>}
          </tbody>
        </table>

        <div className="flex flex-col-reverse md:flex-row justify-between items-start gap-6 pt-6">
          <div className="flex-1 text-sm text-gray-600 max-w-md">
            <p className="section-label">{L('Shënime', 'Notes', 'Remarques')}</p>
            <p className="whitespace-pre-wrap">{invoice.invoice_notes || (L('Faleminderit që zgjodhët shërbimin tonë!', 'Thank you for your business!', 'Merci de votre confiance !'))}</p>
            {paymentLabel && (
              <p className="mt-4"><span className="text-gray-500">{L('Metoda e pagesës', 'Payment method', 'Mode de paiement')}:</span> <span className="text-gray-900">{paymentLabel}</span></p>
            )}
            {regular && (shop?.bank_name || shop?.bank_account) && (
              <div className="mt-4">
                <p className="section-label">{L('Detajet e llogarisë', 'Bank details', 'Coordonnées bancaires')}</p>
                {shop.bank_name && <p>{L('Emri i bankës', 'Bank', 'Banque')}: <span className="text-gray-900">{shop.bank_name}</span></p>}
                {shop.bank_account_name && <p>{L('Emri i llogarisë', 'Account name', 'Titulaire du compte')}: <span className="text-gray-900">{shop.bank_account_name}</span></p>}
                {shop.bank_account && <p>{L('Llogaria', 'Account', 'Compte (IBAN)')}: <span className="font-code text-gray-900">{shop.bank_account}</span></p>}
              </div>
            )}
          </div>

          <dl className="w-full md:w-72 text-sm">
            <div className="flex justify-between py-1.5"><dt className="text-gray-600">{L('Nëntotali', 'Subtotal', 'Sous-total')}</dt><dd className="font-mono">{money(subtotal)}</dd></div>
            {discount > 0 && <div className="flex justify-between py-1.5"><dt className="text-gray-600">{L('Zbritja', 'Discount', 'Remise')}</dt><dd className="font-mono">−{money(discount)}</dd></div>}
            {vatRate > 0 && <div className="flex justify-between py-1.5"><dt className="text-gray-600">{L('TVSH', 'VAT', 'TVA')} ({vatRate}%)</dt><dd className="font-mono">{money(vatAmount)}</dd></div>}
            <div className="flex justify-between items-baseline mt-2 pt-3 border-t-2 border-gray-900">
              <dt className="font-semibold text-gray-900">{L('Totali për pagesë', 'Total due', 'Total à payer')}</dt>
              <dd className="font-mono text-lg font-semibold text-gray-900">{money(total)}</dd>
            </div>
          </dl>
        </div>
      </div>
      )}
    </div>
  );
}
