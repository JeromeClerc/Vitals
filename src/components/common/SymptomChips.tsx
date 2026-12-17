import React from 'react';
import { CRITICAL_SYMPTOMS } from '../../services/evaluationEngine';
import type { CustomSymptomItem, QuickSymptom } from '../../types';
import { QUICK_SYMPTOM_LABELS } from '../../utils/formatters';

interface SymptomChipsProps {
  selected: QuickSymptom[];
  selectedCustomIds?: string[];
  customCatalog?: CustomSymptomItem[];
  onChange: (nextSymptoms: QuickSymptom[], nextCustomIds: string[]) => void;
}

const ORDERED_SYMPTOMS: QuickSymptom[] = [
  'ras',
  'vaseuse_vertige',
  'fatigue',
  'essoufflement',
  'douleur',
  'autre',
];

/**
 * Chips cliquables de symptômes rapides (standards + personnalisés depuis le profil patiente).
 */
export const SymptomChips: React.FC<SymptomChipsProps> = ({
  selected,
  selectedCustomIds = [],
  customCatalog = [],
  onChange,
}) => {
  const toggleStandard = (symptom: QuickSymptom) => {
    if (symptom === 'ras') {
      onChange(['ras'], []);
      return;
    }

    const withoutRas = selected.filter((s) => s !== 'ras');
    const exists = withoutRas.includes(symptom);
    const next = exists
      ? withoutRas.filter((s) => s !== symptom)
      : [...withoutRas, symptom];

    if (next.length === 0 && selectedCustomIds.length === 0) {
      onChange(['ras'], []);
    } else {
      onChange(next, selectedCustomIds);
    }
  };

  const toggleCustom = (customId: string) => {
    const withoutRas = selected.filter((s) => s !== 'ras');
    const exists = selectedCustomIds.includes(customId);
    const nextCustom = exists
      ? selectedCustomIds.filter((id) => id !== customId)
      : [...selectedCustomIds, customId];

    if (withoutRas.length === 0 && nextCustom.length === 0) {
      onChange(['ras'], []);
    } else {
      onChange(withoutRas, nextCustom);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Symptômes rapides">
      {ORDERED_SYMPTOMS.map((symp) => {
        const isActive = selected.includes(symp);
        const isCritical = CRITICAL_SYMPTOMS.includes(symp);

        let activeClass =
          'border-sky-600 bg-sky-600 text-white shadow-sm dark:border-sky-500 dark:bg-sky-500';
        if (symp === 'ras') {
          activeClass =
            'border-emerald-600 bg-emerald-600 text-white shadow-sm dark:border-emerald-500 dark:bg-emerald-600';
        } else if (isCritical) {
          activeClass =
            'border-amber-600 bg-amber-600 text-white shadow-sm dark:border-amber-500 dark:bg-amber-600';
        }

        return (
          <button
            key={symp}
            type="button"
            onClick={() => toggleStandard(symp)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              isActive
                ? activeClass
                : 'border-slate-200 bg-slate-100/80 text-slate-700 hover:border-slate-300 hover:bg-slate-200/70 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {QUICK_SYMPTOM_LABELS[symp]}
          </button>
        );
      })}

      {customCatalog.map((custom) => {
        const isActive = selectedCustomIds.includes(custom.id);
        return (
          <button
            key={custom.id}
            type="button"
            onClick={() => toggleCustom(custom.id)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              isActive
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-500 dark:bg-indigo-500'
                : 'border-dashed border-slate-300 bg-white text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
            }`}
          >
            {custom.label}
          </button>
        );
      })}
    </div>
  );
};
