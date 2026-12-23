import { SWISSMEDIC_LOCAL_CATALOG } from '../data/swissmedicCatalog';
import type { SwissmedicPackItem } from '../types';

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9./]+/g, ' ')
    .trim();
}

/**
 * Extrait un code GTIN-13 normalisé depuis :
 * - un EAN-13 / GTIN-13 suisse direct (`7680...`),
 * - un GTIN-14 (`07680...` -> retire le 0 de tête),
 * - un GS1 DataMatrix pharmaceutique (`010768055561001817...` ou `(01)07680555610018(17)...`).
 */
export function extractGtinFromBarcode(rawCode: string): string | null {
  const cleaned = rawCode.trim();
  if (!cleaned) return null;

  // Format GS1 DataMatrix avec parenthèses : (01)07680555610018...
  const gs1Paren = cleaned.match(/\(01\)(\d{14})/);
  if (gs1Paren) {
    return gs1Paren[1].startsWith('0') ? gs1Paren[1].slice(1) : gs1Paren[1];
  }

  // Format GS1 DataMatrix brut commençant par AI 01 + 14 chiffres (éventuellement précédé du préfixe FNC1/symbology ]d2)
  const strippedPrefix = cleaned.replace(/^\]d2/i, '');
  const gs1Raw = strippedPrefix.match(/^01(\d{14})/);
  if (gs1Raw && strippedPrefix.length >= 16) {
    return gs1Raw[1].startsWith('0') ? gs1Raw[1].slice(1) : gs1Raw[1];
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length === 13) return digitsOnly;
  if (digitsOnly.length === 14) {
    return digitsOnly.startsWith('0') ? digitsOnly.slice(1) : digitsOnly;
  }

  return null;
}

/**
 * Recherche exacte par code GTIN / EAN-13 ou GS1 DataMatrix dans le référentiel local Swissmedic.
 */
export function lookupSwissmedicByGtin(
  rawCode: string,
  catalog: SwissmedicPackItem[] = SWISSMEDIC_LOCAL_CATALOG
): SwissmedicPackItem | null {
  const gtin = extractGtinFromBarcode(rawCode);
  if (!gtin) return null;
  return (
    catalog.find(
      (item) => item.gtin === gtin || item.gtin === `0${gtin}` || `0${item.gtin}` === gtin
    ) ?? null
  );
}

/**
 * Recherche souple (fuzzy / full-text) par nom + dosage + forme dans la base locale Swissmedic.
 * Retourne tous les conditionnements correspondants triés par pertinence puis par taille de boîte.
 */
export function searchSwissmedicFuzzy(
  nom: string,
  dosage = '',
  forme = '',
  catalog: SwissmedicPackItem[] = SWISSMEDIC_LOCAL_CATALOG
): SwissmedicPackItem[] {
  const normNom = normalizeText(nom);
  const normDosage = normalizeText(dosage).replace(/\s+/g, '');
  const normForme = normalizeText(forme);

  if (!normNom) return [];

  const nameTokens = normNom.split(' ').filter((t) => t.length >= 2);

  const scored = catalog
    .map((item) => {
      const itemNom = normalizeText(item.nom);
      const itemDosage = normalizeText(item.dosage).replace(/\s+/g, '');
      const itemForme = normalizeText(item.forme);

      let score = 0;

      if (itemNom === normNom) {
        score += 100;
      } else if (itemNom.includes(normNom) || normNom.includes(itemNom)) {
        score += 75;
      } else {
        const matchedTokens = nameTokens.filter((tok) => itemNom.includes(tok));
        if (matchedTokens.length > 0) {
          score += Math.round((matchedTokens.length / nameTokens.length) * 60);
        }
      }

      if (score === 0) return { item, score: 0 };

      if (normDosage) {
        if (itemDosage === normDosage) score += 35;
        else if (itemDosage.includes(normDosage) || normDosage.includes(itemDosage)) {
          score += 20;
        }
      }

      if (normForme) {
        const formeTokens = normForme.split(' ').filter((t) => t.length >= 3);
        const matchedForme = formeTokens.filter((t) => itemForme.includes(t));
        if (matchedForme.length > 0) {
          score += 15;
        }
      }

      return { item, score };
    })
    .filter((entry) => entry.score >= 35)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.taille_emballage - b.item.taille_emballage;
    });

  return scored.map((s) => s.item);
}

/**
 * Sélectionne automatiquement le conditionnement correspondant à `quantiteBoitePrescrite`
 * si présent sur l'ordonnance, sinon renvoie null (ne devine jamais la boîte à la place de l'humain).
 */
export function preselectSwissmedicPack(
  options: SwissmedicPackItem[],
  quantiteBoitePrescrite: number | null
): SwissmedicPackItem | null {
  if (quantiteBoitePrescrite === null || !Number.isFinite(quantiteBoitePrescrite)) {
    return null;
  }
  return options.find((opt) => opt.taille_emballage === quantiteBoitePrescrite) ?? null;
}
