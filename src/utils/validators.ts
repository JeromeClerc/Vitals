import type { PatientProfile, ThresholdRange } from '../types';

export interface ThresholdValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Valide l'ordre cohérent des 5 zones d'un seuil personnalisé :
 * orangeLowMin < greenMin < greenMax < orangeHighMax
 * Exception physiologique pour la SpO2 (%) plafonnée à 100% :
 * lorsque metricKey === 'spo2' et greenMax === 100, orangeHighMax === 100 est autorisé.
 */
export function validateThresholdRange(
  range: ThresholdRange,
  metricKey?: keyof PatientProfile['thresholds']
): ThresholdValidationResult {
  const { orangeLowMin, greenMin, greenMax, orangeHighMax } = range;

  if (
    [orangeLowMin, greenMin, greenMax, orangeHighMax].some(
      (v) => typeof v !== 'number' || Number.isNaN(v) || !Number.isFinite(v)
    )
  ) {
    return { valid: false, error: 'Toutes les bornes doivent être des nombres valides.' };
  }

  if (!(orangeLowMin < greenMin)) {
    return {
      valid: false,
      error: 'La borne « Orange bas » doit être strictement inférieure à « Vert min ».',
    };
  }

  if (!(greenMin < greenMax)) {
    return {
      valid: false,
      error: 'La borne « Vert min » doit être strictement inférieure à « Vert max ».',
    };
  }

  if (metricKey === 'spo2') {
    if (orangeHighMax > 100 || greenMax > 100) {
      return { valid: false, error: 'La SpO2 ne peut pas dépasser 100 %.' };
    }
    if (!(greenMax < orangeHighMax || (greenMax === 100 && orangeHighMax === 100))) {
      return {
        valid: false,
        error: 'La borne « Orange haut » doit être supérieure à « Vert max » (ou égale à 100 %).',
      };
    }
    return { valid: true };
  }

  if (!(greenMax < orangeHighMax)) {
    return {
      valid: false,
      error: 'La borne « Vert max » doit être strictement inférieure à « Orange haut ».',
    };
  }

  return { valid: true };
}

/**
 * Valide l'ensemble des seuils du profil patiente.
 */
export function validateAllThresholds(
  thresholds: PatientProfile['thresholds']
): Record<keyof PatientProfile['thresholds'], ThresholdValidationResult> {
  return {
    systolic: validateThresholdRange(thresholds.systolic, 'systolic'),
    diastolic: validateThresholdRange(thresholds.diastolic, 'diastolic'),
    heartRate: validateThresholdRange(thresholds.heartRate, 'heartRate'),
    glucose: validateThresholdRange(thresholds.glucose, 'glucose'),
    spo2: validateThresholdRange(thresholds.spo2, 'spo2'),
    temperature: validateThresholdRange(thresholds.temperature, 'temperature'),
  };
}

/**
 * Valide un pouls optionnel (BPM) saisi depuis le module Tension, SpO2 ou Manuel.
 */
export function validateHeartRateInput(heartRate?: number | null): string | null {
  if (heartRate === undefined || heartRate === null) return null;
  if (!Number.isFinite(heartRate) || heartRate < 25 || heartRate > 240) {
    return 'Lorsqu’il est renseigné, le pouls doit être compris entre 25 et 240 BPM.';
  }
  return null;
}

/**
 * Valide les bornes physiologiques de saisie pour éviter les erreurs de frappe manifestes.
 * Seules les pressions systolique et diastolique sont obligatoires ; le pouls (BPM) est optionnel.
 */
export function validateBloodPressureInput(
  systolic: number,
  diastolic: number,
  heartRate?: number | null
): string | null {
  if (!Number.isFinite(systolic) || systolic < 50 || systolic > 260) {
    return 'La pression systolique doit être comprise entre 50 et 260 mmHg.';
  }
  if (!Number.isFinite(diastolic) || diastolic < 30 || diastolic > 160) {
    return 'La pression diastolique doit être comprise entre 30 et 160 mmHg.';
  }
  if (diastolic >= systolic) {
    return 'La pression diastolique doit être inférieure à la pression systolique.';
  }
  return validateHeartRateInput(heartRate);
}

export function validateVitalInput(
  type: 'weight' | 'glucose' | 'spo2' | 'temperature',
  value: number,
  unit?: string
): string | null {
  if (!Number.isFinite(value)) {
    return 'Veuillez saisir une valeur numérique valide.';
  }
  switch (type) {
    case 'weight':
      if (value < 25 || value > 220) {
        return 'Le poids doit être compris entre 25 et 220 kg.';
      }
      return null;
    case 'glucose':
      if (unit === 'g/L') {
        if (value < 0.2 || value > 7.0) {
          return 'La glycémie doit être comprise entre 0.20 et 7.00 g/L.';
        }
      } else {
        if (value < 1.0 || value > 38.0) {
          return 'La glycémie doit être comprise entre 1.0 et 38.0 mmol/L.';
        }
      }
      return null;
    case 'spo2':
      if (value < 50 || value > 100) {
        return 'La saturation SpO2 doit être comprise entre 50 et 100 %.';
      }
      return null;
    case 'temperature':
      if (value < 32.0 || value > 43.0) {
        return 'La température doit être comprise entre 32.0 et 43.0 °C.';
      }
      return null;
  }
}

/**
 * Convertit un seuil de glycémie entre mmol/L et g/L (facteur 0.18016).
 */
export function convertGlucoseThresholds(
  range: ThresholdRange,
  targetUnit: 'mmol/L' | 'g/L'
): ThresholdRange {
  const factor = targetUnit === 'g/L' ? 0.18 : 1 / 0.18;
  const decimals = targetUnit === 'g/L' ? 2 : 1;
  const round = (n: number) => Number((n * factor).toFixed(decimals));
  return {
    orangeLowMin: round(range.orangeLowMin),
    greenMin: round(range.greenMin),
    greenMax: round(range.greenMax),
    orangeHighMax: round(range.orangeHighMax),
  };
}
