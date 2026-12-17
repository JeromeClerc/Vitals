import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../config/firebase';
import type { AppUser } from '../types';

const LOCAL_USER_STORAGE_KEY = 'vitals_local_auth_user_v1';
const AUTH_CHANGE_EVENT = 'vitals-local-auth-changed';

function mapFirebaseUser(user: User): AppUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    isLocalMode: false,
  };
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
 * S'abonne en temps réel à l'état d'authentification (Firebase Auth ou mode local si .env non renseigné).
 */
export function subscribeToAuthChanges(
  callback: (user: AppUser | null) => void
): () => void {
  if (isFirebaseConfigured && auth) {
    return onAuthStateChanged(auth, (fbUser) => {
      callback(fbUser ? mapFirebaseUser(fbUser) : null);
    });
  }

  // Mode local hors-ligne (avant configuration Firebase)
  callback(readLocalUser());
  const handler = () => callback(readLocalUser());
  window.addEventListener(AUTH_CHANGE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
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

  if (isFirebaseConfigured && auth) {
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      return mapFirebaseUser(cred.user);
    } catch (err: unknown) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }

  const localUser: AppUser = {
    uid: `local-${btoa(cleanEmail).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || 'default'}`,
    email: cleanEmail,
    isLocalMode: true,
  };
  writeLocalUser(localUser);
  return localUser;
}

/**
 * Création de compte par e-mail et mot de passe.
 */
export async function registerWithEmail(email: string, password: string): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || password.length < 6) {
    throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }

  if (isFirebaseConfigured && auth) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      return mapFirebaseUser(cred.user);
    } catch (err: unknown) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }

  return signInWithEmail(cleanEmail, password);
}

/**
 * Accès rapide en mode démonstration locale (uniquement lorsque Firebase n'est pas configuré).
 */
export async function signInLocalDemo(): Promise<AppUser> {
  const demoUser: AppUser = {
    uid: 'local-demo-vaud',
    email: 'famille.rochat@vitals-demo.ch',
    displayName: 'Famille Rochat (Vaud)',
    isLocalMode: true,
  };
  writeLocalUser(demoUser);
  return demoUser;
}

/**
 * Envoi d'un e-mail de réinitialisation de mot de passe via Firebase Auth.
 */
export async function resetPassword(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Veuillez indiquer votre adresse e-mail.');
  }
  if (isFirebaseConfigured && auth) {
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err: unknown) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }
}

/**
 * Déconnexion de l'utilisateur courant.
 */
export async function signOutUser(): Promise<void> {
  if (isFirebaseConfigured && auth) {
    await firebaseSignOut(auth);
    return;
  }
  writeLocalUser(null);
}

function translateFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Identifiants incorrects. Vérifiez votre adresse e-mail et votre mot de passe.';
    case 'auth/email-already-in-use':
      return 'Cette adresse e-mail est déjà associée à un compte existant.';
    case 'auth/weak-password':
      return 'Le mot de passe choisi est trop faible (minimum 6 caractères).';
    case 'auth/invalid-email':
      return "Le format de l'adresse e-mail est invalide.";
    case 'auth/too-many-requests':
      return 'Trop de tentatives rapprochées. Veuillez patienter quelques instants.';
    default:
      return (err as Error)?.message || 'Une erreur est survenue lors de l’authentification.';
  }
}
