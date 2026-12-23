import React from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { MEDICAL_DISCLAIMER } from '../../config/defaultPatient';

interface MedicalDisclaimerBannerProps {
  compact?: boolean;
  /** Si fourni, affiche un bouton de fermeture. */
  onDismiss?: () => void;
}

/**
 * Bandeau sobre d'avertissement médical obligatoire.
 */
export const MedicalDisclaimerBanner: React.FC<MedicalDisclaimerBannerProps> = ({
  compact = false,
  onDismiss,
}) => {
  return (
    <div
      role="note"
      className={`flex items-start gap-2 rounded-lg border border-slate-200/90 bg-slate-100/80 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400 ${
        compact ? 'px-3 py-1.5 text-[11px]' : 'px-3.5 py-2.5 text-xs'
      }`}
    >
      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
      <p className="leading-relaxed">{MEDICAL_DISCLAIMER}</p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fermer l'avertissement médical"
          className="-my-1.5 -mr-3 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
