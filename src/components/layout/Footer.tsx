import React from 'react';
import { version } from '../../../package.json';
import { MEDICAL_DISCLAIMER } from '../../config/defaultPatient';

/**
 * Petit footer discret affiché uniquement sur Tablette & Desktop (>= 768px).
 * Strictement masqué sur Smartphone (< 768px).
 */
export const Footer: React.FC = () => {
  return (
    <footer className="hidden border-t border-slate-200/80 bg-white/80 py-2.5 px-6 text-[11px] text-slate-500 md:block dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
        <p className="truncate">{MEDICAL_DISCLAIMER}</p>
        <span className="shrink-0 font-medium tabular-nums text-slate-600 dark:text-slate-300">
          Vitals {version} • Suisse (VD)
        </span>
      </div>
    </footer>
  );
};
