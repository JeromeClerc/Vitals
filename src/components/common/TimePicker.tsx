import React, { useRef } from 'react';
import { Clock } from 'lucide-react';

interface TimePickerProps {
  value: string; // HH:mm
  onChange: (hhMm: string) => void;
  label?: string;
  className?: string;
}

/**
 * Sélecteur d'heure au format 24h suisse HH:mm, modifiable au clic.
 */
export const TimePicker: React.FC<TimePickerProps> = ({
  value,
  onChange,
  label,
  className = '',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleOpenPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
        return;
      } catch {
        // Fallback
      }
    }
    el.focus();
  };

  return (
    <div className={`relative inline-flex flex-col ${className}`}>
      {label && (
        <span className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-400">
          {label}
        </span>
      )}
      <div
        onClick={handleOpenPicker}
        className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-800 shadow-sm transition hover:border-sky-400 focus-within:ring-2 focus-within:ring-sky-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      >
        <Clock className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <input
          ref={inputRef}
          type="time"
          value={value}
          aria-label={label || 'Heure de la mesure'}
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
          }}
          className="w-[54px] cursor-pointer bg-transparent tabular-nums text-slate-800 focus:outline-none dark:text-slate-100"
        />
      </div>
    </div>
  );
};
