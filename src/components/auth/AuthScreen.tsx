import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  HeartHandshake,
  KeyRound,
  Lock,
  Mail,
  PlayCircle,
  Stethoscope,
  Ticket,
  User,
} from 'lucide-react';
import { isApiConfigured } from '../../services/apiClient';
import type { RegisterOptions } from '../../services/authService';
import type { AccountType } from '../../types';
import { MedicalDisclaimerBanner } from '../common/MedicalDisclaimerBanner';

interface AuthScreenProps {
  error: string | null;
  onClearError: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onRegister: (options: RegisterOptions) => Promise<void>;
  onLoginDemo: (accountType: AccountType) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
}

const ACCOUNT_TYPE_OPTIONS: Array<{
  id: AccountType;
  label: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'organization',
    label: 'Entreprise',
    subtitle: 'Cabinet / équipe de soignants',
    icon: Building2,
  },
  {
    id: 'independent',
    label: 'Indépendant',
    subtitle: 'Infirmier·ère / praticien libéral',
    icon: Stethoscope,
  },
  {
    id: 'private',
    label: 'Particulier',
    subtitle: 'Proche aidant (jusqu’à 2 patients)',
    icon: HeartHandshake,
  },
];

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
  const [displayName, setDisplayName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('private');
  const [organizationName, setOrganizationName] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('invite');
    if (token && token.trim()) {
      setInviteToken(token.trim());
      setAccountType('organization');
      setMode('register');
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    setResetSuccess(false);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onSignIn(email, password);
      } else if (mode === 'register') {
        await onRegister({
          email,
          password,
          displayName,
          accountType,
          organizationName: accountType === 'organization' ? organizationName : undefined,
          inviteToken: inviteToken.trim() || undefined,
        });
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
            Suivi clinique sécurisé • Hébergement Suisse (Infomaniak / MariaDB)
          </p>
        </div>

        {/* Carte de connexion */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {!isApiConfigured && (
            <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-900 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-200">
              <p className="font-semibold">Mode démonstration local (API PHP non configurée)</p>
              <p className="mt-0.5 text-sky-800/90 dark:text-sky-300/90">
                Renseignez <code className="rounded bg-sky-100 px-1 dark:bg-sky-900">VITE_API_BASE_URL</code> dans{' '}
                <code className="rounded bg-sky-100 px-1 dark:bg-sky-900">.env</code> pour vous connecter au serveur MariaDB Infomaniak.
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onLoginDemo('organization')}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-lg bg-sky-600 px-2 py-2 text-[11px] font-semibold text-white shadow-sm transition hover:bg-sky-700"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Entreprise</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLoginDemo('independent')}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-lg bg-teal-600 px-2 py-2 text-[11px] font-semibold text-white shadow-sm transition hover:bg-teal-700"
                >
                  <Stethoscope className="h-3.5 w-3.5" />
                  <span>Indépendant</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLoginDemo('private')}
                  className="inline-flex flex-col items-center justify-center gap-1 rounded-lg bg-slate-700 px-2 py-2 text-[11px] font-semibold text-white shadow-sm transition hover:bg-slate-800"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  <span>Particulier</span>
                </button>
              </div>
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
            {mode === 'register' && (
              <>
                {inviteToken ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <p className="font-semibold">Invitation d’équipe détectée</p>
                    <p className="mt-0.5 text-[11px]">
                      Créez votre compte avec l’adresse e-mail invitée pour rejoindre votre
                      entreprise.
                    </p>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Type de compte
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {ACCOUNT_TYPE_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = accountType === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAccountType(opt.id)}
                            className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition ${
                              active
                                ? 'border-sky-500 bg-sky-50 text-sky-900 ring-2 ring-sky-500/20 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-100'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="mb-1 h-4 w-4 text-sky-600 dark:text-sky-400" />
                            <span className="text-xs font-semibold">{opt.label}</span>
                            <span className="mt-0.5 text-[10px] leading-tight text-slate-500 dark:text-slate-400">
                              {opt.subtitle}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nom complet
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex: Claire Mercier"
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                {accountType === 'organization' && !inviteToken && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nom de l’entreprise / cabinet *
                    </label>
                    <div className="relative">
                      <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                        placeholder="Ex: Cabinet Infirmières du Léman"
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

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
                  placeholder="prenom.nom@exemple.ch"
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
                  {mode === 'login' && isApiConfigured && (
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

            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Code d’invitation (optionnel, si invité par une entreprise)
                </label>
                <div className="relative">
                  <Ticket className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={inviteToken}
                    onChange={(e) => setInviteToken(e.target.value)}
                    placeholder="Laisser vide pour un nouveau compte"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                    ? 'Créer mon compte'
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
