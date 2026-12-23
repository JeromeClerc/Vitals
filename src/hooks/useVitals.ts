import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDailyHealthOverviews,
  buildUnifiedHeartRateSeries,
  evaluateBloodPressureEntry,
  evaluateHeartRate,
  evaluateVitalEntry,
  recalculateAllEntries,
} from '../services/evaluationEngine';
import {
  persistRecalculatedEntries,
  removeBloodPressureEntry,
  removeVitalEntry,
  seedSampleDataForUser,
  subscribeToBloodPressureEntries,
  subscribeToHeartRateEntries,
  subscribeToVitalEntries,
  upsertBloodPressureEntry,
  upsertBloodPressureWithHeartRate,
  upsertVitalEntry,
  upsertVitalWithHeartRate,
} from '../services/firestoreService';
import {
  analyzeBloodPressureWithGemini,
  analyzeVitalWithGemini,
  isGeminiConfigured,
} from '../services/geminiService';
import type {
  BloodPressureContext,
  BloodPressureEntry,
  DailyHealthOverview,
  HeartRateEntry,
  PatientProfile,
  QuickSymptom,
  VitalEntry,
  VitalModuleTab,
  VitalType,
  VitalUnit,
} from '../types';

export interface NewBpPayload {
  measuredAt: string;
  systolic: number;
  diastolic: number;
  heartRate?: number;
  context?: BloodPressureContext;
  symptoms: QuickSymptom[];
  customSymptomIds?: string[];
  symptomSource?: VitalModuleTab;
  note?: string;
}

export interface NewVitalPayload {
  type: VitalType;
  measuredAt: string;
  value: number;
  unit: VitalUnit;
  heartRate?: number; // Optionnel : BPM concomitant saisi dans le module SpO2 (oxymètre)
  context?: string;
  symptoms: QuickSymptom[];
  customSymptomIds?: string[];
  symptomSource?: VitalModuleTab;
  note?: string;
}

/**
 * Hook centralisant les saisies et modifications des 5 constantes vitales ainsi que
 * la série temporelle unifiée `heartRates` (`heart_rate` + rétrocompatibilité `BloodPressureEntry.heartRate`).
 */
export function useVitals(uid: string | null, profile: PatientProfile) {
  const [rawBpEntries, setRawBpEntries] = useState<BloodPressureEntry[]>([]);
  const [rawVitalEntries, setRawVitalEntries] = useState<VitalEntry[]>([]);
  const [rawHeartRates, setRawHeartRates] = useState<HeartRateEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [aiAnalyzingId, setAiAnalyzingId] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setRawBpEntries([]);
      setRawVitalEntries([]);
      setRawHeartRates([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let bpLoaded = false;
    let vitalsLoaded = false;
    let hrLoaded = false;

    const checkDone = () => {
      if (bpLoaded && vitalsLoaded && hrLoaded) {
        setLoading(false);
      }
    };

    const unsubBp = subscribeToBloodPressureEntries(uid, (entries) => {
      setRawBpEntries(entries);
      bpLoaded = true;
      checkDone();
    });

    const unsubVitals = subscribeToVitalEntries(uid, (entries) => {
      setRawVitalEntries(entries);
      vitalsLoaded = true;
      checkDone();
    });

    const unsubHr = subscribeToHeartRateEntries(uid, (entries) => {
      setRawHeartRates(entries);
      hrLoaded = true;
      checkDone();
    });

    return () => {
      unsubBp();
      unsubVitals();
      unsubHr();
    };
  }, [uid]);

  // Série unifiée de fréquence cardiaque (collection `heart_rate` + fallback legacy sans doublon)
  const heartRates: HeartRateEntry[] = useMemo(
    () => buildUnifiedHeartRateSeries(rawHeartRates, rawBpEntries, profile),
    [rawHeartRates, rawBpEntries, profile]
  );

  // Index rapide par `linkedRecordId` pour retrouver en O(1) le BPM lié à une tension ou une SpO₂
  const linkedHeartRateMap = useMemo(() => {
    const map = new Map<string, HeartRateEntry>();
    for (const hr of heartRates) {
      if (hr.linkedRecordId && !map.has(hr.linkedRecordId)) {
        map.set(hr.linkedRecordId, hr);
      }
    }
    return map;
  }, [heartRates]);

  const getLinkedHeartRate = useCallback(
    (recordId: string): HeartRateEntry | undefined => linkedHeartRateMap.get(recordId),
    [linkedHeartRateMap]
  );

  // Recalcul dynamique déterministe en mémoire si les seuils du profil ou l'historique évoluent
  const { bpEntries, vitalEntries } = useMemo(() => {
    const recalculated = recalculateAllEntries(
      rawBpEntries,
      rawVitalEntries,
      profile,
      heartRates
    );
    const mergedBp = recalculated.bpEntries.map((item) => {
      const original = rawBpEntries.find((o) => o.id === item.id);
      if (original?.aiAnalysis && original.globalStatus === item.globalStatus) {
        return { ...item, aiAnalysis: original.aiAnalysis };
      }
      return item;
    });
    const mergedVitals = recalculated.vitalEntries.map((item) => {
      const original = rawVitalEntries.find((o) => o.id === item.id);
      if (original?.aiNote && original.status === item.status) {
        return { ...item, aiNote: original.aiNote };
      }
      return item;
    });
    return { bpEntries: mergedBp, vitalEntries: mergedVitals };
  }, [rawBpEntries, rawVitalEntries, heartRates, profile]);

  const dailyOverviews: DailyHealthOverview[] = useMemo(
    () => buildDailyHealthOverviews(bpEntries, vitalEntries, profile, heartRates),
    [bpEntries, vitalEntries, profile, heartRates]
  );

  const saveAndAnalyzeBp = useCallback(
    async (id: string, payload: NewBpPayload) => {
      if (!uid) return;
      const cleanHr =
        typeof payload.heartRate === 'number' && Number.isFinite(payload.heartRate)
          ? Math.round(payload.heartRate)
          : undefined;

      const normalizedSymptoms =
        payload.symptoms.length > 0 ? payload.symptoms : (['ras'] as QuickSymptom[]);
      const normalizedCustomSymptoms =
        payload.customSymptomIds && payload.customSymptomIds.length > 0
          ? payload.customSymptomIds
          : undefined;
      const cleanNote = payload.note?.trim() || undefined;

      const symptomSource: VitalModuleTab = payload.symptomSource ?? 'bp';

      const baseEntry = {
        id,
        measuredAt: payload.measuredAt,
        systolic: payload.systolic,
        diastolic: payload.diastolic,
        heartRate: cleanHr, // conservé de façon optionnelle pour rétrocompatibilité
        context: payload.context,
        symptoms: normalizedSymptoms,
        customSymptomIds: normalizedCustomSymptoms,
        symptomSource,
        note: cleanNote,
      };

      const evaluated = evaluateBloodPressureEntry(baseEntry, profile, bpEntries, cleanHr);
      const fullBpEntry: BloodPressureEntry = {
        ...baseEntry,
        ...evaluated,
      };

      const existingLinkedHr = linkedHeartRateMap.get(id);
      const hrDocId =
        existingLinkedHr && !existingLinkedHr.id.startsWith('legacy_bp_')
          ? existingLinkedHr.id
          : `hr_bp_${id}`;

      const linkedHrEntry: HeartRateEntry | null =
        cleanHr !== undefined
          ? {
              id: hrDocId,
              measuredAt: payload.measuredAt,
              value: cleanHr,
              source: 'blood_pressure',
              linkedRecordId: id,
              context: payload.context,
              symptoms: normalizedSymptoms,
              customSymptomIds: normalizedCustomSymptoms,
              symptomSource,
              note: cleanNote,
              status: evaluateHeartRate(cleanHr, profile.thresholds, normalizedSymptoms),
            }
          : null;

      // Écriture atomique (writeBatch) dans bloodPressureEntries + heart_rate
      await upsertBloodPressureWithHeartRate(uid, fullBpEntry, linkedHrEntry);

      if (isGeminiConfigured) {
        setAiAnalyzingId(id);
        try {
          const weights = vitalEntries.filter((v) => v.type === 'weight');
          const nextHrList = linkedHrEntry
            ? [linkedHrEntry, ...heartRates.filter((h) => h.linkedRecordId !== id)]
            : heartRates.filter((h) => h.linkedRecordId !== id);
          const aiResult = await analyzeBloodPressureWithGemini(
            fullBpEntry,
            profile,
            bpEntries,
            weights,
            vitalEntries,
            nextHrList,
            cleanHr
          );
          await upsertBloodPressureEntry(uid, {
            ...fullBpEntry,
            aiAnalysis: {
              drivers: aiResult.drivers,
              shortLabel: aiResult.shortLabel,
              explanation: aiResult.explanation,
              suggestedAction: aiResult.suggestedAction,
            },
          });
        } finally {
          setAiAnalyzingId(null);
        }
      }
    },
    [uid, profile, bpEntries, vitalEntries, heartRates, linkedHeartRateMap]
  );

  const addBloodPressure = useCallback(
    async (payload: NewBpPayload) => {
      const id = `bp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await saveAndAnalyzeBp(id, payload);
    },
    [saveAndAnalyzeBp]
  );

  const updateBloodPressure = useCallback(
    async (id: string, payload: NewBpPayload) => {
      await saveAndAnalyzeBp(id, payload);
    },
    [saveAndAnalyzeBp]
  );

  const saveAndAnalyzeVital = useCallback(
    async (id: string, payload: NewVitalPayload) => {
      if (!uid) return;
      const cleanHr =
        payload.type === 'spo2' &&
        typeof payload.heartRate === 'number' &&
        Number.isFinite(payload.heartRate)
          ? Math.round(payload.heartRate)
          : undefined;

      const normalizedSymptoms =
        payload.symptoms.length > 0 ? payload.symptoms : (['ras'] as QuickSymptom[]);
      const normalizedCustomSymptoms =
        payload.customSymptomIds && payload.customSymptomIds.length > 0
          ? payload.customSymptomIds
          : undefined;
      const cleanNote = payload.note?.trim() || undefined;

      const symptomSource: VitalModuleTab = payload.symptomSource ?? payload.type;

      const baseEntry = {
        id,
        type: payload.type,
        measuredAt: payload.measuredAt,
        value: payload.value,
        unit: payload.unit,
        context: payload.context,
        symptoms: normalizedSymptoms,
        customSymptomIds: normalizedCustomSymptoms,
        symptomSource,
        note: cleanNote,
      };

      const evaluated = evaluateVitalEntry(baseEntry, profile, vitalEntries, cleanHr);
      const fullVitalEntry: VitalEntry = {
        ...baseEntry,
        ...evaluated,
      };

      const existingLinkedHr = linkedHeartRateMap.get(id);
      const hrDocId = existingLinkedHr ? existingLinkedHr.id : `hr_spo2_${id}`;

      const linkedHrEntry: HeartRateEntry | null =
        payload.type === 'spo2' && cleanHr !== undefined
          ? {
              id: hrDocId,
              measuredAt: payload.measuredAt,
              value: cleanHr,
              source: 'spo2',
              linkedRecordId: id,
              context: payload.context,
              symptoms: normalizedSymptoms,
              customSymptomIds: normalizedCustomSymptoms,
              symptomSource,
              note: cleanNote,
              status: evaluateHeartRate(cleanHr, profile.thresholds, normalizedSymptoms),
            }
          : null;

      // Écriture atomique (writeBatch) dans vitalEntries + heart_rate
      await upsertVitalWithHeartRate(uid, fullVitalEntry, linkedHrEntry);

      if (isGeminiConfigured) {
        setAiAnalyzingId(id);
        try {
          const sameType = vitalEntries.filter((v) => v.type === payload.type);
          const weights = vitalEntries.filter((v) => v.type === 'weight');
          const nextHrList = linkedHrEntry
            ? [linkedHrEntry, ...heartRates.filter((h) => h.linkedRecordId !== id)]
            : heartRates.filter((h) => h.linkedRecordId !== id);
          const enrichedNote = await analyzeVitalWithGemini(
            fullVitalEntry,
            profile,
            sameType,
            weights,
            bpEntries,
            vitalEntries,
            nextHrList,
            cleanHr
          );
          await upsertVitalEntry(uid, {
            ...fullVitalEntry,
            aiNote: enrichedNote,
          });
        } finally {
          setAiAnalyzingId(null);
        }
      }
    },
    [uid, profile, bpEntries, vitalEntries, heartRates, linkedHeartRateMap]
  );

  const addVital = useCallback(
    async (payload: NewVitalPayload) => {
      const id = `${payload.type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await saveAndAnalyzeVital(id, payload);
    },
    [saveAndAnalyzeVital]
  );

  const updateVital = useCallback(
    async (id: string, payload: NewVitalPayload) => {
      await saveAndAnalyzeVital(id, payload);
    },
    [saveAndAnalyzeVital]
  );

  const deleteBloodPressure = useCallback(
    async (entryId: string) => {
      if (!uid) return;
      await removeBloodPressureEntry(uid, entryId);
    },
    [uid]
  );

  const deleteVital = useCallback(
    async (entryId: string) => {
      if (!uid) return;
      await removeVitalEntry(uid, entryId);
    },
    [uid]
  );

  const syncThresholdRecalculation = useCallback(
    async (updatedProfile: PatientProfile) => {
      if (!uid) return;
      const recalculated = recalculateAllEntries(
        rawBpEntries,
        rawVitalEntries,
        updatedProfile,
        rawHeartRates
      );
      await persistRecalculatedEntries(
        uid,
        recalculated.bpEntries,
        recalculated.vitalEntries,
        recalculated.heartRateEntries
      );
    },
    [uid, rawBpEntries, rawVitalEntries, rawHeartRates]
  );

  const loadSampleData = useCallback(async () => {
    if (!uid) return;
    await seedSampleDataForUser(uid, profile);
  }, [uid, profile]);

  return {
    bpEntries,
    vitalEntries,
    heartRates,
    getLinkedHeartRate,
    dailyOverviews,
    loading,
    aiAnalyzingId,
    addBloodPressure,
    updateBloodPressure,
    addVital,
    updateVital,
    deleteBloodPressure,
    deleteVital,
    syncThresholdRecalculation,
    loadSampleData,
  };
}
