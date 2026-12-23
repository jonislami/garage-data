import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, X, ChevronDown, Plus, Check, FileText, Wrench, Package, Info, SearchX } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSync } from '../contexts/SyncContext';
import { PageHeader, EmptyState, TableSkeleton, useToast } from '../components/ui';
import OfferPanel from '../components/OfferPanel';
import { formatMoney, formatDate, invoiceNumber } from '../lib/format';
import { vehicleName } from '../lib/vehicle';
import { resolveWorkshopId, readCache, writeCache } from '../lib/workshop';
import { L } from '../lib/i18n';
import { buildIndex, search, suggest } from '../lib/prices/engine';
import { conceptById, POSITIONS } from '../lib/prices/lexicon';
import { vehicleLabel } from '../lib/prices/vehicles';

const CACHE_KEY = 'sonic_prices_cache';
const OFFER_KEY = 'sonic_offer_draft';
const PAGE = 1000; // Supabase returns at most this many rows per request
const FIRST_ROWS = 8;
const FIRST_JOBS = 3;

const EXAMPLES = ['Caddy 2012 filter vaji Bosch', 'BMW 520D gumicat e velushkes lakune', 'Tiguan nderrimi i zinxhirit', 'Audi Q5 servis'];

/* ---------------- names ---------------- */
const conceptName = id => { const c = conceptById.get(id); return c ? L(...c.label) : id; };
// Without the explanation in brackets: for suggestions and “Po kërkoj”
const shortName = id => conceptName(id).replace(/ \(.*\)$/, '');

function groupName(g) {
  if (g.generic) return L('Punë dore (pa përshkrim)', 'Labour (no description)', 'Main-d’œuvre (sans description)');
  if (!g.concepts.length) return g.description;
  let name = g.concepts.map(conceptName).join(' + ');
  if (g.curved) name += L(' e lakuar', ', curved', ' (coudé)');
  if (g.viscosity) name += ` ${g.viscosity.replace('W', 'W-')}`;
  if (g.position) name += ` – ${L(...POSITIONS[g.position])}`;
  if (!g.labor || g.concepts.every(id => conceptById.get(id)?.service)) return name;
  return `${g.repair ? L('Riparim', 'Repair', 'Réparation') : L('Ndërrim', 'Replace', 'Remplacement')}: ${name}`;
}

function carText(invoice) {
  const { make, model, year } = invoice.cars || {};
  return [vehicleName(make, model), invoice.car.year || year].filter(Boolean).join(' ') || '—';
}

function noteText(n) {
  const names = {
    year: L('viti', 'year', 'année'), gen: L('gjenerata', 'generation', 'génération'), cc: L('motorizimi', 'engine size', 'cylindrée'),
    fuel: L('karburanti', 'fuel', 'carburant'), variant: L('varianti', 'variant', 'version'),
  };
  if (n.missing) return L(`${names[n.kind]} i pashënuar`, `${names[n.kind]} not recorded`, `${names[n.kind]} non précisé(e)`);
  const value = n.kind === 'fuel' ? (n.value === 'Petrol' ? L('Benzinë', 'Petrol', 'Essence') : 'Diesel') : n.value;
  return `${names[n.kind]}: ${value}`;
}
const notesText = notes => {
  const text = notes.slice(0, 4).map(noteText).join(' · ');
  return notes.length > 4 ? `${text} …` : text;
};

const unitText = u => (u === 'L' ? ' / L' : u === 'hr' ? L(' / orë', ' / hr', ' / h') : '');
const qty = l => `${l.quantity.toLocaleString('de-DE')}${l.unit === 'L' ? ' L' : l.unit === 'hr' ? L(' orë', ' hr', ' h') : ''}`;

const LEVELS = () => [
  { title: L('Përputhje e saktë', 'Exact match', 'Correspondance exacte'), cls: 'badge-green' },
  { title: L('E ngjashme: i njëjti model, me dallime', 'Similar: same model, with differences', 'Similaire : même modèle, avec différences'), cls: 'badge-amber' },
  { title: L('E ngjashme: e njëjta markë, model tjetër', 'Similar: same make, other model', 'Similaire : même marque, autre modèle'), cls: 'badge-amber' },
  { title: L('Vetura të tjera – vetëm orientim', 'Other vehicles – only a guide', 'Autres véhicules – à titre indicatif'), cls: 'badge-gray' },
];

/* ---------------- one price group ---------------- */
function PriceRow({ g, money, added, onAdd, onOpenInvoice }) {
  const [open, setOpen] = useState(false);
  const name = groupName(g);
  return (
    <div className="border-b border-gray-100 last:border-0">
      <div className="flex items-start gap-2 px-3 py-3 md:px-4">
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="min-w-0 flex-1 text-left md:grid md:grid-cols-[minmax(0,1fr)_7rem_6.5rem_6.5rem_4rem] md:items-center md:gap-3">
          <span className="block min-w-0">
            <span className="flex items-start gap-1.5 text-sm font-medium text-gray-900">
              <ChevronDown size={15} className={`mt-0.5 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
              <span className="min-w-0 break-words">{name}</span>
            </span>
            <span className="mt-0.5 block pl-[21px] text-xs text-gray-500">
              {g.min === g.max ? money(g.min) : `${money(g.min)} – ${money(g.max)}`}{unitText(g.unit)} · {formatDate(g.lastDate)} · {carText(g.lastInvoice)}
            </span>
            {g.notes.length > 0 && <span className="mt-0.5 block pl-[21px] text-xs text-amber-700">{notesText(g.notes)}</span>}
          </span>
          <span className="ml-[21px] mt-1.5 mr-2 inline-block md:m-0">
            {g.labor ? null : g.maker
              ? <span className="badge badge-blue whitespace-normal">{g.maker}</span>
              : <span className="text-xs text-gray-400">{L('Pa prodhues', 'No maker', 'Sans marque')}</span>}
          </span>
          <span className="hidden text-right text-base font-semibold text-gray-900 tabular md:block">{money(g.last)}</span>
          <span className="hidden text-right text-sm font-medium text-gray-700 tabular md:block">{money(g.average)}</span>
          <span className="hidden text-right text-sm text-gray-500 tabular md:block">{g.count}</span>
          <span className="inline-block text-xs text-gray-500 md:hidden">
            {L(`${g.count} herë`, `${g.count}×`, `${g.count} fois`)}
          </span>
        </button>
        <span className="shrink-0 text-right md:hidden">
          <span className="block text-lg font-semibold leading-6 text-gray-900 tabular">{money(g.last)}</span>
          <span className="block text-xs text-gray-600 tabular">{L('mes.', 'avg', 'moy.')} <b className="font-semibold">{money(g.average)}</b></span>
        </span>
        <button type="button" onClick={() => onAdd(g, name)}
          className={`btn h-10 w-10 shrink-0 px-0 md:h-9 md:w-9 ${added ? 'btn-success' : 'btn-secondary'}`}
          aria-label={L(`Shto në ofertë: ${name}`, `Add to offer: ${name}`, `Ajouter au devis : ${name}`)}
          title={L('Shto në ofertë', 'Add to offer', 'Ajouter au devis')}>
          {added ? <Check size={16} /> : <Plus size={16} />}
        </button>
      </div>
      {open && (
        <ul className="border-t border-gray-100 bg-gray-50">
          {g.history.map((l, i) => (
            <li key={i} className="flex items-center gap-3 border-b border-gray-100 px-3 py-2 last:border-0 md:px-4">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm text-gray-900">“{l.description}”</span>
                <span className="block text-xs text-gray-500">{formatDate(l.invoice.date)} · {carText(l.invoice)}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-medium text-gray-900 tabular">{money(l.price)}{unitText(l.unit)}</span>
                {l.quantity !== 1 && <span className="block text-xs text-gray-500 tabular">{qty(l)} = {money(l.total)}</span>}
              </span>
              <button type="button" onClick={() => onOpenInvoice(l.invoice)} className="btn btn-secondary btn-sm shrink-0">
                <FileText size={14} /> {L('Fatura', 'Invoice', 'Facture')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PriceTable({ icon: Icon, title, groups, ...rest }) {
  const [all, setAll] = useState(false);
  if (groups.length === 0) return null;
  const { offerKeys, ...row } = rest;
  return (
    <div className="card mb-3 overflow-hidden">
      <div className="flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-gray-500 md:px-4">
        <span className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_7rem_6.5rem_6.5rem_4rem] md:gap-3">
          <span className="flex items-center gap-1.5"><Icon size={13} /> {title}</span>
          <span className="hidden md:block">{groups[0].labor ? '' : L('Prodhuesi', 'Maker', 'Marque')}</span>
          <span className="hidden text-right md:block">{L('I fundit', 'Last', 'Dernier')}</span>
          <span className="hidden text-right md:block">{L('Mesatarja', 'Average', 'Moyenne')}</span>
          <span className="hidden text-right md:block">{groups[0].labor ? L('Herë', 'Times', 'Fois') : L('Shitje', 'Sales', 'Ventes')}</span>
        </span>
        <span className="hidden w-9 md:block" />
      </div>
      {(all ? groups : groups.slice(0, FIRST_ROWS)).map(g => <PriceRow key={g.key} g={g} added={offerKeys.has(g.key)} {...row} />)}
      {!all && groups.length > FIRST_ROWS && (
        <button type="button" onClick={() => setAll(true)} className="w-full border-t border-gray-100 py-2.5 text-sm text-blue-700 hover:bg-gray-50">
          {L(`Shfaq edhe ${groups.length - FIRST_ROWS}`, `Show ${groups.length - FIRST_ROWS} more`, `Afficher ${groups.length - FIRST_ROWS} de plus`)}
        </button>
      )}
    </div>
  );
}

/* ---------------- one whole repair from an invoice ---------------- */
function JobCard({ job, money, onOffer, onOpenInvoice }) {
  const level = LEVELS()[job.level];
  const { invoice } = job;
  const lineList = lines => lines.map((l, i) => (
    <li key={i} className="flex justify-between gap-3 text-xs text-gray-500">
      <span className="min-w-0 break-words">{l.description}{l.quantity !== 1 && ` × ${qty(l)}`}</span>
      <span className="shrink-0 tabular">{money(l.total)}</span>
    </li>
  ));
  return (
    <div className="card flex flex-col p-4">
      <div className="mb-2">
        <p className="text-sm font-semibold text-gray-900">{carText(invoice)}</p>
        <p className="text-xs text-gray-500">{formatDate(invoice.date)} · {invoiceNumber(invoice)}</p>
        {job.level > 0 && <span className={`badge mt-1 whitespace-normal ${level.cls}`}>{job.level === 1 ? notesText(job.notes) : level.title}</span>}
      </div>
      <dl className="flex-1 space-y-2 text-sm">
        <div>
          <div className="flex justify-between"><dt className="text-gray-600">{L('Pjesët', 'Parts', 'Pièces')}</dt>
            <dd className="font-medium tabular">{job.parts.length ? money(job.partsTotal) : L('pa pjesë në faturë', 'no parts on invoice', 'aucune pièce')}</dd></div>
          <ul>{lineList(job.parts)}</ul>
        </div>
        <div>
          <div className="flex justify-between"><dt className="text-gray-600">{L('Puna e dorës', 'Labour', 'Main-d’œuvre')}</dt>
            <dd className="font-medium tabular">{job.labor.length ? money(job.laborTotal) : L('e pashënuar', 'not recorded', 'non précisée')}</dd></div>
          <ul>{lineList(job.labor)}</ul>
          {job.generalLabor && (
            <p className="mt-1 text-xs text-amber-700">{L('Punë dore pa përshkrim: vlen për gjithë faturën, jo vetëm për këtë pjesë.', 'Labour without a description: it is for the whole invoice, not only this part.', 'Main-d’œuvre sans description : elle concerne toute la facture.')}</p>
          )}
        </div>
        <div className="flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900">
          <dt>{L('Totali', 'Total', 'Total')}</dt><dd className="tabular">{money(job.total)}</dd>
        </div>
        {(job.otherLines > 0 || Number(invoice.discount) > 0) && (
          <p className="text-xs text-gray-500">
            {job.otherLines > 0 && L(`Fatura ka edhe ${job.otherLines} rreshta të tjerë.`, `The invoice has ${job.otherLines} more lines.`, `La facture comporte ${job.otherLines} autres lignes.`)}
            {Number(invoice.discount) > 0 && ` ${L('Zbritje në faturë', 'Invoice discount', 'Remise sur facture')}: ${money(invoice.discount)}.`}
          </p>
        )}
      </dl>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => onOffer(job)} className="btn btn-primary flex-1">{L('Krijo ofertë', 'Create offer', 'Créer un devis')}</button>
        <button type="button" onClick={() => onOpenInvoice(invoice)} className="btn btn-secondary"><FileText size={15} /> {L('Fatura', 'Invoice', 'Facture')}</button>
      </div>
    </div>
  );
}

/* ---------------- page ---------------- */
export default function PriceSearch() {
  const navigate = useNavigate();
  const toast = useToast();
  const { isOnline } = useSync();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(() => params.get('q') || '');
  const [services, setServices] = useState(null);
  const [shop, setShop] = useState({ currency: '€', name: '' });
  const [showOthers, setShowOthers] = useState(false);
  const [allJobs, setAllJobs] = useState(false);
  const [offer, setOffer] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(OFFER_KEY)) || { vehicle: '', items: [] }; } catch { return { vehicle: '', items: [] }; }
  });
  const [offerOpen, setOfferOpen] = useState(false);
  const inputRef = useRef(null);
  const money = v => formatMoney(v, shop.currency);

  // The saved copy first (instant, also offline), then the latest invoices
  const load = useCallback(async () => {
    const wid = await resolveWorkshopId(isOnline).catch(() => null);
    const mine = rows => (rows || []).filter(s => s.workshop_id === wid);
    const cached = readCache(CACHE_KEY, {});
    if (cached.shop) setShop(cached.shop);
    const saved = mine(cached.services);
    if (!isOnline) {
      // Jobs written offline are only in the jobs page's copy until they sync
      const known = new Set(saved.map(s => s.id));
      setServices([...mine(readCache('sonic_services_cache', [])).filter(s => !known.has(s.id)), ...saved]);
      return;
    }
    if (saved.length) setServices(prev => prev || saved);
    try {
      const rows = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from('services')
          .select('id, workshop_id, service_date, created_at, discount, regular_number, cars ( make, model, year, engine, engine_type ), service_items ( description, category, price, quantity, unit )')
          .eq('workshop_id', wid).order('created_at').order('id').range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...data);
        if (data.length < PAGE) break;
      }
      const { data: ws } = await supabase.from('workshops').select('currency, name').eq('id', wid).single();
      const nextShop = { currency: ws?.currency || '€', name: ws?.name || '' };
      setShop(nextShop);
      setServices(rows);
      writeCache(CACHE_KEY, { services: rows, shop: nextShop });
    } catch (error) {
      console.error('Price search load:', error);
      setServices(prev => prev || saved);
      toast.error(L('Faturat e fundit nuk u ngarkuan. Po përdoren ato të ruajtura në pajisje.', 'Could not load the latest invoices. Using the ones saved on this device.', 'Impossible de charger les dernières factures. Utilisation de celles enregistrées sur l’appareil.'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  useEffect(() => { load(); }, [load]);
  // New invoices show up when the user comes back to this tab
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // Keep the search in the address, so "back" from an invoice returns to it
  useEffect(() => {
    const id = setTimeout(() => setParams(text.trim() ? { q: text } : {}, { replace: true }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(() => { sessionStorage.setItem(OFFER_KEY, JSON.stringify(offer)); }, [offer]);

  const deferred = useDeferredValue(text);
  const index = useMemo(() => (services ? buildIndex(services) : null), [services]);
  const result = useMemo(() => (index && deferred.trim() ? search(index, deferred) : null), [index, deferred]);
  const suggestions = useMemo(() => (index ? suggest(index, deferred, shortName) : []), [index, deferred]);
  useEffect(() => { setShowOthers(false); setAllJobs(false); }, [deferred]);

  const q = result?.query;
  const askedCar = q ? [vehicleLabel(q.vehicle), q.vehicle.year].filter(Boolean).join(' ') : '';
  const understood = q ? [
    askedCar, q.vehicle.chassis, q.vehicle.code, q.vehicle.cc, q.vehicle.fuel && (q.vehicle.fuel === 'Petrol' ? L('Benzinë', 'Petrol', 'Essence') : 'Diesel'),
    ...(q.concepts.length ? q.concepts : q.laborConcepts).map(shortName),
    q.curved && L('e lakuar', 'curved', 'coudé'), q.position && L(...POSITIONS[q.position]), q.viscosity, ...q.makers,
  ].filter(Boolean) : [];

  // Open the sections down to the first one that answers the question; the rest on demand
  const sections = result?.sections || [];
  const answers = s => (q.wantsLabor ? s.labor.length > 0 : s.parts.length > 0);
  const firstAnswer = sections.findIndex(answers);
  const lastOpen = firstAnswer < 0 ? sections.length - 1 : Math.max(firstAnswer, sections.findLastIndex(s => s.level <= 1));
  const visible = showOthers ? sections : sections.slice(0, lastOpen + 1);
  const hidden = sections.length - visible.length;
  const openLevel = visible.at(-1)?.level ?? 0;
  const jobs = (result?.jobs || []).filter(j => showOthers || j.level <= openLevel);
  const levels = LEVELS();
  const carAsked = !!(q && (q.vehicle.make || q.vehicle.model));
  const offerKeys = new Set(offer.items.map(i => i.key).filter(Boolean));

  function addItems(items) {
    setOffer(o => ({ vehicle: o.vehicle || askedCar, items: [...o.items, ...items.map(i => ({ id: crypto.randomUUID(), ...i }))] }));
  }

  function addGroup(g, name) {
    if (offerKeys.has(g.key)) {
      setOffer(o => ({ ...o, items: o.items.filter(i => i.key !== g.key) }));
      return;
    }
    addItems([{
      key: g.key, category: g.labor ? 'labor' : 'part', description: g.maker ? `${name} ${g.maker}` : name,
      price: g.last, quantity: g.quantity, unit: g.unit, source: `${carText(g.lastInvoice)}, ${formatDate(g.lastDate)}`,
    }]);
  }

  function offerFromJob(job) {
    // A line that is already in the offer is not added twice
    addItems([...job.parts, ...job.labor].filter(l => !offerKeys.has(l.key)).map(l => ({
      key: l.key, category: l.labor ? 'labor' : 'part', description: l.description, price: l.price, quantity: l.quantity, unit: l.unit,
      source: `${carText(job.invoice)}, ${formatDate(job.invoice.date)}`,
    })));
    setOfferOpen(true);
  }

  function createJob() {
    const items = offer.items.map(i => ({ category: i.category, description: i.description, price: Number(i.price) || 0, quantity: Number(i.quantity) || 1, unit: i.unit }));
    sessionStorage.removeItem(OFFER_KEY);
    navigate('/services?new=1', { state: { offerItems: items } });
  }

  function choose(value) {
    setText(`${value} `);
    inputRef.current?.focus();
  }

  const openInvoice = inv => navigate(`/invoices/${inv.id}`);
  const rowProps = { money, offerKeys, onAdd: addGroup, onOpenInvoice: openInvoice };
  const tables = s => {
    const parts = <PriceTable key="p" icon={Package} title={L('Pjesët', 'Parts', 'Pièces')} groups={s.parts} {...rowProps} />;
    const labor = <PriceTable key="l" icon={Wrench} title={L('Puna e dorës', 'Labour', 'Main-d’œuvre')} groups={s.labor} {...rowProps} />;
    return q.wantsLabor ? [labor, parts] : [parts, labor];
  };

  return (
    <div className={`page ${offer.items.length ? 'pb-28 md:pb-28' : ''}`}>
      <PageHeader title={L('Kërko çmimin', 'Price search', 'Recherche de prix')}
        subtitle={L('Çmimet që kemi faturuar më parë. Vetëm për përdorim të brendshëm.', 'Prices we have charged before. Internal use only.', 'Prix déjà facturés. Usage interne uniquement.')} />

      <div className="relative">
        <Search size={20} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input ref={inputRef} type="search" autoFocus autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
          className="input h-14 pl-11 pr-11 text-base md:text-lg" value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          aria-label={L('Kërko çmimin', 'Price search', 'Recherche de prix')}
          placeholder={L('p.sh. Golf 7 2.0 TDI filter vaji Bosch', 'e.g. Golf 7 2.0 TDI filter vaji Bosch', 'ex. Golf 7 2.0 TDI filter vaji Bosch')} />
        {text && (
          <button type="button" onClick={() => { setText(''); inputRef.current?.focus(); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-2 text-gray-400 hover:text-gray-700" aria-label={L('Pastro', 'Clear', 'Effacer')}>
            <X size={18} />
          </button>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label={L('Sugjerime', 'Suggestions', 'Suggestions')}>
          {suggestions.map(s => (
            <button key={s} type="button" onClick={() => choose(s)} className="btn btn-secondary shrink-0 font-normal"><Search size={13} className="text-gray-400" />{s}</button>
          ))}
        </div>
      )}

      {understood.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
          {L('Po kërkoj:', 'Searching:', 'Recherche :')} {understood.map((u, i) => <span key={i} className="badge badge-gray">{u}</span>)}
        </p>
      )}

      <div className="mt-4">
        {!index ? <div className="card"><TableSkeleton rows={4} cols={4} /></div>
          : !text.trim() ? (
            <div className="card">
              <EmptyState icon={Search} title={L('Shkruaj veturën dhe pjesën ose shërbimin', 'Type the vehicle and the part or service', 'Saisissez le véhicule et la pièce ou le service')}
                description={L(`Bazuar në ${index.invoices.length} fatura dhe ${index.lines.length} rreshta. Çdo faturë e re përfshihet vetë.`, `Based on ${index.invoices.length} invoices and ${index.lines.length} lines. New invoices are included automatically.`, `Basé sur ${index.invoices.length} factures et ${index.lines.length} lignes. Les nouvelles factures sont incluses automatiquement.`)}
                action={<div className="flex flex-wrap justify-center gap-2">{EXAMPLES.map(e => <button key={e} type="button" onClick={() => choose(e)} className="btn btn-secondary btn-sm h-auto min-h-[2rem] whitespace-normal font-normal">{e}</button>)}</div>} />
            </div>
          ) : !result || result.total === 0 ? (
            <div className="card">
              <EmptyState icon={SearchX} title={L('Asnjë çmim në faturat tona', 'No price in our invoices', 'Aucun prix dans nos factures')}
                description={L('Këtë nuk e kemi faturuar ende, ose është shkruar ndryshe. Provo vetëm emrin e pjesës.', 'We have not charged for this yet, or it was written differently. Try only the part name.', 'Pas encore facturé, ou écrit autrement. Essayez uniquement le nom de la pièce.')} />
            </div>
          ) : (
            <>
              {result.missing.includes('maker') && <Notice>{L(`Nuk kemi shitur ${q.makers.join(', ')} për këtë kërkim. Këta janë prodhuesit e tjerë.`, `No ${q.makers.join(', ')} sold for this search. These are the other makers.`, `Aucun ${q.makers.join(', ')} vendu pour cette recherche. Voici les autres marques.`)}</Notice>}
              {result.missing.includes('position') && <Notice>{L(`Nuk ka shitje të shënuar “${L(...POSITIONS[q.position])}”. Kontrollo pozicionin te rezultatet.`, `Nothing recorded as “${L(...POSITIONS[q.position])}”. Check the position in the results.`, `Rien d’enregistré « ${L(...POSITIONS[q.position])} ». Vérifiez la position.`)}</Notice>}
              {result.onlySets && <Notice>{L('Kjo pjesë nuk është faturuar veç, vetëm brenda një kompleti.', 'This part was never charged alone, only within a set.', 'Cette pièce n’a jamais été facturée seule, uniquement en lot.')}</Notice>}
              {carAsked && sections[0].level > 0 && <Notice>{L(`Nuk ka përputhje të saktë për ${askedCar}. Këto janë rezultate të ngjashme.`, `No exact match for ${askedCar}. These are similar results.`, `Aucune correspondance exacte pour ${askedCar}. Voici des résultats similaires.`)}</Notice>}

              {visible.map(s => (
                <section key={s.level} className="mb-5">
                  {carAsked && <h2 className="mb-2"><span className={`badge whitespace-normal text-xs ${levels[s.level].cls}`}>{levels[s.level].title}</span></h2>}
                  {tables(s)}
                </section>
              ))}

              {jobs.length > 0 && (
                <section className="mb-5">
                  <h2 className="text-sm font-semibold text-gray-900">{L('Riparime të faturuara: pjesët + puna', 'Repairs charged: parts + labour', 'Réparations facturées : pièces + main-d’œuvre')}</h2>
                  <p className="mb-2 text-xs text-gray-500">{L('Shumat janë nga e njëjta faturë, para zbritjes.', 'Amounts are from the same invoice, before discount.', 'Montants issus de la même facture, avant remise.')}</p>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {(allJobs ? jobs : jobs.slice(0, FIRST_JOBS)).map(j => <JobCard key={j.invoice.id} job={j} money={money} onOffer={offerFromJob} onOpenInvoice={openInvoice} />)}
                  </div>
                  {!allJobs && jobs.length > FIRST_JOBS && (
                    <button type="button" onClick={() => setAllJobs(true)} className="btn btn-secondary mt-3 w-full md:w-auto">{L(`Shfaq edhe ${jobs.length - FIRST_JOBS} riparime`, `Show ${jobs.length - FIRST_JOBS} more repairs`, `Afficher ${jobs.length - FIRST_JOBS} réparations de plus`)}</button>
                  )}
                </section>
              )}

              {hidden > 0 && (
                <button type="button" onClick={() => setShowOthers(true)} className="btn btn-secondary w-full md:w-auto">
                  {L('Shfaq çmimet nga vetura të tjera', 'Show prices from other vehicles', 'Afficher les prix d’autres véhicules')}
                </button>
              )}
            </>
          )}
      </div>

      <OfferPanel offer={offer} setOffer={setOffer} open={offerOpen} setOpen={setOfferOpen} money={money} shopName={shop.name} onCreateJob={createJob} />
    </div>
  );
}

function Notice({ children }) {
  return <p className="mb-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"><Info size={16} className="mt-0.5 shrink-0" />{children}</p>;
}
