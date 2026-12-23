import {
  differenceInCalendarDays,
  endOfDay,
  format,
  isValid,
  isWithinInterval,
  parseISO,
  startOfDay,
  subDays,
  subMonths,
  subYears,
} from 'date-fns';
import type {
  AiAnalysisResult,
  AiDriver,
  BloodPressureEntry,
  DailyHealthOverview,
  DailyStatusLevel,
  HeartRateEntry,
  PatientProfile,
  PeriodFilter,
  QuickSymptom,
  StatusLevel,
  ThresholdRange,
  VitalEntry,
} from '../types';
import {
  DAILY_STATUS_LABELS,
  formatSymptomsList,
  formatSwissDate,
  formatSwissTime,
  GLUCOSE_CONTEXT_LABELS,
  HEART_RATE_SOURCE_LABELS,
  QUICK_SYMPTOM_LABELS,
} from '../utils/formatters';

const STATUS_WEIGHT: Record<StatusLevel, number> = {
  green: 0,
  orange: 1,
  red: 2,
};

export const CRITICAL_SYMPTOMS: QuickSymptom[] = [
  'vaseuse_vertige',
  'essoufflement',
  'douleur',
];

/**
 * Évalue une valeur numérique unique par rapport à un intervalle à 5 zones.
 * - [greenMin, greenMax] -> 'green'
 * - [orangeLowMin, greenMin[ ou ]greenMax, orangeHighMax] -> 'orange'
 * - < orangeLowMin ou > orangeHighMax -> 'red'
 */
export function evaluateThreshold(value: number, range: ThresholdRange): StatusLevel {
  if (value >= range.greenMin && value <= range.greenMax) {
    return 'green';
  }
  if (
    (value >= range.orangeLowMin && value < range.greenMin) ||
    (value > range.greenMax && value <= range.orangeHighMax)
  ) {
    return 'orange';
  }
  return 'red';
}

/**
 * Applique la règle du pire statut sur une liste de statuts.
 */
export function worstStatus(statuses: StatusLevel[]): StatusLevel {
  if (statuses.includes('red')) return 'red';
  if (statuses.includes('orange')) return 'orange';
  return 'green';
}

/**
 * Indique si au moins un symptôme critique est coché.
 */
export function hasCriticalSymptoms(symptoms: QuickSymptom[]): boolean {
  return symptoms.some((s) => CRITICAL_SYMPTOMS.includes(s));
}

/**
 * Évalue uniquement le chiffre brut d'une fréquence cardiaque (BPM) pour la mise en évidence visuelle.
 */
export function evaluateHeartRateField(
  value: number,
  thresholds: Pick<PatientProfile['thresholds'], 'heartRate'>
): StatusLevel {
  return evaluateThreshold(value, thresholds.heartRate);
}

/**
 * Évalue de façon déterministe une entrée de fréquence cardiaque (BPM) en tenant compte
 * des seuils personnalisés de la patiente et des éventuels symptômes critiques.
 */
export function evaluateHeartRate(
  value: number,
  thresholds: Pick<PatientProfile['thresholds'], 'heartRate'>,
  symptoms: QuickSymptom[] = []
): StatusLevel {
  const rawStatus = evaluateThreshold(value, thresholds.heartRate);
  if (hasCriticalSymptoms(symptoms)) {
    return worstStatus([rawStatus, 'orange']);
  }
  return rawStatus;
}

/**
 * Construit la série temporelle unifiée des fréquences cardiaques (triée par `measuredAt` décroissant),
 * en fusionnant la collection dédiée `heart_rate` et les éventuelles entrées historiques (`legacy`)
 * de `BloodPressureEntry.heartRate` non encore migrées, sans créer de doublon.
 */
export function buildUnifiedHeartRateSeries(
  heartRateEntries: HeartRateEntry[],
  bpEntries: BloodPressureEntry[],
  profile: PatientProfile
): HeartRateEntry[] {
  const linkedIdsPresent = new Set<string>();
  const evaluatedReal: HeartRateEntry[] = heartRateEntries.map((hr) => {
    if (hr.linkedRecordId) linkedIdsPresent.add(hr.linkedRecordId);
    return {
      ...hr,
      status: evaluateHeartRate(hr.value, profile.thresholds, hr.symptoms),
    };
  });

  const legacyFallback: HeartRateEntry[] = [];
  for (const bp of bpEntries) {
    if (
      typeof bp.heartRate === 'number' &&
      Number.isFinite(bp.heartRate) &&
      !linkedIdsPresent.has(bp.id)
    ) {
      legacyFallback.push({
        id: `legacy_bp_${bp.id}`,
        measuredAt: bp.measuredAt,
        value: bp.heartRate,
        source: 'blood_pressure',
        linkedRecordId: bp.id,
        context: bp.context,
        symptoms: bp.symptoms,
        customSymptomIds: bp.customSymptomIds,
        note: bp.note,
        status: evaluateHeartRate(bp.heartRate, profile.thresholds, bp.symptoms),
      });
    }
  }

  return [...evaluatedReal, ...legacyFallback].sort(
    (a, b) => parseISO(b.measuredAt).getTime() - parseISO(a.measuredAt).getTime()
  );
}

export interface CorrelatedSpo2Pair {
  spo2Id: string;
  measuredAt: string;
  spo2Percent: number;
  spo2Status: StatusLevel;
  heartRateBpm: number | null;
  heartRateStatus: StatusLevel | null;
  possibleCardiacCompensation: boolean;
  isolatedSensorDropCheck: boolean;
  symptoms: QuickSymptom[];
  note?: string;
}

export interface CorrelatedBpPair {
  bpId: string;
  measuredAt: string;
  systolic: number;
  diastolic: number;
  heartRateBpm: number | null;
  globalStatus: StatusLevel;
  context?: string;
  symptoms: QuickSymptom[];
  note?: string;
}

export interface CorrelatedVitalsPayload {
  spo2Correlations: CorrelatedSpo2Pair[];
  bpCorrelations: CorrelatedBpPair[];
  isolatedHeartRates: Array<{
    id: string;
    measuredAt: string;
    bpm: number;
    source: HeartRateEntry['source'];
    status: StatusLevel;
  }>;
  heartRateTrendSummary: {
    count: number;
    avgBpm: number | null;
    minBpm: number | null;
    maxBpm: number | null;
  };
}

/**
 * Assemble les mesures de `spo2`, `bloodPressureEntries` et `heart_rate` via `linkedRecordId`
 * (tout en conservant les mesures isolées) pour l'analyse déterministe croisée et l'agent IA Gemini.
 */
export function buildCorrelatedVitalsPayload(
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  heartRateEntries: HeartRateEntry[],
  profile: PatientProfile
): CorrelatedVitalsPayload {
  const unifiedHr = buildUnifiedHeartRateSeries(heartRateEntries, bpEntries, profile);
  const hrByLinkedId = new Map<string, HeartRateEntry>();
  const consumedHrIds = new Set<string>();

  for (const hr of unifiedHr) {
    if (hr.linkedRecordId && !hrByLinkedId.has(hr.linkedRecordId)) {
      hrByLinkedId.set(hr.linkedRecordId, hr);
    }
  }

  const spo2Entries = vitalEntries.filter((v) => v.type === 'spo2');
  const spo2Correlations: CorrelatedSpo2Pair[] = spo2Entries.map((s) => {
    const linkedHr = hrByLinkedId.get(s.id) ?? null;
    if (linkedHr) consumedHrIds.add(linkedHr.id);

    const spo2RawStatus = evaluateThreshold(s.value, profile.thresholds.spo2);
    const hrRawStatus = linkedHr
      ? evaluateThreshold(linkedHr.value, profile.thresholds.heartRate)
      : null;
    const isHrElevated =
      linkedHr !== null &&
      linkedHr.value > profile.thresholds.heartRate.greenMax &&
      hrRawStatus !== 'green';

    const possibleCardiacCompensation = spo2RawStatus !== 'green' && isHrElevated;
    const isolatedSensorDropCheck =
      spo2RawStatus !== 'green' && linkedHr !== null && hrRawStatus === 'green';

    return {
      spo2Id: s.id,
      measuredAt: s.measuredAt,
      spo2Percent: s.value,
      spo2Status: s.status,
      heartRateBpm: linkedHr ? linkedHr.value : null,
      heartRateStatus: hrRawStatus,
      possibleCardiacCompensation,
      isolatedSensorDropCheck,
      symptoms: s.symptoms,
      note: s.note,
    };
  });

  const bpCorrelations: CorrelatedBpPair[] = bpEntries.map((b) => {
    const linkedHr = hrByLinkedId.get(b.id) ?? null;
    if (linkedHr) consumedHrIds.add(linkedHr.id);
    const bpm = linkedHr ? linkedHr.value : typeof b.heartRate === 'number' ? b.heartRate : null;

    return {
      bpId: b.id,
      measuredAt: b.measuredAt,
      systolic: b.systolic,
      diastolic: b.diastolic,
      heartRateBpm: bpm,
      globalStatus: b.globalStatus,
      context: b.context,
      symptoms: b.symptoms,
      note: b.note,
    };
  });

  const isolatedHeartRates = unifiedHr
    .filter((hr) => !consumedHrIds.has(hr.id))
    .map((hr) => ({
      id: hr.id,
      measuredAt: hr.measuredAt,
      bpm: hr.value,
      source: hr.source,
      status: hr.status,
    }));

  const hrVals = unifiedHr.map((h) => h.value);
  const avgBpm =
    hrVals.length > 0
      ? Math.round(hrVals.reduce((acc, v) => acc + v, 0) / hrVals.length)
      : null;

  return {
    spo2Correlations,
    bpCorrelations,
    isolatedHeartRates,
    heartRateTrendSummary: {
      count: hrVals.length,
      avgBpm,
      minBpm: hrVals.length > 0 ? Math.min(...hrVals) : null,
      maxBpm: hrVals.length > 0 ? Math.max(...hrVals) : null,
    },
  };
}

export interface SystolicDropAnalysis {
  dropped: boolean;
  dropMmHg: number;
  baselineAvg: number | null;
  sampleCount: number;
}

/**
 * Détecte une baisse rapide de la pression systolique (> 20 mmHg) par rapport
 * à la moyenne des 3 à 5 dernières mesures antérieures.
 */
export function detectSystolicRapidDrop(
  currentSystolic: number,
  currentMeasuredAt: string,
  allEntries: Pick<BloodPressureEntry, 'systolic' | 'measuredAt' | 'id'>[],
  excludeId?: string
): SystolicDropAnalysis {
  const currentTs = parseISO(currentMeasuredAt).getTime();
  const prior = allEntries
    .filter((e) => e.id !== excludeId && parseISO(e.measuredAt).getTime() < currentTs)
    .sort((a, b) => parseISO(b.measuredAt).getTime() - parseISO(a.measuredAt).getTime())
    .slice(0, 5);

  if (prior.length < 3) {
    return { dropped: false, dropMmHg: 0, baselineAvg: null, sampleCount: prior.length };
  }

  const sum = prior.reduce((acc, item) => acc + item.systolic, 0);
  const baselineAvg = Number((sum / prior.length).toFixed(1));
  const dropMmHg = Number((baselineAvg - currentSystolic).toFixed(1));

  return {
    dropped: dropMmHg > 20,
    dropMmHg: Math.max(0, dropMmHg),
    baselineAvg,
    sampleCount: prior.length,
  };
}

export interface WeightTrendAnalysis {
  hasRapidGain: boolean;
  isCriticalGain: boolean;
  gainKg: number;
  daysSpan: number;
  deltaFromRefKg: number;
  referenceDate?: string;
  daysSinceRef: number | null;
  weeklyRateFromRefKg: number | null;
  usedReferenceAsBaseline: boolean;
}

/**
 * Détecte une prise de poids rapide (+1 à +2 kg sur 2 à 3 jours, signe potentiel
 * de rétention hydrique cardio-rénale) et calcule l'évolution temporelle depuis
 * le poids de référence daté (`referenceWeightKg` à `referenceWeightDate`).
 */
export function detectRapidWeightGain(
  currentWeightKg: number,
  currentMeasuredAt: string,
  weightEntries: Pick<VitalEntry, 'id' | 'type' | 'value' | 'measuredAt'>[],
  profile: Pick<
    PatientProfile,
    'referenceWeightKg' | 'referenceWeightDate' | 'weightAlertRules'
  >,
  excludeId?: string
): WeightTrendAnalysis {
  const currentDate = parseISO(currentMeasuredAt);
  const currentTs = currentDate.getTime();
  const maxWindowDays = Math.max(2, profile.weightAlertRules.rapidGainDays || 3);

  const deltaFromRefKg = Number((currentWeightKg - profile.referenceWeightKg).toFixed(1));

  let daysSinceRef: number | null = null;
  let weeklyRateFromRefKg: number | null = null;
  const parsedRefDate = profile.referenceWeightDate
    ? parseISO(profile.referenceWeightDate)
    : null;

  if (parsedRefDate && isValid(parsedRefDate)) {
    daysSinceRef = differenceInCalendarDays(
      startOfDay(currentDate),
      startOfDay(parsedRefDate)
    );
    if (daysSinceRef >= 1) {
      weeklyRateFromRefKg = Number(((deltaFromRefKg / daysSinceRef) * 7).toFixed(2));
    }
  }

  const candidatesInWindow: Array<{
    value: number;
    measuredAt: string;
    isRefAnchor: boolean;
  }> = weightEntries
    .filter((e) => {
      if (e.id === excludeId || e.type !== 'weight') return false;
      const d = parseISO(e.measuredAt);
      const ts = d.getTime();
      if (ts >= currentTs) return false;
      const diffDays = differenceInCalendarDays(currentDate, d);
      return diffDays >= 0 && diffDays <= maxWindowDays;
    })
    .map((e) => ({ value: e.value, measuredAt: e.measuredAt, isRefAnchor: false }));

  if (
    profile.referenceWeightDate &&
    parsedRefDate &&
    isValid(parsedRefDate) &&
    daysSinceRef !== null &&
    daysSinceRef >= 0 &&
    daysSinceRef <= maxWindowDays
  ) {
    candidatesInWindow.push({
      value: profile.referenceWeightKg,
      measuredAt: `${profile.referenceWeightDate}T00:00:00`,
      isRefAnchor: true,
    });
  }

  candidatesInWindow.sort((a, b) => a.value - b.value);

  if (candidatesInWindow.length === 0) {
    return {
      hasRapidGain: false,
      isCriticalGain: false,
      gainKg: 0,
      daysSpan: 0,
      deltaFromRefKg,
      referenceDate: profile.referenceWeightDate,
      daysSinceRef,
      weeklyRateFromRefKg,
      usedReferenceAsBaseline: false,
    };
  }

  const lowestRecent = candidatesInWindow[0];
  const gainKg = Number((currentWeightKg - lowestRecent.value).toFixed(1));
  const daysSpan = Math.max(
    1,
    differenceInCalendarDays(
      startOfDay(currentDate),
      startOfDay(parseISO(lowestRecent.measuredAt))
    )
  );

  const orangeGainThreshold = Math.min(1.0, profile.weightAlertRules.rapidGainKg);
  const redGainThreshold = profile.weightAlertRules.rapidGainKg;

  return {
    hasRapidGain: gainKg >= orangeGainThreshold,
    isCriticalGain: gainKg >= redGainThreshold,
    gainKg: Math.max(0, gainKg),
    daysSpan,
    deltaFromRefKg,
    referenceDate: profile.referenceWeightDate,
    daysSinceRef,
    weeklyRateFromRefKg,
    usedReferenceAsBaseline: lowestRecent.isRefAnchor,
  };
}

/**
 * Évalue de façon 100 % déterministe une saisie de Pression Artérielle (& Pouls optionnel).
 * Applique la règle du pire statut uniquement sur les champs présents, la détection de chute
 * systolique > 20 mmHg, et le forçage orange minimum en cas de symptôme critique.
 */
export function evaluateBloodPressureEntry(
  input: Omit<BloodPressureEntry, 'fieldStatuses' | 'globalStatus' | 'aiAnalysis'>,
  profile: PatientProfile,
  existingEntries: BloodPressureEntry[] = [],
  linkedHeartRateValue?: number
): Pick<BloodPressureEntry, 'fieldStatuses' | 'globalStatus' | 'aiAnalysis'> {
  const effectiveHr =
    typeof linkedHeartRateValue === 'number' && Number.isFinite(linkedHeartRateValue)
      ? linkedHeartRateValue
      : typeof input.heartRate === 'number' && Number.isFinite(input.heartRate)
        ? input.heartRate
        : undefined;

  const fieldStatuses: BloodPressureEntry['fieldStatuses'] = {
    systolic: evaluateThreshold(input.systolic, profile.thresholds.systolic),
    diastolic: evaluateThreshold(input.diastolic, profile.thresholds.diastolic),
    ...(effectiveHr !== undefined
      ? { heartRate: evaluateThreshold(effectiveHr, profile.thresholds.heartRate) }
      : {}),
  };

  const statusList: StatusLevel[] = [fieldStatuses.systolic, fieldStatuses.diastolic];
  if (fieldStatuses.heartRate) {
    statusList.push(fieldStatuses.heartRate);
  }

  let globalStatus = worstStatus(statusList);

  const dropAnalysis = detectSystolicRapidDrop(
    input.systolic,
    input.measuredAt,
    existingEntries,
    input.id
  );
  const criticalSymp = hasCriticalSymptoms(input.symptoms);

  if (dropAnalysis.dropped) {
    globalStatus = worstStatus([globalStatus, 'orange']);
    if (dropAnalysis.dropMmHg >= 30 && criticalSymp) {
      globalStatus = 'red';
    }
  }

  if (criticalSymp) {
    globalStatus = worstStatus([globalStatus, 'orange']);
  }

  const aiAnalysis = buildDeterministicBpAnalysis(
    { ...input, heartRate: effectiveHr },
    fieldStatuses,
    globalStatus,
    dropAnalysis,
    profile
  );

  return {
    fieldStatuses,
    globalStatus,
    aiAnalysis,
  };
}

function buildDeterministicBpAnalysis(
  input: Omit<BloodPressureEntry, 'fieldStatuses' | 'globalStatus' | 'aiAnalysis'>,
  fieldStatuses: BloodPressureEntry['fieldStatuses'],
  globalStatus: StatusLevel,
  dropAnalysis: SystolicDropAnalysis,
  profile: PatientProfile
): AiAnalysisResult {
  const drivers: AiDriver[] = [];
  if (fieldStatuses.systolic !== 'green') drivers.push('systolic');
  if (fieldStatuses.diastolic !== 'green') drivers.push('diastolic');
  if (fieldStatuses.heartRate && fieldStatuses.heartRate !== 'green') {
    drivers.push('heartRate');
  }
  if (dropAnalysis.dropped) drivers.push('trend');
  if (hasCriticalSymptoms(input.symptoms)) drivers.push('symptom');

  const isLowSys = input.systolic < profile.thresholds.systolic.greenMin;
  const isHighSys = input.systolic > profile.thresholds.systolic.greenMax;
  const hasHr = typeof input.heartRate === 'number' && Number.isFinite(input.heartRate);

  if (globalStatus === 'green' && !dropAnalysis.dropped) {
    return {
      status: 'green',
      drivers,
      shortLabel: 'Constantes dans la zone cible',
      explanation: hasHr
        ? `Tension (${input.systolic}/${input.diastolic} mmHg) et pouls (${input.heartRate} bpm) conformes aux repères habituels de ${profile.firstName}.`
        : `Tension (${input.systolic}/${input.diastolic} mmHg) conforme aux repères habituels de ${profile.firstName}.`,
      suggestedAction: 'Poursuivre le suivi habituel au calme.',
    };
  }

  if (dropAnalysis.dropped || (isLowSys && input.symptoms.includes('vaseuse_vertige'))) {
    return {
      status: globalStatus,
      drivers,
      shortLabel: 'Baisse tensionnelle à surveiller',
      explanation: dropAnalysis.dropped
        ? `Systolique en baisse de ${dropAnalysis.dropMmHg} mmHg par rapport à la moyenne récente (${dropAnalysis.baselineAvg} mmHg), zone sensible pour ${profile.firstName}.`
        : `Tension plus basse que la zone habituelle (${input.systolic}/${input.diastolic} mmHg) associée à une sensation vaseuse.`,
      suggestedAction:
        'Maintenir assise ou allongée au calme, hydrater légèrement et recontrôler dans 15 à 20 minutes. Contacter le médecin ou le CMS si le malaise persiste.',
    };
  }

  if (globalStatus === 'red') {
    const parts: string[] = [];
    if (fieldStatuses.systolic === 'red') {
      parts.push(`systolique à ${input.systolic} mmHg`);
    }
    if (fieldStatuses.diastolic === 'red') {
      parts.push(`diastolique à ${input.diastolic} mmHg`);
    }
    if (fieldStatuses.heartRate === 'red' && hasHr) {
      parts.push(`pouls à ${input.heartRate} bpm`);
    }
    return {
      status: 'red',
      drivers,
      shortLabel: 'Écart marqué hors zone cible',
      explanation: `Mesure présentant un écart prononcé (${parts.join(', ') || 'symptômes marqués'}).`,
      suggestedAction:
        "Repos immédiat, recontrôler après 15 minutes au calme et solliciter un avis médical (médecin traitant, CMS ou centrale de garde) surtout en cas de symptômes.",
    };
  }

  const details: string[] = [];
  if (isLowSys) details.push(`systolique basse (${input.systolic} mmHg)`);
  if (isHighSys) details.push(`systolique élevée (${input.systolic} mmHg)`);
  if (fieldStatuses.diastolic !== 'green') details.push(`diastolique à ${input.diastolic} mmHg`);
  if (fieldStatuses.heartRate && fieldStatuses.heartRate !== 'green' && hasHr) {
    details.push(`pouls à ${input.heartRate} bpm`);
  }
  if (hasCriticalSymptoms(input.symptoms)) {
    details.push(
      `symptôme signalé (${formatSymptomsList(input.symptoms, input.customSymptomIds, profile.customSymptoms)})`
    );
  }

  return {
    status: 'orange',
    drivers,
    shortLabel: 'Légère dérive à recontrôler',
    explanation: `Point de vigilance relevé : ${details.join(', ')}.`,
    suggestedAction:
      'Vérifier au repos dans 15 à 30 minutes et surveiller l’évolution sur la journée sans modifier le traitement.',
  };
}

function normalizeGlucoseValue(
  value: number,
  entryUnit: VitalEntry['unit'],
  profileUnit: PatientProfile['glucoseUnit']
): number {
  if (entryUnit === profileUnit) return value;
  if (entryUnit === 'g/L' && profileUnit === 'mmol/L') {
    return Number((value / 0.18).toFixed(2));
  }
  if (entryUnit === 'mmol/L' && profileUnit === 'g/L') {
    return Number((value * 0.18).toFixed(2));
  }
  return value;
}

/**
 * Évalue une entrée de constante vitale (Poids, Glycémie, SpO2, Température).
 * Pour `spo2`, intègre la règle déterministe de croisement SpO₂ ↔ BPM lié :
 * - SpO₂ < 94 % (`orange` ou `red`) + BPM élevé (`orange` ou `red`) -> signale une compensation cardiaque possible.
 * - SpO₂ < 90 % -> maintient systématiquement le déclenchement déterministe `red` (Avis médical).
 */
export function evaluateVitalEntry(
  input: Omit<VitalEntry, 'status' | 'aiNote'>,
  profile: PatientProfile,
  existingVitals: VitalEntry[] = [],
  linkedHeartRateValue?: number
): Pick<VitalEntry, 'status' | 'aiNote'> {
  let status: StatusLevel = 'green';
  let aiNote = '';

  switch (input.type) {
    case 'weight': {
      const trend = detectRapidWeightGain(
        input.value,
        input.measuredAt,
        existingVitals,
        profile,
        input.id
      );
      const isBeforeRefDate = trend.daysSinceRef !== null && trend.daysSinceRef < 0;
      const effectiveAbsDelta = isBeforeRefDate ? 0 : Math.abs(trend.deltaFromRefKg);
      const acceptable = profile.weightAlertRules.acceptableDeltaKg;

      if (trend.isCriticalGain || effectiveAbsDelta > acceptable * 2.5) {
        status = 'red';
      } else if (trend.hasRapidGain || effectiveAbsDelta > acceptable) {
        status = 'orange';
      } else {
        status = 'green';
      }

      const refDateText = profile.referenceWeightDate
        ? ` du ${formatSwissDate(profile.referenceWeightDate)}`
        : '';
      const elapsedText =
        trend.daysSinceRef !== null && trend.daysSinceRef > 0
          ? ` en ${trend.daysSinceRef} j`
          : '';
      const rateText =
        trend.weeklyRateFromRefKg !== null &&
        trend.daysSinceRef !== null &&
        trend.daysSinceRef >= 4 &&
        Math.abs(trend.weeklyRateFromRefKg) >= 0.1
          ? ` (${trend.weeklyRateFromRefKg > 0 ? '+' : ''}${trend.weeklyRateFromRefKg} kg/sem.)`
          : '';

      if (trend.isCriticalGain) {
        aiNote = `Prise rapide de +${trend.gainKg} kg en ${trend.daysSpan} j${
          trend.usedReferenceAsBaseline ? ` depuis le poids de référence${refDateText}` : ''
        } (seuil d'alerte +${profile.weightAlertRules.rapidGainKg} kg) : surveiller une éventuelle rétention hydrique et informer le médecin/CMS.`;
      } else if (trend.hasRapidGain) {
        aiNote = `Hausse de +${trend.gainKg} kg sur ${trend.daysSpan} j${
          trend.usedReferenceAsBaseline ? ` depuis le poids de référence${refDateText}` : ''
        } : surveiller le poids demain matin à jeun et d'éventuels œdèmes ou essoufflements.`;
      } else if (isBeforeRefDate) {
        aiNote = `Pesée antérieure à la date du poids de référence actuel (${profile.referenceWeightKg} kg${refDateText}).`;
      } else if (effectiveAbsDelta > acceptable) {
        const sign = trend.deltaFromRefKg > 0 ? '+' : '';
        aiNote = `Écart de ${sign}${trend.deltaFromRefKg} kg${elapsedText} par rapport au poids de référence (${profile.referenceWeightKg} kg${refDateText})${rateText}.`;
      } else {
        const sign = trend.deltaFromRefKg > 0 ? '+' : '';
        aiNote = `Poids stable (${sign}${trend.deltaFromRefKg} kg${elapsedText}) autour de la valeur de référence (${profile.referenceWeightKg} kg${refDateText}).`;
      }
      break;
    }

    case 'glucose': {
      const normalized = normalizeGlucoseValue(input.value, input.unit, profile.glucoseUnit);
      status = evaluateThreshold(normalized, profile.thresholds.glucose);
      const isLow = normalized < profile.thresholds.glucose.greenMin;
      const ctxLabel = input.context ? GLUCOSE_CONTEXT_LABELS[input.context] || input.context : '';

      if (isLow) {
        aiNote =
          status === 'red'
            ? `Glycémie basse (${input.value} ${input.unit}${ctxLabel ? `, ${ctxLabel.toLowerCase()}` : ''}) : vigilance hypoglycémie prioritaire, recontrôler rapidement et aviser un soignant si malaise.`
            : `Glycémie proche de la zone basse (${input.value} ${input.unit}) : surveiller tout signe de fatigue ou sensation vaseuse.`;
      } else if (status !== 'green') {
        aiNote = `Glycémie au-dessus de la cible personnalisée (${input.value} ${input.unit}${ctxLabel ? `, ${ctxLabel.toLowerCase()}` : ''}).`;
      } else {
        aiNote = `Glycémie dans la plage de confort (${input.value} ${input.unit}).`;
      }
      break;
    }

    case 'spo2': {
      const spo2RawStatus = evaluateThreshold(input.value, profile.thresholds.spo2);
      const hasLinkedHr =
        typeof linkedHeartRateValue === 'number' && Number.isFinite(linkedHeartRateValue);
      const hrRawStatus = hasLinkedHr
        ? evaluateThreshold(linkedHeartRateValue!, profile.thresholds.heartRate)
        : undefined;
      const isHrElevated =
        hasLinkedHr &&
        linkedHeartRateValue! > profile.thresholds.heartRate.greenMax &&
        hrRawStatus !== 'green';

      status = hrRawStatus ? worstStatus([spo2RawStatus, hrRawStatus]) : spo2RawStatus;
      // Garde-fou déterministe : SpO2 < orangeLowMin (< 90 % par défaut) force toujours 'red' (Avis médical)
      if (input.value < profile.thresholds.spo2.orangeLowMin) {
        status = 'red';
      }

      if (spo2RawStatus !== 'green' && isHrElevated) {
        aiNote =
          spo2RawStatus === 'red'
            ? `Saturation critique (${input.value} %) associée à un pouls élevé (${linkedHeartRateValue} bpm) : compensation cardiaque possible face à une baisse de SpO₂. Repos assis immédiat et avis médical rapide recommandé.`
            : `SpO₂ abaissée (${input.value} %) avec pouls accéléré (${linkedHeartRateValue} bpm) : compensation cardiaque possible face à une baisse de SpO₂. Recontrôler au repos assis et surveiller attentivement.`;
      } else if (spo2RawStatus === 'red') {
        aiNote = hasLinkedHr
          ? `Saturation basse (${input.value} % • pouls à ${linkedHeartRateValue} bpm) : vérifier la position assise et la chaleur des doigts, recontrôler et demander un avis médical rapide si confirmé.`
          : `Saturation basse (${input.value} %) : vérifier la position assise et la chaleur des doigts, recontrôler et demander un avis médical rapide si confirmé.`;
      } else if (spo2RawStatus === 'orange') {
        aiNote =
          hasLinkedHr && hrRawStatus === 'green'
            ? `SpO₂ légèrement réduite (${input.value} % • pouls calme à ${linkedHeartRateValue} bpm) : vérifier la pose de l'oxymètre / doigts froids et recontrôler après quelques respirations calmes.`
            : `SpO2 légèrement réduite (${input.value} %) : recontrôler après quelques respirations calmes en position assise.`;
      } else if (hasLinkedHr && hrRawStatus && hrRawStatus !== 'green') {
        aiNote = `Oxygénation satisfaisante (${input.value} %), mais pouls hors zone confort (${linkedHeartRateValue} bpm) à recontrôler au repos.`;
      } else {
        aiNote = hasLinkedHr
          ? `Oxygénation (${input.value} %) et pouls (${linkedHeartRateValue} bpm) satisfaisants.`
          : `Oxygénation satisfaisante (${input.value} %).`;
      }
      break;
    }

    case 'temperature': {
      status = evaluateThreshold(input.value, profile.thresholds.temperature);
      if (status === 'red') {
        aiNote = `Température hors seuil critique (${input.value} °C) : recontrôler et contacter l'équipe médicale.`;
      } else if (status === 'orange') {
        aiNote = `Légère variation thermique (${input.value} °C) à surveiller au cours de la journée.`;
      } else {
        aiNote = `Température normale (${input.value} °C).`;
      }
      break;
    }
  }

  if (hasCriticalSymptoms(input.symptoms)) {
    status = worstStatus([status, 'orange']);
    const sympText = formatSymptomsList(
      input.symptoms,
      input.customSymptomIds,
      profile.customSymptoms
    );
    aiNote = `${aiNote} Symptôme associé à surveiller : ${sympText}.`;
  }

  return { status, aiNote };
}

/**
 * Recalcule l'ensemble de l'historique (Tension, Constantes et Fréquence cardiaque unifiée)
 * lorsque les seuils du profil patiente ou des mesures liées sont modifiés.
 */
export function recalculateAllEntries(
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  profile: PatientProfile,
  heartRateEntries: HeartRateEntry[] = []
): {
  bpEntries: BloodPressureEntry[];
  vitalEntries: VitalEntry[];
  heartRateEntries: HeartRateEntry[];
} {
  const hrByLinkedId = new Map<string, HeartRateEntry>();
  const recalculatedHr: HeartRateEntry[] = heartRateEntries.map((hr) => {
    const updated: HeartRateEntry = {
      ...hr,
      status: evaluateHeartRate(hr.value, profile.thresholds, hr.symptoms),
    };
    if (updated.linkedRecordId) {
      hrByLinkedId.set(updated.linkedRecordId, updated);
    }
    return updated;
  });

  const sortedBpAsc = [...bpEntries].sort(
    (a, b) => parseISO(a.measuredAt).getTime() - parseISO(b.measuredAt).getTime()
  );
  const recalculatedBp: BloodPressureEntry[] = [];
  for (const entry of sortedBpAsc) {
    const linkedHr = hrByLinkedId.get(entry.id);
    const evaluated = evaluateBloodPressureEntry(
      entry,
      profile,
      recalculatedBp,
      linkedHr?.value
    );
    recalculatedBp.push({
      ...entry,
      fieldStatuses: evaluated.fieldStatuses,
      globalStatus: evaluated.globalStatus,
      aiAnalysis: evaluated.aiAnalysis,
    });
  }

  const sortedVitalsAsc = [...vitalEntries].sort(
    (a, b) => parseISO(a.measuredAt).getTime() - parseISO(b.measuredAt).getTime()
  );
  const recalculatedVitals: VitalEntry[] = [];
  for (const entry of sortedVitalsAsc) {
    const linkedHr = entry.type === 'spo2' ? hrByLinkedId.get(entry.id) : undefined;
    const evaluated = evaluateVitalEntry(
      entry,
      profile,
      recalculatedVitals,
      linkedHr?.value
    );
    recalculatedVitals.push({
      ...entry,
      status: evaluated.status,
      aiNote: evaluated.aiNote,
    });
  }

  return {
    bpEntries: recalculatedBp.sort(
      (a, b) => parseISO(b.measuredAt).getTime() - parseISO(a.measuredAt).getTime()
    ),
    vitalEntries: recalculatedVitals.sort(
      (a, b) => parseISO(b.measuredAt).getTime() - parseISO(a.measuredAt).getTime()
    ),
    heartRateEntries: recalculatedHr.sort(
      (a, b) => parseISO(b.measuredAt).getTime() - parseISO(a.measuredAt).getTime()
    ),
  };
}

/**
 * Génère la timeline décroissante « État général du jour » en croisant :
 * - les mesures du jour (y compris la série unifiée `heart_rate` et le croisement SpO₂ + BPM),
 * - les symptômes cochés,
 * - la tendance glissante sur 3 à 4 jours (et 7 jours pour le poids).
 */
export function buildDailyHealthOverviews(
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  profile: PatientProfile,
  heartRateEntries: HeartRateEntry[] = []
): DailyHealthOverview[] {
  const unifiedHr = buildUnifiedHeartRateSeries(heartRateEntries, bpEntries, profile);
  const hrByLinkedId = new Map<string, HeartRateEntry>();
  for (const hr of unifiedHr) {
    if (hr.linkedRecordId && !hrByLinkedId.has(hr.linkedRecordId)) {
      hrByLinkedId.set(hr.linkedRecordId, hr);
    }
  }

  const dayMap = new Map<
    string,
    { bp: BloodPressureEntry[]; vitals: VitalEntry[]; standaloneHr: HeartRateEntry[] }
  >();

  const getBucket = (dayKey: string) =>
    dayMap.get(dayKey) ?? { bp: [], vitals: [], standaloneHr: [] };

  for (const bp of bpEntries) {
    const dayKey = format(parseISO(bp.measuredAt), 'yyyy-MM-dd');
    const bucket = getBucket(dayKey);
    bucket.bp.push(bp);
    dayMap.set(dayKey, bucket);
  }

  for (const v of vitalEntries) {
    const dayKey = format(parseISO(v.measuredAt), 'yyyy-MM-dd');
    const bucket = getBucket(dayKey);
    bucket.vitals.push(v);
    dayMap.set(dayKey, bucket);
  }

  for (const hr of unifiedHr) {
    if (!hr.linkedRecordId) {
      const dayKey = format(parseISO(hr.measuredAt), 'yyyy-MM-dd');
      const bucket = getBucket(dayKey);
      bucket.standaloneHr.push(hr);
      dayMap.set(dayKey, bucket);
    }
  }

  const sortedDaysDesc = Array.from(dayMap.keys()).sort((a, b) => b.localeCompare(a));
  const weightEntries = vitalEntries.filter((v) => v.type === 'weight');
  const daySeverityScores = new Map<string, number>();
  const overviews: DailyHealthOverview[] = [];
  const sortedDaysAsc = [...sortedDaysDesc].reverse();

  for (const dayKey of sortedDaysAsc) {
    const bucket = dayMap.get(dayKey)!;
    const dayEnd = endOfDay(parseISO(dayKey));

    let redCount = 0;
    let orangeCount = 0;
    let criticalSymptomCount = 0;
    let mildSymptomCount = 0;
    const signals: string[] = [];

    for (const bp of bucket.bp) {
      if (bp.globalStatus === 'red') redCount++;
      else if (bp.globalStatus === 'orange') orangeCount++;

      if (hasCriticalSymptoms(bp.symptoms)) criticalSymptomCount++;
      else if (bp.symptoms.some((s) => s !== 'ras') || (bp.customSymptomIds?.length ?? 0) > 0) {
        mildSymptomCount++;
      }

      const linkedHr = hrByLinkedId.get(bp.id);
      const bpmVal = linkedHr?.value ?? bp.heartRate;

      if (bp.globalStatus !== 'green') {
        const hrPart = typeof bpmVal === 'number' ? ` • ${bpmVal} bpm` : ' mmHg';
        signals.push(
          `TA ${bp.systolic}/${bp.diastolic}${hrPart} (${formatSwissTime(bp.measuredAt)})`
        );
      }

      const drop = detectSystolicRapidDrop(bp.systolic, bp.measuredAt, bpEntries, bp.id);
      if (drop.dropped) {
        orangeCount++;
        signals.unshift(`Baisse systolique -${drop.dropMmHg} mmHg vs moy. récente`);
      }
    }

    for (const v of bucket.vitals) {
      if (v.status === 'red') redCount++;
      else if (v.status === 'orange') orangeCount++;

      if (hasCriticalSymptoms(v.symptoms)) criticalSymptomCount++;
      else if (v.symptoms.some((s) => s !== 'ras') || (v.customSymptomIds?.length ?? 0) > 0) {
        mildSymptomCount++;
      }

      if (v.type === 'weight') {
        const rapid = detectRapidWeightGain(v.value, v.measuredAt, weightEntries, profile, v.id);
        const sevenDaysPriorValues = weightEntries
          .filter((w) => {
            const d = parseISO(w.measuredAt);
            const diff = differenceInCalendarDays(dayEnd, d);
            return w.id !== v.id && diff > 0 && diff <= 7;
          })
          .map((w) => w.value);

        if (profile.referenceWeightDate) {
          const refD = parseISO(profile.referenceWeightDate);
          if (isValid(refD)) {
            const diffRef = differenceInCalendarDays(dayEnd, startOfDay(refD));
            if (diffRef >= 0 && diffRef <= 7) {
              sevenDaysPriorValues.push(profile.referenceWeightKg);
            }
          }
        }

        const min7d =
          sevenDaysPriorValues.length > 0 ? Math.min(...sevenDaysPriorValues) : null;
        const gain7d = min7d !== null ? Number((v.value - min7d).toFixed(1)) : 0;

        if (rapid.isCriticalGain) {
          redCount++;
          signals.unshift(`Poids +${rapid.gainKg} kg en ${rapid.daysSpan} j (${v.value} kg)`);
        } else if (rapid.hasRapidGain || gain7d >= profile.weightAlertRules.rapidGainKg) {
          orangeCount++;
          const displayedGain = rapid.hasRapidGain ? rapid.gainKg : gain7d;
          const span = rapid.hasRapidGain ? `${rapid.daysSpan} j` : '7 j';
          signals.unshift(`Poids +${displayedGain} kg sur ${span} (${v.value} kg)`);
        } else if (v.status !== 'green') {
          signals.push(`Poids ${v.value} kg`);
        }
      } else if (v.type === 'spo2') {
        const linkedHr = hrByLinkedId.get(v.id);
        const spo2Raw = evaluateThreshold(v.value, profile.thresholds.spo2);
        const isCompensating =
          spo2Raw !== 'green' &&
          linkedHr !== undefined &&
          linkedHr.value > profile.thresholds.heartRate.greenMax &&
          evaluateThreshold(linkedHr.value, profile.thresholds.heartRate) !== 'green';

        if (isCompensating) {
          signals.unshift(
            `Compensation cardiaque possible (SpO₂ ${v.value}% • ${linkedHr!.value} bpm)`
          );
        } else if (v.status !== 'green') {
          const hrSuffix = linkedHr ? ` • ${linkedHr.value} bpm` : '';
          signals.push(`SpO2 ${v.value} %${hrSuffix} (${formatSwissTime(v.measuredAt)})`);
        }
      } else if (v.status !== 'green') {
        const label =
          v.type === 'glucose'
            ? `Glycémie ${v.value} ${v.unit}`
            : `Temp. ${v.value} °C`;
        signals.push(`${label} (${formatSwissTime(v.measuredAt)})`);
      }
    }

    for (const hr of bucket.standaloneHr) {
      if (hr.status === 'red') redCount++;
      else if (hr.status === 'orange') orangeCount++;

      if (hr.status !== 'green') {
        signals.push(
          `Pouls ${hr.value} bpm (${HEART_RATE_SOURCE_LABELS[hr.source]}, ${formatSwissTime(hr.measuredAt)})`
        );
      }
    }

    const daySymptoms = new Set<string>();
    for (const item of [...bucket.bp, ...bucket.vitals, ...bucket.standaloneHr]) {
      for (const s of item.symptoms) {
        if (s !== 'ras') daySymptoms.add(QUICK_SYMPTOM_LABELS[s]);
      }
      for (const cid of item.customSymptomIds ?? []) {
        const found = profile.customSymptoms.find((c) => c.id === cid);
        if (found) daySymptoms.add(found.label);
      }
    }
    if (daySymptoms.size > 0) {
      signals.push(`Symptômes : ${Array.from(daySymptoms).slice(0, 2).join(', ')}`);
    }

    let status: DailyStatusLevel = 'stable';
    if (redCount > 0 || (criticalSymptomCount > 0 && orangeCount >= 2)) {
      status = 'alert';
    } else if (orangeCount >= 2 || criticalSymptomCount > 0) {
      status = 'vigilance';
    } else if (orangeCount === 1 || mildSymptomCount > 0) {
      status = 'to_watch';
    } else {
      status = 'stable';
    }

    const severityScore =
      redCount * 4 + orangeCount * 2 + criticalSymptomCount * 2 + mildSymptomCount;
    daySeverityScores.set(dayKey, severityScore);

    const priorWindowScores: number[] = [];
    for (let offset = 1; offset <= 4; offset++) {
      const prevKey = format(subDays(parseISO(dayKey), offset), 'yyyy-MM-dd');
      const sc = daySeverityScores.get(prevKey);
      if (sc !== undefined) priorWindowScores.push(sc);
    }

    let trendArrow: 'up' | 'flat' | 'down' = 'flat';
    if (priorWindowScores.length > 0) {
      const avgPrior =
        priorWindowScores.reduce((a, b) => a + b, 0) / priorWindowScores.length;
      if (severityScore <= avgPrior - 1.2) {
        trendArrow = 'up';
      } else if (severityScore >= avgPrior + 1.2) {
        trendArrow = 'down';
      }
    }

    const totalMeasures =
      bucket.bp.length + bucket.vitals.length + bucket.standaloneHr.length;
    const uniqueSignals = Array.from(new Set(signals)).slice(0, 3);
    if (uniqueSignals.length === 0) {
      uniqueSignals.push(`${totalMeasures} mesure${totalMeasures > 1 ? 's' : ''} dans la zone cible`);
    }

    const summary = buildDailySummarySentence(
      status,
      totalMeasures,
      uniqueSignals,
      daySymptoms,
      profile.firstName
    );

    overviews.push({
      date: dayKey,
      status,
      label: DAILY_STATUS_LABELS[status],
      trendArrow,
      keySignals: uniqueSignals,
      summary,
    });
  }

  return overviews.reverse();
}

function buildDailySummarySentence(
  status: DailyStatusLevel,
  totalMeasures: number,
  signals: string[],
  symptoms: Set<string>,
  firstName: string
): string {
  switch (status) {
    case 'stable':
      return `Journée sereine pour ${firstName} : ${totalMeasures > 1 ? `les ${totalMeasures} mesures enregistrées restent` : 'la mesure enregistrée reste'} dans sa zone de confort habituelle, sans symptôme préoccupant.`;
    case 'to_watch':
      return `Léger écart ponctuel aujourd'hui (${signals[0]}). Poursuivre l'observation calme sur les prochaines prises sans modifier les habitudes.`;
    case 'vigilance':
      return `Vigilance recommandée (${signals.slice(0, 2).join(' ; ')}). Un recontrôle au repos est conseillé pour vérifier la stabilisation.`;
    case 'alert':
      return `Épisode significatif relevé (${signals.slice(0, 2).join(' ; ')})${symptoms.size > 0 ? ' avec symptômes ressentis' : ''}. Un avis auprès du médecin traitant ou de l'infirmière CMS est recommandé.`;
  }
}

export function resolvePeriodBounds(
  filter: PeriodFilter,
  allTimestamps: string[] = []
): { start: Date; end: Date } {
  const now = new Date();
  const end =
    filter.preset === 'custom' && filter.customEnd
      ? endOfDay(parseISO(filter.customEnd))
      : endOfDay(now);

  switch (filter.preset) {
    case '7d':
      return { start: startOfDay(subDays(now, 6)), end };
    case '30d':
      return { start: startOfDay(subDays(now, 29)), end };
    case '3m':
      return { start: startOfDay(subMonths(now, 3)), end };
    case '1y':
      return { start: startOfDay(subYears(now, 1)), end };
    case 'custom': {
      const start = filter.customStart
        ? startOfDay(parseISO(filter.customStart))
        : startOfDay(subDays(now, 29));
      return { start: start <= end ? start : end, end };
    }
    case 'all':
    default: {
      if (allTimestamps.length === 0) {
        return { start: startOfDay(subDays(now, 29)), end };
      }
      const minTs = Math.min(...allTimestamps.map((t) => parseISO(t).getTime()));
      return { start: startOfDay(new Date(minTs)), end };
    }
  }
}

export function filterByPeriod<T extends { measuredAt: string }>(
  entries: T[],
  filter: PeriodFilter
): T[] {
  if (filter.preset === 'all') return entries;
  const { start, end } = resolvePeriodBounds(
    filter,
    entries.map((e) => e.measuredAt)
  );
  return entries.filter((e) => {
    const d = parseISO(e.measuredAt);
    return isWithinInterval(d, { start, end });
  });
}

export function maxStatus(a: StatusLevel, b: StatusLevel): StatusLevel {
  return STATUS_WEIGHT[a] >= STATUS_WEIGHT[b] ? a : b;
}
