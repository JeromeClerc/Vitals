import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  createDefaultPatientProfile,
  generateSampleVitalsData,
} from '../config/defaultPatient';
import { db, isFirebaseConfigured } from '../config/firebase';
import type {
  BloodPressureEntry,
  HeartRateEntry,
  PatientProfile,
  VitalEntry,
} from '../types';
import {
  evaluateBloodPressureEntry,
  evaluateHeartRate,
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
function hrStorageKey(uid: string): string {
  return `vitals_hr_${uid}_v1`;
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
            // Hors-ligne initial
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
  const currentBp = readLocalJson<BloodPressureEntry[]>(bpStorageKey(uid), []);
  const currentVitals = readLocalJson<VitalEntry[]>(vitalsStorageKey(uid), []);
  const currentHr = readLocalJson<HeartRateEntry[]>(hrStorageKey(uid), []);
  const recalculated = recalculateAllEntries(
    currentBp,
    currentVitals,
    updated,
    currentHr
  );
  localStorage.setItem(bpStorageKey(uid), JSON.stringify(recalculated.bpEntries));
  localStorage.setItem(vitalsStorageKey(uid), JSON.stringify(recalculated.vitalEntries));
  localStorage.setItem(hrStorageKey(uid), JSON.stringify(recalculated.heartRateEntries));
  notifyLocalChange();
}

/**
 * Abonnement temps réel aux mesures de Pression Artérielle.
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
        const list = snap.docs.map((d) => ({
          ...(d.data() as BloodPressureEntry),
          id: (d.data() as BloodPressureEntry).id || d.id,
        }));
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
        const list = snap.docs.map((d) => ({
          ...(d.data() as VitalEntry),
          id: (d.data() as VitalEntry).id || d.id,
        }));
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
 * Abonnement temps réel à la collection indépendante `heart_rate` (triée par `measuredAt` décroissant).
 */
export function subscribeToHeartRateEntries(
  uid: string,
  onData: (entries: HeartRateEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const colRef = collection(db, 'users', uid, 'heart_rate');
    const q = query(colRef, orderBy('measuredAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => {
          const raw = d.data() as HeartRateEntry;
          return {
            ...raw,
            id: raw.id || d.id,
            linkedRecordId: raw.linkedRecordId ?? null,
          };
        });
        onData(list);
      },
      (err) => onError?.(err)
    );
  }

  const loadLocal = () => {
    const list = readLocalJson<HeartRateEntry[]>(hrStorageKey(uid), []);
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
 * Écriture atomique (`writeBatch`) d'une mesure de Pression Artérielle et de son éventuel
 * document `heart_rate` lié (`source: 'blood_pressure'`, `linkedRecordId: bpEntry.id`).
 * Si `hrEntry` vaut `null` (ex: BPM effacé lors d'une édition), tout document `heart_rate` lié est supprimé dans le même batch.
 */
export async function upsertBloodPressureWithHeartRate(
  uid: string,
  bpEntry: BloodPressureEntry,
  hrEntry: HeartRateEntry | null
): Promise<void> {
  if (isFirebaseConfigured && db) {
    const firestoreDb = db;
    const batch = writeBatch(firestoreDb);
    const bpRef = doc(firestoreDb, 'users', uid, 'bloodPressureEntries', bpEntry.id);
    batch.set(bpRef, stripUndefined(bpEntry));

    const hrCol = collection(firestoreDb, 'users', uid, 'heart_rate');
    const linkedSnap = await getDocs(
      query(hrCol, where('linkedRecordId', '==', bpEntry.id))
    );

    if (hrEntry) {
      for (const existingDoc of linkedSnap.docs) {
        if (existingDoc.id !== hrEntry.id) {
          batch.delete(existingDoc.ref);
        }
      }
      const hrRef = doc(firestoreDb, 'users', uid, 'heart_rate', hrEntry.id);
      batch.set(hrRef, stripUndefined(hrEntry));
    } else {
      for (const existingDoc of linkedSnap.docs) {
        batch.delete(existingDoc.ref);
      }
    }

    await batch.commit();
    return;
  }

  // Mode local atomique
  const bpList = readLocalJson<BloodPressureEntry[]>(bpStorageKey(uid), []);
  const bpIdx = bpList.findIndex((item) => item.id === bpEntry.id);
  if (bpIdx >= 0) bpList[bpIdx] = bpEntry;
  else bpList.unshift(bpEntry);
  bpList.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  localStorage.setItem(bpStorageKey(uid), JSON.stringify(bpList));

  let hrList = readLocalJson<HeartRateEntry[]>(hrStorageKey(uid), []).filter(
    (item) => item.linkedRecordId !== bpEntry.id
  );
  if (hrEntry) {
    hrList.unshift(hrEntry);
    hrList.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  }
  localStorage.setItem(hrStorageKey(uid), JSON.stringify(hrList));
  notifyLocalChange();
}

/**
 * Mise à jour simple d'un document Pression Artérielle (ex: enrichissement asynchrone IA Gemini).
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
 * Suppression en cascade (`writeBatch`) d'une entrée de Pression Artérielle
 * et de tout document `heart_rate` lié via `linkedRecordId`.
 */
export async function removeBloodPressureEntry(uid: string, entryId: string): Promise<void> {
  if (isFirebaseConfigured && db) {
    const firestoreDb = db;
    const batch = writeBatch(firestoreDb);
    batch.delete(doc(firestoreDb, 'users', uid, 'bloodPressureEntries', entryId));

    const hrCol = collection(firestoreDb, 'users', uid, 'heart_rate');
    const linkedSnap = await getDocs(query(hrCol, where('linkedRecordId', '==', entryId)));
    for (const linkedDoc of linkedSnap.docs) {
      batch.delete(linkedDoc.ref);
    }

    await batch.commit();
    return;
  }

  const bpList = readLocalJson<BloodPressureEntry[]>(bpStorageKey(uid), []).filter(
    (item) => item.id !== entryId
  );
  const hrList = readLocalJson<HeartRateEntry[]>(hrStorageKey(uid), []).filter(
    (item) => item.linkedRecordId !== entryId
  );
  localStorage.setItem(bpStorageKey(uid), JSON.stringify(bpList));
  localStorage.setItem(hrStorageKey(uid), JSON.stringify(hrList));
  notifyLocalChange();
}

/**
 * Écriture atomique (`writeBatch`) d'une entrée `VitalEntry` (notamment `spo2`) et de son
 * éventuel document `heart_rate` lié (`source: 'spo2'`, `linkedRecordId: vitalEntry.id`).
 */
export async function upsertVitalWithHeartRate(
  uid: string,
  vitalEntry: VitalEntry,
  hrEntry: HeartRateEntry | null
): Promise<void> {
  if (isFirebaseConfigured && db) {
    const firestoreDb = db;
    const batch = writeBatch(firestoreDb);
    const vitalRef = doc(firestoreDb, 'users', uid, 'vitalEntries', vitalEntry.id);
    batch.set(vitalRef, stripUndefined(vitalEntry));

    if (vitalEntry.type === 'spo2' || hrEntry !== null) {
      const hrCol = collection(firestoreDb, 'users', uid, 'heart_rate');
      const linkedSnap = await getDocs(
        query(hrCol, where('linkedRecordId', '==', vitalEntry.id))
      );

      if (hrEntry) {
        for (const existingDoc of linkedSnap.docs) {
          if (existingDoc.id !== hrEntry.id) {
            batch.delete(existingDoc.ref);
          }
        }
        const hrRef = doc(firestoreDb, 'users', uid, 'heart_rate', hrEntry.id);
        batch.set(hrRef, stripUndefined(hrEntry));
      } else {
        for (const existingDoc of linkedSnap.docs) {
          batch.delete(existingDoc.ref);
        }
      }
    }

    await batch.commit();
    return;
  }

  const vList = readLocalJson<VitalEntry[]>(vitalsStorageKey(uid), []);
  const vIdx = vList.findIndex((item) => item.id === vitalEntry.id);
  if (vIdx >= 0) vList[vIdx] = vitalEntry;
  else vList.unshift(vitalEntry);
  vList.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  localStorage.setItem(vitalsStorageKey(uid), JSON.stringify(vList));

  if (vitalEntry.type === 'spo2' || hrEntry !== null) {
    let hrList = readLocalJson<HeartRateEntry[]>(hrStorageKey(uid), []).filter(
      (item) => item.linkedRecordId !== vitalEntry.id
    );
    if (hrEntry) {
      hrList.unshift(hrEntry);
      hrList.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
    }
    localStorage.setItem(hrStorageKey(uid), JSON.stringify(hrList));
  }
  notifyLocalChange();
}

/**
 * Mise à jour simple d'une constante vitale (ex: enrichissement asynchrone IA Gemini).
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
 * Suppression en cascade (`writeBatch`) d'une constante vitale (ex: SpO₂)
 * et de tout document `heart_rate` lié via `linkedRecordId`.
 */
export async function removeVitalEntry(uid: string, entryId: string): Promise<void> {
  if (isFirebaseConfigured && db) {
    const firestoreDb = db;
    const batch = writeBatch(firestoreDb);
    batch.delete(doc(firestoreDb, 'users', uid, 'vitalEntries', entryId));

    const hrCol = collection(firestoreDb, 'users', uid, 'heart_rate');
    const linkedSnap = await getDocs(query(hrCol, where('linkedRecordId', '==', entryId)));
    for (const linkedDoc of linkedSnap.docs) {
      batch.delete(linkedDoc.ref);
    }

    await batch.commit();
    return;
  }

  const vList = readLocalJson<VitalEntry[]>(vitalsStorageKey(uid), []).filter(
    (item) => item.id !== entryId
  );
  const hrList = readLocalJson<HeartRateEntry[]>(hrStorageKey(uid), []).filter(
    (item) => item.linkedRecordId !== entryId
  );
  localStorage.setItem(vitalsStorageKey(uid), JSON.stringify(vList));
  localStorage.setItem(hrStorageKey(uid), JSON.stringify(hrList));
  notifyLocalChange();
}

/**
 * Persiste le recalcul global des statuts dans Firestore ou localStorage après changement des seuils.
 */
export async function persistRecalculatedEntries(
  uid: string,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  heartRateEntries: HeartRateEntry[] = []
): Promise<void> {
  const realHeartRates = heartRateEntries.filter((h) => !h.id.startsWith('legacy_bp_'));

  if (isFirebaseConfigured && db) {
    const firestoreDb = db;
    const allOps: Array<{
      col: 'bloodPressureEntries' | 'vitalEntries' | 'heart_rate';
      id: string;
      data: unknown;
    }> = [
      ...bpEntries.map((b) => ({ col: 'bloodPressureEntries' as const, id: b.id, data: b })),
      ...vitalEntries.map((v) => ({ col: 'vitalEntries' as const, id: v.id, data: v })),
      ...realHeartRates.map((h) => ({ col: 'heart_rate' as const, id: h.id, data: h })),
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
  localStorage.setItem(hrStorageKey(uid), JSON.stringify(realHeartRates));
  notifyLocalChange();
}

function buildSeededCollections(profile: PatientProfile): {
  bpEvaluated: BloodPressureEntry[];
  vitalsEvaluated: VitalEntry[];
  hrEvaluated: HeartRateEntry[];
} {
  const raw = generateSampleVitalsData();

  const hrEvaluated: HeartRateEntry[] = raw.heartRateEntries.map((h) => ({
    ...h,
    status: evaluateHeartRate(h.value, profile.thresholds, h.symptoms),
  }));
  const hrByLinked = new Map<string, HeartRateEntry>();
  for (const h of hrEvaluated) {
    if (h.linkedRecordId) hrByLinked.set(h.linkedRecordId, h);
  }

  const bpEvaluated: BloodPressureEntry[] = [];
  for (const b of raw.bpEntries) {
    const linkedHr = hrByLinked.get(b.id);
    const res = evaluateBloodPressureEntry(b, profile, bpEvaluated, linkedHr?.value);
    bpEvaluated.push({ ...b, ...res });
  }

  const vitalsEvaluated: VitalEntry[] = [];
  for (const v of raw.vitalEntries) {
    const linkedHr = v.type === 'spo2' ? hrByLinked.get(v.id) : undefined;
    const res = evaluateVitalEntry(v, profile, vitalsEvaluated, linkedHr?.value);
    vitalsEvaluated.push({ ...v, ...res });
  }

  return { bpEvaluated, vitalsEvaluated, hrEvaluated };
}

function seedDemoDataLocal(uid: string, profile: PatientProfile): void {
  const { bpEvaluated, vitalsEvaluated, hrEvaluated } = buildSeededCollections(profile);

  localStorage.setItem(
    bpStorageKey(uid),
    JSON.stringify(bpEvaluated.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)))
  );
  localStorage.setItem(
    vitalsStorageKey(uid),
    JSON.stringify(vitalsEvaluated.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)))
  );
  localStorage.setItem(
    hrStorageKey(uid),
    JSON.stringify(hrEvaluated.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)))
  );
}

/**
 * Charge un jeu de mesures d'exemple réaliste sur 8 jours (incluant la collection unifiée `heart_rate`).
 */
export async function seedSampleDataForUser(
  uid: string,
  profile: PatientProfile
): Promise<void> {
  const { bpEvaluated, vitalsEvaluated, hrEvaluated } = buildSeededCollections(profile);
  await persistRecalculatedEntries(uid, bpEvaluated, vitalsEvaluated, hrEvaluated);
}
