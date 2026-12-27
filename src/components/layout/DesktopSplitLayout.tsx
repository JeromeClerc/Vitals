import React from 'react';
import {
  Activity,
  BarChart3,
  Droplets,
  HeartPulse,
  Scale,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { RightPanelTab, VitalModuleTab } from '../../types';

interface DesktopSplitLayoutProps {
  activeLeftTab: VitalModuleTab;
  availableLeftTabs?: VitalModuleTab[];
  onSelectLeftTab: (tab: VitalModuleTab) => void;
  activeRightTab: RightPanelTab;
  onSelectRightTab: (tab: RightPanelTab) => void;
  leftContent: React.ReactNode;
  topRightContent: React.ReactNode;
  rightContent: React.ReactNode;
}

const LEFT_TABS: Array<{
  id: VitalModuleTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'bp', label: 'Pression artérielle', icon: HeartPulse },
  { id: 'glucose', label: 'Glycémie', icon: Droplets },
  { id: 'spo2', label: 'SpO2', icon: Wind },
  { id: 'temperature', label: 'Température', icon: Thermometer },
  { id: 'weight', label: 'Poids', icon: Scale },
];

/**
 * Mise en page Tablette & Desktop (>= 768px) :
 * - Colonne gauche (50%) : onglets des 5 modules de saisie & historique
 * - Colonne droite (50%) divisée verticalement en 50% / 50% :
 *   - Haut (50%) : Module Semainier
 *   - Bas (50%) : État général du jour et Statistiques
 */
export const DesktopSplitLayout: React.FC<DesktopSplitLayoutProps> = ({
  activeLeftTab,
  availableLeftTabs,
  onSelectLeftTab,
  activeRightTab,
  onSelectRightTab,
  leftContent,
  topRightContent,
  rightContent,
}) => {
  const visibleLeftTabs =
    availableLeftTabs && availableLeftTabs.length > 0
      ? LEFT_TABS.filter((t) => availableLeftTabs.includes(t.id))
      : LEFT_TABS;

  return (
    <div className="mx-auto hidden w-full max-w-[1600px] flex-1 grid-cols-2 gap-5 px-4 py-4 md:grid lg:px-6">
      {/* COLONNE GAUCHE (50%) : modules de constantes activés */}
      <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200/80 bg-slate-50/70 p-2 rounded-t-2xl dark:border-slate-800 dark:bg-slate-900/60">
          {visibleLeftTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeLeftTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectLeftTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition lg:text-sm ${
                  active
                    ? 'bg-white text-sky-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:text-sky-300 dark:ring-slate-700'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <div className="flex-1 p-4 lg:p-5">{leftContent}</div>
      </section>

      {/* COLONNE DROITE (50%) : Divisée verticalement 50% Semainier / 50% État général & Statistiques */}
      <div className="grid min-w-0 grid-rows-2 gap-4 md:h-[calc(100vh-7.5rem)]">
        {/* HAUT (50%) : Semainier */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex-1 overflow-y-auto p-4 lg:p-5">{topRightContent}</div>
        </section>

        {/* BAS (50%) : État général du jour & Statistiques */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-slate-50/70 p-2 rounded-t-2xl dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectRightTab('overview')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition lg:text-sm ${
                  activeRightTab === 'overview'
                    ? 'bg-white text-sky-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:text-sky-300 dark:ring-slate-700'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50'
                }`}
              >
                <Activity className="h-4 w-4" />
                <span>État général du jour</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectRightTab('stats')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition lg:text-sm ${
                  activeRightTab === 'stats'
                    ? 'bg-white text-sky-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:text-sky-300 dark:ring-slate-700'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                <span>Statistiques</span>
              </button>
            </div>

            <span className="hidden pr-2 text-[11px] font-medium text-emerald-600 xl:inline-flex items-center gap-1.5 dark:text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Temps réel
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-4 lg:p-5">{rightContent}</div>
        </section>
      </div>
    </div>
  );
};
