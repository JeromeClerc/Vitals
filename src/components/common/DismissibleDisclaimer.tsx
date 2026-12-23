import React, { useState } from 'react';
import { isDisclaimerDue } from '../../utils/disclaimerReminder';
import { MedicalDisclaimerBanner } from './MedicalDisclaimerBanner';

const storageKey = (uid: string) => `vitals_disclaimer_dismissed_at_${uid}`;

function readDismissedAt(uid: string): string | null {
  try {
    return localStorage.getItem(storageKey(uid));
  } catch {
    return null;
  }
}

/**
 * Avertissement médical mobile : refermable, puis réaffiché périodiquement en rappel.
 * La date de fermeture est conservée par utilisateur sur l'appareil.
 */
export const DismissibleDisclaimer: React.FC<{ uid: string }> = ({ uid }) => {
  const [dismissedAt, setDismissedAt] = useState(() => readDismissedAt(uid));

  if (!isDisclaimerDue(dismissedAt, Date.now())) return null;

  const handleDismiss = () => {
    const now = new Date().toISOString();
    setDismissedAt(now);
    try {
      localStorage.setItem(storageKey(uid), now);
    } catch {
      // Stockage indisponible : l'avertissement reviendra à la prochaine ouverture
    }
  };

  return (
    <div className="mb-3">
      <MedicalDisclaimerBanner compact onDismiss={handleDismiss} />
    </div>
  );
};
