# RÔLE
En tant que prompt engineer, aide-moi à rédiger un prompt destiné à Google Antigravity IDE pour créer une application web et mobile, de type SaaS, de zéro. Comportant une interface web pour les smartphones, les tablettes et écrans desktop de toutes tailles.

- Crée cette application dans le dossier courant : `D:\Takk\App\Vitals`
- Le nom de cette application est : **Vitals**
- L'application doit être créée en français
- L'application doit être responsive
- Utilise les technologies suivantes :
  - Framework : React.js (Capacitor pour mobile si besoin)
  - Langage : TypeScript
  - Styling : Tailwind CSS
  - Base de données : Firebase

- Sois organisé, mets les fichiers dans les dossiers appropriés
- Sois modulaire, crée des composants réutilisables
- Sois propre, utilise les meilleures pratiques de développement
- Sois moderne, utilise les dernières fonctionnalités de React.js et TypeScript
- Sois sécurisé, utilise les meilleures pratiques de sécurité
- Sois performant, optimise le code pour qu'il soit rapide
- Sois maintenable, crée un code facile à maintenir
- Sois testable, crée un code facile à tester
- Sois documenté, documente le code pour qu'il soit facile à comprendre

# Stack technique

## Firebase
Firebase accueillera les fonctionnalités suivantes :
- Login utilisateur par e-mail + mot de passe.
- Base de données temps réel (Firestore ou Realtime Database) pour stocker les données.
- L'hébergement de l'application (Firebase Hosting).

# Objectif et fonctionnalités

## Objectif
Créer une application web/mobile permettant de saisir des valeurs de constantes vitales pour une patiente à la santé fragile, d'afficher une synthèse quotidienne intelligente, et de générer des statistiques ainsi que des exports (PDF A4 1 page et Excel/CSV) destinés au personnel médical (infirmière CMS, médecin traitant, cardiologue, urgences — contexte Suisse / Canton de Vaud) :
- **Pression artérielle & pouls** : systolique (mmHg), diastolique (mmHg) et battements du cœur (BPM).
- **Glycémie (taux de sucre)** : valeur numérique en `mmol/L` ou `g/L` (configurable), avec contexte (*à jeun* / *après repas*).
- **Saturation en oxygène du sang (SpO2)** : valeur numérique en `%`.
- **Température corporelle** : valeur numérique en degrés Celsius (`°C`).
- **Poids** : valeur numérique en `kg`.

> **Avertissement médical :** L'application et l'agent IA servent à la surveillance et au suivi d'évolution. Ils ne posent pas de diagnostic et ne modifient aucun traitement.

---

## UI / UX

### UI
- Le design doit être moderne, épuré et facile à utiliser.
- Le design doit être responsive et s'adapter à tous les écrans (desktop, tablette, smartphone).
- Le design doit être sobre et fonctionnel, avec des couleurs claires et lumineuses pour le thème clair, et un **mode sombre** prévu.
- Localiser les placeholders en Suisse (adresse, numéro de téléphone `+41 ...`, dates `JJ.MM.AAAA`).

### UX
- **Smartphone :**
  - En haut : un petit header avec le nom de l'app à gauche et une icône « Utilisateur » à droite, cliquable, ouvrant un menu (Profil & Réglages patiente, Export PDF, Export Excel/CSV, Mode sombre, Déconnexion).
  - En bas (toujours fixe) : barre de navigation permettant d'accéder aux onglets :
    1. Vue du jour (« État général »)
    2. Pression artérielle
    3. Glycémie
    4. SpO2
    5. Température / Poids
    6. Statistiques
    *(Adapter en 5 boutons principaux + regroupement clair si besoin pour garder des icônes lisibles sur petit écran.)*
  - Pas de footer.
- **Tablette & Desktop :**
  - En haut : petit header avec le nom de l'app à gauche et menu « Utilisateur » à droite (Profil & Réglages patiente, Export PDF, Export Excel/CSV, Mode sombre, Déconnexion).
  - Corps de l'app divisé en deux (`50/50`) :
    - **Gauche :** onglets pour naviguer entre les 5 modules de saisie (`Pression artérielle`, `Glycémie`, `SpO2`, `Température`, `Poids`).
    - **Droite :** onglets basculant entre la vue quotidienne **« État général du jour »** et les **Statistiques en temps réel**.
  - En bas : un petit footer discret.

---

## Modèles de données (TypeScript)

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

export interface PatientProfile {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string; // "1953-02-24"
  heightCm: number;  // 149 (< 150 cm)
  referenceWeightKg: number; // 51
  bloodType?: string; // "Inconnu" | "A+" | "A-" | ...
  allergies?: string[];
  clinicalNotes: string[];
  thresholds: {
    systolic: ThresholdRange;    // mmHg — défaut suggéré : green 120–145 | orange 105–119 & 146–160
    diastolic: ThresholdRange;   // mmHg — défaut suggéré : green 70–89 | orange 60–69 & 90–99
    heartRate: ThresholdRange;   // bpm  — défaut suggéré : green 60–95 | orange 55–59 & 96–110
    glucose: ThresholdRange;     // mmol/L ou g/L (configurable, protéger la zone basse)
    spo2: ThresholdRange;        // % (ex. green 94–100, orange 90–93, red < 90)
    temperature: ThresholdRange; // °C (ex. green 36.2–37.4)
  };
  weightAlertRules: {
    acceptableDeltaKg: number;   // ex. 1.0 kg autour du poids de référence
    rapidGainKg: number;         // ex. 1.5 kg
    rapidGainDays: number;       // ex. 3 jours
  };
  lastMedicalValidation?: {
    date: string;
    validatedBy?: string;
  };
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

---

## Règles métier & Intégration IA Gemini (approche hybride)

1. **Évaluation déterministe (garantie sans hallucination) :**
   - Pour chaque saisie de tension/pouls, évaluer séparément `systolic`, `diastolic` et `heartRate` à partir de `PatientProfile.thresholds`.
   - Appliquer la **règle du pire statut** à la ligne entière : si au moins 1 valeur est `red` → ligne `red` ; sinon si au moins 1 valeur est `orange` → ligne `orange` ; sinon `green`.
   - **Coloration des lignes et chiffres :** les lignes de l'historique ont une teinte pastel correspondant au statut global (`green`, `orange`, `red`), **ET** le ou les chiffres précis hors zone verte sont mis en évidence individuellement (ex. `132 / 78 • 104 bpm` avec uniquement `104 bpm` en orange).
2. **Détection automatique de tendances :**
   - Baisse rapide de la systolique `> 20 mmHg` par rapport à la moyenne des 3 à 5 dernières mesures.
   - Prise de poids rapide `+1 à +2 kg` sur 2 à 3 jours (signal de rétention d'eau lié à l'insuffisance cardiaque/rénale).
   - Présence de symptômes critiques (`vaseuse_vertige`, `essoufflement`, `douleur`) : forcer au minimum le niveau `orange` / `vigilance` même si la valeur brute reste dans la zone verte.
3. **Agent IA Gemini (JSON structuré obligatoire) :**
   - Contexte envoyé : `PatientProfile`, la nouvelle entrée (avec symptômes/notes), les 3 à 5 dernières mesures (et les 7 derniers jours pour le poids).
   - Profil par défaut : dame née le `24.02.1953`, `< 150 cm`, `~51 kg`, tabagisme chronique (longtemps Marlboro rouges), très sédentaire (`< 1000 pas/j`), léger diabète (mauvaise tolérance à l'hypoglycémie), petite insuffisance cardiaque, insuffisance rénale (légère à modérée), tension habituelle légèrement élevée et mauvaise tolérance (sensation vaseuse) lorsque la tension baisse trop.
   - Retour strictement en JSON valide (`status`, `drivers`, `shortLabel`, `explanation`, `suggestedAction`).
   - Interdire toute suggestion de modification de posologie médicamenteuse ou de diagnostic.

---

## Modules de saisie

- Chaque module de saisie comprend :
  - **Date (`JJ.MM.AAAA`)** : par défaut la date du jour, modifiable au clic (datepicker).
  - **Heure (`hh:mm`)** : par défaut l'heure courante, modifiable au clic.
  - **La ou les valeur(s) spécifique(s)** sur une même ligne.
  - **Un bouton « + »** à la fin pour enregistrer la saisie.
  - **Sous la ligne de saisie :** des **chips cliquables de symptômes rapides** (`RAS`, `Vaseuse / vertige`, `Fatiguée`, `Essoufflée`, `Douleur`, `Autre`) + un champ libre optionnel pour note/contexte.
- **Historique :** liste de toutes les saisies précédentes, de la plus récente en haut à la plus ancienne en bas, colorisées en teintes pastel selon leur statut.

### Détail des 5 modules
1. **Pression artérielle** : `systolique` (mmHg), `diastolique` (mmHg), `pouls` (BPM), contexte optionnel (`repos`, `apres_effort`, `apres_medicament`, `symptomes`).
2. **Glycémie** : taux de sucre (`mmol/L` ou `g/L`), sélecteur de contexte (`à jeun` / `après repas`).
3. **Saturation en oxygène (SpO2)** : taux d'oxygénation du sang en `%`.
4. **Température corporelle** : température frontale en degrés Celsius (`°C`).
5. **Poids** : poids mesuré en `kg`.

---

## Module Vue quotidienne « État général du jour »
- **Timeline verticale décroissante** (Aujourd'hui en haut, Hier, Avant-hier…).
- Croise les mesures du jour, les symptômes cochés et la tendance glissante sur **3 à 4 jours** (et 7 jours pour le poids).
- **4 niveaux avec terminologie apaisante et claire :**
  - `green` → **Stable** (constantes dans sa zone, peu ou pas de symptômes)
  - `amber` → **À surveiller** (légère dérive d'un paramètre ou fatigue inhabituelle)
  - `orange` → **Vigilance** (plusieurs écarts, variation rapide sur 3–4 jours ou symptômes répétés)
  - `red` → **Avis médical** (valeur critique, malaise, essoufflement marqué ou dégradation continue)
- Chaque carte affiche : **Date • Pastille + libellé • Flèche de tendance • Résumé IA (1–2 phrases)**. Cliquer sur une journée déplie le détail des mesures et symptômes du jour.

---

## Module Statistiques
- **Filtres de période :** `7j` (CMS / appel médecin), `30j` (médecin traitant), `3 mois` (cardiologue), `1 an`, `Tout`, et `Plage personnalisée` (`du X au Y`).
- **Graphiques prioritaires** (un à un ou groupés) :
  1. **Tension (bande systolique/diastolique) + Pouls** avec zone de confort personnalisée teintée légèrement en vert en arrière-plan.
  2. **Poids** avec marqueur automatique en cas de hausse rapide (`+1 à 2 kg` sur 2–3 jours).
  3. **Glycémie** distinguant visuellement *à jeun* / *après repas*, avec mise en évidence des épisodes bas (hypoglycémies).
  4. **SpO2 & Température** sur la plage sélectionnée.
- Boutons directs d'export **PDF A4 (1 page)** et **Excel / CSV** depuis la période active.

---

## Module Paramétrage — Profil de la patiente & Seuils de référence
Accessible depuis le menu « Utilisateur ».
Implémente un écran « **Profil & Réglages patiente** » permettant de saisir et mettre à jour l'ensemble des informations de base, antécédents, contacts médicaux et seuils personnalisés. **Ces données servent de référence unique** à la fois pour :
1. Le calcul déterministe des couleurs (`Vert` / `Orange` / `Rouge`) sur chaque ligne de saisie.
2. Le contexte injecté dans l'agent IA (analyse des tendances et vue quotidienne « État général du jour »).
3. L'en-tête et le pied de page de l'export PDF médical A4 (1 page).

### Structure de l'interface (formulaire structuré en 5 sections repliables / onglets)
1. **Identité & Données biométriques de base** :
   - Prénom, Nom, Date de naissance (ex. `24.02.1953`, calcul automatique de l'âge affiché), Sexe, Taille en `cm` (ex. `149`), Poids de référence habituel en `kg` (ex. `51`).
   - **Groupe sanguin** (`Inconnu`, `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`).
   - **Allergies / Intolérances connues** (texte ou tags).
2. **Contacts d'urgence & Équipe médicale** :
   - **Proches / Contacts d'urgence** (liste dynamique : Nom, Lien de parenté, Téléphone, option « Contact principal » utilisé dans le pied de page du PDF).
   - **Équipe de soins** (liste dynamique : Rôle [`Médecin traitant`, `Cardiologue`, `Néphrologue`, `Infirmière CMS`, `Pharmacie`, `Autre`], Nom, Cabinet/Centre, Téléphone, Adresse/Email).
3. **Antécédents, Mode de vie & Points de vigilance clinique** :
   - Tabagisme (`Non-fumeuse`, `Ancienne fumeuse`, `Fumeuse active`) + note libre (ex. « longtemps Marlboro rouges »).
   - Activité physique (`Très sédentaire / < 1000 pas/j`, `Faible`, `Modérée`, `Active`) + note libre.
   - Conditions / Antécédents suivis (tags cochables ou ajoutables librement).
   - **Points de vigilance particuliers (cruciaux pour l'IA)** : tension habituelle légèrement élevée / mauvaise tolérance aux baisses de tension ; mauvaise tolérance à l'hypoglycémie.
   - **Liste des symptômes rapides personnalisable** (alimente les chips de saisie).
4. **Seuils personnalisés de surveillance (Valeurs de référence)** :
   - Pour chaque constante (`Systolique`, `Diastolique`, `Pouls`, `Glycémie`, `SpO2`, `Température`), éditeur visuel à **5 zones** (`Rouge bas` | `Orange bas` | `Vert = zone de confort` | `Orange haut` | `Rouge haut`) avec validation automatique (`orangeLowMin < greenMin < greenMax < orangeHighMax`) et **barre de prévisualisation colorée**.
   - Pour le **Poids** : variation acceptable autour du poids de base (ex. `± 1 kg`) et seuil de prise rapide (ex. `+1.5 kg` sur `3 jours`).
   - Champs optionnels **« Date de dernière validation médicale »** et **« Validé par »**.
   - Bouton **« Réinitialiser aux valeurs de départ suggérées »** (avec confirmation).
5. **Règles UX & Traçabilité** :
   - Bandeau discret : *« Ces paramètres servent à la surveillance et au calcul d'évolution — ils ne remplacent pas un diagnostic ni un avis médical. »*
   - Avertissement « Modifications non enregistrées » si départ sans sauvegarde + horodatage de la dernière mise à jour des seuils.

---

## Module Export PDF — Fiche médicale synthétique (A4, 1 page)
Accessible depuis le menu « Utilisateur » et l'onglet « Statistiques ».
Génère un **document A4 strictement limité à 1 page** (prêt à imprimer ou à afficher sur tablette/téléphone), parcourable en moins de 30 secondes par une infirmière du CMS, un médecin traitant, un cardiologue ou un médecin des urgences (Suisse / Canton de Vaud).

### Contraintes techniques & visuelles
- **Format :** A4 portrait (`210 × 297 mm`), marges compactes (`10–12 mm`), **1 seule page stricte**.
- **Style :** fond blanc épuré, typographie sans-serif très lisible (min. `8.5–9 pt`), contraste élevé compatible noir et blanc, couleurs sémantiques discrètes (vert/orange/rouge en pastilles ou bordures).

### Structure exacte (de haut en bas)
1. **En-tête compact (bandeau patiente)** :
   - Titre : `Synthèse de suivi à domicile — [Prénom Nom]` | Période : `Du [JJ.MM.AAAA] au [JJ.MM.AAAA]` | Généré le `[JJ.MM.AAAA à HH:MM]`.
   - Colonne gauche : Née le `24.02.1953` • Taille `< 150 cm` • Poids de référence `~51 kg` • Groupe sanguin (si renseigné).
   - Colonne droite : Antécédents clés + **Vigilance clinique** (*tension habituelle légèrement élevée / mauvaise tolérance aux baisses ; mauvaise tolérance à l'hypoglycémie*).
2. **Bloc « Indicateurs clés sur la période » (5 mini-cartes sur une ligne)** :
   - Moyenne, Min–Max et nombre d'alertes (`Orange`/`Rouge`) pour : **Tension** (`SYS/DIA` + cible), **Pouls**, **Poids** (delta + badge si hausse rapide), **Glycémie** (nb d'épisodes bas), **SpO2 & Température**.
3. **Graphiques synthétiques (vecteur net SVG/Canvas haute résolution)** :
   - Graphique 1 (`100%` × `~45 mm`) : **Tension + Pouls** avec bande verte de confort.
   - Graphique 2 (`50%` × `~35 mm`) : **Poids** avec repère visuel de prise rapide.
   - Graphique 3 (`50%` × `~35 mm`) : **Glycémie** (*à jeun* / *après repas*) avec mise en évidence de la zone basse.
4. **Tableau des épisodes notables & symptômes (bas de page)** :
   - 5 à 8 événements les plus significatifs (ordre chronologique inversé) : `Date / Heure` | `Constante(s)` | `Statut` | `Symptômes / Note` | `Contexte court`.
   - Mention sobre si aucun événement, ou *« + X autres événements enregistrés (voir export CSV/Excel) »* si plus de 8.
5. **Pied de page (1 ligne)** :
   - `Document généré automatiquement à partir du journal de suivi familial — Ne constitue pas un diagnostic médical. Seuils personnalisés à ajuster avec le médecin traitant.` | `Contact proche : [Nom / Téléphone]`.

---

## Export Excel / CSV (secondaire)
- Accessible depuis le menu « Utilisateur » et l'onglet « Statistiques ».
- Permet d'exporter les données brutes horodatées (filtrées par période) avec onglets ou colonne `type`, statuts calculés, symptômes et notes, pour archivage ou import par le CMS / cabinet médical.

---

## Livraison attendue
- Le projet complet, propre, modulaire et prêt à être `build` et `deploy`.
- Des fichiers Markdown explicatifs pas à pas :
  - `docs/FIREBASE_SETUP.md` (configuration Firebase Auth, base temps réel, Hosting).
  - `docs/GIT_SETUP.md` (configuration Git et workflow).