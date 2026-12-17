import { useCallback, useEffect, useState } from 'react';
import { createDefaultPatientProfile } from '../config/defaultPatient';
import {
  savePatientProfile,
  subscribeToPatientProfile,
} from '../services/firestoreService';
import type { PatientProfile } from '../types';

/**
 * Hook temps réel pour la lecture et la mise à jour du profil patiente et de ses seuils personnalisés.
 */
export function usePatientProfile(uid: string | null) {
  const [profile, setProfile] = useState<PatientProfile>(() =>
    createDefaultPatientProfile(uid ?? 'default-patient')
  );
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsubscribe = subscribeToPatientProfile(
      uid,
      (data) => {
        setProfile(data);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, [uid]);

  const updateProfile = useCallback(
    async (updated: PatientProfile) => {
      if (!uid) return;
      setSaving(true);
      setError(null);
      try {
        await savePatientProfile(uid, updated);
      } catch (err: unknown) {
        const msg =
          (err as Error)?.message || 'Erreur lors de la sauvegarde du profil patiente.';
        setError(msg);
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [uid]
  );

  return {
    profile,
    loading,
    saving,
    error,
    updateProfile,
  };
}
