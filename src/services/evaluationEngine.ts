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

  // Inclure le poids de référence daté comme point d'ancrage s'il se situe dans la fenêtre [0..maxWindowDays]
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
 * Évalue de façon 100 % déterministe une saisie de Pression Artérielle & Pouls.
 * Applique la règle du pire statut, la détection de chute systolique > 20 mmHg,
 * et le forçage orange minimum en cas de symptôme critique.
 */
export function evaluateBloodPressureEntry(
  input: Omit<BloodPressureEntry, 'fieldStatuses' | 'globalStatus' | 'aiAnalysis'>,
  profile: PatientProfile,
  existingEntries: BloodPressureEntry[] = []
): Pick<BloodPressureEntry, 'fieldStatuses' | 'globalStatus' | 'aiAnalysis'> {
  const hasHeartRate =
    typeof input.heartRate === 'number' && Number.isFinite(input.heartRate);

  const fieldStatuses: BloodPressureEntry['fieldStatuses'] = {
    systolic: evaluateThreshold(input.systolic, profile.thresholds.systolic),
    diastolic: evaluateThreshold(input.diastolic, profile.thresholds.diastolic),
    ...(hasHeartRate
      ? { heartRate: evaluateThreshold(input.heartRate!, profile.thresholds.heartRate) }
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
    input,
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

  // Cas orange modéré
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

/**
 * Normalise une valeur de glycémie dans l'unité du profil patiente pour comparaison aux seuils.
 */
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
 * Évalue une entrée de constante vitale (Poids, Glycémie, SpO2, Température)
 * et produit une note de suivi déterministe concise.
 */
export function evaluateVitalEntry(
  input: Omit<VitalEntry, 'status' | 'aiNote'>,
  profile: PatientProfile,
  existingVitals: VitalEntry[] = []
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
      status = evaluateThreshold(input.value, profile.thresholds.spo2);
      if (status === 'red') {
        aiNote = `Saturation basse (${input.value} %) : vérifier la position assise et la chaleur des doigts, recontrôler et demander un avis médical rapide si confirmé.`;
      } else if (status === 'orange') {
        aiNote = `SpO2 légèrement réduite (${input.value} %) : recontrôler après quelques respirations calmes en position assise.`;
      } else {
        aiNote = `Oxygénation satisfaisante (${input.value} %).`;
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
 * Recalcule l'ensemble de l'historique lorsque les seuils du profil patiente sont modifiés.
 */
export function recalculateAllEntries(
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  profile: PatientProfile
): { bpEntries: BloodPressureEntry[]; vitalEntries: VitalEntry[] } {
  const sortedBpAsc = [...bpEntries].sort(
    (a, b) => parseISO(a.measuredAt).getTime() - parseISO(b.measuredAt).getTime()
  );
  const recalculatedBp: BloodPressureEntry[] = [];
  for (const entry of sortedBpAsc) {
    const evaluated = evaluateBloodPressureEntry(entry, profile, recalculatedBp);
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
    const evaluated = evaluateVitalEntry(entry, profile, recalculatedVitals);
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
  };
}

/**
 * Génère la timeline décroissante « État général du jour » en croisant :
 * - les mesures du jour,
 * - les symptômes cochés,
 * - la tendance glissante sur 3 à 4 jours (et 7 jours pour le poids).
 */
export function buildDailyHealthOverviews(
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  profile: PatientProfile
): DailyHealthOverview[] {
  const dayMap = new Map<
    string,
    { bp: BloodPressureEntry[]; vitals: VitalEntry[] }
  >();

  for (const bp of bpEntries) {
    const dayKey = format(parseISO(bp.measuredAt), 'yyyy-MM-dd');
    const bucket = dayMap.get(dayKey) ?? { bp: [], vitals: [] };
    bucket.bp.push(bp);
    dayMap.set(dayKey, bucket);
  }

  for (const v of vitalEntries) {
    const dayKey = format(parseISO(v.measuredAt), 'yyyy-MM-dd');
    const bucket = dayMap.get(dayKey) ?? { bp: [], vitals: [] };
    bucket.vitals.push(v);
    dayMap.set(dayKey, bucket);
  }

  const sortedDaysDesc = Array.from(dayMap.keys()).sort((a, b) => b.localeCompare(a));
  const weightEntries = vitalEntries.filter((v) => v.type === 'weight');

  // Calcul d'un score de risque journalier pour déterminer la flèche de tendance sur 3-4 jours
  const daySeverityScores = new Map<string, number>();

  const overviews: DailyHealthOverview[] = [];

  // Parcours ascendant d'abord pour calculer les scores historiques et tendances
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

      if (bp.globalStatus !== 'green') {
        const hrPart =
          typeof bp.heartRate === 'number' ? ` • ${bp.heartRate} bpm` : ' mmHg';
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
        // Fenêtre de 7 jours pour le poids (incluant le poids de référence daté s'il tombe dans ces 7 jours)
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
      } else if (v.status !== 'green') {
        const label =
          v.type === 'glucose'
            ? `Glycémie ${v.value} ${v.unit}`
            : v.type === 'spo2'
              ? `SpO2 ${v.value} %`
              : `Temp. ${v.value} °C`;
        signals.push(`${label} (${formatSwissTime(v.measuredAt)})`);
      }
    }

    // Collecter les symptômes saillants du jour
    const daySymptoms = new Set<string>();
    for (const item of [...bucket.bp, ...bucket.vitals]) {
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

    // Détermination des 4 niveaux de synthèse quotidienne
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

    // Calcul de la flèche de tendance vs les 3-4 derniers jours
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
        trendArrow = 'up'; // Amélioration / retour vers l'équilibre
      } else if (severityScore >= avgPrior + 1.2) {
        trendArrow = 'down'; // Dérive / vigilance accrue vs jours précédents
      }
    }

    const totalMeasures = bucket.bp.length + bucket.vitals.length;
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

/**
 * Calcule les bornes de dates [start, end] pour un filtre de période donné.
 */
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

/**
 * Filtre une liste d'entrées horodatées selon le filtre de période actif.
 */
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

/**
 * Compare deux StatusLevel et retourne le plus sévère.
 */
export function maxStatus(a: StatusLevel, b: StatusLevel): StatusLevel {
  return STATUS_WEIGHT[a] >= STATUS_WEIGHT[b] ? a : b;
}
