/**
 * Migration des BPM existants (bloodPressureEntries -> heart_rate) pour Vitals
 *
 * Prérequis :
 *   npm install --no-save firebase-admin
 *   Placer votre clé de compte de service dans ./serviceAccountKey.json (ne JAMAIS la commiter !)
 *
 * Utilisation :
 *   1. Simulation : node scripts/migrate-bpm.js
 *   2. Exécution  : node scripts/migrate-bpm.js --execute
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// === CONFIGURATION ALIGNÉE SUR src/services/firestoreService.ts ===
const SERVICE_ACCOUNT_PATH = path.join(__dirname, '../serviceAccountKey.json');
const USERS_COLLECTION = 'users';
const BP_SUBCOLLECTION = 'bloodPressureEntries';
const HR_SUBCOLLECTION = 'heart_rate';
// ==================================================================

const isExecute = process.argv.includes('--execute');

const serviceAccount = JSON.parse(fs.readFileSync(SERVICE_ACCOUNT_PATH, 'utf8'));

initializeApp({
  credential: cert(serviceAccount),
});

const db = getFirestore();

async function migrateUserBPM(userDocRef) {
  const userId = userDocRef.id;
  const bpRef = userDocRef.collection(BP_SUBCOLLECTION);
  const hrRef = userDocRef.collection(HR_SUBCOLLECTION);

  const bpSnapshot = await bpRef.get();
  let migratedCount = 0;
  let skippedCount = 0;

  let batch = db.batch();
  let batchOps = 0;

  for (const docSnap of bpSnapshot.docs) {
    const data = docSnap.data();
    const bpmValue = data.heartRate;

    if (typeof bpmValue !== 'number' || Number.isNaN(bpmValue) || bpmValue <= 0) {
      skippedCount++;
      continue;
    }

    const targetDocId = `migrated_bp_${docSnap.id}`;
    const targetDocRef = hrRef.doc(targetDocId);

    const existing = await targetDocRef.get();
    if (existing.exists) {
      skippedCount++;
      continue;
    }

    // Éviter aussi tout doublon si un document heart_rate lié existe déjà pour cette tension
    const alreadyLinked = await hrRef.where('linkedRecordId', '==', docSnap.id).limit(1).get();
    if (!alreadyLinked.empty) {
      skippedCount++;
      continue;
    }

    let measuredAtIso = data.measuredAt;
    if (!measuredAtIso && docSnap.createTime) {
      measuredAtIso = docSnap.createTime.toDate().toISOString();
    } else if (measuredAtIso && typeof measuredAtIso.toDate === 'function') {
      measuredAtIso = measuredAtIso.toDate().toISOString();
    }

    const newHeartRateEntry = {
      id: targetDocId,
      measuredAt: measuredAtIso || new Date().toISOString(),
      value: bpmValue,
      source: 'blood_pressure',
      linkedRecordId: docSnap.id,
      context: data.context || undefined,
      symptoms: Array.isArray(data.symptoms) ? data.symptoms : ['ras'],
      note: data.note || undefined,
      status:
        (data.fieldStatuses && data.fieldStatuses.heartRate) ||
        data.globalStatus ||
        'green',
      migratedFromLegacy: true,
    };

    // Nettoyage des champs undefined pour Firestore
    Object.keys(newHeartRateEntry).forEach((k) => {
      if (newHeartRateEntry[k] === undefined) delete newHeartRateEntry[k];
    });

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
  console.log('==================================================');
  console.log(isExecute ? 'MODE EXÉCUTION RÉELLE' : 'MODE SIMULATION (--dry-run)');
  console.log('==================================================\n');

  // listDocuments() trouve aussi les documents parents « fantômes » qui n'ont que des sous-collections
  const userDocRefs = await db.collection(USERS_COLLECTION).listDocuments();
  let totalMigrated = 0;
  let totalSkipped = 0;

  for (const userDocRef of userDocRefs) {
    const { migratedCount, skippedCount } = await migrateUserBPM(userDocRef);
    totalMigrated += migratedCount;
    totalSkipped += skippedCount;
  }

  console.log('\n==================================================');
  console.log(
    `Terminé (${userDocRefs.length} utilisateur(s)). Mesures traitées : ${totalMigrated} | Ignorées : ${totalSkipped}`
  );
  if (!isExecute) {
    console.log('Aucune écriture effectuée. Relancez avec --execute pour appliquer.');
  }
  console.log('==================================================');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Erreur lors de la migration :', err);
    process.exit(1);
  });
