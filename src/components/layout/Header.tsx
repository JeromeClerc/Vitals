import React from 'react';
import { Activity, Sparkles } from 'lucide-react';
import { isGeminiConfigured } from '../../services/geminiService';
import type { AppUser } from '../../types';
import { UserMenu } from './UserMenu';

interface HeaderProps {
  user: AppUser;
  patientFullName: string;
  isDark: boolean;
  activeViewBadge?: string;
  stockAlertCount?: number;
  onLogoClick: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenPrescriptions: () => void;
  onOpenTreatmentReport: () => void;
  onOpenPdfExport: () => void;
  onExportExcel: () => void;
  onExportCsv: () => void;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  patientFullName,
  isDark,
  activeViewBadge,
  stockAlertCount = 0,
  onLogoClick,
  onToggleTheme,
  onOpenSettings,
  onOpenPrescriptions,
  onOpenTreatmentReport,
  onOpenPdfExport,
  onExportExcel,
  onExportCsv,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-3 sm:px-5">
        <button
          type="button"
          onClick={onLogoClick}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
          title="Retour au tableau de suivi Vitals"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-600 to-teal-600 text-white shadow-sm transition group-hover:shadow">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                Vitals
              </span>
              <span className="hidden items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 md:inline-flex dark:bg-sky-950/70 dark:text-sky-300">
                <Sparkles className="h-2.5 w-2.5" />
                {isGeminiConfigured ? 'Suivi Hybride + IA' : 'Suivi Clinique Déterministe'}
              </span>
              {activeViewBadge && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {activeViewBadge}
                </span>
              )}
            </div>
            <p className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
              Surveillance & suivi d’évolution à domicile (VD / CH)
            </p>
          </div>
        </button>

        <UserMenu
          user={user}
          patientFullName={patientFullName}
          isDark={isDark}
          stockAlertCount={stockAlertCount}
          onToggleTheme={onToggleTheme}
          onOpenSettings={onOpenSettings}
          onOpenPrescriptions={onOpenPrescriptions}
          onOpenTreatmentReport={onOpenTreatmentReport}
          onOpenPdfExport={onOpenPdfExport}
          onExportExcel={onExportExcel}
          onExportCsv={onExportCsv}
          onSignOut={onSignOut}
        />
      </div>
    </header>
  );
};
