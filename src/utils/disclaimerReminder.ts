/** Délai avant de réafficher l'avertissement fermé : environ deux rappels par mois. */
export const DISCLAIMER_REMINDER_DAYS = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Indique si l'avertissement médical doit être affiché.
 * En cas de doute (jamais fermé, valeur illisible, date future), il est affiché.
 */
export function isDisclaimerDue(dismissedAt: string | null, now: number): boolean {
  if (!dismissedAt) return true;
  const elapsed = now - Date.parse(dismissedAt);
  return !(elapsed >= 0 && elapsed < DISCLAIMER_REMINDER_DAYS * DAY_MS);
}
