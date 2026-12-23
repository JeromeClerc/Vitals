# Prompt Complémentaire — Vitals : BPM Unifié, Double Saisie (SpO₂ / Tension) & Analyse Croisée

> **Utilisation :** Copiez-collez la **Section 1** directement dans **Google Antigravity IDE** (dans le projet `D:\Takk\App\Vitals`). Utilisez ensuite le script de la **Section 2** pour migrer vos mesures de BPM déjà en production.

---

## 1. Prompt pour Google Antigravity IDE

```text
Tu travailles sur l'amélioration de notre application SaaS **Vitals** (`D:\Takk\App\Vitals`), déjà déployée et fonctionnelle (React, TypeScript strict, Tailwind CSS, Firebase/Firestore, Recharts, Gemini AI, localisation fr-CH).

Avant toute modification, inspecte les fichiers existants suivants pour respecter exactement les conventions et noms de collections Firestore en place :
- `src/types/index.ts`
- `src/services/firestoreService.ts`
- `src/services/evaluationEngine.ts`
- `src/services/geminiService.ts`
- `src/services/exportService.ts`
- `src/hooks/useVitals.ts`
- `src/components/vitals/`, `src/components/stats/`, `src/components/overview/`
- `firestore.rules`

### Objectif de l'évolution
Découpler le stockage de la fréquence cardiaque (BPM) dans une série temporelle indépendante (`heart_rate`), tout en permettant une saisie **optionnelle** des BPM aussi bien dans le module **SpO₂** (oxymètre de doigt) que dans le module **Pression artérielle** (tensiomètre). Cela permettra de tracer une courbe BPM unifiée et d'enrichir l'analyse croisée (SpO₂ ↔ BPM et Tension ↔ BPM) dans le moteur déterministe et l'agent IA Gemini.

> **Rappel médical strict :** Conserver l'avertissement obligatoire. Aucun diagnostic ni modification de traitement : uniquement suivi, observations indicatives et détection de tendances.

---

### 1. Évolution des modèles TypeScript (`src/types/index.ts`)

1. **Ajouter le type `HeartRateEntry` :**
```ts
export type HeartRateSource = 'blood_pressure' | 'spo2' | 'manual';

export interface HeartRateEntry {
  id: string;
  measuredAt: string; // ISO 8601 (identique à la mesure parente si liée)
  value: number;      // BPM
  source: HeartRateSource;
  linkedRecordId: string | null; // ID du doc BloodPressureEntry ou VitalEntry (spo2)
  context?: 'repos' | 'apres_effort' | 'apres_medicament' | 'symptomes' | string;
  symptoms: QuickSymptom[];
  note?: string;
  status: StatusLevel; // évalué via PatientProfile.thresholds.heartRate
}
```

2. **Adapter `BloodPressureEntry` :**
   - Rendre `heartRate?: number` **optionnel** (rétrocompatibilité avec l'historique existant).
   - Rendre `fieldStatuses.heartRate?: StatusLevel` **optionnel**.

---

### 2. Couche Firestore (`src/services/firestoreService.ts` & `firestore.rules`)

- Ajouter la gestion de la collection `heart_rate` (en respectant exactement la hiérarchie utilisateur existante dans `firestoreService.ts`).
- **Écriture atomique (`writeBatch`) :**
  - **Depuis l'onglet Pression artérielle :** enregistrer le document `blood_pressure` (sans obliger `heartRate`). Si un BPM est saisi, créer dans le même `writeBatch` un document `heart_rate` avec `source: 'blood_pressure'`, le même `measuredAt`, et `linkedRecordId` pointant vers l'ID du document de tension.
  - **Depuis l'onglet SpO₂ :** enregistrer le document `spo2` (`VitalEntry`). Si un BPM est saisi, créer dans le même `writeBatch` un document `heart_rate` avec `source: 'spo2'`, le même `measuredAt`, et `linkedRecordId` pointant vers l'ID du document SpO₂.
- **Suppression en cascade (`writeBatch`) :** lors de la suppression d'une mesure de tension ou de SpO₂, rechercher le document `heart_rate` lié via `linkedRecordId` et le supprimer dans le même batch.
- **Sécurité :** mettre à jour `firestore.rules` pour appliquer à `heart_rate` les mêmes règles strictes d'authentification/propriété que les autres collections.
- **Hook `src/hooks/useVitals.ts` :** exposer `heartRates: HeartRateEntry[]` en temps réel (trié par `measuredAt` décroissant) ainsi qu'un helper pour retrouver facilement le BPM lié à une mesure de tension ou de SpO₂ (`linkedRecordId`).

---

### 3. Moteur d'évaluation (`src/services/evaluationEngine.ts`) & IA (`src/services/geminiService.ts`)

1. **`evaluationEngine.ts` :**
   - Ajouter une fonction `evaluateHeartRate(value, thresholds, symptoms)` retournant un `StatusLevel`.
   - Adapter `evaluateBloodPressure` pour que `heartRate` soit optionnel (règle du pire statut calculée uniquement sur les champs présents).
   - Ajouter un helper `buildCorrelatedVitalsPayload(...)` qui assemble les mesures de `spo2`, `blood_pressure` et `heart_rate` via `linkedRecordId` (tout en conservant les mesures isolées).
   - **Règle de croisement SpO₂ + BPM :** si une mesure SpO₂ est `orange` ou `red` (< 94 %) et que le BPM lié est élevé (`orange`/`red`), signaler une *« compensation cardiaque possible face à une baisse de SpO₂ »*. Si SpO₂ < 90 %, maintenir le déclenchement déterministe `red` (Avis médical).
   - Mettre à jour les tests unitaires Vitest pour couvrir la saisie BPM optionnelle et le croisement SpO₂ + BPM.

2. **`geminiService.ts` :**
   - Enrichir le contexte envoyé à Gemini avec les paires corrélées (`SpO₂ + BPM` et `Tension + BPM`) issues de `buildCorrelatedVitalsPayload`, ainsi que la tendance globale des BPM unifiés.
   - Demander à l'IA de commenter les corrélations pertinentes (ex. hausse du pouls concomitante à une baisse de SpO₂, ou chute isolée de SpO₂ sans accélération du pouls pouvant suggérer de vérifier la pose du capteur / doigts froids), toujours sans poser de diagnostic ni modifier le traitement.

---

### 4. UI / UX des modules, Statistiques & Exports

1. **Onglet SpO₂ (`src/components/vitals/`) :**
   - Ajouter un champ numérique **optionnel** `Pouls (BPM)` à côté du champ SpO₂ (`%`) sur la ligne de saisie.
   - Dans l'historique SpO₂, si un BPM lié existe, l'afficher sur la ligne (ex. `96 % • 78 bpm`) en mettant en évidence individuellement tout chiffre hors zone verte.

2. **Onglet Pression artérielle (`src/components/vitals/`) :**
   - Rendre le champ `Pouls (BPM)` **optionnel** (ex. placeholder `Optionnel`).
   - Dans l'historique, afficher le BPM lié (via `heartRates` ou champ legacy `entry.heartRate` pour rétrocompatibilité).

3. **Statistiques (`src/components/stats/`) :**
   - Alimenter la courbe des BPM (dans le graphique Tension + Pouls et/ou une courbe Pouls dédiée) à partir de la série unifiée `heart_rate`.
   - Dans l'infobulle Recharts (`Tooltip`), indiquer la provenance de la mesure grâce à `source` (*« Tensiomètre »*, *« Oxymètre »* ou *« Manuel »*).

4. **Exports PDF A4 (1 page) & Excel/CSV (`src/services/exportService.ts`) :**
   - Mettre à jour la mini-carte `Pouls` et le graphique du PDF A4 pour utiliser la série unifiée `heart_rate`.
   - Dans l'export Excel/CSV, inclure les entrées `heart_rate` avec une colonne `source` claire.

Propose d'abord un plan synthétique des fichiers que tu vas modifier avant d'appliquer les changements, puis exécute `npm run build` (et les tests Vitest) pour vérifier l'absence d'erreur TypeScript.
```

---

## 2. Script de migration Firestore (Production)

Ce script Node.js migre vos mesures de BPM déjà présentes dans vos documents de tension artérielle vers la nouvelle collection `heart_rate`, au format exact de `HeartRateEntry` (`measuredAt` ISO 8601, `value`, `source`, `linkedRecordId`, `status`).

### Garanties de sécurité
- **Mode simulation (`--dry-run`) par défaut :** aucune écriture tant que vous n'ajoutez pas `--execute`.
- **Idempotent :** utilise un ID déterministe (`migrated_bp_<docId>`) pour éviter tout doublon.
- **Non destructif :** ne supprime pas le champ `heartRate` des anciens documents de tension.

### Fichier : `scripts/migrate-bpm.js`

```javascript
/**
 * Migration des BPM existants (blood_pressure -> heart_rate) pour Vitals
 *
 * Prérequis :
 *   npm install firebase-admin
 *   Placer votre clé de compte de service dans ./serviceAccountKey.json (ne JAMAIS la commiter !)
 *
 * Utilisation :
 *   1. Simulation : node scripts/migrate-bpm.js
 *   2. Exécution  : node scripts/migrate-bpm.js --execute
 */

const admin = require("firebase-admin");
const path = require("path");

// === CONFIGURATION À VÉRIFIER SELON VOTRE firestoreService.ts ===
const SERVICE_ACCOUNT_PATH = path.join(__dirname, "../serviceAccountKey.json");
const USERS_COLLECTION = "users";          // Collection racine des utilisateurs
const BP_SUBCOLLECTION = "blood_pressure"; // Nom exact de votre sous-collection tension
const HR_SUBCOLLECTION = "heart_rate";     // Nom de la nouvelle sous-collection BPM
// ================================================================

const isExecute = process.argv.includes("--execute");

admin.initializeApp({
  credential: admin.credential.cert(require(SERVICE_ACCOUNT_PATH)),
});

const db = admin.firestore();

async function migrateUserBPM(userDoc) {
  const userId = userDoc.id;
  const bpRef = db.collection(USERS_COLLECTION).doc(userId).collection(BP_SUBCOLLECTION);
  const hrRef = db.collection(USERS_COLLECTION).doc(userId).collection(HR_SUBCOLLECTION);

  const bpSnapshot = await bpRef.get();
  let migratedCount = 0;
  let skippedCount = 0;

  let batch = db.batch();
  let batchOps = 0;

  for (const doc of bpSnapshot.docs) {
    const data = doc.data();
    const bpmValue = data.heartRate;

    if (typeof bpmValue !== "number" || Number.isNaN(bpmValue) || bpmValue <= 0) {
      skippedCount++;
      continue;
    }

    const targetDocId = `migrated_bp_${doc.id}`;
    const targetDocRef = hrRef.doc(targetDocId);

    const existing = await targetDocRef.get();
    if (existing.exists) {
      skippedCount++;
      continue;
    }

    // Conserve le format ISO 8601 utilisé dans Vitals (measuredAt)
    let measuredAtIso = data.measuredAt;
    if (!measuredAtIso && doc.createTime) {
      measuredAtIso = doc.createTime.toDate().toISOString();
    } else if (measuredAtIso && typeof measuredAtIso.toDate === "function") {
      measuredAtIso = measuredAtIso.toDate().toISOString();
    }

    const newHeartRateEntry = {
      measuredAt: measuredAtIso || new Date().toISOString(),
      value: bpmValue,
      source: "blood_pressure",
      linkedRecordId: doc.id,
      context: data.context || null,
      symptoms: Array.isArray(data.symptoms) ? data.symptoms : [],
      note: data.note || "",
      status: (data.fieldStatuses && data.fieldStatuses.heartRate) || data.globalStatus || "green",
      migratedFromLegacy: true,
    };

    if (isExecute) {
      batch.set(targetDocRef, newHeartRateEntry);
      batchOps++;

      if (batchOps >= 450) {
        await batch.commit();
        batch = db.batch();
        batchOps = 0;
      }
    } else {
      console.log(`[DRY-RUN] User ${userId} -> ${HR_SUBCOLLECTION}/${targetDocId} :`, {
        measuredAt: newHeartRateEntry.measuredAt,
        value: newHeartRateEntry.value,
        status: newHeartRateEntry.status,
        linkedRecordId: newHeartRateEntry.linkedRecordId,
      });
    }

    migratedCount++;
  }

  if (isExecute && batchOps > 0) {
    await batch.commit();
  }

  return { migratedCount, skippedCount };
}

async function run() {
  console.log("==================================================");
  console.log(isExecute ? "🚀 MODE EXÉCUTION RÉELLE" : "🔍 MODE SIMULATION (--dry-run)");
  console.log("==================================================\n");

  const usersSnapshot = await db.collection(USERS_COLLECTION).get();
  let totalMigrated = 0;
  let totalSkipped = 0;

  for (const userDoc of usersSnapshot.docs) {
    const { migratedCount, skippedCount } = await migrateUserBPM(userDoc);
    totalMigrated += migratedCount;
    totalSkipped += skippedCount;
  }

  console.log("\n==================================================");
  console.log(`Terminé. Mesures traitées : ${totalMigrated} | Ignorées : ${totalSkipped}`);
  if (!isExecute) {
    console.log("Aucune écriture effectuée. Relancez avec --execute pour appliquer.");
  }
  console.log("==================================================");
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Erreur lors de la migration :", err);
    process.exit(1);
  });
```

### Ordre recommandé pour la mise en production
1. Collez la **Section 1** dans Google Antigravity IDE et validez le build (`npm run build` + tests Vitest).
2. Déployez la nouvelle version + `firestore.rules`.
3. Vérifiez les 3 constantes de noms de collections en haut de `scripts/migrate-bpm.js`.
4. Lancez `node scripts/migrate-bpm.js` (simulation), puis `node scripts/migrate-bpm.js --execute`.