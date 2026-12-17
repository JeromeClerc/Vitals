import React from 'react';
import type { StatusLevel } from '../../types';

/**
 * Retourne les classes Tailwind de teinte pastel pour une ligne entière de l'historique
 * selon le statut global (green, orange, red).
 */
export function getPastelRowClasses(status: StatusLevel): string {
  switch (status) {
    case 'green':
      return 'border-emerald-200/85 bg-emerald-50/55 dark:border-emerald-900/60 dark:bg-emerald-950/25';
    case 'orange':
      return 'border-amber-300/90 bg-amber-50/75 dark:border-amber-800/70 dark:bg-amber-950/35';
    case 'red':
      return 'border-rose-300/95 bg-rose-50/80 dark:border-rose-800/80 dark:bg-rose-950/40';
  }
}

interface HighlightedNumberProps {
  value: number | string;
  unit?: string;
  status: StatusLevel;
}

/**
 * Met en évidence individuellement UNIQUEMENT un chiffre situé hors de la zone verte.
 * Ex: dans "132 / 78 • 104 bpm", si seul le pouls est orange, "132" et "78" restent neutres
 * et seul "104 bpm" est coloré en orange.
 */
export const HighlightedNumber: React.FC<HighlightedNumberProps> = ({
  value,
  unit,
  status,
}) => {
  if (status === 'green') {
    return (
      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
        {value}
        {unit ? <span className="ml-0.5 text-xs font-normal text-slate-500 dark:text-slate-400">{unit}</span> : null}
      </span>
    );
  }

  if (status === 'orange') {
    return (
      <span className="inline-flex items-baseline rounded-md bg-amber-200/75 px-1.5 py-0.5 font-bold tabular-nums text-amber-950 ring-1 ring-amber-400/60 dark:bg-amber-900/70 dark:text-amber-200 dark:ring-amber-700">
        {value}
        {unit ? <span className="ml-0.5 text-xs font-semibold">{unit}</span> : null}
      </span>
    );
  }

  return (
    <span className="inline-flex items-baseline rounded-md bg-rose-200/80 px-1.5 py-0.5 font-bold tabular-nums text-rose-950 ring-1 ring-rose-400/70 dark:bg-rose-900/80 dark:text-rose-100 dark:ring-rose-700">
      {value}
      {unit ? <span className="ml-0.5 text-xs font-semibold">{unit}</span> : null}
    </span>
  );
};
