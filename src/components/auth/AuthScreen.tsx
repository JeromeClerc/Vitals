import React, { useState } from 'react';
import { Activity, KeyRound, Lock, Mail, PlayCircle } from 'lucide-react';
import { isFirebaseConfigured } from '../../config/firebase';
import { MedicalDisclaimerBanner } from '../common/MedicalDisclaimerBanner';

interface AuthScreenProps {
  error: string | null;
  onClearError: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string) => Promise<void>;
  onLoginDemo: () => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  error,
  onClearError,
  onSignIn,
  onRegister,
  onLoginDemo,
  onResetPassword,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    setResetSuccess(false);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onSignIn(email, password);
      } else if (mode === 'register') {
        await onRegister(email, password);
      } else {
        await onResetPassword(email);
        setResetSuccess(true);
      }
    } catch {
      // L'erreur est déjà stockée dans useAuth
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-sky-50/70 via-slate-50 to-slate-100 px-4 py-8 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="w-full max-w-md space-y-5">
        {/* En-tête identitaire */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-600 to-teal-600 text-white shadow-md">
            <Activity className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Vitals
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Suivi intelligent des constantes vitales à domicile • Canton de Vaud (CH)
          </p>
        </div>

        {/* Carte de connexion */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {!isFirebaseConfigured && (
            <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-900 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-200">
              <p className="font-semibold">Mode local actif (Firebase non configuré dans .env)</p>
              <p className="mt-0.5 text-sky-800/90 dark:text-sky-300/90">
                Les données sont sauvegardées localement sur cet appareil. Renseignez{' '}
                <code className="rounded bg-sky-100 px-1 dark:bg-sky-900">.env</code> pour activer
                la synchronisation temps réel Cloud Firestore.
              </p>
              <button
                type="button"
                onClick={() => onLoginDemo()}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700"
              >
                <PlayCircle className="h-4 w-4" />
                Ouvrir le dossier de démonstration (Marie-Claire Rochat)
              </button>
            </div>
          )}

          <div className="mb-5 flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                onClearError();
              }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                onClearError();
              }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Créer un compte
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Adresse e-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="proche.aidant@exemple.ch"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Mot de passe
                  </label>
                  {mode === 'login' && isFirebaseConfigured && (
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Mot de passe oublié ?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 caractères"
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                {error}
              </div>
            )}

            {resetSuccess && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
                Si un compte existe pour cette adresse, un lien de réinitialisation a été envoyé.
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <KeyRound className="h-4 w-4" />
              {submitting
                ? 'Chargement…'
                : mode === 'login'
                  ? 'Se connecter'
                  : mode === 'register'
                    ? 'Créer le compte familial'
                    : 'Envoyer le lien de réinitialisation'}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="block w-full text-center text-xs text-slate-500 hover:underline"
              >
                Retour à la connexion
              </button>
            )}
          </form>
        </div>

        <MedicalDisclaimerBanner />
      </div>
    </div>
  );
};
