import type {
  AiAnalysisResult,
  AiDriver,
  BloodPressureEntry,
  DailyHealthOverview,
  HeartRateEntry,
  PatientProfile,
  StatusLevel,
  VitalEntry,
} from '../types';
import {
  calculateAge,
  formatSymptomsList,
  HEART_RATE_SOURCE_LABELS,
} from '../utils/formatters';
import { buildCorrelatedVitalsPayload } from './evaluationEngine';

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY?.trim() || '';
const GEMINI_MODEL = import.meta.env.VITE_GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

export const isGeminiConfigured = Boolean(
  GEMINI_API_KEY && !GEMINI_API_KEY.startsWith('your_')
);

/**
 * Motifs interdits (garde-fou médical strict contre tout conseil de posologie ou diagnostic).
 */
const FORBIDDEN_MEDICATION_REGEX =
  /\b(augmenter la dose|diminuer la dose|arrêter le traitement|modifier le traitement|doubler la dose|prendre un comprimé|posologie|je diagnostique)\b/i;

function sanitizeMedicalText(text: string, fallback: string): string {
  const cleaned = text.trim();
  if (!cleaned || FORBIDDEN_MEDICATION_REGEX.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

function buildPatientContextSummary(profile: PatientProfile): string {
  const age = calculateAge(profile.birthDate);
  return JSON.stringify(
    {
      patiente: `${profile.firstName} ${profile.lastName}`,
      age: age ? `${age} ans` : 'Née en 1953',
      tailleCm: profile.heightCm,
      poidsReferenceKg: profile.referenceWeightKg,
      datePoidsReference: profile.referenceWeightDate ?? 'non renseignée',
      tabagisme: `${profile.smokingStatus ?? ''} (${profile.smokingNote ?? ''})`,
      activite: profile.activityLevel,
      antecedents: profile.conditions ?? [],
      pointsDeVigilanceClinique: profile.clinicalNotes,
      seuilsPersonnalises: profile.thresholds,
      uniteGlycemie: profile.glucoseUnit,
      reglesPoids: profile.weightAlertRules,
    },
    null,
    2
  );
}

const SYSTEM_INSTRUCTION = `Tu es un assistant de surveillance clinique à domicile en Suisse (Canton de Vaud).
RÈGLES IMPÉRATIVES :
1. Réponds exclusivement en français (sobre, factuel, bienveillant) et en JSON strict conforme au schéma demandé.
2. INTERDICTION ABSOLUE de poser un diagnostic médical ou de suggérer une modification de posologie médicamenteuse (ne jamais dire d'augmenter, réduire, prendre ou arrêter un médicament).
3. Tiens compte des spécificités de la patiente : mauvaise tolérance aux baisses de tension (sensation vaseuse même si la valeur paraît "normale" pour un adulte jeune), mauvaise tolérance à l'hypoglycémie, et surveillance du poids (+1 à +2 kg sur 2-3 jours = vigilance rétention d'eau cardio-rénale).
4. Commente sobrement les corrélations physiologiques pertinentes lorsqu'elles se présentent :
   - Hausse du pouls (BPM) concomitante à une baisse de SpO₂ (< 94 %) : signaler une compensation cardiaque possible à surveiller au repos (et avis médical si SpO₂ < 90 % ou malaise).
   - Baisse isolée de SpO₂ avec pouls parfaitement calme et normal : suggérer de vérifier la pose de l'oxymètre et la chaleur des doigts avant de recontrôler.
   - Variation conjointe Tension ↔ BPM.
5. "shortLabel" ne doit pas dépasser 6 mots. "explanation" fait 1 à 2 phrases factuelles maximum.`;

async function callGeminiJson<T>(prompt: string): Promise<T | null> {
  if (!isGeminiConfigured) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    return JSON.parse(rawText) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const VALID_DRIVERS: AiDriver[] = ['systolic', 'diastolic', 'heartRate', 'trend', 'symptom'];
const VALID_STATUSES: StatusLevel[] = ['green', 'orange', 'red'];

/**
 * Analyse hybride d'une saisie de Pression Artérielle & Pouls via Gemini,
 * enrichie avec les paires corrélées (Tension + BPM, SpO₂ + BPM) et la tendance BPM unifiée.
 */
export async function analyzeBloodPressureWithGemini(
  entry: BloodPressureEntry,
  profile: PatientProfile,
  recentBpEntries: BloodPressureEntry[],
  recentWeightEntries: VitalEntry[],
  recentVitalEntries: VitalEntry[] = [],
  recentHeartRates: HeartRateEntry[] = [],
  linkedHeartRateValue?: number
): Promise<AiAnalysisResult> {
  const effectiveHr = linkedHeartRateValue ?? entry.heartRate;

  const fallback: AiAnalysisResult = entry.aiAnalysis ?? {
    status: entry.globalStatus,
    drivers: [],
    shortLabel: 'Mesure enregistrée',
    explanation:
      typeof effectiveHr === 'number'
        ? `Tension ${entry.systolic}/${entry.diastolic} mmHg, pouls ${effectiveHr} bpm.`
        : `Tension ${entry.systolic}/${entry.diastolic} mmHg.`,
    suggestedAction: 'Poursuivre le suivi habituel.',
  };

  if (!isGeminiConfigured) return fallback;

  const correlated = buildCorrelatedVitalsPayload(
    recentBpEntries.slice(0, 6),
    recentVitalEntries.slice(0, 10),
    recentHeartRates.slice(0, 12),
    profile
  );

  const last7dWeights = recentWeightEntries.slice(0, 7).map((w) => ({
    date: w.measuredAt,
    kg: w.value,
  }));

  const hrPromptLine =
    typeof effectiveHr === 'number'
      ? `${effectiveHr} bpm (statut déterministe : ${entry.fieldStatuses.heartRate ?? 'green'}, source : Tensiomètre)`
      : 'non mesuré';

  const prompt = `Profil patiente :
${buildPatientContextSummary(profile)}

Nouvelle mesure de pression artérielle :
- Date/Heure : ${entry.measuredAt}
- Systolique : ${entry.systolic} mmHg (statut déterministe : ${entry.fieldStatuses.systolic})
- Diastolique : ${entry.diastolic} mmHg (statut déterministe : ${entry.fieldStatuses.diastolic})
- Pouls : ${hrPromptLine}
- Contexte : ${entry.context ?? 'non précisé'}
- Symptômes : ${formatSymptomsList(entry.symptoms, entry.customSymptomIds, profile.customSymptoms)}
- Note libre : ${entry.note ?? 'aucune'}
- Statut global déterministe : ${entry.globalStatus}

Constantes corrélées récentes (Tension ↔ BPM, SpO₂ ↔ BPM et tendance globale BPM unifiée) :
${JSON.stringify(correlated)}

Poids des 7 derniers jours :
${JSON.stringify(last7dWeights)}

Retourne strictement ce JSON :
{
  "status": "green" | "orange" | "red",
  "drivers": ["systolic" | "diastolic" | "heartRate" | "trend" | "symptom"],
  "shortLabel": "string (max 6 mots)",
  "explanation": "string (1 à 2 phrases factuelles incluant toute corrélation Tension/SpO2/BPM pertinente)",
  "suggestedAction": "string (action de surveillance prudente sans aucun conseil médicamenteux)"
}`;

  const parsed = await callGeminiJson<Partial<AiAnalysisResult>>(prompt);
  if (!parsed || typeof parsed !== 'object') return fallback;

  const drivers = Array.isArray(parsed.drivers)
    ? parsed.drivers.filter((d): d is AiDriver => VALID_DRIVERS.includes(d as AiDriver))
    : fallback.drivers;

  const shortWords =
    typeof parsed.shortLabel === 'string'
      ? parsed.shortLabel.trim().split(/\s+/).slice(0, 6).join(' ')
      : fallback.shortLabel;

  return {
    status: VALID_STATUSES.includes(parsed.status as StatusLevel)
      ? (parsed.status as StatusLevel)
      : entry.globalStatus,
    drivers: drivers.length > 0 ? drivers : fallback.drivers,
    shortLabel: sanitizeMedicalText(shortWords, fallback.shortLabel),
    explanation: sanitizeMedicalText(
      typeof parsed.explanation === 'string' ? parsed.explanation : '',
      fallback.explanation
    ),
    suggestedAction: sanitizeMedicalText(
      typeof parsed.suggestedAction === 'string' ? parsed.suggestedAction : '',
      fallback.suggestedAction
    ),
  };
}

/**
 * Analyse hybride d'une constante (Poids, Glycémie, SpO2 + BPM oxymètre, Température) via Gemini.
 */
export async function analyzeVitalWithGemini(
  entry: VitalEntry,
  profile: PatientProfile,
  recentSameType: VitalEntry[],
  recentWeights: VitalEntry[],
  recentBpEntries: BloodPressureEntry[] = [],
  allRecentVitals: VitalEntry[] = [],
  recentHeartRates: HeartRateEntry[] = [],
  linkedHeartRateValue?: number
): Promise<string> {
  const fallback = entry.aiNote ?? 'Mesure enregistrée.';
  if (!isGeminiConfigured) return fallback;

  const last5 = recentSameType
    .filter((e) => e.id !== entry.id)
    .slice(0, 5)
    .map((e) => ({ date: e.measuredAt, value: e.value, unit: e.unit, context: e.context }));

  const correlated = buildCorrelatedVitalsPayload(
    recentBpEntries.slice(0, 5),
    allRecentVitals.slice(0, 10),
    recentHeartRates.slice(0, 12),
    profile
  );

  const linkedBpmSection =
    entry.type === 'spo2'
      ? `- Pouls concomitant à l'oxymètre : ${
          typeof linkedHeartRateValue === 'number'
            ? `${linkedHeartRateValue} bpm`
            : 'non renseigné'
        }\n`
      : '';

  const prompt = `Profil patiente :
${buildPatientContextSummary(profile)}

Nouvelle mesure (${entry.type}) :
- Date/Heure : ${entry.measuredAt}
- Valeur : ${entry.value} ${entry.unit}
${linkedBpmSection}- Contexte : ${entry.context ?? 'non précisé'}
- Symptômes : ${formatSymptomsList(entry.symptoms, entry.customSymptomIds, profile.customSymptoms)}
- Note : ${entry.note ?? 'aucune'}
- Statut déterministe : ${entry.status}

Historique récent de cette constante (3-5 dernières mesures) : ${JSON.stringify(last5)}
Paires corrélées (SpO₂ ↔ BPM, Tension ↔ BPM) et tendance BPM unifiée : ${JSON.stringify(correlated)}
Poids sur 7 jours : ${JSON.stringify(recentWeights.slice(0, 7).map((w) => ({ date: w.measuredAt, kg: w.value })))}

Retourne strictement ce JSON :
{
  "status": "green" | "orange" | "red",
  "shortLabel": "string (max 6 mots)",
  "explanation": "string (1 phrase factuelle commentant notamment la corrélation SpO2/BPM si applicable)",
  "suggestedAction": "string (1 conseil de surveillance sobre sans posologie ni diagnostic)"
}`;

  const parsed = await callGeminiJson<{
    explanation?: string;
    suggestedAction?: string;
  }>(prompt);

  if (!parsed || typeof parsed.explanation !== 'string') return fallback;

  const combined = parsed.suggestedAction
    ? `${parsed.explanation.trim()} ${parsed.suggestedAction.trim()}`
    : parsed.explanation.trim();

  return sanitizeMedicalText(combined, fallback);
}

/**
 * Enrichit optionnellement le résumé quotidien de 1–2 phrases avec Gemini,
 * en incluant les corrélations SpO₂ ↔ BPM, Tension ↔ BPM et les sources de pouls.
 */
export async function enrichDailySummaryWithGemini(
  overview: DailyHealthOverview,
  dayBp: BloodPressureEntry[],
  dayVitals: VitalEntry[],
  profile: PatientProfile,
  dayHeartRates: HeartRateEntry[] = []
): Promise<string> {
  if (!isGeminiConfigured) return overview.summary;

  const correlatedDay = buildCorrelatedVitalsPayload(
    dayBp,
    dayVitals,
    dayHeartRates,
    profile
  );

  const prompt = `Profil patiente :
${buildPatientContextSummary(profile)}

Journée du ${overview.date} (niveau déterministe : ${overview.label}, tendance : ${overview.trendArrow}) :
- Signaux clés : ${JSON.stringify(overview.keySignals)}
- Synthèse corrélée du jour (SpO₂ + BPM, Tension + BPM, tendance BPM) : ${JSON.stringify(correlatedDay)}
- Fréquences cardiaques unifiées du jour : ${JSON.stringify(
    dayHeartRates.map((h) => ({
      bpm: h.value,
      source: HEART_RATE_SOURCE_LABELS[h.source],
      status: h.status,
      time: h.measuredAt,
    }))
  )}
- Autres constantes du jour : ${JSON.stringify(
    dayVitals
      .filter((v) => v.type !== 'spo2')
      .map((v) => ({
        type: v.type,
        value: v.value,
        unit: v.unit,
        symptoms: v.symptoms,
        note: v.note,
      }))
  )}

Retourne strictement ce JSON :
{
  "summary": "Résumé apaisant, clair et factuel en 1 à 2 phrases maximum pour la famille et l'infirmière CMS, commentant les corrélations éventuelles sans diagnostic ni conseil de médicament."
}`;

  const parsed = await callGeminiJson<{ summary?: string }>(prompt);
  if (!parsed || typeof parsed.summary !== 'string') return overview.summary;
  return sanitizeMedicalText(parsed.summary, overview.summary);
}
