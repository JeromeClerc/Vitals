import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDailyHealthOverviews,
  evaluateBloodPressureEntry,
  evaluateVitalEntry,
  recalculateAllEntries,
} from '../services/evaluationEngine';
import {
  persistRecalculatedEntries,
  removeBloodPressureEntry,
  removeVitalEntry,
  seedSampleDataForUser,
  subscribeToBloodPressureEntries,
  subscribeToVitalEntries,
  upsertBloodPressureEntry,
  upsertVitalEntry,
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
  PatientProfile,
  QuickSymptom,
  VitalEntry,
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
  note?: string;
}

export interface NewVitalPayload {
  type: VitalType;
  measuredAt: string;
  value: number;
  unit: VitalUnit;
  context?: string;
  symptoms: QuickSymptom[];
  customSymptomIds?: string[];
  note?: string;
}

/**
 * Hook centralisant les saisies et modifications des 5 constantes vitales, le calcul déterministe,
 * l'enrichissement asynchrone IA Gemini et la synthèse quotidienne « État général du jour ».
 */
export function useVitals(uid: string | null, profile: PatientProfile) {
  const [rawBpEntries, setRawBpEntries] = useState<BloodPressureEntry[]>([]);
  const [rawVitalEntries, setRawVitalEntries] = useState<VitalEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [aiAnalyzingId, setAiAnalyzingId] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setRawBpEntries([]);
      setRawVitalEntries([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let bpLoaded = false;
    let vitalsLoaded = false;

    const unsubBp = subscribeToBloodPressureEntries(uid, (entries) => {
      setRawBpEntries(entries);
      bpLoaded = true;
      if (bpLoaded && vitalsLoaded) setLoading(false);
    });

    const unsubVitals = subscribeToVitalEntries(uid, (entries) => {
      setRawVitalEntries(entries);
      vitalsLoaded = true;
      if (bpLoaded && vitalsLoaded) setLoading(false);
    });

    return () => {
      unsubBp();
      unsubVitals();
    };
  }, [uid]);

  // Recalcul dynamique déterministe en mémoire si les seuils du profil ou l'historique évoluent
  const { bpEntries, vitalEntries } = useMemo(() => {
    const recalculated = recalculateAllEntries(rawBpEntries, rawVitalEntries, profile);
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
  }, [rawBpEntries, rawVitalEntries, profile]);

  const dailyOverviews: DailyHealthOverview[] = useMemo(
    () => buildDailyHealthOverviews(bpEntries, vitalEntries, profile),
    [bpEntries, vitalEntries, profile]
  );

  const saveAndAnalyzeBp = useCallback(
    async (id: string, payload: NewBpPayload) => {
      if (!uid) return;
      const cleanHr =
        typeof payload.heartRate === 'number' && Number.isFinite(payload.heartRate)
          ? payload.heartRate
          : undefined;

      const baseEntry = {
        id,
        measuredAt: payload.measuredAt,
        systolic: payload.systolic,
        diastolic: payload.diastolic,
        heartRate: cleanHr,
        context: payload.context,
        symptoms: payload.symptoms.length > 0 ? payload.symptoms : (['ras'] as QuickSymptom[]),
        customSymptomIds:
          payload.customSymptomIds && payload.customSymptomIds.length > 0
            ? payload.customSymptomIds
            : undefined,
        note: payload.note?.trim() || undefined,
      };

      const evaluated = evaluateBloodPressureEntry(baseEntry, profile, bpEntries);
      const fullEntry: BloodPressureEntry = {
        ...baseEntry,
        ...evaluated,
      };

      await upsertBloodPressureEntry(uid, fullEntry);

      if (isGeminiConfigured) {
        setAiAnalyzingId(id);
        try {
          const weights = vitalEntries.filter((v) => v.type === 'weight');
          const aiResult = await analyzeBloodPressureWithGemini(
            fullEntry,
            profile,
            bpEntries,
            weights
          );
          await upsertBloodPressureEntry(uid, {
            ...fullEntry,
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
    [uid, profile, bpEntries, vitalEntries]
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
      const baseEntry = {
        id,
        type: payload.type,
        measuredAt: payload.measuredAt,
        value: payload.value,
        unit: payload.unit,
        context: payload.context,
        symptoms: payload.symptoms.length > 0 ? payload.symptoms : (['ras'] as QuickSymptom[]),
        customSymptomIds:
          payload.customSymptomIds && payload.customSymptomIds.length > 0
            ? payload.customSymptomIds
            : undefined,
        note: payload.note?.trim() || undefined,
      };

      const evaluated = evaluateVitalEntry(baseEntry, profile, vitalEntries);
      const fullEntry: VitalEntry = {
        ...baseEntry,
        ...evaluated,
      };

      await upsertVitalEntry(uid, fullEntry);

      if (isGeminiConfigured) {
        setAiAnalyzingId(id);
        try {
          const sameType = vitalEntries.filter((v) => v.type === payload.type);
          const weights = vitalEntries.filter((v) => v.type === 'weight');
          const enrichedNote = await analyzeVitalWithGemini(
            fullEntry,
            profile,
            sameType,
            weights
          );
          await upsertVitalEntry(uid, {
            ...fullEntry,
            aiNote: enrichedNote,
          });
        } finally {
          setAiAnalyzingId(null);
        }
      }
    },
    [uid, profile, vitalEntries]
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
      const recalculated = recalculateAllEntries(rawBpEntries, rawVitalEntries, updatedProfile);
      await persistRecalculatedEntries(
        uid,
        recalculated.bpEntries,
        recalculated.vitalEntries
      );
    },
    [uid, rawBpEntries, rawVitalEntries]
  );

  const loadSampleData = useCallback(async () => {
    if (!uid) return;
    await seedSampleDataForUser(uid, profile);
  }, [uid, profile]);

  return {
    bpEntries,
    vitalEntries,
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
