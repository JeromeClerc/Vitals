import React from 'react';
import {
  Activity,
  Droplets,
  HeartPulse,
  LayoutGrid,
  Wind,
} from 'lucide-react';
import type { MobileNavTab } from '../../types';

interface MobileBottomNavProps {
  activeTab: MobileNavTab;
  onSelectTab: (tab: MobileNavTab) => void;
}

const NAV_ITEMS: Array<{
  id: MobileNavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'overview', label: 'État général', icon: Activity },
  { id: 'bp', label: 'Tension', icon: HeartPulse },
  { id: 'glucose', label: 'Glycémie', icon: Droplets },
  { id: 'spo2', label: 'SpO2', icon: Wind },
  { id: 'more', label: 'Plus', icon: LayoutGrid },
];

/**
 * Barre de navigation fixe en bas réservée aux smartphones (< 768px).
 * 5 icônes lisibles et tactiles, sans aucun footer.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Navigation principale mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="grid h-16 grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                isActive
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  isActive
                    ? 'bg-sky-100/90 text-sky-700 dark:bg-sky-950/90 dark:text-sky-300'
                    : ''
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
