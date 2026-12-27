import type {
  IntakeMoment,
  MedicationIntakeLog,
  Prescription,
  StockNotificationSettings,
} from '../types';
import { apiRequest, isApiConfigured } from './apiClient';
import {
  DEFAULT_STOCK_NOTIFICATION_SETTINGS,
  shouldArchivePrescription,
  type DuplicateMedicationConflict,
} from './medicationEngine';

const MEDS_DATA_EVENT = 'vitals-sql-medications-changed';

function prescriptionsStorageKey(patientId: string): string {
  return `vitals_prescriptions_${patientId}_v1`;
}
function intakesStorageKey(patientId: string): string {
  return `vitals_med_intakes_${patientId}_v1`;
}
function notifSettingsStorageKey(patientId: string): string {
  return `vitals_med_notif_${patientId}_v1`;
}

function notifyMedChange(): void {
  window.dispatchEvent(new CustomEvent(MEDS_DATA_EVENT));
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

export interface MedicationsBundle {
  prescriptions: Prescription[];
  intakeLogs: MedicationIntakeLog[];
  notificationSettings: StockNotificationSettings;
}

export function subscribeToMedicationsBundle(
  patientId: string,
  onData: (bundle: MedicationsBundle) => void,
  onError?: (err: Error) => void
): () => void {
  let cancelled = false;

  const load = async () => {
    if (isApiConfigured) {
      try {
        const res = await apiRequest<MedicationsBundle>(
          `/patients/${encodeURIComponent(patientId)}/medications-bundle`
        );
        if (!cancelled) {
          onData({
            prescriptions: res.prescriptions || [],
            intakeLogs: res.intakeLogs || [],
            notificationSettings: {
              ...DEFAULT_STOCK_NOTIFICATION_SETTINGS,
              ...(res.notificationSettings || {}),
            },
          });
        }
      } catch (err) {
        if (!cancelled) onError?.(err as Error);
      }
      return;
    }

    const prescriptions = readLocalJson<Prescription[]>(
      prescriptionsStorageKey(patientId),
      []
    ).sort((a, b) => b.date_emission.localeCompare(a.date_emission));

    const intakeLogs = readLocalJson<MedicationIntakeLog[]>(
      intakesStorageKey(patientId),
      []
    ).sort((a, b) => b.takenAt.localeCompare(a.takenAt));

    const storedNotif = readLocalJson<StockNotificationSettings | null>(
      notifSettingsStorageKey(patientId),
      null
    );
    const notificationSettings = storedNotif
      ? { ...DEFAULT_STOCK_NOTIFICATION_SETTINGS, ...storedNotif }
      : DEFAULT_STOCK_NOTIFICATION_SETTINGS;

    if (!cancelled) onData({ prescriptions, intakeLogs, notificationSettings });
  };

  void load();
  const handler = () => {
    void load();
  };
  window.addEventListener(MEDS_DATA_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    cancelled = true;
    window.removeEventListener(MEDS_DATA_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export async function saveStockNotificationSettings(
  patientId: string,
  settings: StockNotificationSettings
): Promise<void> {
  const updated: StockNotificationSettings = {
    ...settings,
    alertDaysBeforeRunout: Math.max(1, Math.min(30, Math.round(settings.alertDaysBeforeRunout))),
    reserveLowThreshold: Math.max(1, Math.min(50, Math.round(settings.reserveLowThreshold))),
    updatedAt: new Date().toISOString(),
  };

  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}/stock-notifications`, {
      method: 'PUT',
      body: updated,
    });
    notifyMedChange();
    return;
  }

  localStorage.setItem(notifSettingsStorageKey(patientId), JSON.stringify(updated));
  notifyMedChange();
}

export async function upsertPrescription(
  patientId: string,
  prescription: Prescription
): Promise<void> {
  const updated: Prescription = {
    ...prescription,
    updatedAt: new Date().toISOString(),
  };

  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}/prescriptions`, {
      method: 'POST',
      body: { prescription: updated },
    });
    notifyMedChange();
    return;
  }

  const current = readLocalJson<Prescription[]>(prescriptionsStorageKey(patientId), []);
  const next = [updated, ...current.filter((p) => p.id !== updated.id)];
  localStorage.setItem(prescriptionsStorageKey(patientId), JSON.stringify(next));
  notifyMedChange();
}

export async function deletePrescriptionWithIntakes(
  patientId: string,
  prescriptionId: string
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(
      `/patients/${encodeURIComponent(patientId)}/prescriptions/${encodeURIComponent(prescriptionId)}`,
      { method: 'DELETE' }
    );
    notifyMedChange();
    return;
  }

  const currentPresc = readLocalJson<Prescription[]>(prescriptionsStorageKey(patientId), []);
  const currentIntakes = readLocalJson<MedicationIntakeLog[]>(intakesStorageKey(patientId), []);
  localStorage.setItem(
    prescriptionsStorageKey(patientId),
    JSON.stringify(currentPresc.filter((p) => p.id !== prescriptionId))
  );
  localStorage.setItem(
    intakesStorageKey(patientId),
    JSON.stringify(currentIntakes.filter((i) => i.prescriptionId !== prescriptionId))
  );
  notifyMedChange();
}

export async function saveValidatedPrescriptionWithConflictResolutions(
  patientId: string,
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

  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}/prescriptions`, {
      method: 'POST',
      body: {
        prescriptions: [finalNewPrescription, ...Array.from(modifiedExistingMap.values())],
      },
    });
    notifyMedChange();
    return;
  }

  const current = readLocalJson<Prescription[]>(prescriptionsStorageKey(patientId), []);
  const next = current.map((p) => modifiedExistingMap.get(p.id) ?? p);
  const merged = [finalNewPrescription, ...next.filter((p) => p.id !== finalNewPrescription.id)];
  localStorage.setItem(prescriptionsStorageKey(patientId), JSON.stringify(merged));
  notifyMedChange();
}

export interface ToggleIntakeParams {
  prescription: Prescription;
  medicationId: string;
  date: string;
  moment: IntakeMoment;
  quantite: number;
  existingLog?: MedicationIntakeLog;
  allLogs: MedicationIntakeLog[];
}

export async function toggleMedicationIntakeBatch(
  patientId: string,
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

  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}/intakes/toggle`, {
      method: 'POST',
      body: {
        prescription: updatedPrescription,
        action: isUnchecking ? 'uncheck' : 'check',
        log: newLog,
        deleteLogId: existingLog?.id ?? null,
      },
    });
    notifyMedChange();
    return;
  }

  const currentPresc = readLocalJson<Prescription[]>(prescriptionsStorageKey(patientId), []);
  const nextPresc = currentPresc.map((p) =>
    p.id === updatedPrescription.id ? updatedPrescription : p
  );
  localStorage.setItem(prescriptionsStorageKey(patientId), JSON.stringify(nextPresc));
  localStorage.setItem(intakesStorageKey(patientId), JSON.stringify(nextLogs));
  notifyMedChange();
}

export async function adjustMedicationStock(
  patientId: string,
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

  await upsertPrescription(patientId, updated);
}
