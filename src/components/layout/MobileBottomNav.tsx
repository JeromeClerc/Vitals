import React from 'react';
import {
  Droplets,
  HeartPulse,
  Home,
  Scale,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { MobileNavTab } from '../../types';

interface MobileBottomNavProps {
  activeTab: MobileNavTab;
  onSelectTab: (tab: MobileNavTab) => void;
}

/**
 * Ligne principale stricte selon la spécification :
 * Tension | SpO2 | Glycémie | Température | Poids
 */
const MAIN_ROW_ITEMS: Array<{
  id: Exclude<MobileNavTab, 'home'>;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'bp', label: 'Tension', icon: HeartPulse },
  { id: 'spo2', label: 'SpO2', icon: Wind },
  { id: 'glucose', label: 'Glycémie', icon: Droplets },
  { id: 'temperature', label: 'Température', icon: Thermometer },
  { id: 'weight', label: 'Poids', icon: Scale },
];

/**
 * Centre du bouton Home et de son encoche : limite entre Température et Poids,
 * soit 4/5 de la grille, en tenant compte de son padding horizontal (px-1.5 = 6px).
 */
const HOME_CENTER = '(80% - 3.6px)';
const NOTCH_WIDTH = 96;

/**
 * Menu principal mobile (< 768px) conforme au croquis de référence :
 * - Bouton circulaire « Home / Accueil » surélevé dans une encoche concave, entre Température et Poids.
 * - Ligne principale de 5 constantes : Tension | SpO2 | Glycémie | Température | Poids.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const isHomeActive = activeTab === 'home';

  return (
    <nav
      aria-label="Navigation principale mobile"
      className="fixed inset-x-0 bottom-0 z-40 select-none md:hidden"
    >
      <div className="relative drop-shadow-[0_-4px_14px_rgba(15,23,42,0.08)] dark:drop-shadow-[0_-4px_16px_rgba(0,0,0,0.45)]">
        {/* Bouton circulaire flottant « Home / Accueil » */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          aria-label="Accueil — Dashboard"
          aria-current={isHomeActive ? 'page' : undefined}
          style={{ left: `calc${HOME_CENTER}` }}
          className={`absolute -top-7 z-20 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40 ${
            isHomeActive
              ? 'border-sky-600 bg-gradient-to-br from-sky-500 to-sky-700 text-white shadow-md ring-4 ring-sky-100/90 dark:border-sky-400 dark:ring-sky-950/80'
              : 'border-slate-200 bg-white text-slate-600 shadow-md hover:border-sky-300 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          <Home className="h-5 w-5" />
        </button>

        {/* Fond géométrique avec coins supérieurs arrondis et encoche concave sans déformation */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 flex h-[76px] w-full"
        >
          {/* Aile gauche */}
          <div
            style={{ width: `calc(${HOME_CENTER} - ${NOTCH_WIDTH / 2}px)` }}
            className="h-full shrink-0 rounded-tl-[24px] border-l border-t border-slate-200/95 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
          />

          {/* Pièce fixe (96×76) dessinant l'encoche demi-circulaire autour du bouton Home */}
          <svg
            viewBox="0 0 96 76"
            className=" -mx-[0.5px] h-[76px] w-[96px] shrink-0 overflow-visible"
          >
            <path
              d="M 0 0.5 L 6 0.5 C 13 0.5 16 6 19 11 A 31 31 0 0 0 77 11 C 80 6 83 0.5 90 0.5 L 96 0.5 L 96 76 L 0 76 Z"
              className="fill-white/95 dark:fill-slate-900/95"
            />
            <path
              d="M 0 0.5 L 6 0.5 C 13 0.5 16 6 19 11 A 31 31 0 0 0 77 11 C 80 6 83 0.5 90 0.5 L 96 0.5"
              fill="none"
              strokeWidth="1"
              className="stroke-slate-200/95 dark:stroke-slate-800"
            />
          </svg>

          {/* Aile droite */}
          <div className="h-full flex-1 rounded-tr-[24px] border-r border-t border-slate-200/95 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95" />
        </div>

        {/* Ligne principale des 5 modules : Tension | SpO2 | Glycémie | Température | Poids */}
        <div className="relative z-10 grid h-[76px] grid-cols-5 items-end px-1.5 pb-2 pt-6">
          {MAIN_ROW_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 py-0.5 text-[10.5px] font-medium transition focus:outline-none ${
                  isActive
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    isActive
                      ? 'bg-sky-100/90 text-sky-700 dark:bg-sky-950/90 dark:text-sky-300'
                      : ''
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="max-w-full truncate px-0.5 leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Zone de sécurité inférieure iOS / Android (safe-area-inset-bottom) */}
        <div className="bg-white/95 pb-[env(safe-area-inset-bottom)] dark:bg-slate-900/95" />
      </div>
    </nav>
  );
};
