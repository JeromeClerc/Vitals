import {
  addDays,
  differenceInCalendarDays,
  format,
  getISODay,
  isValid,
  parseISO,
  startOfDay,
} from 'date-fns';
import type {
  DetailedObservanceRow,
  IntakeMoment,
  MedicationFrequency,
  MedicationIntakeLog,
  ObservanceLevel,
  ObservanceSyntheticReport,
  Prescription,
  PrescriptionMedication,
  StockNotificationSettings,
} from '../types';

export const INTAKE_MOMENTS: IntakeMoment[] = ['matin', 'midi', 'soir', 'coucher'];

export const MOMENT_LABELS: Record<IntakeMoment, string> = {
  matin: 'Matin',
  midi: 'Midi',
  soir: 'Soir',
  coucher: 'Coucher',
};

/** Heures de référence (en minutes depuis minuit) pour estimer un écart d'horaire éventuel */
const MOMENT_REF_MINUTES: Record<IntakeMoment, number> = {
  matin: 8 * 60,
  midi: 12 * 60 + 30,
  soir: 19 * 60,
  coucher: 22 * 60,
};

export const DEFAULT_STOCK_NOTIFICATION_SETTINGS: StockNotificationSettings = {
  enabled: true,
  email: '',
  alertDaysBeforeRunout: 6, // J-5 à J-7 par défaut
  reserveLowThreshold: 4, // < 4 unités pour les traitements en réserve
};

/**
 * Normalise une chaîne de fréquence extraite par l'IA vers `MedicationFrequency`.
 */
export function normalizeFrequency(raw: string | undefined, enReserve: boolean): MedicationFrequency {
  if (enReserve) return 'si_besoin';
  const norm = (raw ?? '').toLowerCase().trim();
  if (norm.includes('2 jour') || norm.includes('deux jour') || norm.includes('un jour sur deux')) {
    return 'tous_les_2_jours';
  }
  if (norm.includes('hebdo') || norm.includes('semaine')) {
    return 'hebdomadaire';
  }
  if (norm.includes('lundi') || norm.includes('specif') || norm.includes('spécif')) {
    return 'jours_specifiques';
  }
  if (norm.includes('besoin') || norm.includes('réserve') || norm.includes('reserve')) {
    return 'si_besoin';
  }
  return 'quotidien';
}

/**
 * Détermine si un médicament régulier est prévu pour une date calendaire donnée (`YYYY-MM-DD`).
 */
export function isMedicationScheduledOnDate(
  med: PrescriptionMedication,
  dateStr: string,
  prescriptionStartDate?: string
): boolean {
  if (!med.active || med.en_reserve || med.frequence === 'si_besoin') {
    return false;
  }

  const targetDate = parseISO(dateStr);
  if (!isValid(targetDate)) return false;

  if (prescriptionStartDate) {
    const startDate = parseISO(prescriptionStartDate);
    if (isValid(startDate)) {
      const diff = differenceInCalendarDays(startOfDay(targetDate), startOfDay(startDate));
      if (diff < 0) return false;
      if (med.duree_jours && med.duree_jours > 0 && diff >= med.duree_jours) {
        return false;
      }
      if (med.frequence === 'tous_les_2_jours') {
        return diff % 2 === 0;
      }
    }
  } else if (med.frequence === 'tous_les_2_jours') {
    const epochDay = Math.floor(startOfDay(targetDate).getTime() / (24 * 60 * 60 * 1000));
    return epochDay % 2 === 0;
  }

  if (med.frequence === 'jours_specifiques' || med.frequence === 'hebdomadaire') {
    const isoDay = getISODay(targetDate); // 1 = Lundi ... 7 = Dimanche
    const allowed = med.jours_semaine && med.jours_semaine.length > 0 ? med.jours_semaine : [1];
    return allowed.includes(isoDay);
  }

  return true;
}

export interface StockForecast {
  prescriptionId: string;
  medicationId: string;
  medicationName: string;
  dosage: string;
  stockActuel: number;
  enReserve: boolean;
  dailyConsumption: number;
  daysRemaining: number | null; // null si en_reserve
  runoutDate: string | null; // YYYY-MM-DD, null si en_reserve
  needsAlert: boolean;
  alertReason: string | null;
}

/**
 * Calcule la prévision de rupture de stock pour un médicament :
 * - Cas 1 (`en_reserve = false`) :
 *   - Quotidien : `Math.floor(stock_actuel / consommation_quotidienne)`
 *   - Non quotidien (ex. 1j/2, lun-ven) : simulation calendaire jour par jour
 *   - Alerte déclenchée à J-5..J-7 (`alertDaysBeforeRunout`)
 * - Cas 2 (`en_reserve = true`) :
 *   - Pas de date prévisionnelle ; alerte si `stock_actuel < seuil_alerte_reserve` (défaut < 4).
 */
export function computeMedicationStockForecast(
  prescription: Pick<Prescription, 'id' | 'date_emission'>,
  med: PrescriptionMedication,
  settings: StockNotificationSettings = DEFAULT_STOCK_NOTIFICATION_SETTINGS,
  todayDate: Date = new Date()
): StockForecast {
  const dailyConsumption = med.prises_par_jour.reduce(
    (sum, slot) => sum + Math.max(0, slot.quantite),
    0
  );

  // Cas 2 : En réserve / si besoin
  if (med.en_reserve || med.frequence === 'si_besoin') {
    const threshold = med.seuil_alerte_reserve ?? settings.reserveLowThreshold;
    const needsAlert = med.active && med.stock_actuel < threshold;
    return {
      prescriptionId: prescription.id,
      medicationId: med.id,
      medicationName: med.nom,
      dosage: med.dosage,
      stockActuel: med.stock_actuel,
      enReserve: true,
      dailyConsumption: 0,
      daysRemaining: null,
      runoutDate: null,
      needsAlert,
      alertReason: needsAlert
        ? `Stock en réserve bas (${med.stock_actuel} unité(s) restantes, seuil < ${threshold})`
        : null,
    };
  }

  if (dailyConsumption <= 0) {
    return {
      prescriptionId: prescription.id,
      medicationId: med.id,
      medicationName: med.nom,
      dosage: med.dosage,
      stockActuel: med.stock_actuel,
      enReserve: false,
      dailyConsumption: 0,
      daysRemaining: null,
      runoutDate: null,
      needsAlert: false,
      alertReason: null,
    };
  }

  const todayStart = startOfDay(todayDate);

  // Cas 1A : Traitement quotidien
  if (med.frequence === 'quotidien') {
    const daysRemaining = Math.max(0, Math.floor(med.stock_actuel / dailyConsumption));
    const runoutDate = format(addDays(todayStart, daysRemaining), 'yyyy-MM-dd');
    const needsAlert = med.active && daysRemaining <= settings.alertDaysBeforeRunout;
    return {
      prescriptionId: prescription.id,
      medicationId: med.id,
      medicationName: med.nom,
      dosage: med.dosage,
      stockActuel: med.stock_actuel,
      enReserve: false,
      dailyConsumption,
      daysRemaining,
      runoutDate,
      needsAlert,
      alertReason: needsAlert
        ? daysRemaining === 0
          ? `Rupture de stock imminente (${med.stock_actuel} unité restante)`
          : `Rupture prévue dans ${daysRemaining} jour(s) (le ${format(
              addDays(todayStart, daysRemaining),
              'dd.MM.yyyy'
            )})`
        : null,
    };
  }

  // Cas 1B : Traitement non quotidien — simulation calendaire jour par jour
  let simulatedStock = med.stock_actuel;
  let daysRemaining = 0;
  let runoutDateStr: string | null = null;

  if (simulatedStock < dailyConsumption) {
    daysRemaining = 0;
    runoutDateStr = format(todayStart, 'yyyy-MM-dd');
  } else {
    for (let offset = 0; offset <= 365; offset++) {
      const candidate = addDays(todayStart, offset);
      const candidateStr = format(candidate, 'yyyy-MM-dd');
      if (isMedicationScheduledOnDate(med, candidateStr, prescription.date_emission)) {
        if (simulatedStock < dailyConsumption) {
          daysRemaining = offset;
          runoutDateStr = candidateStr;
          break;
        }
        simulatedStock -= dailyConsumption;
        if (simulatedStock < dailyConsumption) {
          // Chercher le prochain jour de prise où le stock manquera
          let nextIntakeOffset = offset + 1;
          while (nextIntakeOffset <= 365) {
            const nextDateStr = format(addDays(todayStart, nextIntakeOffset), 'yyyy-MM-dd');
            if (isMedicationScheduledOnDate(med, nextDateStr, prescription.date_emission)) {
              daysRemaining = nextIntakeOffset;
              runoutDateStr = nextDateStr;
              break;
            }
            nextIntakeOffset++;
          }
          if (!runoutDateStr) {
            daysRemaining = offset + 1;
            runoutDateStr = format(addDays(todayStart, offset + 1), 'yyyy-MM-dd');
          }
          break;
        }
      }
    }
  }

  const needsAlert =
    med.active && runoutDateStr !== null && daysRemaining <= settings.alertDaysBeforeRunout;

  return {
    prescriptionId: prescription.id,
    medicationId: med.id,
    medicationName: med.nom,
    dosage: med.dosage,
    stockActuel: med.stock_actuel,
    enReserve: false,
    dailyConsumption,
    daysRemaining: runoutDateStr ? daysRemaining : null,
    runoutDate: runoutDateStr,
    needsAlert,
    alertReason: needsAlert
      ? `Rupture prévue dans ${daysRemaining} jour(s) (le ${format(
          parseISO(runoutDateStr!),
          'dd.MM.yyyy'
        )})`
      : null,
  };
}

export interface DuplicateMedicationConflict {
  incomingMedId: string;
  incomingMedication: PrescriptionMedication;
  existingPrescriptionId: string;
  existingPrescriptionDoctor: string;
  existingPrescriptionDate: string;
  existingMedication: PrescriptionMedication;
}

function normalizeDrugKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Détecte les médicaments déjà présents sur des ordonnances actives (probable modification de traitement).
 */
export function detectDuplicateMedications(
  incomingMedications: PrescriptionMedication[],
  activePrescriptions: Prescription[]
): {
  conflicts: DuplicateMedicationConflict[];
  brandNew: PrescriptionMedication[];
} {
  const conflicts: DuplicateMedicationConflict[] = [];
  const brandNew: PrescriptionMedication[] = [];

  for (const incoming of incomingMedications) {
    const incomingKey = normalizeDrugKey(incoming.nom);
    const incomingFirstWord = incomingKey.split(' ')[0] || incomingKey;

    let matched: DuplicateMedicationConflict | null = null;

    for (const presc of activePrescriptions) {
      if (presc.status !== 'active') continue;
      for (const existing of presc.medicaments) {
        if (!existing.active) continue;
        const existingKey = normalizeDrugKey(existing.nom);
        const existingFirstWord = existingKey.split(' ')[0] || existingKey;

        const isSameDrug =
          existingKey === incomingKey ||
          (incomingFirstWord.length >= 4 && existingFirstWord === incomingFirstWord);

        if (isSameDrug) {
          matched = {
            incomingMedId: incoming.id,
            incomingMedication: incoming,
            existingPrescriptionId: presc.id,
            existingPrescriptionDoctor: presc.medecin,
            existingPrescriptionDate: presc.date_emission,
            existingMedication: existing,
          };
          break;
        }
      }
      if (matched) break;
    }

    if (matched) conflicts.push(matched);
    else brandNew.push(incoming);
  }

  return { conflicts, brandNew };
}

/**
 * Détermine si une ordonnance « 1 traitement » est terminée et doit passer automatiquement en Archive.
 */
export function shouldArchivePrescription(
  prescription: Prescription,
  intakeLogs: MedicationIntakeLog[],
  todayStr: string = format(new Date(), 'yyyy-MM-dd')
): boolean {
  if (prescription.status !== 'active') return false;

  const normPortee = prescription.portee.toLowerCase();
  const isRenewable =
    normPortee.includes('renouvel') ||
    normPortee.includes('mois') ||
    normPortee.includes('an') ||
    normPortee.includes('chronique');

  if (isRenewable) return false;

  const activeMeds = prescription.medicaments.filter((m) => m.active);
  if (activeMeds.length === 0) return true;

  const hasAnyIntake = intakeLogs.some((l) => l.prescriptionId === prescription.id);
  const regularMeds = activeMeds.filter((m) => !m.en_reserve);

  if (regularMeds.length === 0) {
    return hasAnyIntake && activeMeds.every((m) => m.stock_actuel <= 0);
  }

  return regularMeds.every((m) => {
    if (hasAnyIntake && m.stock_actuel <= 0) return true;
    if (m.duree_jours && m.duree_jours > 0 && prescription.date_emission) {
      const endDate = addDays(parseISO(prescription.date_emission), m.duree_jours);
      return isValid(endDate) && parseISO(todayStr) >= startOfDay(endDate);
    }
    return false;
  });
}

/**
 * Calcule l'écart d'horaire lisible par rapport à la plage théorique (si > 90 min).
 */
function formatTimeDeviation(moment: IntakeMoment, takenAtIso: string): string | undefined {
  const takenDate = parseISO(takenAtIso);
  if (!isValid(takenDate)) return undefined;
  const takenMinutes = takenDate.getHours() * 60 + takenDate.getMinutes();
  const diffMinutes = takenMinutes - MOMENT_REF_MINUTES[moment];
  if (Math.abs(diffMinutes) < 90) return undefined;

  const sign = diffMinutes > 0 ? '+' : '-';
  const absMin = Math.abs(diffMinutes);
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  return `${sign}${h}h${String(m).padStart(2, '0')}`;
}

/**
 * Construit la vue détaillée brute destinée au personnel médical, organisée par jour
 * et triée par plage `Matin`, `Midi`, `Soir`, `Coucher`.
 */
export function buildDetailedObservanceRows(
  prescriptions: Prescription[],
  intakeLogs: MedicationIntakeLog[],
  startDateStr: string,
  endDateStr: string
): DetailedObservanceRow[] {
  const start = startOfDay(parseISO(startDateStr));
  const end = startOfDay(parseISO(endDateStr));
  if (!isValid(start) || !isValid(end) || start > end) return [];

  const rows: DetailedObservanceRow[] = [];
  const totalDays = Math.min(180, differenceInCalendarDays(end, start));

  const logIndex = new Map<string, MedicationIntakeLog>();
  for (const log of intakeLogs) {
    logIndex.set(`${log.date}_${log.medicationId}_${log.moment}`, log);
  }

  for (let offset = 0; offset <= totalDays; offset++) {
    const dayDate = addDays(start, offset);
    const dayStr = format(dayDate, 'yyyy-MM-dd');

    for (const moment of INTAKE_MOMENTS) {
      for (const presc of prescriptions) {
        for (const med of presc.medicaments) {
          if (!med.active) continue;

          if (med.en_reserve) {
            const reserveLog = logIndex.get(`${dayStr}_${med.id}_${moment}`);
            if (reserveLog) {
              rows.push({
                id: reserveLog.id,
                date: dayStr,
                moment,
                medicationName: med.nom,
                dosage: med.dosage,
                quantite: reserveLog.quantite,
                status: 'En réserve',
                takenAt: reserveLog.takenAt,
                instructions: med.instructions_prise,
              });
            }
            continue;
          }

          if (!isMedicationScheduledOnDate(med, dayStr, presc.date_emission)) continue;
          const slot = med.prises_par_jour.find((s) => s.moment === moment);
          if (!slot || slot.quantite <= 0) continue;

          const log = logIndex.get(`${dayStr}_${med.id}_${moment}`);
          rows.push({
            id: log ? log.id : `expected_${dayStr}_${med.id}_${moment}`,
            date: dayStr,
            moment,
            medicationName: med.nom,
            dosage: med.dosage,
            quantite: slot.quantite,
            status: log ? 'Pris' : 'Non pris',
            takenAt: log?.takenAt,
            deviationLabel: log ? formatTimeDeviation(moment, log.takenAt) : undefined,
            instructions: med.instructions_prise,
          });
        }
      }
    }
  }

  return rows;
}

/**
 * Qualifie l'observance globale de façon déterministe (et sert de base + repli pour l'agent IA).
 */
export function computeDeterministicObservanceReport(
  prescriptions: Prescription[],
  intakeLogs: MedicationIntakeLog[],
  startDateStr: string,
  endDateStr: string
): ObservanceSyntheticReport {
  const rows = buildDetailedObservanceRows(prescriptions, intakeLogs, startDateStr, endDateStr);
  const scheduledRows = rows.filter((r) => r.status !== 'En réserve');
  const reserveRows = rows.filter((r) => r.status === 'En réserve');

  const totalExpected = scheduledRows.length;
  const totalTaken = scheduledRows.filter((r) => r.status === 'Pris').length;
  const adherenceRatePercent =
    totalExpected > 0 ? Math.round((totalTaken / totalExpected) * 100) : 100;

  let level: ObservanceLevel;
  if (adherenceRatePercent >= 90) {
    level = 'Traitement bien pris';
  } else if (adherenceRatePercent >= 75) {
    level = 'Pris avec quelques écarts';
  } else if (adherenceRatePercent >= 50) {
    level = 'Pris avec beaucoup d’écarts';
  } else {
    level = 'Mal pris ou pas pris du tout';
  }

  const missedByMoment: Record<IntakeMoment, number> = {
    matin: 0,
    midi: 0,
    soir: 0,
    coucher: 0,
  };
  let lateCount = 0;

  for (const r of scheduledRows) {
    if (r.status === 'Non pris') missedByMoment[r.moment]++;
    if (r.deviationLabel) lateCount++;
  }

  const attentionPoints: string[] = [];
  const topMissedMoment = (Object.keys(missedByMoment) as IntakeMoment[])
    .filter((m) => missedByMoment[m] > 0)
    .sort((a, b) => missedByMoment[b] - missedByMoment[a]);

  if (topMissedMoment.length > 0) {
    const worst = topMissedMoment[0];
    attentionPoints.push(
      `Oublis les plus fréquents sur la plage « ${MOMENT_LABELS[worst]} » (${missedByMoment[worst]} prise(s) non cochée(s)).`
    );
  }
  if (lateCount > 0) {
    attentionPoints.push(
      `${lateCount} prise(s) enregistrée(s) avec un décalage horaire notable (> 1h30 par rapport à la plage prévue).`
    );
  }
  if (reserveRows.length > 0) {
    attentionPoints.push(
      `${reserveRows.length} prise(s) « en réserve / si besoin » enregistrée(s) sur la période.`
    );
  }
  if (attentionPoints.length === 0 && totalExpected > 0) {
    attentionPoints.push('Régularité très satisfaisante sur l’ensemble des plages horaires.');
  }

  const summary =
    totalExpected === 0
      ? 'Aucune prise planifiée sur cette période.'
      : `Sur ${totalExpected} prise(s) prévue(s), ${totalTaken} ont été validées (${adherenceRatePercent} % d’observance). Le suivi global est qualifié : ${level.toLowerCase()}.`;

  return {
    level,
    adherenceRatePercent,
    totalExpected,
    totalTaken,
    summary,
    attentionPoints,
    generatedAt: new Date().toISOString(),
    periodStart: startDateStr,
    periodEnd: endDateStr,
    usedAi: false,
  };
}
