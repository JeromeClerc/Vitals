import type {
  BloodPressureEntry,
  HeartRateEntry,
  PatientProfile,
  ThresholdRange,
  VitalEntry,
} from '../types';

export const MEDICAL_DISCLAIMER =
  "Avertissement médical : L'application Vitals et son assistant IA servent uniquement à la surveillance et au suivi d'évolution à domicile. Ils ne posent aucun diagnostic et ne modifient aucun traitement.";

export const DEFAULT_THRESHOLDS_MMOL: PatientProfile['thresholds'] = {
  systolic: {
    orangeLowMin: 105,
    greenMin: 120,
    greenMax: 145,
    orangeHighMax: 160,
  },
  diastolic: {
    orangeLowMin: 60,
    greenMin: 70,
    greenMax: 89,
    orangeHighMax: 99,
  },
  heartRate: {
    orangeLowMin: 55,
    greenMin: 60,
    greenMax: 95,
    orangeHighMax: 110,
  },
  // En Suisse (Canton de Vaud), l'unité standard est mmol/L.
  // Zone basse protégée (< 5.2 orange, < 4.4 rouge) car mauvaise tolérance à l'hypoglycémie.
  glucose: {
    orangeLowMin: 4.4,
    greenMin: 5.2,
    greenMax: 9.0,
    orangeHighMax: 12.0,
  },
  spo2: {
    orangeLowMin: 90,
    greenMin: 94,
    greenMax: 100,
    orangeHighMax: 100,
  },
  temperature: {
    orangeLowMin: 35.6,
    greenMin: 36.2,
    greenMax: 37.4,
    orangeHighMax: 38.2,
  },
};

export const DEFAULT_GLUCOSE_THRESHOLDS_GL: ThresholdRange = {
  orangeLowMin: 0.8,
  greenMin: 0.95,
  greenMax: 1.62,
  orangeHighMax: 2.16,
};

/**
 * Profil par défaut suggéré (contexte Suisse / Canton de Vaud) :
 * Dame née le 24.02.1953, < 150 cm (149 cm), ~51 kg, tabagisme chronique,
 * très sédentaire (< 1000 pas/j), léger diabète (mauvaise tolérance à l'hypoglycémie),
 * petite insuffisance cardiaque, insuffisance rénale légère à modérée,
 * tension habituelle légèrement élevée et mauvaise tolérance aux baisses de tension.
 */
export const createDefaultPatientProfile = (id = 'default-patient'): PatientProfile => {
  const defaultRefDate = new Date();
  defaultRefDate.setDate(defaultRefDate.getDate() - 14);

  return {
    id,
    firstName: 'Marie-Claire',
    lastName: 'Rochat',
    birthDate: '1953-02-24',
    gender: 'F',
    heightCm: 149,
    referenceWeightKg: 51,
    referenceWeightDate: defaultRefDate.toISOString().slice(0, 10),
    bloodType: 'Inconnu',
  allergies: ['Aucune allergie médicamenteuse documentée'],
  conditions: [
    'Léger diabète de type 2',
    'Petite insuffisance cardiaque',
    'Insuffisance rénale légère à modérée',
    'Hypertension artérielle habituelle modérée',
  ],
  smokingStatus: 'Fumeuse active',
  smokingNote: 'Tabagisme chronique de longue date (Marlboro rouges)',
  activityLevel: 'Très sédentaire / < 1000 pas/j',
  activityNote: 'Déplacements essentiellement à domicile (< 1000 pas/jour)',
  clinicalNotes: [
    'Tension habituelle légèrement élevée (zone de confort 120–145 / 70–89 mmHg) : mauvaise tolérance et sensation vaseuse dès que la tension baisse trop.',
    "Mauvaise tolérance à l'hypoglycémie : protéger la zone basse de glycémie (< 5.2 mmol/L).",
    'Surveillance étroite des variations rapides de poids (+1 à +2 kg sur 2–3 jours = risque de rétention hydrique cardio-rénale).',
  ],
  customSymptoms: [
    { id: 'oedeme_chevilles', label: 'Chevilles gonflées' },
    { id: 'soif_inhabituelle', label: 'Soif / bouche sèche' },
  ],
  emergencyContacts: [
    {
      id: 'ec-1',
      name: 'Jean-Luc Rochat',
      relationship: 'Fils (Proche aidant)',
      phone: '+41 79 412 34 56',
      isPrimary: true,
    },
  ],
  careTeam: [
    {
      id: 'ct-1',
      role: 'Médecin traitant',
      name: 'Dr Marc Monnier',
      facility: 'Cabinet Médical de la Gare — Lausanne',
      phone: '+41 21 312 45 67',
      addressOrEmail: 'Av. de la Gare 18, 1003 Lausanne',
    },
    {
      id: 'ct-2',
      role: 'Infirmière CMS',
      name: 'Équipe CMS Vaud',
      facility: 'CMS Lausanne-Centre (AVASAD)',
      phone: '+41 21 623 30 00',
      addressOrEmail: 'cms.lausanne@avasad.ch',
    },
    {
      id: 'ct-3',
      role: 'Cardiologue',
      name: 'Dre Sophie Delacrétaz',
      facility: 'Centre de Cardiologie du Léman',
      phone: '+41 21 345 88 90',
      addressOrEmail: 'Rue du Grand-Chêne 8, 1003 Lausanne',
    },
  ],
  thresholds: structuredClone(DEFAULT_THRESHOLDS_MMOL),
  glucoseUnit: 'mmol/L',
  weightAlertRules: {
    acceptableDeltaKg: 1.0,
    rapidGainKg: 1.5,
    rapidGainDays: 3,
  },
  lastMedicalValidation: {
    date: new Date().toISOString().slice(0, 10),
    validatedBy: 'Valeurs initiales suggérées (à valider avec le médecin traitant)',
  },
  updatedAt: new Date().toISOString(),
  };
};

/**
 * Génère un jeu de données de démonstration réaliste sur 10 jours pour tester
 * immédiatement les graphiques, la détection de tendances et la fiche PDF A4.
 */
export function generateSampleVitalsData(): {
  bpEntries: Omit<BloodPressureEntry, 'fieldStatuses' | 'globalStatus'>[];
  vitalEntries: Omit<VitalEntry, 'status'>[];
  heartRateEntries: Omit<HeartRateEntry, 'status'>[];
} {
  const now = new Date();
  const daysAgoIso = (days: number, hours: number, minutes: number): string => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    d.setHours(hours, minutes, 0, 0);
    return d.toISOString();
  };

  const bpEntries: Omit<BloodPressureEntry, 'fieldStatuses' | 'globalStatus'>[] = [
    {
      id: 'demo-bp-1',
      measuredAt: daysAgoIso(8, 8, 30),
      systolic: 136,
      diastolic: 80,
      heartRate: 74,
      context: 'repos',
      symptoms: ['ras'],
      note: 'Réveil calme, bonne forme.',
    },
    {
      id: 'demo-bp-2',
      measuredAt: daysAgoIso(6, 9, 0),
      systolic: 138,
      diastolic: 82,
      heartRate: 76,
      context: 'repos',
      symptoms: ['ras'],
    },
    {
      id: 'demo-bp-3',
      measuredAt: daysAgoIso(4, 8, 45),
      systolic: 134,
      diastolic: 79,
      heartRate: 75,
      context: 'repos',
      symptoms: ['ras'],
    },
    {
      id: 'demo-bp-4',
      measuredAt: daysAgoIso(3, 18, 15),
      systolic: 132,
      diastolic: 78,
      heartRate: 104,
      context: 'apres_effort',
      symptoms: ['fatigue'],
      note: 'Après toilette et rangement.',
    },
    {
      id: 'demo-bp-5',
      measuredAt: daysAgoIso(2, 9, 10),
      systolic: 135,
      diastolic: 81,
      heartRate: 78,
      context: 'repos',
      symptoms: ['ras'],
    },
    {
      id: 'demo-bp-6',
      measuredAt: daysAgoIso(1, 10, 20),
      systolic: 111,
      diastolic: 66,
      heartRate: 84,
      context: 'apres_medicament',
      symptoms: ['vaseuse_vertige'],
      note: 'Sensation un peu vaseuse en se levant du fauteuil.',
    },
    {
      id: 'demo-bp-7',
      measuredAt: daysAgoIso(0, 8, 40),
      systolic: 131,
      diastolic: 77,
      heartRate: 76,
      context: 'repos',
      symptoms: ['ras'],
      note: 'Mieux ce matin après hydratation.',
    },
  ];

  const vitalEntries: Omit<VitalEntry, 'status'>[] = [
    {
      id: 'demo-w-1',
      type: 'weight',
      measuredAt: daysAgoIso(7, 8, 0),
      value: 50.8,
      unit: 'kg',
      symptoms: ['ras'],
    },
    {
      id: 'demo-w-2',
      type: 'weight',
      measuredAt: daysAgoIso(4, 8, 5),
      value: 51.0,
      unit: 'kg',
      symptoms: ['ras'],
    },
    {
      id: 'demo-w-3',
      type: 'weight',
      measuredAt: daysAgoIso(2, 8, 10),
      value: 51.4,
      unit: 'kg',
      symptoms: ['ras'],
    },
    {
      id: 'demo-w-4',
      type: 'weight',
      measuredAt: daysAgoIso(0, 8, 15),
      value: 52.1,
      unit: 'kg',
      symptoms: ['fatigue'],
      customSymptomIds: ['oedeme_chevilles'],
      note: 'Légère prise sur 2 jours (+0.7 kg vs avant-hier, +1.1 kg vs 4j).',
    },
    {
      id: 'demo-g-1',
      type: 'glucose',
      measuredAt: daysAgoIso(5, 7, 50),
      value: 6.1,
      unit: 'mmol/L',
      context: 'a_jeun',
      symptoms: ['ras'],
    },
    {
      id: 'demo-g-2',
      type: 'glucose',
      measuredAt: daysAgoIso(3, 13, 45),
      value: 8.2,
      unit: 'mmol/L',
      context: 'post_prandial',
      symptoms: ['ras'],
    },
    {
      id: 'demo-g-3',
      type: 'glucose',
      measuredAt: daysAgoIso(1, 11, 50),
      value: 4.7,
      unit: 'mmol/L',
      context: 'a_jeun',
      symptoms: ['vaseuse_vertige'],
      note: 'Repas de midi un peu retardé, collation prise aussitôt.',
    },
    {
      id: 'demo-g-4',
      type: 'glucose',
      measuredAt: daysAgoIso(0, 7, 55),
      value: 5.9,
      unit: 'mmol/L',
      context: 'a_jeun',
      symptoms: ['ras'],
    },
    {
      id: 'demo-s-1',
      type: 'spo2',
      measuredAt: daysAgoIso(4, 9, 0),
      value: 95,
      unit: '%',
      context: 'repos',
      symptoms: ['ras'],
    },
    {
      id: 'demo-s-2',
      type: 'spo2',
      measuredAt: daysAgoIso(1, 18, 0),
      value: 93,
      unit: '%',
      context: 'repos',
      symptoms: ['fatigue'],
      note: 'Fin de journée pluvieuse.',
    },
    {
      id: 'demo-s-3',
      type: 'spo2',
      measuredAt: daysAgoIso(0, 8, 45),
      value: 96,
      unit: '%',
      context: 'repos',
      symptoms: ['ras'],
    },
    {
      id: 'demo-t-1',
      type: 'temperature',
      measuredAt: daysAgoIso(3, 8, 30),
      value: 36.6,
      unit: '°C',
      symptoms: ['ras'],
    },
    {
      id: 'demo-t-2',
      type: 'temperature',
      measuredAt: daysAgoIso(0, 8, 50),
      value: 36.7,
      unit: '°C',
      symptoms: ['ras'],
    },
  ];

  const heartRateEntries: Omit<HeartRateEntry, 'status'>[] = [
    ...bpEntries
      .filter((b) => typeof b.heartRate === 'number')
      .map((b) => ({
        id: `hr_bp_${b.id}`,
        measuredAt: b.measuredAt,
        value: b.heartRate!,
        source: 'blood_pressure' as const,
        linkedRecordId: b.id,
        context: b.context,
        symptoms: b.symptoms,
        customSymptomIds: b.customSymptomIds,
        note: b.note,
      })),
    {
      id: 'hr_spo2_demo-s-1',
      measuredAt: daysAgoIso(4, 9, 0),
      value: 76,
      source: 'spo2',
      linkedRecordId: 'demo-s-1',
      context: 'repos',
      symptoms: ['ras'],
    },
    {
      id: 'hr_spo2_demo-s-2',
      measuredAt: daysAgoIso(1, 18, 0),
      value: 102,
      source: 'spo2',
      linkedRecordId: 'demo-s-2',
      context: 'repos',
      symptoms: ['fatigue'],
      note: 'Pouls mesuré à l’oxymètre lors de la baisse légère de SpO2.',
    },
    {
      id: 'hr_spo2_demo-s-3',
      measuredAt: daysAgoIso(0, 8, 45),
      value: 75,
      source: 'spo2',
      linkedRecordId: 'demo-s-3',
      context: 'repos',
      symptoms: ['ras'],
    },
  ];

  return { bpEntries, vitalEntries, heartRateEntries };
}
