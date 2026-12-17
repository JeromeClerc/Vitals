import { differenceInCalendarDays, isValid, parseISO, startOfDay } from 'date-fns';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type {
  BloodPressureEntry,
  PatientProfile,
  PeriodFilter,
  StatusLevel,
  VitalEntry,
} from '../types';
import {
  BP_CONTEXT_LABELS,
  calculateAge,
  formatShortDayMonth,
  formatSymptomsList,
  formatSwissDate,
  formatSwissDateTime,
  formatSwissTime,
  GLUCOSE_CONTEXT_LABELS,
  STATUS_LABELS,
  VITAL_TYPE_LABELS,
} from '../utils/formatters';
import {
  detectRapidWeightGain,
  filterByPeriod,
  resolvePeriodBounds,
} from './evaluationEngine';

export interface NotableEpisode {
  id: string;
  measuredAt: string;
  constantSummary: string;
  status: StatusLevel;
  symptomsAndNote: string;
  shortContext: string;
  severityWeight: number;
}

export interface MedicalReportSummary {
  periodStartLabel: string;
  periodEndLabel: string;
  generatedAtLabel: string;
  bpFiltered: BloodPressureEntry[];
  vitalsFiltered: VitalEntry[];
  weightFiltered: VitalEntry[];
  glucoseFiltered: VitalEntry[];
  spo2Filtered: VitalEntry[];
  tempFiltered: VitalEntry[];
  bpStats: {
    count: number;
    avgSys: number | null;
    avgDia: number | null;
    minSys: number | null;
    maxSys: number | null;
    minDia: number | null;
    maxDia: number | null;
    alerts: number;
  };
  hrStats: {
    count: number;
    avg: number | null;
    min: number | null;
    max: number | null;
    alerts: number;
  };
  weightStats: {
    count: number;
    latest: number | null;
    avg: number | null;
    min: number | null;
    max: number | null;
    deltaRef: number | null;
    refDateLabel: string | null;
    daysSinceRef: number | null;
    hasRapidGain: boolean;
    alerts: number;
  };
  glucoseStats: {
    count: number;
    avg: number | null;
    min: number | null;
    max: number | null;
    lowEpisodes: number;
    alerts: number;
  };
  spo2TempStats: {
    spo2Avg: number | null;
    spo2Min: number | null;
    tempAvg: number | null;
    tempMax: number | null;
    alerts: number;
  };
  notableEpisodes: NotableEpisode[];
  extraEpisodesCount: number;
}

/**
 * Prépare toutes les métriques agrégées et les épisodes notables pour la fiche A4 (aperçu & jsPDF).
 */
export function computeMedicalReportSummary(
  profile: PatientProfile,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  filter: PeriodFilter
): MedicalReportSummary {
  const bpFiltered = filterByPeriod(bpEntries, filter).sort(
    (a, b) => parseISO(a.measuredAt).getTime() - parseISO(b.measuredAt).getTime()
  );
  const vitalsFiltered = filterByPeriod(vitalEntries, filter).sort(
    (a, b) => parseISO(a.measuredAt).getTime() - parseISO(b.measuredAt).getTime()
  );

  const allDates = [
    ...bpEntries.map((b) => b.measuredAt),
    ...vitalEntries.map((v) => v.measuredAt),
  ];
  const bounds = resolvePeriodBounds(filter, allDates);

  const weightFiltered = vitalsFiltered.filter((v) => v.type === 'weight');
  const glucoseFiltered = vitalsFiltered.filter((v) => v.type === 'glucose');
  const spo2Filtered = vitalsFiltered.filter((v) => v.type === 'spo2');
  const tempFiltered = vitalsFiltered.filter((v) => v.type === 'temperature');

  const avg = (nums: number[], decimals = 0): number | null =>
    nums.length > 0
      ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(decimals))
      : null;

  const sysValues = bpFiltered.map((b) => b.systolic);
  const diaValues = bpFiltered.map((b) => b.diastolic);
  const hrValues = bpFiltered
    .map((b) => b.heartRate)
    .filter((v): v is number => typeof v === 'number');

  const bpAlerts = bpFiltered.filter(
    (b) => b.fieldStatuses.systolic !== 'green' || b.fieldStatuses.diastolic !== 'green'
  ).length;
  const hrAlerts = bpFiltered.filter(
    (b) => b.fieldStatuses.heartRate && b.fieldStatuses.heartRate !== 'green'
  ).length;

  const weightVals = weightFiltered.map((w) => w.value);
  const latestWeightEntry =
    weightFiltered.length > 0 ? weightFiltered[weightFiltered.length - 1] : null;
  const latestWeight = latestWeightEntry ? latestWeightEntry.value : null;
  const parsedRefWeightDate = profile.referenceWeightDate
    ? parseISO(profile.referenceWeightDate)
    : null;
  const refDateLabel =
    parsedRefWeightDate && isValid(parsedRefWeightDate)
      ? formatSwissDate(parsedRefWeightDate)
      : null;
  const daysSinceRef =
    latestWeightEntry && parsedRefWeightDate && isValid(parsedRefWeightDate)
      ? differenceInCalendarDays(
          startOfDay(parseISO(latestWeightEntry.measuredAt)),
          startOfDay(parsedRefWeightDate)
        )
      : null;
  const rapidGainDetected = weightFiltered.some(
    (w) => detectRapidWeightGain(w.value, w.measuredAt, weightFiltered, profile, w.id).hasRapidGain
  );

  const glucoseVals = glucoseFiltered.map((g) => g.value);
  const lowGlucoseEpisodes = glucoseFiltered.filter(
    (g) => g.value < profile.thresholds.glucose.greenMin
  ).length;

  const spo2Vals = spo2Filtered.map((s) => s.value);
  const tempVals = tempFiltered.map((t) => t.value);

  // Construction des épisodes notables (statut hors vert ou symptômes signalés)
  const candidates: NotableEpisode[] = [];

  for (const bp of bpFiltered) {
    const hasSymp =
      bp.symptoms.some((s) => s !== 'ras') || (bp.customSymptomIds?.length ?? 0) > 0;
    if (bp.globalStatus !== 'green' || hasSymp) {
      const sympLabel = formatSymptomsList(
        bp.symptoms,
        bp.customSymptomIds,
        profile.customSymptoms
      );
      const noteText = [sympLabel !== 'RAS' ? sympLabel : '', bp.note ?? '']
        .filter(Boolean)
        .join(' — ');

      candidates.push({
        id: bp.id,
        measuredAt: bp.measuredAt,
        constantSummary:
          typeof bp.heartRate === 'number'
            ? `TA ${bp.systolic}/${bp.diastolic} mmHg • ${bp.heartRate} bpm`
            : `TA ${bp.systolic}/${bp.diastolic} mmHg`,
        status: bp.globalStatus,
        symptomsAndNote: noteText || bp.aiAnalysis?.shortLabel || 'Écart de seuil',
        shortContext: bp.context ? BP_CONTEXT_LABELS[bp.context] : 'Suivi domicile',
        severityWeight: bp.globalStatus === 'red' ? 3 : bp.globalStatus === 'orange' ? 2 : 1,
      });
    }
  }

  for (const v of vitalsFiltered) {
    const hasSymp =
      v.symptoms.some((s) => s !== 'ras') || (v.customSymptomIds?.length ?? 0) > 0;
    if (v.status !== 'green' || hasSymp) {
      const sympLabel = formatSymptomsList(
        v.symptoms,
        v.customSymptomIds,
        profile.customSymptoms
      );
      const noteText = [sympLabel !== 'RAS' ? sympLabel : '', v.note ?? '']
        .filter(Boolean)
        .join(' — ');
      const ctx =
        v.type === 'glucose' && v.context
          ? GLUCOSE_CONTEXT_LABELS[v.context] ?? v.context
          : 'Suivi domicile';

      candidates.push({
        id: v.id,
        measuredAt: v.measuredAt,
        constantSummary: `${VITAL_TYPE_LABELS[v.type]} : ${v.value} ${v.unit}`,
        status: v.status,
        symptomsAndNote: noteText || 'Hors zone confort',
        shortContext: ctx,
        severityWeight: v.status === 'red' ? 3 : v.status === 'orange' ? 2 : 1,
      });
    }
  }

  // Sélectionner les 8 plus significatifs (priorité rouge > orange > récent), puis affichage chronologique inversé
  const prioritized = [...candidates]
    .sort((a, b) => {
      if (b.severityWeight !== a.severityWeight) return b.severityWeight - a.severityWeight;
      return parseISO(b.measuredAt).getTime() - parseISO(a.measuredAt).getTime();
    })
    .slice(0, 8)
    .sort((a, b) => parseISO(b.measuredAt).getTime() - parseISO(a.measuredAt).getTime());

  return {
    periodStartLabel: formatSwissDate(bounds.start),
    periodEndLabel: formatSwissDate(bounds.end),
    generatedAtLabel: formatSwissDateTime(new Date()),
    bpFiltered,
    vitalsFiltered,
    weightFiltered,
    glucoseFiltered,
    spo2Filtered,
    tempFiltered,
    bpStats: {
      count: bpFiltered.length,
      avgSys: avg(sysValues, 0),
      avgDia: avg(diaValues, 0),
      minSys: sysValues.length ? Math.min(...sysValues) : null,
      maxSys: sysValues.length ? Math.max(...sysValues) : null,
      minDia: diaValues.length ? Math.min(...diaValues) : null,
      maxDia: diaValues.length ? Math.max(...diaValues) : null,
      alerts: bpAlerts,
    },
    hrStats: {
      count: hrValues.length,
      avg: avg(hrValues, 0),
      min: hrValues.length ? Math.min(...hrValues) : null,
      max: hrValues.length ? Math.max(...hrValues) : null,
      alerts: hrAlerts,
    },
    weightStats: {
      count: weightVals.length,
      latest: latestWeight,
      avg: avg(weightVals, 1),
      min: weightVals.length ? Math.min(...weightVals) : null,
      max: weightVals.length ? Math.max(...weightVals) : null,
      deltaRef:
        latestWeight !== null
          ? Number((latestWeight - profile.referenceWeightKg).toFixed(1))
          : null,
      refDateLabel,
      daysSinceRef,
      hasRapidGain: rapidGainDetected,
      alerts: weightFiltered.filter((w) => w.status !== 'green').length,
    },
    glucoseStats: {
      count: glucoseVals.length,
      avg: avg(glucoseVals, profile.glucoseUnit === 'g/L' ? 2 : 1),
      min: glucoseVals.length ? Math.min(...glucoseVals) : null,
      max: glucoseVals.length ? Math.max(...glucoseVals) : null,
      lowEpisodes: lowGlucoseEpisodes,
      alerts: glucoseFiltered.filter((g) => g.status !== 'green').length,
    },
    spo2TempStats: {
      spo2Avg: avg(spo2Vals, 0),
      spo2Min: spo2Vals.length ? Math.min(...spo2Vals) : null,
      tempAvg: avg(tempVals, 1),
      tempMax: tempVals.length ? Math.max(...tempVals) : null,
      alerts:
        spo2Filtered.filter((s) => s.status !== 'green').length +
        tempFiltered.filter((t) => t.status !== 'green').length,
    },
    notableEpisodes: prioritized,
    extraEpisodesCount: Math.max(0, candidates.length - 8),
  };
}

/**
 * Génère et télécharge directement la fiche médicale A4 vectorielle stricte 1 page via jsPDF.
 */
export function downloadMedicalPdfA4(
  profile: PatientProfile,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  filter: PeriodFilter
): void {
  const report = computeMedicalReportSummary(profile, bpEntries, vitalEntries, filter);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const margin = 10;
  const pageWidth = 210;
  const contentWidth = pageWidth - margin * 2; // 190 mm

  // 1. EN-TÊTE COMPACT (10 -> 44 mm)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, 10, contentWidth, 34, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Synthèse de suivi à domicile — ${profile.firstName} ${profile.lastName}`,
    margin + 3,
    16
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Période : Du ${report.periodStartLabel} au ${report.periodEndLabel}   |   Généré le ${report.generatedAtLabel}`,
    margin + 3,
    20.8
  );

  doc.setDrawColor(226, 232, 240);
  doc.line(margin + 3, 22.6, margin + contentWidth - 3, 22.6);

  // Colonne gauche : Biométrie & Groupe sanguin
  const age = calculateAge(profile.birthDate);
  const birthFormatted = formatSwissDate(profile.birthDate);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Identité & Biométrie :', margin + 3, 27);

  doc.setFont('helvetica', 'normal');
  doc.text(
    `Née le ${birthFormatted}${age !== null ? ` (${age} ans)` : ''} • Taille : ${profile.heightCm} cm`,
    margin + 3,
    31.3
  );
  doc.text(
    `Poids réf. : ~${profile.referenceWeightKg} kg${
      report.weightStats.refDateLabel ? ` (${report.weightStats.refDateLabel})` : ''
    } • Gr. : ${profile.bloodType || 'Inconnu'}`,
    margin + 3,
    35.5
  );
  const allergyLine =
    profile.allergies.length > 0 ? `Allergies : ${profile.allergies.join(', ')}` : 'Allergies : —';
  doc.text(truncatePdfText(allergyLine, 54), margin + 3, 39.7);

  // Colonne droite : Antécédents & Vigilance clinique
  const rightColX = margin + 88;
  doc.setFont('helvetica', 'bold');
  doc.text('Antécédents & Vigilance clinique :', rightColX, 27);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  const condLine = (profile.conditions ?? []).join(' • ') || 'Suivi chronique à domicile';
  doc.text(truncatePdfText(condLine, 72), rightColX, 31.2);

  const vig1 =
    profile.clinicalNotes[0] ??
    'TA habituelle légèrement élevée — mauvaise tolérance aux baisses (sensation vaseuse).';
  const vig2 =
    profile.clinicalNotes[1] ?? "Mauvaise tolérance à l'hypoglycémie (protéger la zone basse).";
  doc.text(`• ${truncatePdfText(vig1, 70)}`, rightColX, 35.4);
  doc.text(`• ${truncatePdfText(vig2, 70)}`, rightColX, 39.6);

  // 2. 5 MINI-CARTES SUR UNE LIGNE (47 -> 71 mm)
  const cardY = 47;
  const cardH = 24;
  const gap = 2;
  const cardW = (contentWidth - gap * 4) / 5; // 36.4 mm

  const miniCards = [
    {
      title: 'Tension (mmHg)',
      main:
        report.bpStats.avgSys !== null
          ? `Moy. ${report.bpStats.avgSys}/${report.bpStats.avgDia}`
          : 'Aucune mesure',
      sub1:
        report.bpStats.minSys !== null
          ? `Min-Max: ${report.bpStats.minSys}-${report.bpStats.maxSys}/${report.bpStats.minDia}-${report.bpStats.maxDia}`
          : `Cible: ${profile.thresholds.systolic.greenMin}-${profile.thresholds.systolic.greenMax}`,
      sub2: `Cible: ${profile.thresholds.systolic.greenMin}-${profile.thresholds.systolic.greenMax}/${profile.thresholds.diastolic.greenMin}-${profile.thresholds.diastolic.greenMax}`,
      alerts: report.bpStats.alerts,
    },
    {
      title: 'Pouls (BPM)',
      main: report.hrStats.avg !== null ? `Moy. ${report.hrStats.avg} bpm` : 'Aucune mesure',
      sub1:
        report.hrStats.min !== null
          ? `Min-Max: ${report.hrStats.min} – ${report.hrStats.max} bpm`
          : '—',
      sub2: `Cible: ${profile.thresholds.heartRate.greenMin}–${profile.thresholds.heartRate.greenMax} bpm`,
      alerts: report.hrStats.alerts,
    },
    {
      title: 'Poids (kg)',
      main:
        report.weightStats.latest !== null
          ? `${report.weightStats.latest} kg (${report.weightStats.deltaRef! >= 0 ? '+' : ''}${
              report.weightStats.deltaRef
            }${
              report.weightStats.daysSinceRef !== null && report.weightStats.daysSinceRef >= 0
                ? ` / ${report.weightStats.daysSinceRef}j`
                : ' kg'
            })`
          : 'Aucune pesée',
      sub1:
        report.weightStats.min !== null
          ? `Min-Max: ${report.weightStats.min} – ${report.weightStats.max} kg`
          : `Réf: ${profile.referenceWeightKg} kg`,
      sub2: report.weightStats.hasRapidGain
        ? '! Hausse rapide détectée'
        : `Réf: ~${profile.referenceWeightKg} kg${
            report.weightStats.refDateLabel ? ` (${report.weightStats.refDateLabel})` : ''
          }`,
      alerts: report.weightStats.alerts,
    },
    {
      title: `Glycémie (${profile.glucoseUnit})`,
      main:
        report.glucoseStats.avg !== null
          ? `Moy. ${report.glucoseStats.avg} ${profile.glucoseUnit}`
          : 'Aucune mesure',
      sub1:
        report.glucoseStats.min !== null
          ? `Min-Max: ${report.glucoseStats.min} – ${report.glucoseStats.max}`
          : '—',
      sub2: `Épisodes bas: ${report.glucoseStats.lowEpisodes}`,
      alerts: report.glucoseStats.alerts,
    },
    {
      title: 'SpO2 & Temp.',
      main:
        report.spo2TempStats.spo2Avg !== null
          ? `SpO2 moy. ${report.spo2TempStats.spo2Avg}%`
          : 'SpO2 : —',
      sub1:
        report.spo2TempStats.spo2Min !== null
          ? `SpO2 min: ${report.spo2TempStats.spo2Min}% (cible ≥${profile.thresholds.spo2.greenMin}%)`
          : `Cible SpO2 ≥${profile.thresholds.spo2.greenMin}%`,
      sub2:
        report.spo2TempStats.tempAvg !== null
          ? `Temp. moy: ${report.spo2TempStats.tempAvg}°C (max ${report.spo2TempStats.tempMax}°C)`
          : 'Température : —',
      alerts: report.spo2TempStats.alerts,
    },
  ];

  miniCards.forEach((c, idx) => {
    const x = margin + idx * (cardW + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(c.alerts > 0 ? 217 : 203, c.alerts > 0 ? 119 : 213, c.alerts > 0 ? 6 : 225);
    doc.setLineWidth(c.alerts > 0 ? 0.45 : 0.25);
    doc.roundedRect(x, cardY, cardW, cardH, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(c.title, x + 2, cardY + 4.5);

    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(truncatePdfText(c.main, 23), x + 2, cardY + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(71, 85, 105);
    doc.text(truncatePdfText(c.sub1, 27), x + 2, cardY + 14);
    doc.text(truncatePdfText(c.sub2, 27), x + 2, cardY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    if (c.alerts > 0) {
      doc.setTextColor(180, 83, 9);
      doc.text(`Alertes (O/R) : ${c.alerts}`, x + 2, cardY + 22);
    } else {
      doc.setTextColor(21, 128, 61);
      doc.text('Alertes : 0', x + 2, cardY + 22);
    }
  });

  // 3. GRAPHIQUES VECTORIELS NETS (74 -> 166 mm)
  // Graphique 1 : Tension + Pouls (100% x 46 mm)
  drawVectorBpChart(doc, margin, 74, contentWidth, 46, report.bpFiltered, profile);

  // Graphique 2 : Poids (50% x 38 mm)
  const halfW = (contentWidth - 4) / 2; // 93 mm
  drawVectorWeightChart(doc, margin, 124, halfW, 38, report.weightFiltered, profile);

  // Graphique 3 : Glycémie (50% x 38 mm)
  drawVectorGlucoseChart(doc, margin + halfW + 4, 124, halfW, 38, report.glucoseFiltered, profile);

  // 4. TABLEAU DES ÉPISODES NOTABLES & SYMPTÔMES (166 -> 274 mm)
  const tableTop = 167;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Épisodes notables & symptômes sur la période', margin, tableTop);

  const headY = tableTop + 2.5;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(margin, headY, contentWidth, 6.5, 'FD');

  const colX = {
    date: margin + 2,
    const: margin + 33,
    status: margin + 84,
    note: margin + 104,
    ctx: margin + 163,
  };

  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text('Date / Heure', colX.date, headY + 4.4);
  doc.text('Constante(s)', colX.const, headY + 4.4);
  doc.text('Statut', colX.status, headY + 4.4);
  doc.text('Symptômes / Note', colX.note, headY + 4.4);
  doc.text('Contexte', colX.ctx, headY + 4.4);

  let rowY = headY + 6.5;
  const rowH = 10.2;

  if (report.notableEpisodes.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.rect(margin, rowY, contentWidth, 14, 'S');
    doc.text(
      'Aucun écart de seuil ni symptôme notable enregistré sur cette période.',
      margin + 4,
      rowY + 8.5
    );
    rowY += 14;
  } else {
    report.notableEpisodes.forEach((ep, i) => {
      if (i % 2 === 1) {
        doc.setFillColor(250, 251, 252);
        doc.rect(margin, rowY, contentWidth, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, rowY, contentWidth, rowH, 'S');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${formatSwissDate(ep.measuredAt)} ${formatSwissTime(ep.measuredAt)}`,
        colX.date,
        rowY + 6.2
      );

      doc.setFont('helvetica', 'bold');
      doc.text(truncatePdfText(ep.constantSummary, 30), colX.const, rowY + 6.2);

      // Badge statut compatible N&B (texte explicite + bordure)
      const statusTxt =
        ep.status === 'red' ? 'ALERTE' : ep.status === 'orange' ? 'Vigilance' : STATUS_LABELS[ep.status];
      if (ep.status === 'red') {
        doc.setTextColor(185, 28, 28);
      } else if (ep.status === 'orange') {
        doc.setTextColor(180, 83, 9);
      } else {
        doc.setTextColor(21, 128, 61);
      }
      doc.text(statusTxt, colX.status, rowY + 6.2);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(truncatePdfText(ep.symptomsAndNote, 36), colX.note, rowY + 6.2);

      doc.setTextColor(71, 85, 105);
      doc.text(truncatePdfText(ep.shortContext, 17), colX.ctx, rowY + 6.2);

      rowY += rowH;
    });

    if (report.extraEpisodesCount > 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `+ ${report.extraEpisodesCount} autre(s) événement(s) enregistré(s) sur la période (voir export complet Excel / CSV).`,
        margin + 2,
        rowY + 4.5
      );
    }
  }

  // 5. PIED DE PAGE STRICT 1 LIGNE (283 -> 288 mm)
  const primaryContact =
    profile.emergencyContacts.find((c) => c.isPrimary) ?? profile.emergencyContacts[0];
  const contactStr = primaryContact
    ? `Contact proche : ${primaryContact.name} (${primaryContact.phone})`
    : 'Contact proche : non renseigné';

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(margin, 281.5, margin + contentWidth, 281.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Suivi familial Vitals — Surveillance uniquement (aucun diagnostic ni modification de traitement).',
    margin,
    285.8
  );
  doc.setFont('helvetica', 'bold');
  doc.text(contactStr, margin + contentWidth, 285.8, { align: 'right' });

  const cleanLastName = profile.lastName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const todayStr = formatSwissDate(new Date()).replace(/\./g, '-');
  doc.save(`Vitals_Synthese_${cleanLastName}_${todayStr}.pdf`);
}

function truncatePdfText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

function drawVectorBpChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  entries: BloodPressureEntry[],
  profile: PatientProfile
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Pression artérielle (SYS/DIA) & Pouls — Bande verte : cible SYS ${profile.thresholds.systolic.greenMin}–${profile.thresholds.systolic.greenMax} mmHg`,
    x + 3,
    y + 4.8
  );

  const plotX = x + 10;
  const plotY = y + 7.5;
  const plotW = w - 14;
  const plotH = h - 13;

  if (entries.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Aucune donnée de tension sur la période.', plotX + 4, plotY + plotH / 2);
    return;
  }

  const allVals = entries.flatMap((e) =>
    typeof e.heartRate === 'number'
      ? [e.systolic, e.diastolic, e.heartRate]
      : [e.systolic, e.diastolic]
  );
  const minY = Math.min(50, ...allVals, profile.thresholds.diastolic.orangeLowMin) - 5;
  const maxY = Math.max(170, ...allVals, profile.thresholds.systolic.orangeHighMax) + 5;

  const mapY = (val: number) =>
    plotY + plotH - ((val - minY) / Math.max(1, maxY - minY)) * plotH;
  const mapX = (idx: number) =>
    entries.length === 1 ? plotX + plotW / 2 : plotX + (idx / (entries.length - 1)) * plotW;

  // Bande verte confort systolique
  const sysTop = mapY(profile.thresholds.systolic.greenMax);
  const sysBot = mapY(profile.thresholds.systolic.greenMin);
  doc.setFillColor(220, 252, 231);
  doc.rect(plotX, sysTop, plotW, Math.max(1, sysBot - sysTop), 'F');

  // Cadre & repères Y
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  [80, 120, 150].forEach((tick) => {
    if (tick >= minY && tick <= maxY) {
      const ty = mapY(tick);
      doc.line(plotX, ty, plotX + plotW, ty);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(String(tick), x + 2.2, ty + 1);
    }
  });

  // Barres verticales SYS-DIA + courbes
  entries.forEach((e, idx) => {
    const px = mapX(idx);
    const pySys = mapY(e.systolic);
    const pyDia = mapY(e.diastolic);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.35);
    doc.line(px, pySys, px, pyDia);
  });

  // Ligne Systolique
  doc.setDrawColor(3, 105, 161);
  doc.setLineWidth(0.55);
  for (let i = 1; i < entries.length; i++) {
    doc.line(
      mapX(i - 1),
      mapY(entries[i - 1].systolic),
      mapX(i),
      mapY(entries[i].systolic)
    );
  }

  // Ligne Diastolique
  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.45);
  for (let i = 1; i < entries.length; i++) {
    doc.line(
      mapX(i - 1),
      mapY(entries[i - 1].diastolic),
      mapX(i),
      mapY(entries[i].diastolic)
    );
  }

  // Ligne Pouls (uniquement entre les points disposant d'un BPM renseigné)
  const hrPts = entries
    .map((e, idx) =>
      typeof e.heartRate === 'number' ? { x: mapX(idx), y: mapY(e.heartRate) } : null
    )
    .filter((pt): pt is { x: number; y: number } => pt !== null);

  doc.setDrawColor(124, 58, 237);
  doc.setLineWidth(0.35);
  for (let i = 1; i < hrPts.length; i++) {
    doc.line(hrPts[i - 1].x, hrPts[i - 1].y, hrPts[i].x, hrPts[i].y);
  }
  if (hrPts.length === 1) {
    doc.setFillColor(124, 58, 237);
    doc.circle(hrPts[0].x, hrPts[0].y, 0.8, 'F');
  }

  entries.forEach((e, idx) => {
    const px = mapX(idx);
    doc.setFillColor(
      e.fieldStatuses.systolic === 'red'
        ? 220
        : e.fieldStatuses.systolic === 'orange'
          ? 217
          : 3,
      e.fieldStatuses.systolic === 'red'
        ? 38
        : e.fieldStatuses.systolic === 'orange'
          ? 119
          : 105,
      e.fieldStatuses.systolic === 'red'
        ? 38
        : e.fieldStatuses.systolic === 'orange'
          ? 6
          : 161
    );
    doc.circle(px, mapY(e.systolic), 0.9, 'F');

    // Étiquettes dates début / milieu / fin
    if (
      idx === 0 ||
      idx === entries.length - 1 ||
      (entries.length > 4 && idx === Math.floor(entries.length / 2))
    ) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(formatShortDayMonth(e.measuredAt), px - 3, y + h - 1.8);
    }
  });
}

function drawVectorWeightChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  entries: VitalEntry[],
  profile: PatientProfile
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Poids (kg) — Réf. ~${profile.referenceWeightKg} kg${
      profile.referenceWeightDate ? ` (${formatSwissDate(profile.referenceWeightDate)})` : ''
    }`,
    x + 2.5,
    y + 4.8
  );

  const plotX = x + 9;
  const plotY = y + 7.5;
  const plotW = w - 12;
  const plotH = h - 12.5;

  if (entries.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text('Aucune pesée sur la période.', plotX + 2, plotY + plotH / 2);
    return;
  }

  const vals = entries.map((e) => e.value);
  const minY = Math.min(profile.referenceWeightKg - 2, ...vals) - 0.5;
  const maxY = Math.max(profile.referenceWeightKg + 2, ...vals) + 0.5;
  const mapY = (val: number) =>
    plotY + plotH - ((val - minY) / Math.max(0.5, maxY - minY)) * plotH;
  const mapX = (idx: number) =>
    entries.length === 1 ? plotX + plotW / 2 : plotX + (idx / (entries.length - 1)) * plotW;

  // Ligne de référence poids
  const refY = mapY(profile.referenceWeightKg);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.25);
  doc.line(plotX, refY, plotX + plotW, refY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`${profile.referenceWeightKg}`, x + 1.5, refY + 1);

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  for (let i = 1; i < entries.length; i++) {
    doc.line(mapX(i - 1), mapY(entries[i - 1].value), mapX(i), mapY(entries[i].value));
  }

  entries.forEach((e, idx) => {
    const px = mapX(idx);
    const py = mapY(e.value);
    const rapid = detectRapidWeightGain(e.value, e.measuredAt, entries, profile, e.id);
    if (rapid.hasRapidGain) {
      doc.setFillColor(220, 38, 38);
      doc.circle(px, py, 1.3, 'F');
    } else {
      doc.setFillColor(3, 105, 161);
      doc.circle(px, py, 0.85, 'F');
    }
    if (idx === 0 || idx === entries.length - 1) {
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(formatShortDayMonth(e.measuredAt), px - 2.5, y + h - 1.5);
    }
  });
}

function drawVectorGlucoseChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  entries: VitalEntry[],
  profile: PatientProfile
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Glycémie (${profile.glucoseUnit}) — ● À jeun / □ Après repas`,
    x + 2.5,
    y + 4.8
  );

  const plotX = x + 9;
  const plotY = y + 7.5;
  const plotW = w - 12;
  const plotH = h - 12.5;

  if (entries.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text('Aucune glycémie sur la période.', plotX + 2, plotY + plotH / 2);
    return;
  }

  const vals = entries.map((e) => e.value);
  const lowBound = profile.thresholds.glucose.greenMin;
  const minY = Math.max(0, Math.min(lowBound * 0.7, ...vals) - 0.3);
  const maxY = Math.max(profile.thresholds.glucose.greenMax * 1.1, ...vals) + 0.4;

  const mapY = (val: number) =>
    plotY + plotH - ((val - minY) / Math.max(0.5, maxY - minY)) * plotH;
  const mapX = (idx: number) =>
    entries.length === 1 ? plotX + plotW / 2 : plotX + (idx / (entries.length - 1)) * plotW;

  // Zone basse mise en évidence (protection hypoglycémie)
  const lowY = mapY(lowBound);
  doc.setFillColor(254, 242, 242);
  doc.rect(plotX, lowY, plotW, Math.max(1, plotY + plotH - lowY), 'F');
  doc.setDrawColor(239, 68, 68);
  doc.setLineWidth(0.25);
  doc.line(plotX, lowY, plotX + plotW, lowY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(185, 28, 28);
  doc.text(`<${lowBound}`, x + 1.2, lowY + 1);

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.35);
  for (let i = 1; i < entries.length; i++) {
    doc.line(mapX(i - 1), mapY(entries[i - 1].value), mapX(i), mapY(entries[i].value));
  }

  entries.forEach((e, idx) => {
    const px = mapX(idx);
    const py = mapY(e.value);
    const isLow = e.value < lowBound;
    if (e.context === 'post_prandial') {
      doc.setDrawColor(isLow ? 220 : 14, isLow ? 38 : 116, isLow ? 38 : 144);
      doc.setFillColor(255, 255, 255);
      doc.setLineWidth(0.45);
      doc.rect(px - 1, py - 1, 2, 2, 'FD');
    } else {
      doc.setFillColor(isLow ? 220 : 3, isLow ? 38 : 105, isLow ? 38 : 161);
      doc.circle(px, py, 1, 'F');
    }

    if (idx === 0 || idx === entries.length - 1) {
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(formatShortDayMonth(e.measuredAt), px - 2.5, y + h - 1.5);
    }
  });
}

export interface FlatExportRow {
  Horodatage_ISO: string;
  Date: string;
  Heure: string;
  Constante: string;
  Valeur_Affichée: string;
  Systolique_mmHg: number | '';
  Diastolique_mmHg: number | '';
  Pouls_BPM: number | '';
  Valeur_Unique: number | '';
  Unité: string;
  Statut: string;
  Contexte: string;
  Symptômes: string;
  Note: string;
}

function buildFlatRowsForExport(
  profile: PatientProfile,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  filter: PeriodFilter
): FlatExportRow[] {
  const bpFiltered = filterByPeriod(bpEntries, filter);
  const vitalsFiltered = filterByPeriod(vitalEntries, filter);

  const rows: Array<{ ts: number; row: FlatExportRow }> = [];

  for (const b of bpFiltered) {
    const hasHr = typeof b.heartRate === 'number';
    rows.push({
      ts: parseISO(b.measuredAt).getTime(),
      row: {
        Horodatage_ISO: b.measuredAt,
        Date: formatSwissDate(b.measuredAt),
        Heure: formatSwissTime(b.measuredAt),
        Constante: 'Pression artérielle & Pouls',
        Valeur_Affichée: hasHr
          ? `${b.systolic}/${b.diastolic} mmHg • ${b.heartRate} BPM`
          : `${b.systolic}/${b.diastolic} mmHg`,
        Systolique_mmHg: b.systolic,
        Diastolique_mmHg: b.diastolic,
        Pouls_BPM: hasHr ? b.heartRate! : '',
        Valeur_Unique: '',
        Unité: hasHr ? 'mmHg / BPM' : 'mmHg',
        Statut: STATUS_LABELS[b.globalStatus],
        Contexte: b.context ? BP_CONTEXT_LABELS[b.context] : '',
        Symptômes: formatSymptomsList(b.symptoms, b.customSymptomIds, profile.customSymptoms),
        Note: b.note ?? '',
      },
    });
  }

  for (const v of vitalsFiltered) {
    const ctx =
      v.type === 'glucose' && v.context
        ? GLUCOSE_CONTEXT_LABELS[v.context] ?? v.context
        : v.context ?? '';
    rows.push({
      ts: parseISO(v.measuredAt).getTime(),
      row: {
        Horodatage_ISO: v.measuredAt,
        Date: formatSwissDate(v.measuredAt),
        Heure: formatSwissTime(v.measuredAt),
        Constante: VITAL_TYPE_LABELS[v.type],
        Valeur_Affichée: `${v.value} ${v.unit}`,
        Systolique_mmHg: '',
        Diastolique_mmHg: '',
        Pouls_BPM: '',
        Valeur_Unique: v.value,
        Unité: v.unit,
        Statut: STATUS_LABELS[v.status],
        Contexte: ctx,
        Symptômes: formatSymptomsList(v.symptoms, v.customSymptomIds, profile.customSymptoms),
        Note: v.note ?? '',
      },
    });
  }

  return rows.sort((a, b) => b.ts - a.ts).map((item) => item.row);
}

/**
 * Exporte les données brutes horodatées au format Excel (.xlsx) sur la période filtrée.
 */
export function exportVitalsToExcel(
  profile: PatientProfile,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  filter: PeriodFilter
): void {
  const flatRows = buildFlatRowsForExport(profile, bpEntries, vitalEntries, filter);
  const workbook = XLSX.utils.book_new();

  const mainSheet = XLSX.utils.json_to_sheet(
    flatRows.length > 0
      ? flatRows
      : [
          {
            Information: 'Aucune mesure enregistrée sur la période sélectionnée.',
          },
        ]
  );
  XLSX.utils.book_append_sheet(workbook, mainSheet, 'Constantes_Vitales');

  const profileSheet = XLSX.utils.json_to_sheet([
    {
      Patiente: `${profile.firstName} ${profile.lastName}`,
      Date_Naissance: formatSwissDate(profile.birthDate),
      Taille_cm: profile.heightCm,
      Poids_Reference_kg: profile.referenceWeightKg,
      Date_Poids_Reference: profile.referenceWeightDate
        ? formatSwissDate(profile.referenceWeightDate)
        : 'Non renseignée',
      Groupe_Sanguin: profile.bloodType ?? 'Inconnu',
      Cible_Systolique: `${profile.thresholds.systolic.greenMin}-${profile.thresholds.systolic.greenMax} mmHg`,
      Cible_Diastolique: `${profile.thresholds.diastolic.greenMin}-${profile.thresholds.diastolic.greenMax} mmHg`,
      Cible_Pouls: `${profile.thresholds.heartRate.greenMin}-${profile.thresholds.heartRate.greenMax} BPM`,
      Cible_Glycemie: `${profile.thresholds.glucose.greenMin}-${profile.thresholds.glucose.greenMax} ${profile.glucoseUnit}`,
      Cible_SpO2: `${profile.thresholds.spo2.greenMin}-${profile.thresholds.spo2.greenMax} %`,
      Export_Genere_Le: formatSwissDateTime(new Date()),
    },
  ]);
  XLSX.utils.book_append_sheet(workbook, profileSheet, 'Profil_Patiente');

  const cleanLastName = profile.lastName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const todayStr = formatSwissDate(new Date()).replace(/\./g, '-');
  XLSX.writeFile(workbook, `Vitals_Export_${cleanLastName}_${todayStr}.xlsx`);
}

/**
 * Exporte les données brutes horodatées au format CSV UTF-8 (avec BOM pour compatibilité Excel Suisse/FR).
 */
export function exportVitalsToCsv(
  profile: PatientProfile,
  bpEntries: BloodPressureEntry[],
  vitalEntries: VitalEntry[],
  filter: PeriodFilter
): void {
  const flatRows = buildFlatRowsForExport(profile, bpEntries, vitalEntries, filter);
  const worksheet = XLSX.utils.json_to_sheet(flatRows);
  const csvContent = XLSX.utils.sheet_to_csv(worksheet, { FS: ';' });
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const cleanLastName = profile.lastName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const todayStr = formatSwissDate(new Date()).replace(/\./g, '-');

  const link = document.createElement('a');
  link.href = url;
  link.download = `Vitals_Export_${cleanLastName}_${todayStr}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
