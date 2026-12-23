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
import { db, isFirebaseConfigured } from '../config/firebase';
import type {
  IntakeMoment,
  MedicationIntakeLog,
  Prescription,
  StockNotificationSettings,
} from '../types';
import {
  DEFAULT_STOCK_NOTIFICATION_SETTINGS,
  shouldArchivePrescription,
  type DuplicateMedicationConflict,
} from './medicationEngine';

const LOCAL_MEDS_EVENT = 'vitals-local-medications-changed';

function prescriptionsStorageKey(uid: string): string {
  return `vitals_prescriptions_${uid}_v1`;
}
function intakesStorageKey(uid: string): string {
  return `vitals_med_intakes_${uid}_v1`;
}
function notifSettingsStorageKey(uid: string): string {
  return `vitals_med_notif_${uid}_v1`;
}

function notifyLocalMedChange(): void {
  window.dispatchEvent(new CustomEvent(LOCAL_MEDS_EVENT));
}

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

export function generateMedicationDocId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Abonnement temps réel aux ordonnances (actives et archivées).
 */
export function subscribeToPrescriptions(
  uid: string,
  onData: (prescriptions: Prescription[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(
      collection(db, 'users', uid, 'prescriptions'),
      orderBy('date_emission', 'desc')
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as Prescription),
          id: d.id,
        }));
        onData(list);
      },
      (err) => onError?.(err)
    );
  }

  const loadLocal = () => {
    const list = readLocalJson<Prescription[]>(prescriptionsStorageKey(uid), []).sort((a, b) =>
      b.date_emission.localeCompare(a.date_emission)
    );
    onData(list);
  };

  loadLocal();
  window.addEventListener(LOCAL_MEDS_EVENT, loadLocal);
  window.addEventListener('storage', loadLocal);
  return () => {
    window.removeEventListener(LOCAL_MEDS_EVENT, loadLocal);
    window.removeEventListener('storage', loadLocal);
  };
}

/**
 * Abonnement temps réel aux prises horodatées du semainier.
 */
export function subscribeToMedicationIntakes(
  uid: string,
  onData: (logs: MedicationIntakeLog[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(
      collection(db, 'users', uid, 'medicationIntakes'),
      orderBy('takenAt', 'desc')
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as MedicationIntakeLog),
          id: d.id,
        }));
        onData(list);
      },
      (err) => onError?.(err)
    );
  }

  const loadLocal = () => {
    const list = readLocalJson<MedicationIntakeLog[]>(intakesStorageKey(uid), []).sort((a, b) =>
      b.takenAt.localeCompare(a.takenAt)
    );
    onData(list);
  };

  loadLocal();
  window.addEventListener(LOCAL_MEDS_EVENT, loadLocal);
  window.addEventListener('storage', loadLocal);
  return () => {
    window.removeEventListener(LOCAL_MEDS_EVENT, loadLocal);
    window.removeEventListener('storage', loadLocal);
  };
}

/**
 * Abonnement temps réel aux paramètres de notification de rupture de stock.
 */
export function subscribeToStockNotificationSettings(
  uid: string,
  onData: (settings: StockNotificationSettings) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const ref = doc(db, 'users', uid, 'settings', 'medicationNotifications');
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          onData({
            ...DEFAULT_STOCK_NOTIFICATION_SETTINGS,
            ...(snap.data() as StockNotificationSettings),
          });
        } else {
          onData(DEFAULT_STOCK_NOTIFICATION_SETTINGS);
        }
      },
      (err) => onError?.(err)
    );
  }

  const loadLocal = () => {
    const stored = readLocalJson<StockNotificationSettings | null>(
      notifSettingsStorageKey(uid),
      null
    );
    onData(
      stored
        ? { ...DEFAULT_STOCK_NOTIFICATION_SETTINGS, ...stored }
        : DEFAULT_STOCK_NOTIFICATION_SETTINGS
    );
  };

  loadLocal();
  window.addEventListener(LOCAL_MEDS_EVENT, loadLocal);
  window.addEventListener('storage', loadLocal);
  return () => {
    window.removeEventListener(LOCAL_MEDS_EVENT, loadLocal);
    window.removeEventListener('storage', loadLocal);
  };
}

/**
 * Enregistre les paramètres d'alerte e-mail de stock.
 */
export async function saveStockNotificationSettings(
  uid: string,
  settings: StockNotificationSettings
): Promise<void> {
  const updated: StockNotificationSettings = {
    ...settings,
    alertDaysBeforeRunout: Math.max(1, Math.min(30, Math.round(settings.alertDaysBeforeRunout))),
    reserveLowThreshold: Math.max(1, Math.min(50, Math.round(settings.reserveLowThreshold))),
    updatedAt: new Date().toISOString(),
  };

  if (isFirebaseConfigured && db) {
    const ref = doc(db, 'users', uid, 'settings', 'medicationNotifications');
    await setDoc(ref, stripUndefined(updated));
    return;
  }

  localStorage.setItem(notifSettingsStorageKey(uid), JSON.stringify(updated));
  notifyLocalMedChange();
}

/**
 * Enregistre ou met à jour une ordonnance.
 */
export async function upsertPrescription(
  uid: string,
  prescription: Prescription
): Promise<void> {
  const updated: Prescription = {
    ...prescription,
    updatedAt: new Date().toISOString(),
  };

  if (isFirebaseConfigured && db) {
    const ref = doc(db, 'users', uid, 'prescriptions', updated.id);
    await setDoc(ref, stripUndefined(updated));
    return;
  }

  const current = readLocalJson<Prescription[]>(prescriptionsStorageKey(uid), []);
  const next = [updated, ...current.filter((p) => p.id !== updated.id)];
  localStorage.setItem(prescriptionsStorageKey(uid), JSON.stringify(next));
  notifyLocalMedChange();
}

/**
 * Supprime une ordonnance et ses prises associées de manière atomique (`writeBatch`).
 */
export async function deletePrescriptionWithIntakes(
  uid: string,
  prescriptionId: string
): Promise<void> {
  if (isFirebaseConfigured && db) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'prescriptions', prescriptionId));

    const q = query(
      collection(db, 'users', uid, 'medicationIntakes'),
      where('prescriptionId', '==', prescriptionId)
    );
    const snap = await getDocs(q);
    snap.docs.forEach((d) => batch.delete(d.ref));

    await batch.commit();
    return;
  }

  const currentPresc = readLocalJson<Prescription[]>(prescriptionsStorageKey(uid), []);
  const currentIntakes = readLocalJson<MedicationIntakeLog[]>(intakesStorageKey(uid), []);
  localStorage.setItem(
    prescriptionsStorageKey(uid),
    JSON.stringify(currentPresc.filter((p) => p.id !== prescriptionId))
  );
  localStorage.setItem(
    intakesStorageKey(uid),
    JSON.stringify(currentIntakes.filter((i) => i.prescriptionId !== prescriptionId))
  );
  notifyLocalMedChange();
}

/**
 * Valide et enregistre une nouvelle ordonnance après résolution des éventuels doublons (modale de comparaison).
 * - 'use_new' : désactive l'ancien médicament sur l'ordonnance existante (et archive celle-ci si plus aucun médicament actif).
 * - 'keep_old' : désactive le médicament en doublon dans la nouvelle ordonnance afin de conserver l'ancienne posologie.
 */
export async function saveValidatedPrescriptionWithConflictResolutions(
  uid: string,
  newPrescription: Prescription,
  conflicts: DuplicateMedicationConflict[],
  resolutions: Record<string, 'keep_old' | 'use_new'>,
  existingPrescriptions: Prescription[]
): Promise<void> {
  const nowIso = new Date().toISOString();
  const modifiedExistingMap = new Map<string, Prescription>();

  const keepOldIds = new Set<string>();

  for (const conflict of conflicts) {
    const choice = resolutions[conflict.incomingMedId] ?? 'use_new';
    if (choice === 'keep_old') {
      keepOldIds.add(conflict.incomingMedId);
    } else {
      const base =
        modifiedExistingMap.get(conflict.existingPrescriptionId) ??
        existingPrescriptions.find((p) => p.id === conflict.existingPrescriptionId);
      if (base) {
        const updatedMeds = base.medicaments.map((m) =>
          m.id === conflict.existingMedication.id ? { ...m, active: false } : m
        );
        const stillHasActive = updatedMeds.some((m) => m.active);
        modifiedExistingMap.set(base.id, {
          ...base,
          medicaments: updatedMeds,
          status: stillHasActive ? base.status : 'archived',
          archivedAt: stillHasActive ? base.archivedAt : nowIso,
          updatedAt: nowIso,
        });
      }
    }
  }

  const finalNewMeds = newPrescription.medicaments.map((m) =>
    keepOldIds.has(m.id) ? { ...m, active: false } : m
  );
  const hasAnyActiveNew = finalNewMeds.some((m) => m.active);
  const finalNewPrescription: Prescription = {
    ...newPrescription,
    medicaments: finalNewMeds,
    status: hasAnyActiveNew ? 'active' : 'archived',
    archivedAt: hasAnyActiveNew ? undefined : nowIso,
    createdAt: newPrescription.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (isFirebaseConfigured && db) {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'users', uid, 'prescriptions', finalNewPrescription.id),
      stripUndefined(finalNewPrescription)
    );
    for (const updatedOld of modifiedExistingMap.values()) {
      batch.set(
        doc(db, 'users', uid, 'prescriptions', updatedOld.id),
        stripUndefined(updatedOld)
      );
    }
    await batch.commit();
    return;
  }

  const current = readLocalJson<Prescription[]>(prescriptionsStorageKey(uid), []);
  const next = current.map((p) => modifiedExistingMap.get(p.id) ?? p);
  const merged = [finalNewPrescription, ...next.filter((p) => p.id !== finalNewPrescription.id)];
  localStorage.setItem(prescriptionsStorageKey(uid), JSON.stringify(merged));
  notifyLocalMedChange();
}

export interface ToggleIntakeParams {
  prescription: Prescription;
  medicationId: string;
  date: string; // YYYY-MM-DD
  moment: IntakeMoment;
  quantite: number;
  existingLog?: MedicationIntakeLog;
  allLogs: MedicationIntakeLog[];
}

/**
 * Coche ou décoche une prise dans le semainier de façon atomique :
 * - Enregistre ou supprime l'horodatage exact (`takenAt`)
 * - Décrémente ou réincrémente `stock_actuel`
 * - Archive automatiquement une ordonnance « 1 traitement » si elle est terminée
 */
export async function toggleMedicationIntakeBatch(
  uid: string,
  params: ToggleIntakeParams
): Promise<void> {
  const { prescription, medicationId, date, moment, quantite, existingLog, allLogs } = params;
  const med = prescription.medicaments.find((m) => m.id === medicationId);
  if (!med) return;

  const nowIso = new Date().toISOString();
  const isUnchecking = Boolean(existingLog);

  const deltaStock = isUnchecking ? existingLog!.quantite : -quantite;
  const updatedMeds = prescription.medicaments.map((m) =>
    m.id === medicationId
      ? { ...m, stock_actuel: Math.max(0, Number((m.stock_actuel + deltaStock).toFixed(2))) }
      : m
  );

  let nextLogs: MedicationIntakeLog[];
  let newLog: MedicationIntakeLog | null = null;

  if (isUnchecking) {
    nextLogs = allLogs.filter((l) => l.id !== existingLog!.id);
  } else {
    const logId = `intake_${date}_${medicationId}_${moment}`;
    newLog = {
      id: logId,
      prescriptionId: prescription.id,
      medicationId,
      medicationName: med.nom,
      dosage: med.dosage,
      date,
      moment,
      quantite,
      en_reserve: med.en_reserve,
      takenAt: nowIso,
    };
    nextLogs = [newLog, ...allLogs.filter((l) => l.id !== logId)];
  }

  let updatedPrescription: Prescription = {
    ...prescription,
    medicaments: updatedMeds,
    updatedAt: nowIso,
  };

  if (!isUnchecking && shouldArchivePrescription(updatedPrescription, nextLogs, date)) {
    updatedPrescription = {
      ...updatedPrescription,
      status: 'archived',
      archivedAt: nowIso,
    };
  }

  if (isFirebaseConfigured && db) {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'users', uid, 'prescriptions', updatedPrescription.id),
      stripUndefined(updatedPrescription)
    );
    if (isUnchecking && existingLog) {
      batch.delete(doc(db, 'users', uid, 'medicationIntakes', existingLog.id));
    } else if (newLog) {
      batch.set(
        doc(db, 'users', uid, 'medicationIntakes', newLog.id),
        stripUndefined(newLog)
      );
    }
    await batch.commit();
    return;
  }

  const currentPresc = readLocalJson<Prescription[]>(prescriptionsStorageKey(uid), []);
  const nextPresc = currentPresc.map((p) =>
    p.id === updatedPrescription.id ? updatedPrescription : p
  );
  localStorage.setItem(prescriptionsStorageKey(uid), JSON.stringify(nextPresc));
  localStorage.setItem(intakesStorageKey(uid), JSON.stringify(nextLogs));
  notifyLocalMedChange();
}

/**
 * Ajuste le stock actuel d'un médicament (édition manuelle ou ajout d'une boîte scannée).
 */
export async function adjustMedicationStock(
  uid: string,
  prescription: Prescription,
  medicationId: string,
  newStockValue: number,
  extra?: { gtin?: string; taille_emballage?: number }
): Promise<void> {
  const safeStock = Math.max(0, Number(newStockValue.toFixed(2)));
  const updated: Prescription = {
    ...prescription,
    medicaments: prescription.medicaments.map((m) =>
      m.id === medicationId
        ? {
            ...m,
            stock_actuel: safeStock,
            gtin: extra?.gtin ?? m.gtin,
            taille_emballage: extra?.taille_emballage ?? m.taille_emballage,
          }
        : m
    ),
    updatedAt: new Date().toISOString(),
  };

  await upsertPrescription(uid, updated);
}
