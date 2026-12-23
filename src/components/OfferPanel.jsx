import { useEffect } from 'react';
import { ClipboardList, Copy, MessageCircle, Trash2, Wrench, X } from 'lucide-react';
import { useToast } from './ui';
import { L } from '../lib/i18n';

const lineTotal = i => (Number(i.price) || 0) * (Number(i.quantity) || 0);
const sum = items => items.reduce((a, i) => a + lineTotal(i), 0);

// What the customer receives: no history, no other customers' prices
function offerText({ vehicle, items }, money, shopName) {
  const block = (title, list) => (list.length ? [`*${title}*`, ...list.map(i =>
    `• ${i.description}${Number(i.quantity) !== 1 ? ` × ${i.quantity}${i.unit === 'L' ? ' L' : ''}` : ''}: ${money(lineTotal(i))}`), ''] : []);
  return [
    `${L('Ofertë', 'Offer', 'Devis')}${shopName ? ` – ${shopName}` : ''}`,
    ...(vehicle ? [`${L('Vetura', 'Vehicle', 'Véhicule')}: ${vehicle}`] : []), '',
    ...block(L('Pjesët', 'Parts', 'Pièces'), items.filter(i => i.category !== 'labor')),
    ...block(L('Puna e dorës', 'Labour', 'Main-d’œuvre'), items.filter(i => i.category === 'labor')),
    `*${L('Totali', 'Total', 'Total')}: ${money(sum(items))}*`,
  ].join('\n');
}

// The offer being put together: a bar at the bottom, and the full list to edit and send
export default function OfferPanel({ offer, setOffer, open, setOpen, money, shopName, onCreateJob }) {
  const toast = useToast();
  const { items } = offer;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (items.length === 0) return null;
  const total = sum(items);
  const change = (id, field, value) => setOffer(o => ({ ...o, items: o.items.map(i => (i.id === id ? { ...i, [field]: value } : i)) }));
  const remove = id => setOffer(o => ({ ...o, items: o.items.filter(i => i.id !== id) }));

  async function copy() {
    try {
      await navigator.clipboard.writeText(offerText(offer, money, shopName));
      toast.success(L('Oferta u kopjua.', 'Offer copied.', 'Devis copié.'));
    } catch {
      toast.error(L('Kopjimi nuk u lejua nga shfletuesi.', 'The browser did not allow copying.', 'Le navigateur a refusé la copie.'));
    }
  }

  const rows = (title, list) => list.length > 0 && (
    <div>
      <p className="section-label flex justify-between"><span>{title}</span><span className="tabular">{money(sum(list))}</span></p>
      <ul className="space-y-2">
        {list.map(i => (
          <li key={i.id} className="rounded-md border border-gray-200 p-2">
            <div className="flex gap-2">
              <input className="input h-10 text-base md:text-sm" value={i.description} onChange={e => change(i.id, 'description', e.target.value)} aria-label={L('Përshkrimi', 'Description', 'Description')} />
              <button type="button" onClick={() => remove(i.id)} className="btn-icon-danger h-10 w-10 shrink-0" aria-label={L('Hiq', 'Remove', 'Retirer')}><Trash2 size={16} /></button>
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <input type="number" inputMode="decimal" min="0" step="any" className="input h-10 w-20 text-base md:text-sm" value={i.quantity} onChange={e => change(i.id, 'quantity', e.target.value)} aria-label={L('Sasia', 'Quantity', 'Quantité')} />
              <span className="text-gray-400">{i.unit === 'L' ? 'L ×' : '×'}</span>
              <input type="number" inputMode="decimal" min="0" step="0.01" className="input h-10 w-24 text-base md:text-sm" value={i.price} onChange={e => change(i.id, 'price', e.target.value)} aria-label={L('Çmimi', 'Price', 'Prix')} />
              <span className="ml-auto font-medium text-gray-900 tabular">{money(lineTotal(i))}</span>
            </div>
            {i.source && <p className="mt-1 text-xs text-gray-500">{L('Çmimi nga', 'Price from', 'Prix de')}: {i.source}</p>}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white p-3 shadow-lg md:left-60 print:hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-3 md:px-5">
          <p className="min-w-0 flex-1 text-sm text-gray-600">
            {L('Oferta', 'Offer', 'Devis')} · {items.length} {L(items.length === 1 ? 'rresht' : 'rreshta', items.length === 1 ? 'line' : 'lines', items.length === 1 ? 'ligne' : 'lignes')}
            <span className="block text-lg font-semibold leading-6 text-gray-900 tabular">{money(total)}</span>
          </p>
          <button type="button" onClick={() => setOpen(true)} className="btn btn-primary h-11 px-5"><ClipboardList size={17} /> {L('Krijo ofertë', 'Create offer', 'Créer un devis')}</button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 md:items-center md:p-6" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label={L('Oferta', 'Offer', 'Devis')} onClick={e => e.stopPropagation()}
            className="flex max-h-[92vh] w-full flex-col rounded-t-lg bg-white md:max-w-xl md:rounded-lg">
            <div className="card-header">
              <h2 className="card-title">{L('Oferta', 'Offer', 'Devis')}</h2>
              <button type="button" onClick={() => setOpen(false)} className="btn-icon" aria-label={L('Mbyll', 'Close', 'Fermer')}><X size={18} /></button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div>
                <label className="label" htmlFor="offer-vehicle">{L('Vetura', 'Vehicle', 'Véhicule')}</label>
                <input id="offer-vehicle" className="input h-10 text-base md:text-sm" value={offer.vehicle} onChange={e => setOffer(o => ({ ...o, vehicle: e.target.value }))} />
              </div>
              {rows(L('Pjesët', 'Parts', 'Pièces'), items.filter(i => i.category !== 'labor'))}
              {rows(L('Puna e dorës', 'Labour', 'Main-d’œuvre'), items.filter(i => i.category === 'labor'))}
              <button type="button" onClick={() => { setOffer({ vehicle: '', items: [] }); setOpen(false); }} className="text-sm text-red-600 hover:underline">{L('Fshi ofertën', 'Clear offer', 'Effacer le devis')}</button>
            </div>
            <div className="space-y-3 border-t border-gray-200 p-4">
              <p className="flex items-baseline justify-between font-semibold text-gray-900">{L('Totali', 'Total', 'Total')}<span className="text-xl tabular">{money(total)}</span></p>
              <div className="grid grid-cols-2 gap-2">
                <a className="btn btn-success h-11" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(offerText(offer, money, shopName))}`}><MessageCircle size={16} /> WhatsApp</a>
                <button type="button" onClick={copy} className="btn btn-secondary h-11"><Copy size={16} /> {L('Kopjo', 'Copy', 'Copier')}</button>
                <button type="button" onClick={onCreateJob} className="btn btn-primary col-span-2 h-11"><Wrench size={16} /> {L('Klienti pranoi: krijo punën', 'Customer accepted: create job', 'Client d’accord : créer l’intervention')}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
