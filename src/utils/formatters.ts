import {
  differenceInYears,
  format,
  isToday,
  isYesterday,
  parse,
  parseISO,
  isValid,
} from 'date-fns';
import { frCH } from 'date-fns/locale';
import type {
  BloodPressureContext,
  CustomSymptomItem,
  DailyStatusLevel,
  HeartRateSource,
  QuickSymptom,
  StatusLevel,
  VitalType,
} from '../types';

/**
 * Formate une date ISO en format suisse strict JJ.MM.AAAA (ex: 17.12.2026).
 */
export function formatSwissDate(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? parseISO(isoOrDate) : isoOrDate;
  if (!isValid(date)) return '—';
  return format(date, 'dd.MM.yyyy', { locale: frCH });
}

/**
 * Formate une heure en format suisse HH:mm (ex: 14:30).
 */
export function formatSwissTime(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? parseISO(isoOrDate) : isoOrDate;
  if (!isValid(date)) return '—';
  return format(date, 'HH:mm', { locale: frCH });
}

/**
 * Formate une date et heure complète : "JJ.MM.AAAA à HH:mm".
 */
export function formatSwissDateTime(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? parseISO(isoOrDate) : isoOrDate;
  if (!isValid(date)) return '—';
  return `${format(date, 'dd.MM.yyyy', { locale: frCH })} à ${format(date, 'HH:mm', {
    locale: frCH,
  })}`;
}

/**
 * Formate une date courte pour les axes de graphiques : "JJ.MM".
 */
export function formatShortDayMonth(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? parseISO(isoOrDate) : isoOrDate;
  if (!isValid(date)) return '';
  return format(date, 'dd.MM', { locale: frCH });
}

/**
 * Formate un libellé convivial pour la timeline quotidienne :
 * "Aujourd'hui • 17.12.2026", "Hier • 16.12.2026" ou "Lundi 15.12.2026".
 */
export function formatTimelineDayLabel(yyyyMmDd: string): string {
  const date = parseISO(yyyyMmDd);
  if (!isValid(date)) return yyyyMmDd;
  const swiss = format(date, 'dd.MM.yyyy', { locale: frCH });
  if (isToday(date)) return `Aujourd'hui • ${swiss}`;
  if (isYesterday(date)) return `Hier • ${swiss}`;
  const weekday = format(date, 'EEEE', { locale: frCH });
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized} • ${swiss}`;
}

/**
 * Convertit une date YYYY-MM-DD et une heure HH:mm en ISO 8601.
 */
export function combineDateAndTimeToIso(yyyyMmDd: string, hhMm: string): string {
  const parsed = parse(`${yyyyMmDd} ${hhMm}`, 'yyyy-MM-dd HH:mm', new Date());
  if (!isValid(parsed)) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

/**
 * Calcule l'âge exact en années révolues à partir de la date de naissance ISO.
 */
export function calculateAge(birthDateIso: string, referenceDate: Date = new Date()): number | null {
  if (!birthDateIso) return null;
  const parsed = parseISO(birthDateIso);
  if (!isValid(parsed)) return null;
  const age = differenceInYears(referenceDate, parsed);
  return age >= 0 && age < 130 ? age : null;
}

/**
 * Dictionnaire des symptômes rapides standards en français.
 */
export const QUICK_SYMPTOM_LABELS: Record<QuickSymptom, string> = {
  ras: 'RAS',
  vaseuse_vertige: 'Vaseuse / vertige',
  fatigue: 'Fatiguée',
  essoufflement: 'Essoufflée',
  douleur: 'Douleur',
  autre: 'Autre',
};

export const BP_CONTEXT_LABELS: Record<BloodPressureContext, string> = {
  repos: 'Au repos',
  apres_effort: 'Après effort',
  apres_medicament: 'Après médicament',
  symptomes: 'Lors de symptômes',
};

export const GLUCOSE_CONTEXT_LABELS: Record<string, string> = {
  a_jeun: 'À jeun',
  post_prandial: 'Après repas',
};

export const VITAL_TYPE_LABELS: Record<VitalType, string> = {
  glucose: 'Glycémie',
  spo2: 'SpO2',
  temperature: 'Température',
  weight: 'Poids',
};

export const HEART_RATE_SOURCE_LABELS: Record<HeartRateSource, string> = {
  blood_pressure: 'Tensiomètre',
  spo2: 'Oxymètre',
  manual: 'Manuel',
};

export const STATUS_LABELS: Record<StatusLevel, string> = {
  green: 'Zone confort',
  orange: 'Vigilance',
  red: 'Alerte',
};

export const DAILY_STATUS_LABELS: Record<
  DailyStatusLevel,
  'Stable' | 'À surveiller' | 'Vigilance' | 'Avis médical'
> = {
  stable: 'Stable',
  to_watch: 'À surveiller',
  vigilance: 'Vigilance',
  alert: 'Avis médical',
};

/**
 * Formate la liste des symptômes standards + personnalisés en texte lisible.
 */
export function formatSymptomsList(
  symptoms: QuickSymptom[],
  customSymptomIds: string[] | undefined,
  customCatalog: CustomSymptomItem[] = []
): string {
  const labels: string[] = [];
  for (const s of symptoms) {
    if (s !== 'ras' || (symptoms.length === 1 && (!customSymptomIds || customSymptomIds.length === 0))) {
      labels.push(QUICK_SYMPTOM_LABELS[s] ?? s);
    }
  }
  if (customSymptomIds && customSymptomIds.length > 0) {
    for (const cid of customSymptomIds) {
      const found = customCatalog.find((c) => c.id === cid);
      if (found) labels.push(found.label);
    }
  }
  return labels.length > 0 ? labels.join(', ') : 'RAS';
}

/**
 * Normalise l'affichage d'un numéro de téléphone suisse (+41 XX XXX XX XX).
 */
export function formatSwissPhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+41') && digits.length === 12) {
    return `+41 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 10)} ${digits.slice(10, 12)}`;
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return `+41 ${digits.slice(1, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)}`;
  }
  return phone.trim();
}
