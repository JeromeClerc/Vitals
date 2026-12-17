import React from 'react';
import type { ThresholdRange } from '../../types';

interface ThresholdBarProps {
  range: ThresholdRange;
  unit: string;
  isSpo2Ceiling?: boolean;
}

/**
 * Barre visuelle de prévisualisation à 5 zones colorées :
 * Rouge bas | Orange bas | Vert (zone de confort) | Orange haut | Rouge haut
 */
export const ThresholdBar: React.FC<ThresholdBarProps> = ({
  range,
  unit,
  isSpo2Ceiling = false,
}) => {
  return (
    <div className="space-y-1.5">
      <div className="flex h-3 w-full overflow-hidden rounded-full border border-slate-200/80 shadow-inner dark:border-slate-700">
        <div
          className="w-[15%] bg-rose-500/85"
          title={`Rouge bas : < ${range.orangeLowMin} ${unit}`}
        />
        <div
          className="w-[20%] bg-amber-400/90"
          title={`Orange bas : ${range.orangeLowMin} à ${range.greenMin} ${unit}`}
        />
        <div
          className={`${isSpo2Ceiling ? 'w-[65%]' : 'w-[30%]'} bg-emerald-500/90`}
          title={`Zone de confort (Vert) : ${range.greenMin} à ${range.greenMax} ${unit}`}
        />
        {!isSpo2Ceiling && (
          <>
            <div
              className="w-[20%] bg-amber-400/90"
              title={`Orange haut : ${range.greenMax} à ${range.orangeHighMax} ${unit}`}
            />
            <div
              className="w-[15%] bg-rose-500/85"
              title={`Rouge haut : > ${range.orangeHighMax} ${unit}`}
            />
          </>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
        <span className="font-medium text-rose-600 dark:text-rose-400">
          &lt; {range.orangeLowMin}
        </span>
        <span className="font-medium text-amber-700 dark:text-amber-400">
          {range.orangeLowMin}–{range.greenMin}
        </span>
        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          Cible {range.greenMin}–{range.greenMax} {unit}
        </span>
        {!isSpo2Ceiling ? (
          <>
            <span className="font-medium text-amber-700 dark:text-amber-400">
              {range.greenMax}–{range.orangeHighMax}
            </span>
            <span className="font-medium text-rose-600 dark:text-rose-400">
              &gt; {range.orangeHighMax}
            </span>
          </>
        ) : (
          <span className="text-slate-400">Max 100 %</span>
        )}
      </div>
    </div>
  );
};
