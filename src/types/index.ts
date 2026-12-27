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

export type AccountType = 'organization' | 'independent' | 'private';

export type OrganizationRole = 'admin' | 'manager' | 'caregiver';

export interface AppUser {
  uid: string;
  email: string | null;
  displayName?: string | null;
  accountType: AccountType;
  organizationId?: string | null;
  organizationName?: string | null;
  orgRole?: OrganizationRole | null;
  isLocalMode?: boolean;
}

export interface OrganizationMember {
  id: string;
  email: string;
  displayName: string;
  role: OrganizationRole;
  createdAt?: string;
}

export interface OrganizationInvitation {
  id: string;
  email: string;
  role: OrganizationRole;
  token: string;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAt?: string;
  createdAt?: string;
  inviteUrl?: string;
}

export interface PatientRecord {
  id: string;
  ownerUserId: string;
  organizationId?: string | null;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  trackedVitals: VitalModuleTab[];
  profile: PatientProfile;
  createdAt?: string;
  updatedAt?: string;
}

// ============================================================================
// Modules Ordonnance, Swissmedic, Semainier, Stocks & Rapport d'observance
// ============================================================================

export type IntakeMoment = 'matin' | 'midi' | 'soir' | 'coucher';

export type MedicationFrequency =
  | 'quotidien'
  | 'tous_les_2_jours'
  | 'jours_specifiques'
  | 'hebdomadaire'
  | 'si_besoin';

export interface MedicationDoseSlot {
  moment: IntakeMoment;
  quantite: number;
}

/**
 * Format JSON strict retourné par l'agent IA à l'étape A (extraction ordonnance).
 */
export interface ExtractedMedicationDraft {
  nom: string;
  dosage: string;
  forme: string;
  quantite_boite_prescrite: number | null;
  prises_par_jour: MedicationDoseSlot[];
  instructions_prise: string;
  frequence: string;
  en_reserve: boolean;
  duree_jours: number | null;
}

export interface ExtractedPrescriptionJson {
  medecin: string;
  date_emission: string; // YYYY-MM-DD
  portee: string; // défaut "1 traitement"
  medicaments: ExtractedMedicationDraft[];
}

/**
 * Référentiel local Swissmedic (emballages autorisés en Suisse).
 */
export interface SwissmedicPackItem {
  gtin: string; // EAN-13 / GTIN-13 (ex: 7680...)
  authNumber?: string;
  nom: string;
  dosage: string;
  forme: string;
  taille_emballage: number;
  unite: string;
  titulaire?: string;
}

export interface PrescriptionMedication {
  id: string;
  nom: string;
  dosage: string;
  forme: string;
  gtin?: string;
  taille_emballage: number;
  stock_initial: number;
  stock_actuel: number;
  prises_par_jour: MedicationDoseSlot[];
  instructions_prise?: string;
  frequence: MedicationFrequency;
  /** Jours de la semaine (1 = Lundi ... 7 = Dimanche) si frequence = jours_specifiques ou hebdomadaire */
  jours_semaine?: number[];
  en_reserve: boolean;
  seuil_alerte_reserve?: number;
  duree_jours?: number | null;
  active: boolean;
}

export type PrescriptionStatus = 'active' | 'archived';

export interface Prescription {
  id: string;
  medecin: string;
  date_emission: string; // YYYY-MM-DD
  portee: string; // "1 traitement" par défaut, ou "Renouvelable N fois", etc.
  status: PrescriptionStatus;
  sourceFileName?: string;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  archivedAt?: string; // ISO 8601
  medicaments: PrescriptionMedication[];
}

export interface MedicationIntakeLog {
  id: string;
  prescriptionId: string;
  medicationId: string;
  medicationName: string;
  dosage: string;
  date: string; // YYYY-MM-DD
  moment: IntakeMoment;
  quantite: number;
  en_reserve: boolean;
  takenAt: string; // ISO 8601 horodatage exact de la prise
  note?: string;
}

export interface StockNotificationSettings {
  enabled: boolean;
  email: string;
  /** Délai d'alerte avant rupture pour les traitements réguliers (par défaut 6 jours, J-5 à J-7) */
  alertDaysBeforeRunout: number;
  /** Seuil fixe par défaut pour les traitements en réserve / si besoin (ex: < 4 unités) */
  reserveLowThreshold: number;
  updatedAt?: string;
}

export type ObservanceLevel =
  | 'Traitement bien pris'
  | 'Pris avec quelques écarts'
  | 'Pris avec beaucoup d’écarts'
  | 'Mal pris ou pas pris du tout';

export interface DetailedObservanceRow {
  id: string;
  date: string; // YYYY-MM-DD
  moment: IntakeMoment;
  medicationName: string;
  dosage: string;
  quantite: number;
  status: 'Pris' | 'Non pris' | 'En réserve';
  takenAt?: string; // ISO 8601
  deviationLabel?: string;
  instructions?: string;
}

export interface ObservanceSyntheticReport {
  level: ObservanceLevel;
  adherenceRatePercent: number;
  totalExpected: number;
  totalTaken: number;
  summary: string;
  attentionPoints: string[];
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  usedAi: boolean;
}
