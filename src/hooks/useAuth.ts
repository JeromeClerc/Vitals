import { useCallback, useEffect, useState } from 'react';
import {
  registerWithEmail,
  resetPassword,
  signInLocalDemo,
  signInWithEmail,
  signOutUser,
  subscribeToAuthChanges,
} from '../services/authService';
import type { AppUser } from '../types';

/**
 * Hook d'authentification utilisateur (Firebase Auth e-mail/mot de passe + mode local de secours).
 */
export function useAuth() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges((currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    try {
      await signInWithEmail(email, password);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Échec de connexion.';
      setError(msg);
      throw err;
    }
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    setError(null);
    try {
      await registerWithEmail(email, password);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'Échec de création du compte.';
      setError(msg);
      throw err;
    }
  }, []);

  const loginDemo = useCallback(async () => {
    setError(null);
    await signInLocalDemo();
  }, []);

  const sendReset = useCallback(async (email: string) => {
    setError(null);
    try {
      await resetPassword(email);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Impossible d'envoyer l'e-mail.";
      setError(msg);
      throw err;
    }
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    await signOutUser();
  }, []);

  return {
    user,
    loading,
    error,
    clearError: () => setError(null),
    signIn,
    register,
    loginDemo,
    sendReset,
    signOut,
  };
}
