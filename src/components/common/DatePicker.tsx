import React, { useRef } from 'react';
import { Calendar } from 'lucide-react';
import { formatSwissDate } from '../../utils/formatters';

interface DatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (yyyyMmDd: string) => void;
  label?: string;
  className?: string;
}

/**
 * Sélecteur de date affichant systématiquement le format suisse JJ.MM.AAAA,
 * tout en ouvrant le calendrier natif tactile au clic.
 */
export const DatePicker: React.FC<DatePickerProps> = ({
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
        // Fallback focus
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
      <button
        type="button"
        onClick={handleOpenPicker}
        title="Modifier la date (JJ.MM.AAAA)"
        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-800 shadow-sm transition hover:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      >
        <Calendar className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <span className="tabular-nums">{value ? formatSwissDate(value) : 'JJ.MM.AAAA'}</span>
      </button>
      <input
        ref={inputRef}
        type="date"
        value={value}
        aria-label={label || 'Date de la mesure'}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="pointer-events-none absolute bottom-0 left-0 h-0 w-0 opacity-0"
        tabIndex={-1}
      />
    </div>
  );
};
