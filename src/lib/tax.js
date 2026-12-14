import { useEffect, useState } from 'react';
import { supabase } from './supabase';

// Tax rules per business. Kosovo is the default and keeps the original invoices unchanged.
export const TAX_COUNTRIES = ['XK', 'FR'];

// Standard VAT ("TVA") in metropolitan France. Every workshop category uses the normal rate;
// `line` says how the category is shown on the invoice (parts vs labour).
export const FR_VAT_RATES = [
  { key: 'parts', line: 'part', rate: 20, sq: 'Pjesë rezervë', en: 'Spare parts', fr: 'Pièces détachées' },
  { key: 'labour', line: 'labor', rate: 20, sq: 'Punë dore', en: 'Labour', fr: 'Main-d’œuvre' },
  { key: 'oils', line: 'part', rate: 20, sq: 'Vajra dhe lubrifikantë', en: 'Oils & lubricants', fr: 'Huiles et lubrifiants' },
  { key: 'filters', line: 'part', rate: 20, sq: 'Filtra', en: 'Filters', fr: 'Filtres' },
  { key: 'diagnostics', line: 'labor', rate: 20, sq: 'Diagnostikë', en: 'Diagnostics', fr: 'Diagnostic' },
  { key: 'maintenance', line: 'labor', rate: 20, sq: 'Mirëmbajtje dhe riparime', en: 'Maintenance & repairs', fr: 'Entretien et réparations' },
  { key: 'tyres', line: 'part', rate: 20, sq: 'Goma dhe montim', en: 'Tyres & fitting', fr: 'Pneumatiques et montage' },
];
const FR_RATE_BY_LINE = { part: 20, labor: 20 };

// The rules a new invoice is created under
export function taxRegimeFor(shop) {
  if (shop?.tax_country === 'FR') return shop.vat_franchise ? 'FR_FRANCHISE' : 'FR';
  return 'XK';
}

// Invoices created before country support have no regime: they stay on the Kosovo layout
export const isFrenchRegime = regime => regime === 'FR' || regime === 'FR_FRANCHISE';

const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

// French totals: HT (before VAT) split into parts and labour, TVA per rate, TTC.
// Prices on the lines are HT. A discount is spread over the lines in proportion.
export function frenchTotals(items, discount, regime) {
  const lines = items.map(i => ({
    kind: i.category === 'labor' ? 'labor' : 'part',
    ht: Number(i.price) * Number(i.quantity || 1),
  }));
  const partsHT = r2(lines.filter(l => l.kind === 'part').reduce((a, l) => a + l.ht, 0));
  const labourHT = r2(lines.filter(l => l.kind === 'labor').reduce((a, l) => a + l.ht, 0));
  const grossHT = partsHT + labourHT;
  const disc = Math.min(r2(discount), grossHT);
  const totalHT = r2(grossHT - disc);

  const vat = [];
  if (regime === 'FR' && grossHT > 0) {
    const byRate = {};
    for (const l of lines) {
      const rate = FR_RATE_BY_LINE[l.kind];
      byRate[rate] = (byRate[rate] || 0) + l.ht * (1 - disc / grossHT);
    }
    for (const [rate, base] of Object.entries(byRate)) {
      vat.push({ rate: Number(rate), base: r2(base), amount: r2(base * Number(rate) / 100) });
    }
  }
  const totalVAT = r2(vat.reduce((a, v) => a + v.amount, 0));
  return { partsHT, labourHT, discount: disc, totalHT, vat, totalVAT, totalTTC: r2(totalHT + totalVAT) };
}

const CACHE_KEY = 'sonic_workshop_tax';
const readCache = () => {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
};

// The current workshop's tax settings, cached for offline use
export function useWorkshopTax() {
  const [tax, setTax] = useState(() => readCache() || { tax_country: 'XK', vat_franchise: false });

  useEffect(() => {
    let alive = true;
    (async () => {
      const wid = localStorage.getItem('sonic_workshop_id');
      if (!wid || !navigator.onLine) return;
      const { data } = await supabase.from('workshops').select('tax_country, vat_franchise').eq('id', wid).single();
      if (!alive || !data) return;
      const next = { tax_country: data.tax_country || 'XK', vat_franchise: !!data.vat_franchise };
      setTax(next);
      localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    })();
    return () => { alive = false; };
  }, []);

  return tax;
}

export function rememberWorkshopTax(tax) {
  localStorage.setItem(CACHE_KEY, JSON.stringify({ tax_country: tax.tax_country || 'XK', vat_franchise: !!tax.vat_franchise }));
}

// What the customer pays for a saved job: French invoices add TVA to the HT cost.
// Kosovo invoices keep showing the cost as before.
export function amountDue(service) {
  const cost = Number(service?.cost) || 0;
  return service?.tax_regime === 'FR' ? r2(cost * (1 + FR_RATE_BY_LINE.part / 100)) : cost;
}
