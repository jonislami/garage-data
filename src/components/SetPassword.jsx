import { useState } from 'react';
import { Loader2, KeyRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useLanguage } from '../LanguageContext';
import { L } from '../lib/i18n';

// Shown after opening an invitation or password-reset link: the user picks their password.
export default function SetPassword({ invited, onDone }) {
  const { language } = useLanguage();
  const al = language === 'al';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save(e) {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError(L('Fjalëkalimi duhet të ketë të paktën 8 shkronja.', 'The password must be at least 8 characters.', 'Le mot de passe doit contenir au moins 8 caractères.'));
    if (password !== confirm) return setError(L('Fjalëkalimet nuk përputhen.', 'The passwords do not match.', 'Les mots de passe ne correspondent pas.'));
    setSaving(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (err) return setError(err.message);
    onDone();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
      <form onSubmit={save} className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-6 sm:p-8 shadow-sm">
        <div className="mb-5 flex items-center gap-2.5">
          <img src="/applogo.png" alt="" className="h-8 w-8 object-contain" />
          <span className="text-lg font-semibold tracking-tight text-gray-900">Garage<span className="text-blue-600">Data</span></span>
        </div>
        <h1 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
          <KeyRound size={18} /> {invited ? (L('Mirë se vini! Zgjidhni fjalëkalimin', 'Welcome! Choose your password', 'Bienvenue ! Choisissez votre mot de passe')) : (L('Fjalëkalim i ri', 'New password', 'Nouveau mot de passe'))}
        </h1>
        <p className="mt-1 mb-5 text-sm text-gray-500">
          {L('Me këtë fjalëkalim do të kyçeni herët e tjera.', 'You will use this password to sign in from now on.', 'Vous utiliserez désormais ce mot de passe pour vous connecter.')}
        </p>
        <label className="label" htmlFor="pw">{L('Fjalëkalimi', 'Password', 'Mot de passe')}</label>
        <input id="pw" type="password" autoComplete="new-password" autoFocus className="input mb-3" value={password} onChange={e => setPassword(e.target.value)} />
        <label className="label" htmlFor="pw2">{L('Përsëriteni fjalëkalimin', 'Repeat the password', 'Répétez le mot de passe')}</label>
        <input id="pw2" type="password" autoComplete="new-password" className="input" value={confirm} onChange={e => setConfirm(e.target.value)} />
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={saving} className="btn btn-primary mt-5 w-full">
          {saving && <Loader2 size={16} className="animate-spin" />} {L('Ruaj fjalëkalimin', 'Save password', 'Enregistrer le mot de passe')}
        </button>
      </form>
    </div>
  );
}
