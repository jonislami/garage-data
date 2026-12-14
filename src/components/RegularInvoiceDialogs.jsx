import { useState } from 'react';
import { X, Loader2, Trash2, Hash, Undo2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from './ui';
import { L } from '../lib/i18n';

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden" onClick={onClose}>
      <div className="card w-full max-w-md animate-fade-in" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="card-header">
          <h2 className="card-title">{title}</h2>
          <button type="button" onClick={onClose} className="btn-icon" aria-label="Close"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Leave a gap in the month's sequence, or move later invoices down by one
function GapChoice({ al, closeGap, setCloseGap }) {
  return (
    <fieldset className="space-y-2">
      <label className="flex items-start gap-2 cursor-pointer">
        <input type="radio" name="gap" className="mt-0.5" checked={!closeGap} onChange={() => setCloseGap(false)} />
        <span>
          <span className="font-medium text-gray-900">{L('Mos i prek faturat e tjera', 'Leave other invoices as they are', 'Laisser les autres factures telles quelles')}</span>
          <span className="block text-xs text-gray-500">{L('Numri mbetet i lirë (boshllëk në radhë).', 'The number stays free (a gap in the sequence).', 'Le numéro reste libre (un trou dans la numérotation).')}</span>
        </span>
      </label>
      <label className="flex items-start gap-2 cursor-pointer">
        <input type="radio" name="gap" className="mt-0.5" checked={closeGap} onChange={() => setCloseGap(true)} />
        <span>
          <span className="font-medium text-gray-900">{L('Mbyll boshllëkun', 'Close the gap', 'Combler le trou')}</span>
          <span className="block text-xs text-gray-500">
            {L('Faturat e mëvonshme të këtij muaji zbresin një numër (p.sh. 05 → 04). Kujdes: faturat e printuara më parë do të kenë numër tjetër.', 'Later invoices of this month move down by one (e.g. 05 → 04). Careful: invoices already printed will then show a different number.', 'Les factures suivantes du mois reculent d’un numéro (ex. 05 → 04). Attention : les factures déjà imprimées afficheront alors un autre numéro.')}
          </span>
        </span>
      </label>
    </fieldset>
  );
}

// "2026-09" -> "092026"
const periodLabel = period => (period ? `${period.slice(5, 7)}${period.slice(0, 4)}` : '');
const formatNumber = (seq, period) => `${String(seq).padStart(2, '0')}/${periodLabel(period)}`;

// Change the NN part of a regular invoice number (the month always follows the invoice date)
export function ChangeNumberDialog({ invoice, al, isOnline, onClose, onChanged }) {
  const toast = useToast();
  const [seq, setSeq] = useState(String(invoice.regular_seq || ''));
  const [saving, setSaving] = useState(false);
  const n = parseInt(seq, 10);
  const valid = Number.isInteger(n) && n >= 1 && n <= 9999;

  async function save(e) {
    e.preventDefault();
    if (!isOnline) return toast.error(L('Ndryshimi i numrit kërkon internet.', 'Changing the number requires internet.', 'La modification du numéro nécessite Internet.'));
    if (!valid) return;
    setSaving(true);
    const { data, error } = await supabase.rpc('set_regular_invoice_number', { p_service_id: invoice.id, p_seq: n });
    setSaving(false);
    if (error) {
      const taken = /already used/i.test(error.message);
      return toast.error(taken
        ? (L(`Numri ${formatNumber(n, invoice.regular_period)} është i zënë nga një faturë tjetër.`, `Number ${formatNumber(n, invoice.regular_period)} is already used by another invoice.`, `Le numéro ${formatNumber(n, invoice.regular_period)} est déjà utilisé par une autre facture.`))
        : (L('Gabim: ', 'Error: ', 'Erreur : ')) + error.message);
    }
    toast.success(L(`Numri u ndryshua në ${data}.`, `Number changed to ${data}.`, `Numéro modifié en ${data}.`));
    onChanged({ regular_seq: n, regular_number: data });
  }

  return (
    <Modal title={L('Ndrysho numrin e faturës', 'Change invoice number', 'Modifier le numéro de facture')} onClose={onClose}>
      <form onSubmit={save}>
        <div className="p-4 md:p-5 space-y-3">
          <p className="text-sm text-gray-600">
            {L('Numri aktual:', 'Current number:', 'Numéro actuel :')} <span className="font-code font-medium text-gray-900">{invoice.regular_number}</span>
          </p>
          <div>
            <label className="label">{L('Numri i ri (NN)', 'New number (NN)', 'Nouveau numéro (NN)')}</label>
            <div className="flex items-center gap-2">
              <input autoFocus type="number" min="1" max="9999" className="input w-28 font-code" value={seq} onChange={e => setSeq(e.target.value)} />
              <span className="font-code text-gray-500">/{periodLabel(invoice.regular_period)}</span>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            {L('Muaji merret nga data e faturës. Numri nuk mund të jetë i njëjtë me një faturë tjetër të këtij muaji. Faturat e tjera nuk ndryshojnë.', 'The month comes from the invoice date. The number cannot match another invoice of this month. Other invoices are not changed.', 'Le mois provient de la date de la facture. Le numéro ne peut pas être identique à celui d’une autre facture du mois. Les autres factures ne sont pas modifiées.')}
          </p>
        </div>
        <div className="px-4 md:px-5 py-3 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">{L('Anulo', 'Cancel', 'Annuler')}</button>
          <button type="submit" disabled={saving || !valid} className="btn btn-primary">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Hash size={16} />}
            {valid ? `${L('Ruaj', 'Save', 'Enregistrer')} ${formatNumber(n, invoice.regular_period)}` : (L('Ruaj', 'Save', 'Enregistrer'))}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Delete a numbered regular invoice, optionally closing the gap in that month's sequence
export function DeleteRegularDialog({ invoice, al, isOnline, onClose, onDeleted }) {
  const toast = useToast();
  const [closeGap, setCloseGap] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const word = L('FSHI', 'DELETE', 'SUPPRIMER');

  async function remove(e) {
    e.preventDefault();
    if (!isOnline) return toast.error(L('Fshirja e faturës së rregullt kërkon internet.', 'Deleting a regular invoice requires internet.', 'La suppression d’une facture numérotée nécessite Internet.'));
    setDeleting(true);
    const { data: moved, error } = await supabase.rpc('delete_regular_invoice', { p_service_id: invoice.id, p_close_gap: closeGap });
    setDeleting(false);
    if (error) return toast.error((L('Gabim gjatë fshirjes: ', 'Error deleting: ', 'Erreur lors de la suppression : ')) + error.message);
    toast.success(L(
      `Fatura ${invoice.regular_number} u fshi.${moved ? ` ${moved} fatura u rinumëruan.` : ''}`,
      `Invoice ${invoice.regular_number} deleted.${moved ? ` ${moved} invoice${moved === 1 ? ' was' : 's were'} renumbered.` : ''}`,
      `Facture ${invoice.regular_number} supprimée.${moved ? ` ${moved} facture${moved === 1 ? ' a été renumérotée' : 's ont été renumérotées'}.` : ''}`));
    onDeleted();
  }

  return (
    <Modal title={L(`Fshi faturën ${invoice.regular_number}`, `Delete invoice ${invoice.regular_number}`, `Supprimer la facture ${invoice.regular_number}`)} onClose={onClose}>
      <form onSubmit={remove}>
        <div className="p-4 md:p-5 space-y-4 text-sm">
          <p className="text-gray-700">
            {L('Kjo faturë e rregullt do të fshihet përgjithmonë bashkë me artikujt e saj.', 'This regular invoice and its line items will be deleted permanently.', 'Cette facture numérotée et ses lignes seront supprimées définitivement.')}
          </p>
          <GapChoice al={al} closeGap={closeGap} setCloseGap={setCloseGap} />
          <div>
            <label className="label">{L(`Shkruani ${word} për të konfirmuar`, `Type ${word} to confirm`, `Tapez ${word} pour confirmer`)}</label>
            <input className="input" value={confirmText} onChange={e => setConfirmText(e.target.value)} />
          </div>
        </div>
        <div className="px-4 md:px-5 py-3 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">{L('Anulo', 'Cancel', 'Annuler')}</button>
          <button type="submit" disabled={deleting || confirmText.trim().toUpperCase() !== word} className="btn btn-danger">
            {deleting ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} {L('Fshi faturën', 'Delete invoice', 'Supprimer la facture')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Turn a numbered regular invoice back into a normal one
export function ConvertToNormalDialog({ invoice, al, isOnline, onClose, onConverted }) {
  const toast = useToast();
  const [closeGap, setCloseGap] = useState(false);
  const [saving, setSaving] = useState(false);

  async function convert(e) {
    e.preventDefault();
    if (!isOnline) return toast.error(L('Ky veprim kërkon internet.', 'This requires internet.', 'Cette action nécessite Internet.'));
    setSaving(true);
    const { data: moved, error } = await supabase.rpc('unset_regular_invoice', { p_service_id: invoice.id, p_close_gap: closeGap });
    setSaving(false);
    if (error) return toast.error((L('Gabim: ', 'Error: ', 'Erreur : ')) + error.message);
    toast.success(L(
      `Fatura ${invoice.regular_number} u kthye në faturë normale.${moved ? ` ${moved} fatura u rinumëruan.` : ''}`,
      `Invoice ${invoice.regular_number} is now a normal invoice.${moved ? ` ${moved} invoice${moved === 1 ? ' was' : 's were'} renumbered.` : ''}`,
      `La facture ${invoice.regular_number} est désormais une facture normale.${moved ? ` ${moved} facture${moved === 1 ? ' a été renumérotée' : 's ont été renumérotées'}.` : ''}`));
    onConverted();
  }

  return (
    <Modal title={L(`Kthe ${invoice.regular_number} në faturë normale`, `Turn ${invoice.regular_number} into a normal invoice`, `Transformer ${invoice.regular_number} en facture normale`)} onClose={onClose}>
      <form onSubmit={convert}>
        <div className="p-4 md:p-5 space-y-4 text-sm">
          <p className="text-gray-700">
            {L('Fatura mbetet me të gjithë artikujt, por humb numrin e rregullt dhe kalon te faturat normale. Nëse e ktheni sërish në të rregullt, merr numrin e radhës.', 'The invoice keeps all its items but loses its regular number and moves to the normal invoices. If you make it regular again, it gets the next number.', 'La facture conserve toutes ses lignes mais perd son numéro et passe dans les factures normales. Si vous la numérotez à nouveau, elle prendra le numéro suivant.')}
          </p>
          <GapChoice al={al} closeGap={closeGap} setCloseGap={setCloseGap} />
        </div>
        <div className="px-4 md:px-5 py-3 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">{L('Anulo', 'Cancel', 'Annuler')}</button>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Undo2 size={16} />} {L('Kthe në normale', 'Make normal', 'Rendre normale')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
