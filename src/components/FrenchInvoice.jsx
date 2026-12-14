import { Info } from 'lucide-react';
import { L } from '../lib/i18n';
import { formatDate } from '../lib/format';
import { vehicleName } from '../lib/vehicle';

// Invoice layout for businesses that chose France: legal identifiers, parts and labour
// on separate lines, totals HT / TVA / TTC, and the mandatory mentions.
export default function FrenchInvoice({ invoice, shop, client, car, items, totals, regime, money, number, unit, paymentLabel }) {
  const franchise = regime === 'FR_FRANCHISE';
  const vatRate = franchise ? null : 20;
  const groups = [
    { key: 'part', title: L('Pjesë rezervë', 'Spare parts', 'Pièces détachées'), subtotal: totals.partsHT },
    { key: 'labor', title: L('Punë dore', 'Labour', 'Main-d’œuvre'), subtotal: totals.labourHT },
  ].map(g => ({ ...g, lines: items.filter(i => (i.category === 'labor' ? 'labor' : 'part') === g.key) }))
    .filter(g => g.lines.length > 0);

  const sellerIds = [
    ['SIREN', shop?.siren],
    ['SIRET', shop?.siret],
    [L('Nr. TVA', 'VAT no.', 'N° TVA intracom.'), !franchise && shop?.vat_number],
  ].filter(([, v]) => v);
  const buyerIds = client?.is_business ? [
    ['SIREN', client?.siren],
    [L('Nr. TVA', 'VAT no.', 'N° TVA intracom.'), client?.vat_number],
  ].filter(([, v]) => v) : [];

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-6 md:p-10 print:border-0 print:rounded-none print:p-0">
      {!invoice.regular_number && (
        <p className="mb-5 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 print:hidden">
          <Info size={14} className="mt-px shrink-0" />
          {L('Në Francë faturat duhet të kenë numër të njëpasnjëshëm: klikoni “Faturë e rregullt” para se ta printoni.',
            'In France invoices need a continuous number: click “Regular invoice” before printing.',
            'En France, les factures doivent suivre une numérotation continue : cliquez sur « Facture numérotée » avant d’imprimer.')}
        </p>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start gap-6 pb-6 border-b border-gray-200">
        <div className="flex items-start gap-4">
          {shop?.logo_url && <img src={shop.logo_url} alt="" className="h-14 w-14 object-contain" />}
          <div className="text-sm text-gray-500">
            <p className="text-base font-semibold text-gray-900">{shop?.business_name || shop?.name}</p>
            {shop?.business_name && shop?.name && shop.business_name !== shop.name && <p>{shop.name}</p>}
            {shop?.address && <p>{shop.address}</p>}
            {shop?.phone && <p>{shop.phone}</p>}
            {shop?.email && <p>{shop.email}</p>}
            {shop?.website && <p>{shop.website}</p>}
            {sellerIds.map(([k, v]) => <p key={k}>{k} : <span className="font-code text-gray-700">{v}</span></p>)}
            {shop?.legal_mentions && <p className="whitespace-pre-wrap">{shop.legal_mentions}</p>}
          </div>
        </div>
        <div className="sm:text-right">
          <p className="text-2xl font-semibold tracking-tight text-gray-900">{L('Faturë', 'Invoice', 'Facture')}</p>
          <dl className="mt-2 grid grid-cols-[auto_auto] sm:justify-end gap-x-4 gap-y-0.5 text-sm">
            <dt className="text-gray-500">{L('Numri', 'Number', 'N°')}</dt>
            <dd className="font-code text-gray-900">{number}</dd>
            <dt className="text-gray-500">{L('Data e faturës', 'Invoice date', 'Date de facture')}</dt>
            <dd className="text-gray-900">{formatDate(invoice.service_date || invoice.created_at)}</dd>
            <dt className="text-gray-500">{L('Data e shërbimit', 'Service date', 'Date de la prestation')}</dt>
            <dd className="text-gray-900">{formatDate(invoice.service_date || invoice.created_at)}</dd>
          </dl>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6 py-6 keep-cols">
        <div>
          <p className="section-label">{L('Klienti', 'Customer', 'Client')}</p>
          <p className="font-medium text-gray-900">{client?.full_name || '—'}</p>
          <div className="text-sm text-gray-600">
            {client?.address && <p>{client.address}</p>}
            {client?.country && <p>{client.country}</p>}
            {client?.phone && <p>{client.phone}</p>}
            {buyerIds.map(([k, v]) => <p key={k}>{k} : <span className="font-code text-gray-900">{v}</span></p>)}
          </div>
        </div>
        <div>
          <p className="section-label">{L('Vetura', 'Vehicle', 'Véhicule')}</p>
          <p className="font-medium text-gray-900">{vehicleName(car?.make, car?.model)}{car?.year ? ` (${car.year})` : ''}</p>
          <p className="text-sm text-gray-600">{L('Targa', 'Plate', 'Immatriculation')} : <span className="font-code">{car?.plate}</span></p>
          {car?.vin && <p className="text-sm text-gray-600">VIN : <span className="font-code">{car.vin}</span></p>}
        </div>
      </div>

      <table className="table border-y border-gray-200">
        <thead>
          <tr>
            <th className="!bg-white">{L('Përshkrimi', 'Description', 'Désignation')}</th>
            <th className="!bg-white text-right">{L('Sasia', 'Qty', 'Qté')}</th>
            <th className="!bg-white text-right">{L('Çmimi pa TVSH', 'Unit price excl. VAT', 'P.U. HT')}</th>
            <th className="!bg-white text-right">TVA</th>
            <th className="!bg-white text-right">{L('Totali pa TVSH', 'Total excl. VAT', 'Total HT')}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map(g => [
            <tr key={`${g.key}-title`} className="hover:!bg-transparent">
              <td colSpan={5} className="!pt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">{g.title}</td>
            </tr>,
            ...g.lines.map((item, idx) => {
              const qty = Number(item.quantity || 1);
              return (
                <tr key={`${g.key}-${idx}`} className="hover:!bg-transparent">
                  <td className="text-gray-900">{item.description}</td>
                  <td className="text-right font-mono whitespace-nowrap">{qty} <span className="text-xs text-gray-400">{unit(item.unit)}</span></td>
                  <td className="text-right font-mono text-gray-600 whitespace-nowrap">{money(item.price)}</td>
                  <td className="text-right font-mono text-gray-600 whitespace-nowrap">{vatRate == null ? '—' : `${vatRate}%`}</td>
                  <td className="text-right font-mono whitespace-nowrap">{money(qty * Number(item.price))}</td>
                </tr>
              );
            }),
            <tr key={`${g.key}-sub`} className="hover:!bg-transparent">
              <td colSpan={4} className="text-right text-gray-500">{L('Nëntotali', 'Subtotal', 'Sous-total')} {g.title.toLowerCase()} HT</td>
              <td className="text-right font-mono font-medium whitespace-nowrap">{money(g.subtotal)}</td>
            </tr>,
          ])}
          {items.length === 0 && <tr><td colSpan={5} className="text-center text-gray-400">—</td></tr>}
        </tbody>
      </table>

      <div className="flex flex-col-reverse md:flex-row justify-between items-start gap-6 pt-6">
        <div className="flex-1 text-sm text-gray-600 max-w-md space-y-4">
          <div>
            <p className="section-label">{L('Shënime', 'Notes', 'Remarques')}</p>
            <p className="whitespace-pre-wrap">{invoice.invoice_notes || L('Faleminderit që zgjodhët shërbimin tonë!', 'Thank you for your business!', 'Merci de votre confiance !')}</p>
          </div>
          {paymentLabel && (
            <p><span className="text-gray-500">{L('Metoda e pagesës', 'Payment method', 'Mode de paiement')} :</span> <span className="text-gray-900">{paymentLabel}</span></p>
          )}
          {(shop?.bank_name || shop?.bank_account) && (
            <div>
              <p className="section-label">{L('Detajet e llogarisë', 'Bank details', 'Coordonnées bancaires')}</p>
              {shop.bank_name && <p>{L('Banka', 'Bank', 'Banque')} : <span className="text-gray-900">{shop.bank_name}</span></p>}
              {shop.bank_account_name && <p>{L('Emri i llogarisë', 'Account name', 'Titulaire')} : <span className="text-gray-900">{shop.bank_account_name}</span></p>}
              {shop.bank_account && <p>IBAN : <span className="font-code text-gray-900">{shop.bank_account}</span></p>}
            </div>
          )}
          <div className="text-xs text-gray-500 space-y-1">
            {franchise && <p className="font-medium text-gray-700">TVA non applicable, art. 293 B du CGI</p>}
            {client?.is_business && (
              <p>{L(
                'Kamata për vonesë: tri herë norma ligjore e interesit. Kompensim fiks për shpenzimet e arkëtimit: 40 € (neni L441-10 i Kodit tregtar). Pa zbritje për pagesë të parakohshme.',
                'Late payment penalties: three times the legal interest rate. Fixed recovery fee: €40 (art. L441-10 of the French Commercial Code). No discount for early payment.',
                'Pénalités de retard : trois fois le taux d’intérêt légal. Indemnité forfaitaire pour frais de recouvrement : 40 € (art. L441-10 du Code de commerce). Pas d’escompte pour paiement anticipé.')}</p>
            )}
          </div>
        </div>

        <dl className="w-full md:w-80 text-sm">
          {totals.partsHT > 0 && <div className="flex justify-between py-1"><dt className="text-gray-600">{L('Pjesë rezervë', 'Spare parts', 'Pièces détachées')} HT</dt><dd className="font-mono">{money(totals.partsHT)}</dd></div>}
          {totals.labourHT > 0 && <div className="flex justify-between py-1"><dt className="text-gray-600">{L('Punë dore', 'Labour', 'Main-d’œuvre')} HT</dt><dd className="font-mono">{money(totals.labourHT)}</dd></div>}
          {totals.discount > 0 && <div className="flex justify-between py-1"><dt className="text-gray-600">{L('Zbritja', 'Discount', 'Remise')}</dt><dd className="font-mono">−{money(totals.discount)}</dd></div>}
          <div className="flex justify-between py-1.5 border-t border-gray-200 mt-1"><dt className="font-medium text-gray-900">{L('Totali pa TVSH (HT)', 'Total excl. VAT (HT)', 'Total HT')}</dt><dd className="font-mono font-medium">{money(totals.totalHT)}</dd></div>
          {franchise ? (
            <div className="flex justify-between py-1"><dt className="text-gray-600">TVA</dt><dd className="font-mono">{money(0)}</dd></div>
          ) : totals.vat.map(v => (
            <div key={v.rate} className="flex justify-between py-1">
              <dt className="text-gray-600">TVA {v.rate}% <span className="text-xs text-gray-400">({L('mbi', 'on', 'sur')} {money(v.base)})</span></dt>
              <dd className="font-mono">{money(v.amount)}</dd>
            </div>
          ))}
          <div className="flex justify-between items-baseline mt-2 pt-3 border-t-2 border-gray-900">
            <dt className="font-semibold text-gray-900">{franchise ? L('Totali për pagesë', 'Total due', 'Net à payer') : L('Totali me TVSH (TTC)', 'Total incl. VAT (TTC)', 'Total TTC')}</dt>
            <dd className="font-mono text-lg font-semibold text-gray-900">{money(totals.totalTTC)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
