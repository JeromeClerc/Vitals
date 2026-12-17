import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { MEDICAL_DISCLAIMER } from '../../config/defaultPatient';

interface MedicalDisclaimerBannerProps {
  compact?: boolean;
}

/**
 * Bandeau sobre d'avertissement médical obligatoire.
 */
export const MedicalDisclaimerBanner: React.FC<MedicalDisclaimerBannerProps> = ({
  compact = false,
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
    </div>
  );
};
