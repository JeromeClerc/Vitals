import React from 'react';
import type { DailyStatusLevel, StatusLevel } from '../../types';
import { DAILY_STATUS_LABELS, STATUS_LABELS } from '../../utils/formatters';

interface StatusBadgeProps {
  status: StatusLevel;
  label?: string;
  size?: 'xs' | 'sm';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = 'xs',
}) => {
  const styles: Record<StatusLevel, string> = {
    green:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/70',
    orange:
      'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/70',
    red: 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/70',
  };

  const dotStyles: Record<StatusLevel, string> = {
    green: 'bg-emerald-500',
    orange: 'bg-amber-500',
    red: 'bg-rose-600',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${
        size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${styles[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotStyles[status]}`} />
      {label ?? STATUS_LABELS[status]}
    </span>
  );
};

interface DailyStatusBadgeProps {
  status: DailyStatusLevel;
}

export const DailyStatusBadge: React.FC<DailyStatusBadgeProps> = ({ status }) => {
  const styles: Record<DailyStatusLevel, string> = {
    stable:
      'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    to_watch:
      'bg-yellow-100 text-yellow-900 border-yellow-300 dark:bg-yellow-950/70 dark:text-yellow-200 dark:border-yellow-800',
    vigilance:
      'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    alert:
      'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
  };

  const dots: Record<DailyStatusLevel, string> = {
    stable: 'bg-emerald-500',
    to_watch: 'bg-yellow-500',
    vigilance: 'bg-orange-500',
    alert: 'bg-rose-600',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[status]}`}
    >
      <span className={`h-2 w-2 rounded-full ${dots[status]}`} />
      {DAILY_STATUS_LABELS[status]}
    </span>
  );
};
