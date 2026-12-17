# Prompt Maître — Application SaaS « Vitals » (Google Antigravity IDE)

## 1. Rôle & Mission

Agis comme un architecte logiciel Senior Full-Stack (React, TypeScript, Tailwind CSS, Firebase, Capacitor) et expert UX/UI médical.

Crée de zéro l'application web et mobile SaaS **Vitals**, entièrement en **français** (localisation Suisse / Canton de Vaud : dates `JJ.MM.AAAA`, heure `HH:mm`, téléphones `+41 ...`), responsive (smartphone, tablette, desktop de toutes tailles).

- **Dossier cible :** `D:\Takk\App\Vitals`
- **Nom de l'application :** `Vitals`

> **Avertissement médical obligatoire :** L'application et l'agent IA servent uniquement à la surveillance et au suivi d'évolution. Ils ne posent aucun diagnostic et ne modifient aucun traitement. Afficher cet avertissement de façon sobre dans l'UI et dans l'export PDF.

---

## 2. Stack Technique & Exigences de Qualité

| Domaine | Technologie / Exigence |
| :--- | :--- |
| **Framework** | React.js (Vite) + Capacitor (`@capacitor/core`, `@capacitor/cli`) prêt pour mobile |
| **Langage** | TypeScript (mode strict, fonctionnalités modernes) |
| **Styling** | Tailwind CSS avec **Thème Clair** (sobre, lumineux) et **Mode Sombre** (persisté dans `localStorage`) |
| **Authentification** | Firebase Authentication (e-mail + mot de passe) |
| **Base de données** | Cloud Firestore (temps réel) avec règles de sécurité strictes (`firestore.rules`) |
| **Hébergement** | Firebase Hosting (`firebase.json`) |
| **Icônes & Graphiques** | `lucide-react`, `recharts` (SVG nets pour écran et PDF) |
| **Dates & Exports** | `date-fns` (locale `fr-CH`), `jspdf` / HTML imprimable A4 1 page stricte, `xlsx` (Excel/CSV) |

### Standards de développement
- **Organisation :** fichiers classés dans les dossiers appropriés.
- **Modularité :** composants réutilisables, hooks personnalisés, services découplés.
- **Propreté & Modernité :** bonnes pratiques React/TypeScript, zéro code mort.
- **Sécurité :** règles Firestore restrictives, aucune clé API codée en dur (`.env.example` fourni).
- **Performance & Maintenabilité :** code lisible, typage strict, documentation JSDoc sur la logique métier.
- **Testabilité :** tests unitaires prêts (Vitest) pour le moteur d'évaluation déterministe et la détection de tendances.

---

## 3. Structure de Dossiers

```text
D:\Takk\App\Vitals
├── docs/
│   ├── FIREBASE_SETUP.md        # Configuration Firebase Auth, Firestore, Rules, Hosting
│   └── GIT_SETUP.md             # Configuration Git et workflow
├── src/
│   ├── components/
│   │   ├── layout/              # Header, UserMenu, MobileBottomNav, DesktopSplitLayout, Footer
│   │   ├── common/              # DatePicker, TimePicker, SymptomChips, StatusBadge, ThresholdBar
│   │   ├── vitals/              # Modules de saisie & historique (5 constantes)
│   │   ├── overview/            # Timeline « État général du jour »
│   │   ├── stats/               # Graphiques interactifs & filtres de période
│   │   ├── settings/            # Écran « Profil & Réglages patiente » (5 sections)
│   │   └── export/              # Générateur PDF A4 (1 page) & Export Excel/CSV
│   ├── config/
│   │   ├── firebase.ts
│   │   └── defaultPatient.ts    # Profil & seuils par défaut suggérés
│   ├── hooks/
│   │   ├── useAuth.ts
│   │   ├── usePatientProfile.ts
│   │   ├── useVitals.ts
│   │   └── useTheme.ts
│   ├── services/
│   │   ├── authService.ts
│   │   ├── firestoreService.ts
│   │   ├── evaluationEngine.ts  # Évaluation déterministe + règles de tendances
│   │   ├── geminiService.ts     # Appel IA Gemini (JSON structuré strict)
│   │   └── exportService.ts     # Export PDF A4 1 page + Excel/CSV
│   ├── types/
│   │   └── index.ts             # Modèles TypeScript complets
│   ├── utils/
│   │   ├── formatters.ts        # Formatage fr-CH
│   │   └── validators.ts        # Validation des seuils
│   ├── App.tsx
│   └── main.tsx
├── firestore.rules
├── firebase.json
├── .env.example
└── package.json
```

---

## 4. Modèles de Données (`src/types/index.ts`)

```ts
export type StatusLevel = 'green' | 'orange' | 'red';
export type DailyStatusLevel = 'stable' | 'to_watch' | 'vigilance' | 'alert';

export interface ThresholdRange {
  greenMin: number;
  greenMax: number;
  orangeLowMin: number;   // [orangeLowMin, greenMin[ = orange bas
  orangeHighMax: number;  // ]greenMax, orangeHighMax] = orange haut
  // < orangeLowMin ou > orangeHighMax = red
}

export interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;          // format +41 ...
  isPrimary: boolean;
}

export interface CareTeamMember {
  id: string;
  role: 'Médecin traitant' | 'Cardiologue' | 'Néphrologue' | 'Infirmière CMS' | 'Pharmacie' | 'Autre';
  name: string;
  facility?: string;
  phone?: string;
  addressOrEmail?: string;
}

export interface PatientProfile {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string;      // ISO "1953-02-24"
  gender?: 'F' | 'M' | 'Autre';
  heightCm: number;       // 149 (< 150 cm)
  referenceWeightKg: number; // 51
  bloodType?: string;     // "Inconnu" | "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-"
  allergies: string[];
  smokingStatus?: 'Non-fumeuse' | 'Ancienne fumeuse' | 'Fumeuse active';
  smokingNote?: string;
  activityLevel?: 'Très sédentaire / < 1000 pas/j' | 'Faible' | 'Modérée' | 'Active';
  activityNote?: string;
  clinicalNotes: string[];
  customSymptoms: { id: string; label: string }[];
  emergencyContacts: EmergencyContact[];
  careTeam: CareTeamMember[];
  thresholds: {
    systolic: ThresholdRange;    // défaut : green 120–145 | orange 105–119 & 146–160
    diastolic: ThresholdRange;   // défaut : green 70–89   | orange 60–69 & 90–99
    heartRate: ThresholdRange;   // défaut : green 60–95   | orange 55–59 & 96–110
    glucose: ThresholdRange;     // mmol/L ou g/L (configurable, protéger la zone basse)
    spo2: ThresholdRange;        // défaut : green 94–100  | orange 90–93 | red < 90
    temperature: ThresholdRange; // défaut : green 36.2–37.4
  };
  glucoseUnit: 'mmol/L' | 'g/L';
  weightAlertRules: {
    acceptableDeltaKg: number;   // ex. 1.0 kg autour du poids de référence
    rapidGainKg: number;         // ex. 1.5 kg
    rapidGainDays: number;       // ex. 3 jours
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

export interface BloodPressureEntry {
  id: string;
  measuredAt: string; // ISO 8601
  systolic: number;
  diastolic: number;
  heartRate: number;
  context?: 'repos' | 'apres_effort' | 'apres_medicament' | 'symptomes';
  symptoms: QuickSymptom[];
  note?: string;
  fieldStatuses: {
    systolic: StatusLevel;
    diastolic: StatusLevel;
    heartRate: StatusLevel;
  };
  globalStatus: StatusLevel; // règle du pire statut
  aiAnalysis?: {
    drivers: Array<'systolic' | 'diastolic' | 'heartRate' | 'trend' | 'symptom'>;
    shortLabel: string;      // max 6 mots
    explanation: string;     // 1–2 phrases factuelles
    suggestedAction: string; // ex. recontrôler dans 15 min, contacter le médecin si malaise
  };
}

export interface VitalEntry {
  id: string;
  type: 'weight' | 'glucose' | 'spo2' | 'temperature';
  measuredAt: string; // ISO 8601
  value: number;
  unit: 'kg' | 'mmol/L' | 'g/L' | '%' | '°C';
  context?: 'a_jeun' | 'post_prandial' | string;
  symptoms: QuickSymptom[];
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
  summary: string;      // 1–2 phrases générées par l'IA
}
```

### Profil par défaut (`src/config/defaultPatient.ts`)
- Dame née le `24.02.1953`, taille `< 150 cm` (`149 cm`), poids de référence `~51 kg`.
- Tabagisme chronique (longtemps Marlboro rouges), très sédentaire (`< 1000 pas/j`).
- Léger diabète (mauvaise tolérance à l'hypoglycémie).
- Petite insuffisance cardiaque, insuffisance rénale (légère à modérée).
- Tension habituelle légèrement élevée et mauvaise tolérance (sensation vaseuse) lorsque la tension baisse trop.

---

## 5. Règles Métier & Intégration IA Gemini (Hybride)

### 5.1 Évaluation déterministe (`evaluationEngine.ts`)
- Évaluer séparément `systolic`, `diastolic` et `heartRate` selon `PatientProfile.thresholds`.
- **Règle du pire statut :** si au moins 1 valeur est `red` → ligne `red` ; sinon si au moins 1 valeur est `orange` → ligne `orange` ; sinon `green`.
- **Coloration des lignes et des chiffres :** les lignes de l'historique ont une teinte pastel correspondant au statut global (`green`, `orange`, `red`), **et** seuls les chiffres précis hors zone verte sont mis en évidence individuellement (ex. `132 / 78 • 104 bpm` avec uniquement `104 bpm` en orange).

### 5.2 Détection automatique de tendances
- Baisse rapide de la systolique `> 20 mmHg` par rapport à la moyenne des 3 à 5 dernières mesures.
- Prise de poids rapide `+1 à +2 kg` sur 2 à 3 jours (signal de rétention d'eau lié à l'insuffisance cardiaque/rénale).
- Présence de symptômes critiques (`vaseuse_vertige`, `essoufflement`, `douleur`) : forcer au minimum le niveau `orange` / `vigilance` même si la valeur brute reste dans la zone verte.

### 5.3 Agent IA Gemini (`geminiService.ts`)
- **Contexte envoyé :** `PatientProfile`, la nouvelle entrée (avec symptômes/notes), les 3 à 5 dernières mesures (et les 7 derniers jours pour le poids).
- **Sortie exigée :** JSON valide strict (`status`, `drivers`, `shortLabel`, `explanation`, `suggestedAction`).
- **Garde-fous :** interdire toute suggestion de modification de posologie médicamenteuse ou de diagnostic. Prévoir un repli gracieux vers le moteur déterministe seul si la clé API est absente ou en cas d'erreur réseau.

---

## 6. UI / UX & Navigation

### 6.1 Header (tous écrans)
- Gauche : nom de l'application (`Vitals`).
- Droite : icône **« Utilisateur »** cliquable ouvrant un menu déroulant :
  - Profil & Réglages patiente
  - Export PDF (A4 1 page)
  - Export Excel / CSV
  - Mode sombre (toggle)
  - Déconnexion

### 6.2 Smartphone (`< 768px`)
- **Aucun footer.**
- **Barre de navigation fixe en bas** (5 icônes lisibles et tactiles) :
  1. `État général` (Vue du jour)
  2. `Tension` (Pression artérielle & Pouls)
  3. `Glycémie`
  4. `SpO2`
  5. `Plus` (regroupant clairement `Température`, `Poids` et `Statistiques`)

### 6.3 Tablette & Desktop (`>= 768px`)
- **Corps divisé en deux (`50% / 50%`) :**
  - **Gauche :** onglets pour les 5 modules de saisie (`Pression artérielle`, `Glycémie`, `SpO2`, `Température`, `Poids`).
  - **Droite :** onglets basculant entre **« État général du jour »** et **« Statistiques »** en temps réel.
- **Footer :** petit footer discret en bas de page.

---

## 7. Modules Fonctionnels

### 7.1 Modules de saisie (5 constantes)
- Ligne de saisie : **Date (`JJ.MM.AAAA`, aujourd'hui par défaut)** + **Heure (`hh:mm`, heure courante par défaut)** + **Valeur(s)** + **Bouton « + »**.
- Sous la ligne : **chips cliquables de symptômes rapides** (`RAS`, `Vaseuse / vertige`, `Fatiguée`, `Essoufflée`, `Douleur`, `Autre`) + champ libre optionnel pour note/contexte.
- **Historique :** liste chronologique inversée (plus récent en haut), teintes pastel selon le statut, chiffres hors zone verte mis en évidence.

| Module | Champs spécifiques | Unité |
| :--- | :--- | :--- |
| **Pression artérielle** | `systolique`, `diastolique`, `pouls`, contexte (`repos`, `apres_effort`, `apres_medicament`, `symptomes`) | `mmHg`, `BPM` |
| **Glycémie** | taux de sucre, sélecteur (`à jeun` / `après repas`) | `mmol/L` ou `g/L` |
| **Saturation en oxygène** | taux d'oxygénation du sang | `%` |
| **Température corporelle** | température frontale | `°C` |
| **Poids** | poids mesuré | `kg` |

### 7.2 Vue quotidienne « État général du jour »
- Timeline verticale décroissante (Aujourd'hui en haut, Hier, Avant-hier…).
- Croise les mesures du jour, les symptômes cochés et la tendance glissante sur **3 à 4 jours** (7 jours pour le poids).
- **4 niveaux :**
  - `green` → **Stable** (constantes dans sa zone, peu ou pas de symptômes)
  - `amber` → **À surveiller** (légère dérive d'un paramètre ou fatigue inhabituelle)
  - `orange` → **Vigilance** (plusieurs écarts, variation rapide sur 3–4 jours ou symptômes répétés)
  - `red` → **Avis médical** (valeur critique, malaise, essoufflement marqué ou dégradation continue)
- Chaque carte affiche : `Date` • `Pastille + libellé` • `Flèche de tendance` • `Résumé IA (1–2 phrases)`. Cliquer déplie le détail des mesures et symptômes du jour.

### 7.3 Statistiques
- **Filtres de période :** `7j`, `30j`, `3 mois`, `1 an`, `Tout`, `Plage personnalisée` (`du X au Y`).
- **Graphiques prioritaires :**
  1. **Tension (bande systolique/diastolique) + Pouls** avec zone de confort personnalisée teintée légèrement en vert.
  2. **Poids** avec marqueur automatique en cas de hausse rapide (`+1 à 2 kg` sur 2–3 jours).
  3. **Glycémie** distinguant visuellement *à jeun* / *après repas* avec mise en évidence des épisodes bas.
  4. **SpO2 & Température** sur la plage sélectionnée.
- Boutons directs d'export **PDF A4 (1 page)** et **Excel / CSV** depuis la période active.

### 7.4 Profil & Réglages patiente (5 sections repliables / onglets)
1. **Identité & Données biométriques :** Prénom, Nom, Date de naissance (calcul auto de l'âge), Sexe, Taille (`cm`), Poids de référence (`kg`), Groupe sanguin, Allergies/Intolérances.
2. **Contacts d'urgence & Équipe médicale :** listes dynamiques (`Proches` avec option contact principal pour le PDF, `Équipe de soins` avec rôle, établissement, téléphone `+41 ...`, adresse/e-mail).
3. **Antécédents, Mode de vie & Points de vigilance clinique :** tabagisme, activité physique, tags d'antécédents, points de vigilance pour l'IA, gestion des symptômes rapides personnalisables.
4. **Seuils personnalisés de surveillance :** éditeur visuel à **5 zones** (`Rouge bas` | `Orange bas` | `Vert` | `Orange haut` | `Rouge haut`) avec validation (`orangeLowMin < greenMin < greenMax < orangeHighMax`) et barre de prévisualisation colorée. Règles poids, validation médicale optionnelle, bouton « Réinitialiser aux valeurs de départ suggérées » (avec confirmation).
5. **UX & Traçabilité :** bandeau d'avertissement médical, alerte « Modifications non enregistrées » avant départ, horodatage de la dernière mise à jour des seuils.

### 7.5 Export PDF — Fiche médicale A4 (1 page stricte)
- **Format :** A4 portrait (`210 × 297 mm`), marges `10–12 mm`, **1 seule page stricte**, fond blanc, typographie sans-serif lisible (`8.5–9 pt` min.), compatible noir et blanc.
- **Structure exacte (de haut en bas) :**
  1. **En-tête compact :** titre `Synthèse de suivi à domicile — [Prénom Nom]`, période `Du [JJ.MM.AAAA] au [JJ.MM.AAAA]`, généré le `[JJ.MM.AAAA à HH:MM]`, colonne gauche biométrie/groupe sanguin, colonne droite antécédents & vigilance clinique.
  2. **5 mini-cartes sur une ligne :** moyenne, min–max et nb alertes (`Orange`/`Rouge`) pour Tension, Pouls, Poids, Glycémie, SpO2 & Température.
  3. **Graphiques vectoriels nets :** Tension + Pouls (`100% × ~45 mm`), Poids (`50% × ~35 mm`), Glycémie (`50% × ~35 mm`).
  4. **Tableau des épisodes notables & symptômes :** 5 à 8 événements (ordre chronologique inversé) : `Date / Heure` | `Constante(s)` | `Statut` | `Symptômes / Note` | `Contexte court`. Mention sobre si aucun événement ou `+ X autres événements enregistrés (voir export CSV/Excel)` si > 8.
  5. **Pied de page (1 ligne) :** avertissement médical + contact proche principal (`[Nom / Téléphone]`).

### 7.6 Export Excel / CSV
- Accessible depuis le menu « Utilisateur » et l'onglet « Statistiques ».
- Exporte les données brutes horodatées sur la période filtrée (`type`, valeurs, unité, statuts calculés, symptômes, notes, contexte).

---

## 8. Livrables Attendus & Vérification

1. Générer l'intégralité du projet propre, modulaire et fonctionnel dans `D:\Takk\App\Vitals`.
2. Générer `docs/FIREBASE_SETUP.md` (configuration Firebase Auth, Firestore, Rules, Hosting, `.env`).
3. Générer `docs/GIT_SETUP.md` (initialisation Git, `.gitignore`, workflow).
4. Exécuter `npm install` et `npm run build` pour vérifier l'absence d'erreur TypeScript et de build.