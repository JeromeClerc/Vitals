import { describe, expect, it } from 'vitest';
import { createDefaultPatientProfile } from '../config/defaultPatient';
import type { BloodPressureEntry, HeartRateEntry, VitalEntry } from '../types';
import {
  buildCorrelatedVitalsPayload,
  buildDailyHealthOverviews,
  buildUnifiedHeartRateSeries,
  detectRapidWeightGain,
  detectSystolicRapidDrop,
  evaluateBloodPressureEntry,
  evaluateHeartRate,
  evaluateThreshold,
  evaluateVitalEntry,
  recalculateAllEntries,
  worstStatus,
} from './evaluationEngine';
import {
  validateBloodPressureInput,
  validateThresholdRange,
} from '../utils/validators';

describe('evaluationEngine — Moteur déterministe & tendances', () => {
  const profile = createDefaultPatientProfile('test-patient');

  it('évalue correctement les 5 zones d’un seuil (systolique 105 / 120–145 / 160)', () => {
    const range = profile.thresholds.systolic;
    expect(evaluateThreshold(100, range)).toBe('red'); // Rouge bas
    expect(evaluateThreshold(105, range)).toBe('orange'); // Orange bas (borne incluse)
    expect(evaluateThreshold(119, range)).toBe('orange'); // Orange bas
    expect(evaluateThreshold(120, range)).toBe('green'); // Vert min
    expect(evaluateThreshold(135, range)).toBe('green'); // Zone confort
    expect(evaluateThreshold(145, range)).toBe('green'); // Vert max
    expect(evaluateThreshold(146, range)).toBe('orange'); // Orange haut
    expect(evaluateThreshold(160, range)).toBe('orange'); // Orange haut (borne incluse)
    expect(evaluateThreshold(165, range)).toBe('red'); // Rouge haut
  });

  it('applique la règle du pire statut et isole uniquement le champ hors zone verte (ex: 132/78 • 104 bpm)', () => {
    const result = evaluateBloodPressureEntry(
      {
        id: 'bp-1',
        measuredAt: '2026-12-17T10:00:00.000Z',
        systolic: 132,
        diastolic: 78,
        heartRate: 104,
        symptoms: ['ras'],
      },
      profile,
      []
    );

    expect(result.fieldStatuses.systolic).toBe('green');
    expect(result.fieldStatuses.diastolic).toBe('green');
    expect(result.fieldStatuses.heartRate).toBe('orange');
    expect(result.globalStatus).toBe('orange');
    expect(worstStatus(['green', 'orange', 'red'])).toBe('red');
  });

  it('force le statut global au minimum à orange si un symptôme critique est présent malgré des valeurs vertes', () => {
    const result = evaluateBloodPressureEntry(
      {
        id: 'bp-symp',
        measuredAt: '2026-12-17T11:00:00.000Z',
        systolic: 128,
        diastolic: 76,
        heartRate: 74,
        symptoms: ['vaseuse_vertige'],
      },
      profile,
      []
    );

    expect(result.fieldStatuses.systolic).toBe('green');
    expect(result.fieldStatuses.diastolic).toBe('green');
    expect(result.fieldStatuses.heartRate).toBe('green');
    expect(result.globalStatus).toBe('orange');
  });

  it('détecte une baisse rapide de la systolique > 20 mmHg par rapport aux 3–5 dernières mesures', () => {
    const history: BloodPressureEntry[] = [
      {
        id: 'h1',
        measuredAt: '2026-12-13T08:00:00.000Z',
        systolic: 144,
        diastolic: 82,
        heartRate: 75,
        symptoms: ['ras'],
        fieldStatuses: { systolic: 'green', diastolic: 'green', heartRate: 'green' },
        globalStatus: 'green',
      },
      {
        id: 'h2',
        measuredAt: '2026-12-14T08:00:00.000Z',
        systolic: 142,
        diastolic: 80,
        heartRate: 74,
        symptoms: ['ras'],
        fieldStatuses: { systolic: 'green', diastolic: 'green', heartRate: 'green' },
        globalStatus: 'green',
      },
      {
        id: 'h3',
        measuredAt: '2026-12-15T08:00:00.000Z',
        systolic: 143,
        diastolic: 81,
        heartRate: 76,
        symptoms: ['ras'],
        fieldStatuses: { systolic: 'green', diastolic: 'green', heartRate: 'green' },
        globalStatus: 'green',
      },
    ];

    // 121 mmHg reste dans la zone verte [120-145], mais chute de 22 mmHg vs moyenne 143 mmHg !
    const drop = detectSystolicRapidDrop(121, '2026-12-16T08:00:00.000Z', history);
    expect(drop.dropped).toBe(true);
    expect(drop.dropMmHg).toBe(22);

    const evalResult = evaluateBloodPressureEntry(
      {
        id: 'h4',
        measuredAt: '2026-12-16T08:00:00.000Z',
        systolic: 121,
        diastolic: 76,
        heartRate: 78,
        symptoms: ['ras'],
      },
      profile,
      history
    );
    expect(evalResult.fieldStatuses.systolic).toBe('green');
    expect(evalResult.globalStatus).toBe('orange');
    expect(evalResult.aiAnalysis?.drivers).toContain('trend');
  });

  it('détecte une prise de poids rapide (+1 à +2 kg sur 2–3 jours)', () => {
    const priorWeights: VitalEntry[] = [
      {
        id: 'w1',
        type: 'weight',
        measuredAt: '2026-12-15T08:00:00.000Z',
        value: 50.8,
        unit: 'kg',
        symptoms: ['ras'],
        status: 'green',
      },
    ];

    const moderateGain = detectRapidWeightGain(
      51.9, // +1.1 kg en 2 jours
      '2026-12-17T08:00:00.000Z',
      priorWeights,
      profile
    );
    expect(moderateGain.hasRapidGain).toBe(true);
    expect(moderateGain.isCriticalGain).toBe(false);

    const criticalEval = evaluateVitalEntry(
      {
        id: 'w2',
        type: 'weight',
        measuredAt: '2026-12-17T08:00:00.000Z',
        value: 52.5, // +1.7 kg >= rapidGainKg (1.5 kg)
        unit: 'kg',
        symptoms: ['ras'],
      },
      profile,
      priorWeights
    );
    expect(criticalEval.status).toBe('red');
  });

  it('génère la vue quotidienne État général du jour avec les 4 niveaux attendus', () => {
    const bp: BloodPressureEntry[] = [
      {
        id: 'd1',
        measuredAt: '2026-12-16T09:00:00.000Z',
        systolic: 132,
        diastolic: 78,
        heartRate: 74,
        symptoms: ['ras'],
        fieldStatuses: { systolic: 'green', diastolic: 'green', heartRate: 'green' },
        globalStatus: 'green',
      },
      {
        id: 'd2',
        measuredAt: '2026-12-17T09:00:00.000Z',
        systolic: 98,
        diastolic: 62,
        heartRate: 92,
        symptoms: ['vaseuse_vertige'],
        fieldStatuses: { systolic: 'red', diastolic: 'orange', heartRate: 'green' },
        globalStatus: 'red',
      },
    ];

    const overviews = buildDailyHealthOverviews(bp, [], profile);
    expect(overviews).toHaveLength(2);
    expect(overviews[0].date).toBe('2026-12-17');
    expect(overviews[0].status).toBe('alert');
    expect(overviews[0].label).toBe('Avis médical');
    expect(overviews[1].date).toBe('2026-12-16');
    expect(overviews[1].status).toBe('stable');
    expect(overviews[1].label).toBe('Stable');
  });

  it('valide strictement la cohérence des seuils personnalisés', () => {
    expect(
      validateThresholdRange({
        orangeLowMin: 105,
        greenMin: 120,
        greenMax: 145,
        orangeHighMax: 160,
      }).valid
    ).toBe(true);

    expect(
      validateThresholdRange({
        orangeLowMin: 125,
        greenMin: 120,
        greenMax: 145,
        orangeHighMax: 160,
      }).valid
    ).toBe(false);

    expect(
      validateThresholdRange(
        {
          orangeLowMin: 90,
          greenMin: 94,
          greenMax: 100,
          orangeHighMax: 100,
        },
        'spo2'
      ).valid
    ).toBe(true);
  });

  it('autorise la saisie et l’évaluation d’une tension artérielle sans pouls (BPM optionnel)', () => {
    expect(validateBloodPressureInput(134, 80, undefined)).toBeNull();
    expect(validateBloodPressureInput(134, 80, 15)).not.toBeNull(); // BPM invalide si fourni

    const evaluated = evaluateBloodPressureEntry(
      {
        id: 'bp-no-hr',
        measuredAt: '2026-12-17T12:00:00.000Z',
        systolic: 134,
        diastolic: 80,
        symptoms: ['ras'],
      },
      profile,
      []
    );

    expect(evaluated.fieldStatuses.systolic).toBe('green');
    expect(evaluated.fieldStatuses.diastolic).toBe('green');
    expect(evaluated.fieldStatuses.heartRate).toBeUndefined();
    expect(evaluated.globalStatus).toBe('green');
    expect(evaluated.aiAnalysis?.explanation).not.toContain('undefined');
  });

  it('recalcule proprement les statuts après édition d’une mesure erronée dans l’historique', () => {
    const initialBp: BloodPressureEntry = {
      id: 'bp-edit-1',
      measuredAt: '2026-12-17T09:00:00.000Z',
      systolic: 175, // erreur de frappe initiale -> red
      diastolic: 80,
      heartRate: 76,
      symptoms: ['ras'],
      fieldStatuses: { systolic: 'red', diastolic: 'green', heartRate: 'green' },
      globalStatus: 'red',
    };

    // L'utilisateur corrige 175 -> 135 mmHg et retire le pouls
    const editedBp: BloodPressureEntry = {
      ...initialBp,
      systolic: 135,
      heartRate: undefined,
    };

    const recalculated = recalculateAllEntries([editedBp], [], profile);
    expect(recalculated.bpEntries[0].globalStatus).toBe('green');
    expect(recalculated.bpEntries[0].fieldStatuses.systolic).toBe('green');
    expect(recalculated.bpEntries[0].fieldStatuses.heartRate).toBeUndefined();
  });

  it('prend en compte la date du poids de référence dans les calculs d’évolution et de prise rapide', () => {
    const datedProfile = {
      ...profile,
      referenceWeightKg: 51.0,
      referenceWeightDate: '2026-12-15',
    };

    // 1. Prise rapide (+1.6 kg en 2 jours) détectée directement depuis la date du poids de référence sans pesée intermédiaire
    const rapidFromRef = detectRapidWeightGain(
      52.6,
      '2026-12-17T08:00:00.000Z',
      [],
      datedProfile
    );
    expect(rapidFromRef.hasRapidGain).toBe(true);
    expect(rapidFromRef.isCriticalGain).toBe(true);
    expect(rapidFromRef.usedReferenceAsBaseline).toBe(true);
    expect(rapidFromRef.daysSinceRef).toBe(2);

    // 2. Évolution sur 14 jours (+1.4 kg) : calcule la durée écoulée et le rythme hebdomadaire (+0.7 kg/sem.)
    const mediumEvolution = detectRapidWeightGain(
      52.4,
      '2026-12-29T08:00:00.000Z',
      [],
      datedProfile
    );
    expect(mediumEvolution.hasRapidGain).toBe(false);
    expect(mediumEvolution.daysSinceRef).toBe(14);
    expect(mediumEvolution.weeklyRateFromRefKg).toBe(0.7);

    const evalAfterRef = evaluateVitalEntry(
      {
        id: 'w-after-ref',
        type: 'weight',
        measuredAt: '2026-12-29T08:00:00.000Z',
        value: 52.4,
        unit: 'kg',
        symptoms: ['ras'],
      },
      datedProfile,
      []
    );
    expect(evalAfterRef.status).toBe('orange');
    expect(evalAfterRef.aiNote).toContain('15.12.2026');
    expect(evalAfterRef.aiNote).toContain('14 j');

    // 3. Une pesée ancienne (antérieure à la nouvelle date de référence) n'est pas faussement mise en alerte contre un poids de référence futur
    const evalBeforeRef = evaluateVitalEntry(
      {
        id: 'w-before-ref',
        type: 'weight',
        measuredAt: '2026-12-01T08:00:00.000Z',
        value: 49.2,
        unit: 'kg',
        symptoms: ['ras'],
      },
      datedProfile,
      []
    );
    expect(evalBeforeRef.status).toBe('green');
    expect(evalBeforeRef.aiNote).toContain('antérieure');
  });

  it('évalue evaluateHeartRate et applique la règle déterministe de croisement SpO₂ + BPM', () => {
    // 1. evaluateHeartRate seul + symptôme critique
    expect(evaluateHeartRate(76, profile.thresholds, ['ras'])).toBe('green');
    expect(evaluateHeartRate(104, profile.thresholds, ['ras'])).toBe('orange');
    expect(evaluateHeartRate(118, profile.thresholds, ['ras'])).toBe('red');
    expect(evaluateHeartRate(74, profile.thresholds, ['essoufflement'])).toBe('orange');

    // 2. SpO2 orange (92 %) + BPM lié élevé (104 bpm) -> signale une compensation cardiaque possible
    const spo2Comp = evaluateVitalEntry(
      {
        id: 'spo2-comp-1',
        type: 'spo2',
        measuredAt: '2026-12-22T10:00:00.000Z',
        value: 92,
        unit: '%',
        symptoms: ['ras'],
      },
      profile,
      [],
      104
    );
    expect(spo2Comp.status).toBe('orange');
    expect(spo2Comp.aiNote).toContain('compensation cardiaque possible face à une baisse de SpO₂');

    // 3. SpO2 < 90 % (88 %) -> maintient systématiquement le déclenchement déterministe 'red' (Avis médical)
    const spo2CriticalWithHighHr = evaluateVitalEntry(
      {
        id: 'spo2-crit-1',
        type: 'spo2',
        measuredAt: '2026-12-22T10:15:00.000Z',
        value: 88,
        unit: '%',
        symptoms: ['ras'],
      },
      profile,
      [],
      106
    );
    expect(spo2CriticalWithHighHr.status).toBe('red');
    expect(spo2CriticalWithHighHr.aiNote).toContain('compensation cardiaque possible');

    const spo2CriticalWithCalmHr = evaluateVitalEntry(
      {
        id: 'spo2-crit-2',
        type: 'spo2',
        measuredAt: '2026-12-22T10:20:00.000Z',
        value: 88,
        unit: '%',
        symptoms: ['ras'],
      },
      profile,
      [],
      72
    );
    expect(spo2CriticalWithCalmHr.status).toBe('red');
  });

  it('unifie sans doublon la série heart_rate avec l’historique legacy et assemble buildCorrelatedVitalsPayload', () => {
    const bpList: BloodPressureEntry[] = [
      {
        id: 'bp-migrated',
        measuredAt: '2026-12-20T08:00:00.000Z',
        systolic: 132,
        diastolic: 78,
        heartRate: 76, // Legacy conservé sur le doc
        symptoms: ['ras'],
        fieldStatuses: { systolic: 'green', diastolic: 'green', heartRate: 'green' },
        globalStatus: 'green',
      },
      {
        id: 'bp-legacy-only',
        measuredAt: '2026-12-19T08:00:00.000Z',
        systolic: 135,
        diastolic: 80,
        heartRate: 79, // Pas encore migré dans heart_rate
        symptoms: ['ras'],
        fieldStatuses: { systolic: 'green', diastolic: 'green', heartRate: 'green' },
        globalStatus: 'green',
      },
    ];

    const spo2List: VitalEntry[] = [
      {
        id: 'spo2-1',
        type: 'spo2',
        measuredAt: '2026-12-21T18:00:00.000Z',
        value: 92,
        unit: '%',
        symptoms: ['ras'],
        status: 'orange',
      },
    ];

    const hrList: HeartRateEntry[] = [
      {
        id: 'migrated_bp_bp-migrated',
        measuredAt: '2026-12-20T08:00:00.000Z',
        value: 76,
        source: 'blood_pressure',
        linkedRecordId: 'bp-migrated',
        symptoms: ['ras'],
        status: 'green',
      },
      {
        id: 'hr_spo2_spo2-1',
        measuredAt: '2026-12-21T18:00:00.000Z',
        value: 103,
        source: 'spo2',
        linkedRecordId: 'spo2-1',
        symptoms: ['ras'],
        status: 'orange',
      },
      {
        id: 'hr_manual_1',
        measuredAt: '2026-12-22T09:00:00.000Z',
        value: 72,
        source: 'manual',
        linkedRecordId: null,
        symptoms: ['ras'],
        status: 'green',
      },
    ];

    const unified = buildUnifiedHeartRateSeries(hrList, bpList, profile);
    // 3 entrées dans heart_rate + 1 legacy non migrée = 4 (aucun doublon pour bp-migrated)
    expect(unified).toHaveLength(4);

    const correlated = buildCorrelatedVitalsPayload(bpList, spo2List, hrList, profile);
    expect(correlated.spo2Correlations).toHaveLength(1);
    expect(correlated.spo2Correlations[0].heartRateBpm).toBe(103);
    expect(correlated.spo2Correlations[0].possibleCardiacCompensation).toBe(true);
    expect(correlated.bpCorrelations).toHaveLength(2);
    expect(correlated.isolatedHeartRates).toHaveLength(1);
    expect(correlated.isolatedHeartRates[0].source).toBe('manual');
    expect(correlated.heartRateTrendSummary.count).toBe(4);
  });
});
