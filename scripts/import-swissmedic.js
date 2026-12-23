/**
 * Script d'import et de mise à jour du référentiel local Swissmedic (Open Data Suisse).
 *
 * Source officielle Swissmedic :
 *   https://www.swissmedic.ch/swissmedic/fr/home/services/listen_neu.html
 *   (Fichier « Emballages autorisés » / Packungen.xlsx ou export CSV)
 *
 * Utilisation :
 *   node scripts/import-swissmedic.js --input ./Packungen.xlsx
 *   node scripts/import-swissmedic.js --input ./Packungen.csv --limit 5000
 *
 * Génère `src/data/swissmedicImported.json` contenant les champs clés normalisés :
 *   { gtin, authNumber, nom, dosage, forme, taille_emballage, unite, titulaire }
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const inputIdx = args.indexOf('--input');
const limitIdx = args.indexOf('--limit');

if (inputIdx === -1 || !args[inputIdx + 1]) {
  console.error(
    'Usage : node scripts/import-swissmedic.js --input <chemin_Packungen.xlsx_ou_csv> [--limit 5000]'
  );
  process.exit(1);
}

const inputPath = path.resolve(process.cwd(), args[inputIdx + 1]);
const maxRows = limitIdx !== -1 && args[limitIdx + 1] ? Number(args[limitIdx + 1]) : Infinity;
const outputPath = path.join(__dirname, '../src/data/swissmedicImported.json');

if (!fs.existsSync(inputPath)) {
  console.error(`Fichier introuvable : ${inputPath}`);
  process.exit(1);
}

function pickField(row, candidates) {
  for (const key of Object.keys(row)) {
    const normKey = key.toLowerCase().trim();
    if (candidates.some((c) => normKey.includes(c))) {
      const val = row[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
  }
  return '';
}

function buildGtin13(authNumber, packCode, explicitGtin) {
  const cleanExplicit = explicitGtin.replace(/\D/g, '');
  if (cleanExplicit.length === 13) return cleanExplicit;
  if (cleanExplicit.length === 14 && cleanExplicit.startsWith('0')) return cleanExplicit.slice(1);

  const auth5 = authNumber.replace(/\D/g, '').padStart(5, '0').slice(-5);
  const pack3 = packCode.replace(/\D/g, '').padStart(3, '0').slice(-3);
  if (!auth5 || !pack3) return '';

  const base12 = `7680${auth5}${pack3}`;
  // Calcul de la clé de contrôle EAN-13
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(base12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

function run() {
  const workbook = XLSX.readFile(inputPath);
  const sheetName = workbook.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });

  const catalog = [];
  const seenGtins = new Set();

  for (const row of rows) {
    if (catalog.length >= maxRows) break;

    const authNumber = pickField(row, ['zulassungsnummer', 'no d\'autorisation', 'auth']);
    const packCode = pickField(row, ['packungscode', 'code d\'emballage', 'pack']);
    const explicitGtin = pickField(row, ['gtin', 'ean']);
    const nom = pickField(row, ['bezeichnung', 'dénomination', 'nom']);
    const tailleRaw = pickField(row, ['packungsgrösse', 'taille d\'emballage', 'taille']);
    const unite = pickField(row, ['einheit', 'unité']) || 'cpr';
    const titulaire = pickField(row, ['zulassungsinhaberin', 'titulaire']);

    const taille = Number(String(tailleRaw).replace(',', '.').match(/\d+(\.\d+)?/)?.[0] ?? 0);
    const gtin = buildGtin13(authNumber, packCode, explicitGtin);

    if (!nom || !gtin || !Number.isFinite(taille) || taille <= 0 || seenGtins.has(gtin)) {
      continue;
    }

    // Extraction simple du dosage depuis la dénomination Swissmedic si absent en colonne dédiée
    const dosageMatch = nom.match(/\b(\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|UI)(?:\/\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml))?)\b/i);
    const dosage = pickField(row, ['dosage', 'stärke']) || (dosageMatch ? dosageMatch[1] : '');
    const forme = pickField(row, ['galenische', 'forme']) || 'comprimé';

    seenGtins.add(gtin);
    catalog.push({
      gtin,
      authNumber: authNumber || undefined,
      nom,
      dosage,
      forme,
      taille_emballage: taille,
      unite,
      titulaire: titulaire || undefined,
    });
  }

  fs.writeFileSync(outputPath, JSON.stringify(catalog, null, 2), 'utf8');
  console.log(`Import Swissmedic terminé : ${catalog.length} emballages exportés dans ${outputPath}`);
}

run();
