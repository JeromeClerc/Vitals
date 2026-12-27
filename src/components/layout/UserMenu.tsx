import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  LogOut,
  Moon,
  Pill,
  Settings,
  Sun,
  User,
  Users,
} from 'lucide-react';
import type { AppUser } from '../../types';

interface UserMenuProps {
  user: AppUser;
  patientFullName: string;
  isDark: boolean;
  stockAlertCount?: number;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenPatients: () => void;
  onOpenCaregivers?: () => void;
  onOpenPrescriptions: () => void;
  onOpenTreatmentReport: () => void;
  onOpenPdfExport: () => void;
  onExportExcel: () => void;
  onExportCsv: () => void;
  onSignOut: () => void;
}

export const UserMenu: React.FC<UserMenuProps> = ({
  user,
  patientFullName,
  isDark,
  stockAlertCount = 0,
  onToggleTheme,
  onOpenSettings,
  onOpenPatients,
  onOpenCaregivers,
  onOpenPrescriptions,
  onOpenTreatmentReport,
  onOpenPdfExport,
  onExportExcel,
  onExportCsv,
  onSignOut,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Menu Utilisateur"
        className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-sky-300 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-sky-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        <span className="hidden max-w-[150px] truncate text-xs font-medium text-slate-600 sm:inline dark:text-slate-300">
          {patientFullName}
        </span>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/70 dark:text-sky-300">
          <User className="h-4 w-4" />
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-72 origin-top-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl ring-1 ring-black/5 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Dossier : {patientFullName}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {user.email || 'Session locale'}
              {user.isLocalMode ? ' • Mode local' : ''}
            </p>
          </div>

          <div className="py-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenPatients();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Users className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <span>Gestion des patients</span>
            </button>

            {user.accountType === 'organization' && onOpenCaregivers && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenCaregivers();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Building2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <span>Gestion des soignants</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Settings className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span>Profil & Réglages patiente</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenPrescriptions();
              }}
              className="flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-2.5">
                <Pill className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>Mes ordonnances</span>
              </span>
              {stockAlertCount > 0 && (
                <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800 dark:bg-orange-900/60 dark:text-orange-200">
                  {stockAlertCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenTreatmentReport();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ClipboardCheck className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <span>Rapport de traitement</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenPdfExport();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              <span>Export PDF (A4 1 page)</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onExportExcel();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Export Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onExportCsv();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <span>Export CSV (.csv)</span>
            </button>
          </div>

          <div className="border-t border-slate-100 py-1 dark:border-slate-800">
            <button
              type="button"
              role="menuitem"
              onClick={onToggleTheme}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-2.5">
                {isDark ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-500" />
                )}
                <span>Mode sombre</span>
              </span>
              <span
                className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                  isDark ? 'bg-sky-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    isDark ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <LogOut className="h-4 w-4" />
              <span>Déconnexion</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
