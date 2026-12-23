import { format } from 'date-fns';
import type {
  DetailedObservanceRow,
  ExtractedMedicationDraft,
  ExtractedPrescriptionJson,
  IntakeMoment,
  MedicationDoseSlot,
  ObservanceLevel,
  ObservanceSyntheticReport,
  PatientProfile,
} from '../types';
import { calculateAge } from '../utils/formatters';

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY?.trim() || '';
const GEMINI_MODEL = import.meta.env.VITE_GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

const isGeminiConfigured = Boolean(
  GEMINI_API_KEY && !GEMINI_API_KEY.startsWith('your_')
);

const VALID_MOMENTS: IntakeMoment[] = ['matin', 'midi', 'soir', 'coucher'];

const VALID_OBSERVANCE_LEVELS: ObservanceLevel[] = [
  'Traitement bien pris',
  'Pris avec quelques écarts',
  'Pris avec beaucoup d’écarts',
  'Mal pris ou pas pris du tout',
];

const FORBIDDEN_ADVICE_REGEX =
  /\b(augmenter la dose|diminuer la dose|arrêter le traitement|modifier le traitement|doubler la dose|je diagnostique|prescris)\b/i;

const EXTRACTION_SYSTEM_PROMPT = `Tu es un assistant d'extraction documentaire médicale en Suisse (Canton de Vaud).
MISSION : Extraire UNIQUEMENT ce qui est explicitement lisible sur l'ordonnance médicale (PDF ou photo) au format JSON strict.

RÈGLES CRITIQUES DE SÉCURITÉ :
1. NE JAMAIS deviner ni inventer la taille d'une boîte (quantite_boite_prescrite). Si le nombre de comprimés/unités par boîte n'est PAS écrit explicitement sur l'ordonnance (ex: "16 cpr", "30 comprimés", "100 pces"), retourne impérativement null pour "quantite_boite_prescrite".
2. Si la portée de l'ordonnance (durée ou "renouvelable N fois") n'est pas mentionnée, retourne impérativement "1 traitement" pour "portee".
3. Extraire le nom du médecin prescripteur ("medecin") et la date d'émission ("date_emission" au format YYYY-MM-DD).
4. Extraire les consignes de prise ("instructions_prise", ex: "Avant le repas", "Au milieu du repas", "À jeun", "Avec un grand verre d'eau").
5. Pour "prises_par_jour", n'utiliser que les moments autorisés : "matin", "midi", "soir", "coucher".
6. Si le médicament est prescrit "si besoin", "en réserve" ou "au besoin", mettre "en_reserve": true et "frequence": "si_besoin".
7. Ne jamais poser de diagnostic ni conseiller de modifier un traitement.

SCHÉMA JSON STRICT ATTENDU :
{
  "medecin": "Dr. ...",
  "date_emission": "YYYY-MM-DD",
  "portee": "1 traitement",
  "medicaments": [
    {
      "nom": "Co-Dafalgan",
      "dosage": "500mg/30mg",
      "forme": "comprimé effervescent",
      "quantite_boite_prescrite": null,
      "prises_par_jour": [
        { "moment": "matin", "quantite": 1 },
        { "moment": "soir", "quantite": 1 }
      ],
      "instructions_prise": "Au milieu du repas",
      "frequence": "quotidien",
      "en_reserve": false,
      "duree_jours": null
    }
  ]
}`;

const OBSERVANCE_SYSTEM_PROMPT = `Tu es un assistant de suivi d'observance médicamenteuse à domicile en Suisse (Canton de Vaud).
MISSION : Rédiger une vue synthétique claire, bienveillante et accessible pour le patient et ses proches (non professionnels de santé).

RÈGLES IMPÉRATIVES :
1. Réponds exclusivement en français et en JSON strict :
   {
     "level": "Traitement bien pris" | "Pris avec quelques écarts" | "Pris avec beaucoup d’écarts" | "Mal pris ou pas pris du tout",
     "summary": "2 à 3 phrases claires et bienveillantes résumant l'observance globale.",
     "attentionPoints": ["Point concret 1", "Point concret 2"]
   }
2. INTERDICTION ABSOLUE de poser un diagnostic ou de suggérer une modification de traitement ou de posologie.
3. Mets en lumière les tendances concrètes observables : oublis fréquents sur une plage horaire (ex: soir), décalages d'horaires réguliers, ou recours aux médicaments en réserve.
4. Maximum 4 points dans "attentionPoints".`;

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}

function normalizeMoment(raw: string): IntakeMoment | null {
  const norm = raw.toLowerCase().trim();
  if (norm.includes('matin') || norm.includes('lever') || norm.includes('dej')) return 'matin';
  if (norm.includes('midi')) return 'midi';
  if (norm.includes('soir') || norm.includes('diner') || norm.includes('souper')) return 'soir';
  if (norm.includes('couch') || norm.includes('nuit')) return 'coucher';
  return VALID_MOMENTS.includes(norm as IntakeMoment) ? (norm as IntakeMoment) : null;
}

function sanitizeExtractedPrescription(
  raw: Partial<ExtractedPrescriptionJson> | null | undefined
): ExtractedPrescriptionJson {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const rawDate = typeof raw?.date_emission === 'string' ? raw.date_emission.trim() : '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayStr;

  const portee =
    typeof raw?.portee === 'string' && raw.portee.trim().length > 0
      ? raw.portee.trim()
      : '1 traitement';

  const rawMeds = Array.isArray(raw?.medicaments) ? raw.medicaments : [];
  const medicaments: ExtractedMedicationDraft[] = rawMeds
    .filter((m) => m && typeof m.nom === 'string' && m.nom.trim().length > 0)
    .map((m) => {
      const slots: MedicationDoseSlot[] = Array.isArray(m.prises_par_jour)
        ? m.prises_par_jour
            .map((slot) => {
              const moment = normalizeMoment(String(slot?.moment ?? ''));
              const quantite = Number(slot?.quantite);
              if (!moment || !Number.isFinite(quantite) || quantite <= 0) return null;
              return { moment, quantite };
            })
            .filter((s): s is MedicationDoseSlot => s !== null)
        : [];

      const boxQty =
        typeof m.quantite_boite_prescrite === 'number' &&
        Number.isFinite(m.quantite_boite_prescrite) &&
        m.quantite_boite_prescrite > 0
          ? Math.round(m.quantite_boite_prescrite)
          : null;

      const duree =
        typeof m.duree_jours === 'number' &&
        Number.isFinite(m.duree_jours) &&
        m.duree_jours > 0
          ? Math.round(m.duree_jours)
          : null;

      const enReserve = Boolean(m.en_reserve);

      return {
        nom: m.nom.trim(),
        dosage: typeof m.dosage === 'string' ? m.dosage.trim() : '',
        forme: typeof m.forme === 'string' ? m.forme.trim() : 'comprimé',
        quantite_boite_prescrite: boxQty,
        prises_par_jour:
          slots.length > 0
            ? slots
            : enReserve
              ? [{ moment: 'matin', quantite: 1 }]
              : [{ moment: 'matin', quantite: 1 }],
        instructions_prise:
          typeof m.instructions_prise === 'string' ? m.instructions_prise.trim() : '',
        frequence:
          typeof m.frequence === 'string' && m.frequence.trim().length > 0
            ? m.frequence.trim()
            : enReserve
              ? 'si_besoin'
              : 'quotidien',
        en_reserve: enReserve,
        duree_jours: duree,
      };
    });

  return {
    medecin:
      typeof raw?.medecin === 'string' && raw.medecin.trim().length > 0
        ? raw.medecin.trim()
        : '',
    date_emission: validDate,
    portee,
    medicaments,
  };
}

/**
 * Crée une ébauche vierge prête pour la saisie manuelle / vérification humaine (Étape C).
 */
export function createBlankPrescriptionDraft(): ExtractedPrescriptionJson {
  return {
    medecin: '',
    date_emission: format(new Date(), 'yyyy-MM-dd'),
    portee: '1 traitement',
    medicaments: [
      {
        nom: '',
        dosage: '',
        forme: 'comprimé',
        quantite_boite_prescrite: null,
        prises_par_jour: [{ moment: 'matin', quantite: 1 }],
        instructions_prise: '',
        frequence: 'quotidien',
        en_reserve: false,
        duree_jours: null,
      },
    ],
  };
}

/**
 * Étape A : Soumet un ou plusieurs fichiers (PDF, JPG, PNG) à Gemini pour extraction JSON stricte.
 * En cas d'absence de clé API ou d'erreur réseau, retourne une ébauche éditable pour ne jamais bloquer l'utilisateur.
 */
export async function extractPrescriptionFromFiles(files: File[]): Promise<{
  data: ExtractedPrescriptionJson;
  usedAi: boolean;
  warning?: string;
}> {
  if (files.length === 0) {
    return {
      data: createBlankPrescriptionDraft(),
      usedAi: false,
      warning: 'Aucun fichier fourni. Vous pouvez saisir l’ordonnance manuellement.',
    };
  }

  if (!isGeminiConfigured) {
    return {
      data: createBlankPrescriptionDraft(),
      usedAi: false,
      warning:
        'Clé API Gemini absente (mode local). Complétez les informations ci-dessous puis vérifiez chaque conditionnement avant validation.',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const inlineParts = await Promise.all(
      files.slice(0, 4).map(async (file) => {
        const base64 = await fileToBase64(file);
        const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
        return {
          inlineData: {
            mimeType,
            data: base64,
          },
        };
      })
    );

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: EXTRACTION_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: 'Extrais uniquement les informations lisibles sur cette ordonnance médicale au format JSON strict. Ne devine jamais la taille de boîte si elle n’est pas écrite.',
              },
              ...inlineParts,
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Erreur Gemini (${response.status})`);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Réponse IA vide');
    }

    const parsed = JSON.parse(rawText) as Partial<ExtractedPrescriptionJson>;
    const sanitized = sanitizeExtractedPrescription(parsed);

    if (sanitized.medicaments.length === 0) {
      return {
        data: {
          ...sanitized,
          medicaments: createBlankPrescriptionDraft().medicaments,
        },
        usedAi: true,
        warning:
          'Aucun médicament n’a pu être lu automatiquement. Vérifiez l’image ou complétez manuellement ci-dessous.',
      };
    }

    return { data: sanitized, usedAi: true };
  } catch {
    return {
      data: createBlankPrescriptionDraft(),
      usedAi: false,
      warning:
        'Analyse IA momentanément indisponible. Vous pouvez renseigner et valider l’ordonnance manuellement ci-dessous.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Vue synthétique du rapport de traitement enrichie par Gemini (avec repli déterministe garanti).
 */
export async function generateSyntheticObservanceWithGemini(
  baseline: ObservanceSyntheticReport,
  rows: DetailedObservanceRow[],
  profile: PatientProfile
): Promise<ObservanceSyntheticReport> {
  if (!isGeminiConfigured || baseline.totalExpected === 0) {
    return baseline;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const age = calculateAge(profile.birthDate);
    const compactRows = rows.slice(-80).map((r) => ({
      date: r.date,
      plage: r.moment,
      medicament: `${r.medicationName} ${r.dosage}`.trim(),
      statut: r.status,
      heureReelle: r.takenAt ? format(new Date(r.takenAt), 'HH:mm') : null,
      ecart: r.deviationLabel ?? null,
      instructions: r.instructions ?? null,
    }));

    const prompt = `Voici les données d'observance médicamenteuse sur la période du ${baseline.periodStart} au ${baseline.periodEnd} :
Patiente : ${profile.firstName} ${profile.lastName}${age ? ` (${age} ans)` : ''}.
Bilan déterministe de référence :
- Prises prévues : ${baseline.totalExpected}
- Prises validées : ${baseline.totalTaken}
- Taux d'observance : ${baseline.adherenceRatePercent}%
- Niveau suggéré : ${baseline.level}

Historique détaillé (max 80 lignes récentes) :
${JSON.stringify(compactRows)}

Génère le JSON strict de synthèse bienveillante pour la patiente et ses proches.`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: OBSERVANCE_SYSTEM_PROMPT }],
        },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) return baseline;

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return baseline;

    const parsed = JSON.parse(rawText) as {
      level?: string;
      summary?: string;
      attentionPoints?: unknown;
    };

    const level: ObservanceLevel = VALID_OBSERVANCE_LEVELS.includes(
      parsed.level as ObservanceLevel
    )
      ? (parsed.level as ObservanceLevel)
      : baseline.level;

    const rawSummary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    const summary =
      rawSummary && !FORBIDDEN_ADVICE_REGEX.test(rawSummary)
        ? rawSummary
        : baseline.summary;

    const rawPoints = Array.isArray(parsed.attentionPoints)
      ? parsed.attentionPoints
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .filter((p) => !FORBIDDEN_ADVICE_REGEX.test(p))
          .slice(0, 4)
      : [];

    return {
      ...baseline,
      level,
      summary,
      attentionPoints: rawPoints.length > 0 ? rawPoints : baseline.attentionPoints,
      generatedAt: new Date().toISOString(),
      usedAi: true,
    };
  } catch {
    return baseline;
  } finally {
    clearTimeout(timeout);
  }
}
