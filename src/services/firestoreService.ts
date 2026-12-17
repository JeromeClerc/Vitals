import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  createDefaultPatientProfile,
  generateSampleVitalsData,
} from '../config/defaultPatient';
import { db, isFirebaseConfigured } from '../config/firebase';
import type { BloodPressureEntry, PatientProfile, VitalEntry } from '../types';
import {
  evaluateBloodPressureEntry,
  evaluateVitalEntry,
  recalculateAllEntries,
} from './evaluationEngine';

const LOCAL_DATA_EVENT = 'vitals-local-data-changed';

function profileStorageKey(uid: string): string {
  return `vitals_profile_${uid}_v1`;
}
function bpStorageKey(uid: string): string {
  return `vitals_bp_${uid}_v1`;
}
function vitalsStorageKey(uid: string): string {
  return `vitals_entries_${uid}_v1`;
}

function notifyLocalChange(): void {
  window.dispatchEvent(new CustomEvent(LOCAL_DATA_EVENT));
}

/**
 * Supprime les clés ayant pour valeur `undefined` afin de respecter les exigences strictes de Cloud Firestore.
 */
function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Abonnement temps réel au profil patiente (Firestore ou localStorage).
 */
export function subscribeToPatientProfile(
  uid: string,
  onData: (profile: PatientProfile) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const ref = doc(db, 'users', uid, 'settings', 'patientProfile');
    return onSnapshot(
      ref,
      async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PatientProfile;
          onData({ ...createDefaultPatientProfile(uid), ...data, id: uid });
        } else {
          const initial = createDefaultPatientProfile(uid);
          try {
            await setDoc(ref, stripUndefined(initial));
          } catch {
            // Si hors-ligne initial, on remet quand même le profil par défaut en mémoire
          }
          onData(initial);
        }
      },
      (err) => onError?.(err)
    );
  }

  const loadLocal = () => {
    const key = profileStorageKey(uid);
    const existing = readLocalJson<PatientProfile | null>(key, null);
    if (existing) {
      onData(existing);
    } else {
      const initial = createDefaultPatientProfile(uid);
      localStorage.setItem(key, JSON.stringify(initial));
      // Si compte de démo local, on pré-charge les mesures d'exemple au premier lancement
      if (uid === 'local-demo-vaud' && !localStorage.getItem(bpStorageKey(uid))) {
        seedDemoDataLocal(uid, initial);
      }
      onData(initial);
    }
  };

  loadLocal();
  window.addEventListener(LOCAL_DATA_EVENT, loadLocal);
  window.addEventListener('storage', loadLocal);
  return () => {
    window.removeEventListener(LOCAL_DATA_EVENT, loadLocal);
    window.removeEventListener('storage', loadLocal);
  };
}

/**
 * Enregistre le profil patiente mis à jour.
 */
export async function savePatientProfile(
  uid: string,
  profile: PatientProfile
): Promise<void> {
  const updated: PatientProfile = {
    ...profile,
    id: uid,
    updatedAt: new Date().toISOString(),
  };

  if (isFirebaseConfigured && db) {
    const ref = doc(db, 'users', uid, 'settings', 'patientProfile');
    await setDoc(ref, stripUndefined(updated));
    return;
  }

  localStorage.setItem(profileStorageKey(uid), JSON.stringify(updated));
  // Recalculer automatiquement les couleurs de l'historique local selon les nouveaux seuils
  const currentBp = readLocalJson<BloodPressureEntry[]>(bpStorageKey(uid), []);
  const currentVitals = readLocalJson<VitalEntry[]>(vitalsStorageKey(uid), []);
  const recalculated = recalculateAllEntries(currentBp, currentVitals, updated);
  localStorage.setItem(bpStorageKey(uid), JSON.stringify(recalculated.bpEntries));
  localStorage.setItem(vitalsStorageKey(uid), JSON.stringify(recalculated.vitalEntries));
  notifyLocalChange();
}

/**
 * Abonnement temps réel aux mesures de Pression Artérielle & Pouls.
 */
export function subscribeToBloodPressureEntries(
  uid: string,
  onData: (entries: BloodPressureEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const colRef = collection(db, 'users', uid, 'bloodPressureEntries');
    const q = query(colRef, orderBy('measuredAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as BloodPressureEntry);
        onData(list);
      },
      (err) => onError?.(err)
    );
  }

  const loadLocal = () => {
    const list = readLocalJson<BloodPressureEntry[]>(bpStorageKey(uid), []);
    list.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
    onData(list);
  };

  loadLocal();
  window.addEventListener(LOCAL_DATA_EVENT, loadLocal);
  window.addEventListener('storage', loadLocal);
  return () => {
    window.removeEventListener(LOCAL_DATA_EVENT, loadLocal);
    window.removeEventListener('storage', loadLocal);
  };
}

/**
 * Abonnement temps réel aux autres constantes vitales (Glycémie, SpO2, Température, Poids).
 */
export function subscribeToVitalEntries(
  uid: string,
  onData: (entries: VitalEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const colRef = collection(db, 'users', uid, 'vitalEntries');
    const q = query(colRef, orderBy('measuredAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as VitalEntry);
        onData(list);
      },
      (err) => onError?.(err)
    );
  }

  const loadLocal = () => {
    const list = readLocalJson<VitalEntry[]>(vitalsStorageKey(uid), []);
    list.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
    onData(list);
  };

  loadLocal();
  window.addEventListener(LOCAL_DATA_EVENT, loadLocal);
  window.addEventListener('storage', loadLocal);
  return () => {
    window.removeEventListener(LOCAL_DATA_EVENT, loadLocal);
    window.removeEventListener('storage', loadLocal);
  };
}

/**
 * Ajoute ou met à jour une entrée de Pression Artérielle.
 */
export async function upsertBloodPressureEntry(
  uid: string,
  entry: BloodPressureEntry
): Promise<void> {
  if (isFirebaseConfigured && db) {
    const ref = doc(db, 'users', uid, 'bloodPressureEntries', entry.id);
    await setDoc(ref, stripUndefined(entry));
    return;
  }

  const list = readLocalJson<BloodPressureEntry[]>(bpStorageKey(uid), []);
  const idx = list.findIndex((item) => item.id === entry.id);
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  list.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  localStorage.setItem(bpStorageKey(uid), JSON.stringify(list));
  notifyLocalChange();
}

/**
 * Supprime une entrée de Pression Artérielle.
 */
export async function removeBloodPressureEntry(uid: string, entryId: string): Promise<void> {
  if (isFirebaseConfigured && db) {
    await deleteDoc(doc(db, 'users', uid, 'bloodPressureEntries', entryId));
    return;
  }

  const list = readLocalJson<BloodPressureEntry[]>(bpStorageKey(uid), []).filter(
    (item) => item.id !== entryId
  );
  localStorage.setItem(bpStorageKey(uid), JSON.stringify(list));
  notifyLocalChange();
}

/**
 * Ajoute ou met à jour une entrée de constante vitale (Poids, Glycémie, SpO2, Température).
 */
export async function upsertVitalEntry(uid: string, entry: VitalEntry): Promise<void> {
  if (isFirebaseConfigured && db) {
    const ref = doc(db, 'users', uid, 'vitalEntries', entry.id);
    await setDoc(ref, stripUndefined(entry));
    return;
  }

  const list = readLocalJson<VitalEntry[]>(vitalsStorageKey(uid), []);
  const idx = list.findIndex((item) => item.id === entry.id);
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  list.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  localStorage.setItem(vitalsStorageKey(uid), JSON.stringify(list));
  notifyLocalChange();
}

/**
 * Supprime une entrée de constante vitale.
 */
export async function removeVitalEntry(uid: string, entryId: string): Promise<void> {
  if (isFirebaseConfigured && db) {
    await deleteDoc(doc(db, 'users', uid, 'vitalEntries', entryId));
    return;
  }

  const list = readLocalJson<VitalEntry[]>(vitalsStorageKey(uid), []).filter(
    (item) => item.id !== entryId
  );
  localStorage.setItem(vitalsStorageKey(uid), JSON.stringify(list));
  notifyLocalChange();
}

/**
 * Persiste le recalcul global des statuts dans Firestore ou localStorage après changement des seuils.
 */
export async function persistRecalculatedEntries(
  uid: string,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[]
): Promise<void> {
  if (isFirebaseConfigured && db) {
    const firestoreDb = db;
    // Découpage en lots de 400 opérations max (limite Firestore = 500)
    const allOps: Array<{ col: 'bloodPressureEntries' | 'vitalEntries'; id: string; data: unknown }> = [
      ...bpEntries.map((b) => ({ col: 'bloodPressureEntries' as const, id: b.id, data: b })),
      ...vitalEntries.map((v) => ({ col: 'vitalEntries' as const, id: v.id, data: v })),
    ];

    for (let i = 0; i < allOps.length; i += 400) {
      const batch = writeBatch(firestoreDb);
      for (const op of allOps.slice(i, i + 400)) {
        batch.set(doc(firestoreDb, 'users', uid, op.col, op.id), stripUndefined(op.data));
      }
      await batch.commit();
    }
    return;
  }

  localStorage.setItem(bpStorageKey(uid), JSON.stringify(bpEntries));
  localStorage.setItem(vitalsStorageKey(uid), JSON.stringify(vitalEntries));
  notifyLocalChange();
}

function seedDemoDataLocal(uid: string, profile: PatientProfile): void {
  const raw = generateSampleVitalsData();
  const bpEvaluated: BloodPressureEntry[] = [];
  for (const b of raw.bpEntries) {
    const res = evaluateBloodPressureEntry(b, profile, bpEvaluated);
    bpEvaluated.push({ ...b, ...res });
  }

  const vitalsEvaluated: VitalEntry[] = [];
  for (const v of raw.vitalEntries) {
    const res = evaluateVitalEntry(v, profile, vitalsEvaluated);
    vitalsEvaluated.push({ ...v, ...res });
  }

  localStorage.setItem(
    bpStorageKey(uid),
    JSON.stringify(bpEvaluated.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)))
  );
  localStorage.setItem(
    vitalsStorageKey(uid),
    JSON.stringify(vitalsEvaluated.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)))
  );
}

/**
 * Charge un jeu de mesures d'exemple réaliste sur 8 jours (utile pour tester graphiques et PDF).
 */
export async function seedSampleDataForUser(
  uid: string,
  profile: PatientProfile
): Promise<void> {
  const raw = generateSampleVitalsData();
  const bpEvaluated: BloodPressureEntry[] = [];
  for (const b of raw.bpEntries) {
    const res = evaluateBloodPressureEntry(b, profile, bpEvaluated);
    bpEvaluated.push({ ...b, ...res });
  }

  const vitalsEvaluated: VitalEntry[] = [];
  for (const v of raw.vitalEntries) {
    const res = evaluateVitalEntry(v, profile, vitalsEvaluated);
    vitalsEvaluated.push({ ...v, ...res });
  }

  await persistRecalculatedEntries(uid, bpEvaluated, vitalsEvaluated);
}
