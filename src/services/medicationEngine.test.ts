import { describe, expect, it } from 'vitest';
import type {
  MedicationIntakeLog,
  Prescription,
  PrescriptionMedication,
} from '../types';
import {
  buildDetailedObservanceRows,
  computeDeterministicObservanceReport,
  computeMedicationStockForecast,
  DEFAULT_STOCK_NOTIFICATION_SETTINGS,
  detectDuplicateMedications,
  shouldArchivePrescription,
} from './medicationEngine';
import {
  extractGtinFromBarcode,
  lookupSwissmedicByGtin,
  preselectSwissmedicPack,
  searchSwissmedicFuzzy,
} from './swissmedicService';

describe('medicationEngine & swissmedicService', () => {
  const baseMed: PrescriptionMedication = {
    id: 'med-1',
    nom: 'Co-Dafalgan',
    dosage: '500mg/30mg',
    forme: 'comprimé effervescent',
    taille_emballage: 16,
    stock_initial: 16,
    stock_actuel: 10,
    prises_par_jour: [
      { moment: 'matin', quantite: 1 },
      { moment: 'soir', quantite: 1 },
    ],
    instructions_prise: 'Au milieu du repas',
    frequence: 'quotidien',
    en_reserve: false,
    active: true,
  };

  it('calcule exactement les jours restants pour un traitement quotidien et déclenche alerte J-6', () => {
    const forecast = computeMedicationStockForecast(
      { id: 'p-1', date_emission: '2026-12-01' },
      baseMed, // stock 10 / 2 par jour = 5 jours restants <= 6 -> alerte
      DEFAULT_STOCK_NOTIFICATION_SETTINGS,
      new Date('2026-12-23T08:00:00Z')
    );

    expect(forecast.daysRemaining).toBe(5);
    expect(forecast.runoutDate).toBe('2026-12-28');
    expect(forecast.needsAlert).toBe(true);
  });

  it('simule le calendrier jour par jour pour un traitement non quotidien (1 jour sur 2)', () => {
    const every2DaysMed: PrescriptionMedication = {
      ...baseMed,
      id: 'med-2',
      stock_actuel: 3, // 3 prises espacées de 2 jours : J0, J2, J4 -> rupture au J6
      prises_par_jour: [{ moment: 'matin', quantite: 1 }],
      frequence: 'tous_les_2_jours',
    };

    const forecast = computeMedicationStockForecast(
      { id: 'p-2', date_emission: '2026-12-23' },
      every2DaysMed,
      { ...DEFAULT_STOCK_NOTIFICATION_SETTINGS, alertDaysBeforeRunout: 6 },
      new Date('2026-12-23T08:00:00Z')
    );

    expect(forecast.daysRemaining).toBe(6);
    expect(forecast.runoutDate).toBe('2026-12-29');
    expect(forecast.needsAlert).toBe(true);
  });

  it('gère les médicaments en réserve uniquement via le seuil fixe (< 4 unités)', () => {
    const reserveLow: PrescriptionMedication = {
      ...baseMed,
      en_reserve: true,
      frequence: 'si_besoin',
      stock_actuel: 3,
      seuil_alerte_reserve: 4,
    };

    const forecast = computeMedicationStockForecast(
      { id: 'p-3', date_emission: '2026-12-01' },
      reserveLow,
      DEFAULT_STOCK_NOTIFICATION_SETTINGS
    );

    expect(forecast.daysRemaining).toBeNull();
    expect(forecast.runoutDate).toBeNull();
    expect(forecast.needsAlert).toBe(true);
  });

  it('décode un GS1 DataMatrix et un EAN-13 puis résout le conditionnement Swissmedic', () => {
    expect(extractGtinFromBarcode('(01)07680555610018(17)271231(10)ABC123')).toBe(
      '7680555610018'
    );
    expect(extractGtinFromBarcode('7680555610025')).toBe('7680555610025');

    const pack = lookupSwissmedicByGtin('(01)07680555610025(17)280101');
    expect(pack?.nom).toBe('Co-Dafalgan');
    expect(pack?.taille_emballage).toBe(32);

    const options = searchSwissmedicFuzzy('Co-Dafalgan', '500mg/30mg', 'effervescent');
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(preselectSwissmedicPack(options, 16)?.taille_emballage).toBe(16);
    expect(preselectSwissmedicPack(options, null)).toBeNull();
  });

  it('détecte les doublons de médicaments avec les ordonnances actives', () => {
    const activePresc: Prescription = {
      id: 'p-active',
      medecin: 'Dr Marc Monnier',
      date_emission: '2026-12-01',
      portee: 'Renouvelable 3 fois',
      status: 'active',
      createdAt: '2026-12-01T08:00:00Z',
      updatedAt: '2026-12-01T08:00:00Z',
      medicaments: [baseMed],
    };

    const incomingNew: PrescriptionMedication = {
      ...baseMed,
      id: 'med-new-1',
      nom: 'Co-Dafalgan',
      prises_par_jour: [{ moment: 'soir', quantite: 1 }],
    };
    const incomingDistinct: PrescriptionMedication = {
      ...baseMed,
      id: 'med-new-2',
      nom: 'Pantoprazole Sandoz',
    };

    const res = detectDuplicateMedications([incomingNew, incomingDistinct], [activePresc]);
    expect(res.conflicts).toHaveLength(1);
    expect(res.conflicts[0].existingPrescriptionId).toBe('p-active');
    expect(res.brandNew).toHaveLength(1);
    expect(res.brandNew[0].nom).toBe('Pantoprazole Sandoz');
  });

  it('archive automatiquement une ordonnance « 1 traitement » une fois le stock épuisé', () => {
    const oneShotPresc: Prescription = {
      id: 'p-oneshot',
      medecin: 'Dr Test',
      date_emission: '2026-12-10',
      portee: '1 traitement',
      status: 'active',
      createdAt: '2026-12-10T08:00:00Z',
      updatedAt: '2026-12-10T08:00:00Z',
      medicaments: [{ ...baseMed, stock_actuel: 0 }],
    };

    const logs: MedicationIntakeLog[] = [
      {
        id: 'log-1',
        prescriptionId: 'p-oneshot',
        medicationId: 'med-1',
        medicationName: 'Co-Dafalgan',
        dosage: '500mg/30mg',
        date: '2026-12-20',
        moment: 'soir',
        quantite: 1,
        en_reserve: false,
        takenAt: '2026-12-20T19:00:00Z',
      },
    ];

    expect(shouldArchivePrescription(oneShotPresc, logs, '2026-12-23')).toBe(true);
    expect(
      shouldArchivePrescription({ ...oneShotPresc, portee: 'Renouvelable 3 fois' }, logs)
    ).toBe(false);
  });

  it('calcule correctement le rapport d’observance (vue détaillée & niveaux synthétiques)', () => {
    const presc: Prescription = {
      id: 'p-obs',
      medecin: 'Dr Marc Monnier',
      date_emission: '2026-12-20',
      portee: 'Renouvelable',
      status: 'active',
      createdAt: '2026-12-20T08:00:00Z',
      updatedAt: '2026-12-20T08:00:00Z',
      medicaments: [baseMed], // 2 prises/jour (matin + soir)
    };

    // Sur 2 jours (21 et 22 déc) -> 4 prises prévues ; 3 prises effectuées = 75 % -> "Pris avec quelques écarts"
    const logs: MedicationIntakeLog[] = [
      {
        id: 'l1',
        prescriptionId: 'p-obs',
        medicationId: 'med-1',
        medicationName: 'Co-Dafalgan',
        dosage: '500mg/30mg',
        date: '2026-12-21',
        moment: 'matin',
        quantite: 1,
        en_reserve: false,
        takenAt: '2026-12-21T08:15:00Z',
      },
      {
        id: 'l2',
        prescriptionId: 'p-obs',
        medicationId: 'med-1',
        medicationName: 'Co-Dafalgan',
        dosage: '500mg/30mg',
        date: '2026-12-21',
        moment: 'soir',
        quantite: 1,
        en_reserve: false,
        takenAt: '2026-12-21T19:10:00Z',
      },
      {
        id: 'l3',
        prescriptionId: 'p-obs',
        medicationId: 'med-1',
        medicationName: 'Co-Dafalgan',
        dosage: '500mg/30mg',
        date: '2026-12-22',
        moment: 'matin',
        quantite: 1,
        en_reserve: false,
        takenAt: '2026-12-22T08:30:00Z',
      },
    ];

    const detailed = buildDetailedObservanceRows([presc], logs, '2026-12-21', '2026-12-22');
    expect(detailed).toHaveLength(4);
    expect(detailed[3].status).toBe('Non pris');

    const synth = computeDeterministicObservanceReport([presc], logs, '2026-12-21', '2026-12-22');
    expect(synth.adherenceRatePercent).toBe(75);
    expect(synth.level).toBe('Pris avec quelques écarts');
  });
});
