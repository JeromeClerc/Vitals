export type StatusLevel = 'green' | 'orange' | 'red';
export type DailyStatusLevel = 'stable' | 'to_watch' | 'vigilance' | 'alert';

export interface ThresholdRange {
  greenMin: number;
  greenMax: number;
  orangeLowMin: number; // [orangeLowMin, greenMin[ = orange bas
  orangeHighMax: number; // ]greenMax, orangeHighMax] = orange haut
  // < orangeLowMin ou > orangeHighMax = red
}

export interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string; // format +41 ...
  isPrimary: boolean;
}

export type CareTeamRole =
  | 'Médecin traitant'
  | 'Cardiologue'
  | 'Néphrologue'
  | 'Infirmière CMS'
  | 'Pharmacie'
  | 'Autre';

export interface CareTeamMember {
  id: string;
  role: CareTeamRole;
  name: string;
  facility?: string;
  phone?: string;
  addressOrEmail?: string;
}

export interface CustomSymptomItem {
  id: string;
  label: string;
}

export interface PatientProfile {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string; // ISO "1953-02-24"
  gender?: 'F' | 'M' | 'Autre';
  heightCm: number; // 149 (< 150 cm)
  referenceWeightKg: number; // 51
  referenceWeightDate?: string; // ISO "YYYY-MM-DD" — date d'établissement du poids de référence
  bloodType?: string; // "Inconnu" | "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-"
  allergies: string[];
  conditions?: string[];
  smokingStatus?: 'Non-fumeuse' | 'Ancienne fumeuse' | 'Fumeuse active';
  smokingNote?: string;
  activityLevel?: 'Très sédentaire / < 1000 pas/j' | 'Faible' | 'Modérée' | 'Active';
  activityNote?: string;
  clinicalNotes: string[];
  customSymptoms: CustomSymptomItem[];
  emergencyContacts: EmergencyContact[];
  careTeam: CareTeamMember[];
  thresholds: {
    systolic: ThresholdRange; // défaut : green 120–145 | orange 105–119 & 146–160
    diastolic: ThresholdRange; // défaut : green 70–89   | orange 60–69 & 90–99
    heartRate: ThresholdRange; // défaut : green 60–95   | orange 55–59 & 96–110
    glucose: ThresholdRange; // mmol/L ou g/L (configurable, protéger la zone basse)
    spo2: ThresholdRange; // défaut : green 94–100  | orange 90–93 | red < 90
    temperature: ThresholdRange; // défaut : green 36.2–37.4
  };
  glucoseUnit: 'mmol/L' | 'g/L';
  weightAlertRules: {
    acceptableDeltaKg: number; // ex. 1.0 kg autour du poids de référence
    rapidGainKg: number; // ex. 1.5 kg
    rapidGainDays: number; // ex. 3 jours
  };
  lastMedicalValidation?: {
    date: string;
    validatedBy?: string;
  };
  updatedAt: string;
}

export type QuickSymptom =
  | 'ras'
  | 'vaseuse_vertige'
  | 'fatigue'
  | 'essoufflement'
  | 'douleur'
  | 'autre';

export type BloodPressureContext =
  | 'repos'
  | 'apres_effort'
  | 'apres_medicament'
  | 'symptomes';

export type AiDriver = 'systolic' | 'diastolic' | 'heartRate' | 'trend' | 'symptom';

export interface AiAnalysisResult {
  status?: StatusLevel;
  drivers: AiDriver[];
  shortLabel: string; // max 6 mots
  explanation: string; // 1–2 phrases factuelles
  suggestedAction: string; // ex. recontrôler dans 15 min, contacter le médecin si malaise
}

export interface BloodPressureEntry {
  id: string;
  measuredAt: string; // ISO 8601
  systolic: number;
  diastolic: number;
  heartRate?: number;
  context?: BloodPressureContext;
  symptoms: QuickSymptom[];
  customSymptomIds?: string[];
  symptomSource?: VitalModuleTab;
  note?: string;
  fieldStatuses: {
    systolic: StatusLevel;
    diastolic: StatusLevel;
    heartRate?: StatusLevel;
  };
  globalStatus: StatusLevel; // règle du pire statut
  aiAnalysis?: {
    drivers: AiDriver[];
    shortLabel: string;
    explanation: string;
    suggestedAction: string;
  };
}

export type HeartRateSource = 'blood_pressure' | 'spo2' | 'manual';

export interface HeartRateEntry {
  id: string;
  measuredAt: string; // ISO 8601 (identique à la mesure parente si liée)
  value: number; // BPM
  source: HeartRateSource;
  linkedRecordId: string | null; // ID du doc BloodPressureEntry ou VitalEntry (spo2)
  context?: 'repos' | 'apres_effort' | 'apres_medicament' | 'symptomes' | string;
  symptoms: QuickSymptom[];
  customSymptomIds?: string[];
  symptomSource?: VitalModuleTab;
  note?: string;
  status: StatusLevel; // évalué via PatientProfile.thresholds.heartRate
}

export type VitalType = 'weight' | 'glucose' | 'spo2' | 'temperature';
export type VitalUnit = 'kg' | 'mmol/L' | 'g/L' | '%' | '°C';

export interface VitalEntry {
  id: string;
  type: VitalType;
  measuredAt: string; // ISO 8601
  value: number;
  unit: VitalUnit;
  context?: 'a_jeun' | 'post_prandial' | string;
  symptoms: QuickSymptom[];
  customSymptomIds?: string[];
  symptomSource?: VitalModuleTab;
  note?: string;
  status: StatusLevel;
  aiNote?: string;
}

export interface DailyHealthOverview {
  date: string; // "YYYY-MM-DD"
  status: DailyStatusLevel;
  label: 'Stable' | 'À surveiller' | 'Vigilance' | 'Avis médical';
  trendArrow: 'up' | 'flat' | 'down'; // vs moyenne des 3–4 derniers jours
  keySignals: string[]; // max 3 signaux saillants
  summary: string; // 1–2 phrases générées par l'IA ou le moteur déterministe
}

export type VitalModuleTab = 'bp' | 'glucose' | 'spo2' | 'temperature' | 'weight';
export type RightPanelTab = 'overview' | 'stats';
export type MobileNavTab = 'home' | 'bp' | 'spo2' | 'glucose' | 'temperature' | 'weight';
export type MobileDashboardSlide = 'overview' | 'stats' | 'weekly';

export type PeriodPreset = '7d' | '30d' | '3m' | '1y' | 'all' | 'custom';

export interface PeriodFilter {
  preset: PeriodPreset;
  customStart?: string; // ISO YYYY-MM-DD
  customEnd?: string; // ISO YYYY-MM-DD
}

export interface AppUser {
  uid: string;
  email: string | null;
  displayName?: string | null;
  isLocalMode?: boolean;
}
