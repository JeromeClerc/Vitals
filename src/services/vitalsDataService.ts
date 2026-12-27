import { generateSampleVitalsData } from '../config/defaultPatient';
import type {
  BloodPressureEntry,
  HeartRateEntry,
  PatientProfile,
  VitalEntry,
} from '../types';
import { apiRequest, isApiConfigured } from './apiClient';
import {
  evaluateBloodPressureEntry,
  evaluateHeartRate,
  evaluateVitalEntry,
} from './evaluationEngine';

const VITALS_DATA_EVENT = 'vitals-sql-data-changed';

function bpStorageKey(patientId: string): string {
  return `vitals_bp_${patientId}_v1`;
}
function vitalsStorageKey(patientId: string): string {
  return `vitals_entries_${patientId}_v1`;
}
function hrStorageKey(patientId: string): string {
  return `vitals_hr_${patientId}_v1`;
}

function notifyVitalsChange(): void {
  window.dispatchEvent(new CustomEvent(VITALS_DATA_EVENT));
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

export interface VitalsBundle {
  bpEntries: BloodPressureEntry[];
  vitalEntries: VitalEntry[];
  heartRates: HeartRateEntry[];
}

export function subscribeToPatientVitalsBundle(
  patientId: string,
  onData: (bundle: VitalsBundle) => void,
  onError?: (err: Error) => void
): () => void {
  let cancelled = false;

  const load = async () => {
    if (isApiConfigured) {
      try {
        const res = await apiRequest<VitalsBundle>(
          `/patients/${encodeURIComponent(patientId)}/vitals-bundle`
        );
        if (!cancelled) {
          onData({
            bpEntries: res.bpEntries || [],
            vitalEntries: res.vitalEntries || [],
            heartRates: res.heartRates || [],
          });
        }
      } catch (err) {
        if (!cancelled) onError?.(err as Error);
      }
      return;
    }

    const bpEntries = readLocalJson<BloodPressureEntry[]>(bpStorageKey(patientId), []).sort(
      (a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime()
    );
    const vitalEntries = readLocalJson<VitalEntry[]>(vitalsStorageKey(patientId), []).sort(
      (a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime()
    );
    const heartRates = readLocalJson<HeartRateEntry[]>(hrStorageKey(patientId), []).sort(
      (a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime()
    );
    if (!cancelled) onData({ bpEntries, vitalEntries, heartRates });
  };

  void load();
  const handler = () => {
    void load();
  };
  window.addEventListener(VITALS_DATA_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    cancelled = true;
    window.removeEventListener(VITALS_DATA_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export async function upsertBloodPressureEntry(
  patientId: string,
  entry: BloodPressureEntry
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(
      `/patients/${encodeURIComponent(patientId)}/blood-pressure/${encodeURIComponent(entry.id)}`,
      {
        method: 'PUT',
        body: { entry },
      }
    );
    notifyVitalsChange();
    return;
  }

  const current = readLocalJson<BloodPressureEntry[]>(bpStorageKey(patientId), []);
  const next = [entry, ...current.filter((e) => e.id !== entry.id)];
  localStorage.setItem(bpStorageKey(patientId), JSON.stringify(next));
  notifyVitalsChange();
}

export async function upsertBloodPressureWithHeartRate(
  patientId: string,
  entry: BloodPressureEntry,
  heartRateEntry: HeartRateEntry | null
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(
      `/patients/${encodeURIComponent(patientId)}/blood-pressure/${encodeURIComponent(entry.id)}`,
      {
        method: 'PUT',
        body: { entry, heartRateEntry },
      }
    );
    notifyVitalsChange();
    return;
  }

  const currentBp = readLocalJson<BloodPressureEntry[]>(bpStorageKey(patientId), []);
  localStorage.setItem(
    bpStorageKey(patientId),
    JSON.stringify([entry, ...currentBp.filter((e) => e.id !== entry.id)])
  );

  const currentHr = readLocalJson<HeartRateEntry[]>(hrStorageKey(patientId), []);
  const withoutLinked = currentHr.filter((h) => h.linkedRecordId !== entry.id);
  const nextHr = heartRateEntry ? [heartRateEntry, ...withoutLinked] : withoutLinked;
  localStorage.setItem(hrStorageKey(patientId), JSON.stringify(nextHr));
  notifyVitalsChange();
}

export async function removeBloodPressureEntry(
  patientId: string,
  entryId: string
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(
      `/patients/${encodeURIComponent(patientId)}/blood-pressure/${encodeURIComponent(entryId)}`,
      { method: 'DELETE' }
    );
    notifyVitalsChange();
    return;
  }

  const currentBp = readLocalJson<BloodPressureEntry[]>(bpStorageKey(patientId), []);
  localStorage.setItem(
    bpStorageKey(patientId),
    JSON.stringify(currentBp.filter((e) => e.id !== entryId))
  );
  const currentHr = readLocalJson<HeartRateEntry[]>(hrStorageKey(patientId), []);
  localStorage.setItem(
    hrStorageKey(patientId),
    JSON.stringify(currentHr.filter((h) => h.linkedRecordId !== entryId))
  );
  notifyVitalsChange();
}

export async function upsertVitalEntry(patientId: string, entry: VitalEntry): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(
      `/patients/${encodeURIComponent(patientId)}/vitals/${encodeURIComponent(entry.id)}`,
      {
        method: 'PUT',
        body: { entry },
      }
    );
    notifyVitalsChange();
    return;
  }

  const current = readLocalJson<VitalEntry[]>(vitalsStorageKey(patientId), []);
  const next = [entry, ...current.filter((e) => e.id !== entry.id)];
  localStorage.setItem(vitalsStorageKey(patientId), JSON.stringify(next));
  notifyVitalsChange();
}

export async function upsertVitalWithHeartRate(
  patientId: string,
  entry: VitalEntry,
  heartRateEntry: HeartRateEntry | null
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(
      `/patients/${encodeURIComponent(patientId)}/vitals/${encodeURIComponent(entry.id)}`,
      {
        method: 'PUT',
        body: { entry, heartRateEntry },
      }
    );
    notifyVitalsChange();
    return;
  }

  const currentVitals = readLocalJson<VitalEntry[]>(vitalsStorageKey(patientId), []);
  localStorage.setItem(
    vitalsStorageKey(patientId),
    JSON.stringify([entry, ...currentVitals.filter((e) => e.id !== entry.id)])
  );

  const currentHr = readLocalJson<HeartRateEntry[]>(hrStorageKey(patientId), []);
  const withoutLinked = currentHr.filter((h) => h.linkedRecordId !== entry.id);
  const nextHr = heartRateEntry ? [heartRateEntry, ...withoutLinked] : withoutLinked;
  localStorage.setItem(hrStorageKey(patientId), JSON.stringify(nextHr));
  notifyVitalsChange();
}

export async function removeVitalEntry(patientId: string, entryId: string): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(
      `/patients/${encodeURIComponent(patientId)}/vitals/${encodeURIComponent(entryId)}`,
      { method: 'DELETE' }
    );
    notifyVitalsChange();
    return;
  }

  const currentVitals = readLocalJson<VitalEntry[]>(vitalsStorageKey(patientId), []);
  localStorage.setItem(
    vitalsStorageKey(patientId),
    JSON.stringify(currentVitals.filter((e) => e.id !== entryId))
  );
  const currentHr = readLocalJson<HeartRateEntry[]>(hrStorageKey(patientId), []);
  localStorage.setItem(
    hrStorageKey(patientId),
    JSON.stringify(currentHr.filter((h) => h.linkedRecordId !== entryId))
  );
  notifyVitalsChange();
}

export async function persistRecalculatedEntries(
  patientId: string,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  heartRateEntries: HeartRateEntry[] = []
): Promise<void> {
  if (isApiConfigured) {
    await Promise.all([
      ...bpEntries.map((bp) => upsertBloodPressureEntry(patientId, bp)),
      ...vitalEntries.map((v) => upsertVitalEntry(patientId, v)),
    ]);
    return;
  }

  localStorage.setItem(bpStorageKey(patientId), JSON.stringify(bpEntries));
  localStorage.setItem(vitalsStorageKey(patientId), JSON.stringify(vitalEntries));
  if (heartRateEntries.length > 0) {
    localStorage.setItem(hrStorageKey(patientId), JSON.stringify(heartRateEntries));
  }
  notifyVitalsChange();
}

export async function seedSampleDataForPatient(
  patientId: string,
  profile: PatientProfile
): Promise<void> {
  const sample = generateSampleVitalsData();

  const evaluatedBp: BloodPressureEntry[] = [];
  const generatedHr: HeartRateEntry[] = [];

  for (const raw of [...sample.bpEntries].reverse()) {
    const evalRes = evaluateBloodPressureEntry(raw, profile, evaluatedBp, raw.heartRate);
    evaluatedBp.push({ ...raw, ...evalRes });
    if (typeof raw.heartRate === 'number' && Number.isFinite(raw.heartRate)) {
      generatedHr.push({
        id: `hr_bp_${raw.id}`,
        measuredAt: raw.measuredAt,
        value: raw.heartRate,
        source: 'blood_pressure',
        linkedRecordId: raw.id,
        context: raw.context,
        symptoms: raw.symptoms,
        note: raw.note,
        status: evaluateHeartRate(raw.heartRate, profile.thresholds, raw.symptoms),
      });
    }
  }

  const evaluatedVitals: VitalEntry[] = [];
  for (const raw of [...sample.vitalEntries].reverse()) {
    const evalRes = evaluateVitalEntry(raw, profile, evaluatedVitals);
    evaluatedVitals.push({ ...raw, ...evalRes });
  }

  if (isApiConfigured) {
    for (const bp of evaluatedBp) {
      const hr = generatedHr.find((h) => h.linkedRecordId === bp.id) ?? null;
      await upsertBloodPressureWithHeartRate(patientId, bp, hr);
    }
    for (const v of evaluatedVitals) {
      await upsertVitalWithHeartRate(patientId, v, null);
    }
    return;
  }

  localStorage.setItem(bpStorageKey(patientId), JSON.stringify(evaluatedBp.reverse()));
  localStorage.setItem(vitalsStorageKey(patientId), JSON.stringify(evaluatedVitals.reverse()));
  localStorage.setItem(hrStorageKey(patientId), JSON.stringify(generatedHr.reverse()));
  notifyVitalsChange();
}
