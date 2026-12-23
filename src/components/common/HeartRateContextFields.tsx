import React from 'react';
import type { BloodPressureContext, HeartRateSource } from '../../types';
import { BP_CONTEXT_LABELS, HEART_RATE_SOURCE_LABELS } from '../../utils/formatters';

interface HeartRateContextFieldsProps {
  heartRate: string;
  onHeartRateChange: (value: string) => void;
  context: BloodPressureContext;
  onContextChange: (context: BloodPressureContext) => void;
  /** Mesure parente / appareil auquel le pouls et la condition sont corrélés */
  source: HeartRateSource;
  /** Variante d'affichage : ligne d'ajout ('create') ou édition en ligne ('edit') */
  variant?: 'create' | 'edit';
}

/**
 * Composant unique et réutilisable regroupant la saisie optionnelle des BPM
 * et le sélecteur de condition de mesure (« Au repos », « Après effort », etc.),
 * partagé à l'identique entre Pression artérielle et SpO₂.
 */
export const HeartRateContextFields: React.FC<HeartRateContextFieldsProps> = ({
  heartRate,
  onHeartRateChange,
  context,
  onContextChange,
  source,
  variant = 'create',
}) => {
  const sourceLabel = HEART_RATE_SOURCE_LABELS[source];
  const isEdit = variant === 'edit';

  const inputBorderClass = isEdit
    ? 'w-[88px] border-slate-300 px-2'
    : 'w-[92px] border-slate-200 px-2.5 shadow-sm focus:ring-2 focus:ring-sky-500/25';

  const selectBorderClass = isEdit
    ? 'border-slate-300'
    : 'border-slate-200 shadow-sm';

  return (
    <>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          inputMode="numeric"
          placeholder="Optionnel"
          aria-label={`${isEdit ? 'Modifier pouls' : 'Pouls'} en BPM (${sourceLabel}, optionnel)`}
          value={heartRate}
          onChange={(e) => onHeartRateChange(e.target.value)}
          className={`h-10 rounded-lg border bg-white text-center text-sm font-semibold tabular-nums text-slate-900 placeholder:text-xs placeholder:font-normal focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white ${inputBorderClass}`}
        />
        <span className="text-[11px] font-medium text-slate-500">BPM</span>
      </div>

      <select
        value={context}
        aria-label={`${isEdit ? 'Modifier la condition' : 'Condition'} de la mesure (${sourceLabel})`}
        onChange={(e) => onContextChange(e.target.value as BloodPressureContext)}
        className={`h-10 rounded-lg border bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 ${selectBorderClass}`}
      >
        {(Object.keys(BP_CONTEXT_LABELS) as BloodPressureContext[]).map((ctx) => (
          <option key={ctx} value={ctx}>
            {BP_CONTEXT_LABELS[ctx]}
          </option>
        ))}
      </select>
    </>
  );
};
