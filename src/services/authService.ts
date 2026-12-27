import type { AccountType, AppUser } from '../types';
import { apiRequest, getAuthToken, isApiConfigured, setAuthToken } from './apiClient';

const LOCAL_USER_STORAGE_KEY = 'vitals_local_auth_user_v2';
const AUTH_CHANGE_EVENT = 'vitals-sql-auth-changed';

export interface RegisterOptions {
  email: string;
  password: string;
  displayName?: string;
  accountType: AccountType;
  organizationName?: string;
  inviteToken?: string;
}

function readLocalUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppUser;
  } catch {
    return null;
  }
}

function writeLocalUser(user: AppUser | null): void {
  if (user) {
    localStorage.setItem(LOCAL_USER_STORAGE_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(LOCAL_USER_STORAGE_KEY);
  }
  window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT));
}

/**
 * S'abonne à l'état d'authentification (API REST PHP via JWT Bearer ou mode local).
 */
export function subscribeToAuthChanges(
  callback: (user: AppUser | null) => void
): () => void {
  let cancelled = false;

  const sync = async () => {
    if (isApiConfigured) {
      const token = getAuthToken();
      if (!token) {
        if (!cancelled) callback(null);
        return;
      }
      try {
        const res = await apiRequest<{ user: AppUser }>('/auth/me');
        if (!cancelled) callback(res.user);
      } catch {
        setAuthToken(null);
        if (!cancelled) callback(null);
      }
      return;
    }

    if (!cancelled) callback(readLocalUser());
  };

  void sync();
  const handler = () => {
    void sync();
  };
  window.addEventListener(AUTH_CHANGE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    cancelled = true;
    window.removeEventListener(AUTH_CHANGE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/**
 * Connexion par e-mail et mot de passe.
 */
export async function signInWithEmail(email: string, password: string): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || password.length < 6) {
    throw new Error('Veuillez saisir un e-mail valide et un mot de passe d’au moins 6 caractères.');
  }

  if (isApiConfigured) {
    const res = await apiRequest<{ token: string; user: AppUser }>('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email: cleanEmail, password },
    });
    setAuthToken(res.token);
    window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT));
    return res.user;
  }

  const localUser: AppUser = {
    uid: `local-${btoa(cleanEmail).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || 'default'}`,
    email: cleanEmail,
    displayName: cleanEmail.split('@')[0],
    accountType: 'private',
    isLocalMode: true,
  };
  writeLocalUser(localUser);
  return localUser;
}

/**
 * Création de compte (Entreprise / Professionnel indépendant / Proche aidant ou via invitation).
 */
export async function registerWithEmail(options: RegisterOptions): Promise<AppUser> {
  const cleanEmail = options.email.trim().toLowerCase();
  if (!cleanEmail || options.password.length < 6) {
    throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }
  if (
    options.accountType === 'organization' &&
    !options.inviteToken?.trim() &&
    !options.organizationName?.trim()
  ) {
    throw new Error("Veuillez saisir le nom de l'entreprise ou du cabinet.");
  }

  if (isApiConfigured) {
    const res = await apiRequest<{ token: string; user: AppUser }>('/auth/register', {
      method: 'POST',
      auth: false,
      body: {
        email: cleanEmail,
        password: options.password,
        displayName: options.displayName?.trim() || undefined,
        accountType: options.accountType,
        organizationName: options.organizationName?.trim() || undefined,
        inviteToken: options.inviteToken?.trim() || undefined,
      },
    });
    setAuthToken(res.token);
    window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT));
    return res.user;
  }

  const uid = `local-${btoa(cleanEmail).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || Date.now()}`;
  const isOrg = options.accountType === 'organization' || Boolean(options.inviteToken?.trim());
  const localUser: AppUser = {
    uid,
    email: cleanEmail,
    displayName: options.displayName?.trim() || cleanEmail.split('@')[0],
    accountType: isOrg ? 'organization' : options.accountType,
    organizationId: isOrg ? `org_${uid}` : null,
    organizationName: isOrg ? options.organizationName?.trim() || 'Cabinet Vitals VD' : null,
    orgRole: isOrg ? (options.inviteToken?.trim() ? 'caregiver' : 'admin') : null,
    isLocalMode: true,
  };
  writeLocalUser(localUser);
  return localUser;
}

/**
 * Accès rapide en mode démonstration locale (selon le type de compte souhaité).
 */
export async function signInLocalDemo(accountType: AccountType = 'private'): Promise<AppUser> {
  if (accountType === 'organization') {
    const demoOrg: AppUser = {
      uid: 'local-demo-org-admin',
      email: 'direction@cabinet-leman.ch',
      displayName: 'Claire Mercier (Responsable)',
      accountType: 'organization',
      organizationId: 'org-cabinet-leman',
      organizationName: 'Cabinet Infirmières du Léman',
      orgRole: 'admin',
      isLocalMode: true,
    };
    writeLocalUser(demoOrg);
    return demoOrg;
  }

  if (accountType === 'independent') {
    const demoIndep: AppUser = {
      uid: 'local-demo-indep',
      email: 'sophie.favre@soins-vaud.ch',
      displayName: 'Sophie Favre (Infirmière indépendante)',
      accountType: 'independent',
      isLocalMode: true,
    };
    writeLocalUser(demoIndep);
    return demoIndep;
  }

  const demoPrivate: AppUser = {
    uid: 'local-demo-vaud',
    email: 'famille.rochat@vitals-demo.ch',
    displayName: 'Famille Rochat (Vaud)',
    accountType: 'private',
    isLocalMode: true,
  };
  writeLocalUser(demoPrivate);
  return demoPrivate;
}

/**
 * Réinitialisation de mot de passe.
 */
export async function resetPassword(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Veuillez indiquer votre adresse e-mail.');
  }
  if (isApiConfigured) {
    await apiRequest('/auth/reset-password', {
      method: 'POST',
      auth: false,
      body: { email: cleanEmail },
    });
  }
}

/**
 * Déconnexion de l'utilisateur courant.
 */
export async function signOutUser(): Promise<void> {
  if (isApiConfigured) {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT));
    return;
  }
  writeLocalUser(null);
}
