import React, { useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Pill,
  Plus,
} from 'lucide-react';
import type {
  IntakeMoment,
  MedicationIntakeLog,
  Prescription,
  PrescriptionMedication,
} from '../../types';
import {
  INTAKE_MOMENTS,
  isMedicationScheduledOnDate,
  MOMENT_LABELS,
  type StockForecast,
} from '../../services/medicationEngine';

type PlannerMode = 'day' | 'week' | 'month';

export interface WeeklyPlannerViewProps {
  activePrescriptions: Prescription[];
  intakeLogs: MedicationIntakeLog[];
  stockAlerts: StockForecast[];
  onToggleIntake: (
    prescription: Prescription,
    medicationId: string,
    date: string,
    moment: IntakeMoment,
    quantite: number,
    existingLog?: MedicationIntakeLog
  ) => Promise<void>;
  onOpenPrescriptions?: () => void;
}

interface ScheduledSlotItem {
  prescription: Prescription;
  medication: PrescriptionMedication;
  moment: IntakeMoment;
  quantite: number;
  log?: MedicationIntakeLog;
}

export const WeeklyPlannerView: React.FC<WeeklyPlannerViewProps> = ({
  activePrescriptions,
  intakeLogs,
  stockAlerts,
  onToggleIntake,
  onOpenPrescriptions,
}) => {
  const [mode, setMode] = useState<PlannerMode>('day');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [openTooltipKey, setOpenTooltipKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const today = new Date();
  const cursorStr = format(cursorDate, 'yyyy-MM-dd');

  const logIndex = useMemo(() => {
    const map = new Map<string, MedicationIntakeLog>();
    for (const log of intakeLogs) {
      map.set(`${log.date}_${log.medicationId}_${log.moment}`, log);
    }
    return map;
  }, [intakeLogs]);

  const getScheduledItemsForDate = (dateStr: string): ScheduledSlotItem[] => {
    const items: ScheduledSlotItem[] = [];
    for (const presc of activePrescriptions) {
      for (const med of presc.medicaments) {
        if (!med.active || med.en_reserve) continue;
        if (!isMedicationScheduledOnDate(med, dateStr, presc.date_emission)) continue;
        for (const slot of med.prises_par_jour) {
          if (slot.quantite <= 0) continue;
          const log = logIndex.get(`${dateStr}_${med.id}_${slot.moment}`);
          items.push({
            prescription: presc,
            medication: med,
            moment: slot.moment,
            quantite: slot.quantite,
            log,
          });
        }
      }
    }
    return items;
  };

  const reserveMeds = useMemo(() => {
    const list: Array<{ prescription: Prescription; medication: PrescriptionMedication }> = [];
    for (const presc of activePrescriptions) {
      for (const med of presc.medicaments) {
        if (med.active && med.en_reserve) {
          list.push({ prescription: presc, medication: med });
        }
      }
    }
    return list;
  }, [activePrescriptions]);

  const dayItemsByMoment = useMemo(() => {
    const grouped: Record<IntakeMoment, ScheduledSlotItem[]> = {
      matin: [],
      midi: [],
      soir: [],
      coucher: [],
    };
    for (const item of getScheduledItemsForDate(cursorStr)) {
      grouped[item.moment].push(item);
    }
    return grouped;
  }, [activePrescriptions, logIndex, cursorStr]);

  const weekDays = useMemo(() => {
    const start = startOfWeek(cursorDate, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [cursorDate]);

  const monthGridDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursorDate), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(cursorDate), { weekStartsOn: 1 });
    const days: Date[] = [];
    let d = start;
    while (d <= end) {
      days.push(d);
      d = addDays(d, 1);
    }
    return days;
  }, [cursorDate]);

  const handleStep = (direction: -1 | 1) => {
    if (mode === 'day') setCursorDate((d) => addDays(d, direction));
    else if (mode === 'week') setCursorDate((d) => addWeeks(d, direction));
    else setCursorDate((d) => addMonths(d, direction));
  };

  const handleToggle = async (
    prescription: Prescription,
    medicationId: string,
    dateStr: string,
    moment: IntakeMoment,
    quantite: number,
    existingLog?: MedicationIntakeLog
  ) => {
    const key = `${dateStr}_${medicationId}_${moment}`;
    if (busyKey === key) return;
    setBusyKey(key);
    try {
      await onToggleIntake(prescription, medicationId, dateStr, moment, quantite, existingLog);
    } finally {
      setBusyKey(null);
    }
  };

  const hasAnyActiveMedication = activePrescriptions.some((p) =>
    p.medicaments.some((m) => m.active)
  );

  const periodHeading =
    mode === 'day'
      ? format(cursorDate, 'EEEE dd.MM.yyyy', { locale: fr })
      : mode === 'week'
        ? `Semaine du ${format(weekDays[0], 'dd.MM')} au ${format(weekDays[6], 'dd.MM.yyyy')}`
        : format(cursorDate, 'MMMM yyyy', { locale: fr });

  return (
    <section className="space-y-3" aria-label="Semainier des prises">
      {/* En-tête + sélecteur Jour / Semaine / Mois */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-medical-600 dark:text-medical-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Semainier
          </h2>
          {stockAlerts.length > 0 && (
            <button
              type="button"
              onClick={onOpenPrescriptions}
              className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-800 hover:bg-orange-200 dark:bg-orange-900/50 dark:text-orange-200"
              title="Voir les alertes de stock"
            >
              <AlertTriangle className="h-3 w-3" />
              {stockAlerts.length} stock bas
            </button>
          )}
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-800">
          {(['day', 'week', 'month'] as PlannerMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md px-2.5 py-1 transition ${
                mode === m
                  ? 'bg-white text-medical-700 shadow-xs dark:bg-slate-700 dark:text-medical-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {m === 'day' ? 'Jour' : m === 'week' ? 'Semaine' : 'Mois'}
            </button>
          ))}
        </div>
      </div>

      {/* Navigation temporelle */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-800/50">
        <button
          type="button"
          onClick={() => handleStep(-1)}
          className="rounded-lg p-1 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700"
          aria-label="Précédent"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold capitalize text-slate-800 dark:text-slate-100">
            {periodHeading}
          </span>
          {!isSameDay(cursorDate, today) && (
            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="rounded-md bg-medical-100 px-2 py-0.5 text-[10px] font-semibold text-medical-700 hover:bg-medical-200 dark:bg-medical-900/50 dark:text-medical-300"
            >
              Aujourd’hui
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => handleStep(1)}
          className="rounded-lg p-1 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700"
          aria-label="Suivant"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* État vide */}
      {!hasAnyActiveMedication ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center dark:border-slate-700 dark:bg-slate-900/60">
          <Pill className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
            Aucun traitement actif dans le semainier
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Ajoutez et validez une ordonnance pour suivre vos prises horodatées.
          </p>
          {onOpenPrescriptions && (
            <button
              type="button"
              onClick={onOpenPrescriptions}
              className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-medical-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-medical-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Gérer mes ordonnances
            </button>
          )}
        </div>
      ) : (
        <>
          {/* VUE JOUR */}
          {mode === 'day' && (
            <div className="space-y-2.5">
              {INTAKE_MOMENTS.map((moment) => {
                const items = dayItemsByMoment[moment];
                if (items.length === 0) return null;

                return (
                  <div
                    key={moment}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/80"
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-medical-700 dark:text-medical-300">
                        {MOMENT_LABELS[moment]}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {items.filter((i) => Boolean(i.log)).length}/{items.length} pris
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {items.map((item) => {
                        const rowKey = `${cursorStr}_${item.medication.id}_${moment}`;
                        const isChecked = Boolean(item.log);
                        const isTooltipOpen = openTooltipKey === rowKey;
                        const instructionText =
                          item.medication.instructions_prise || 'Aucune consigne particulière';

                        return (
                          <div
                            key={rowKey}
                            className={`relative flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition ${
                              isChecked
                                ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/50 dark:bg-emerald-950/25'
                                : 'border-slate-200/80 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40'
                            }`}
                          >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={busyKey === rowKey}
                                onChange={() =>
                                  handleToggle(
                                    item.prescription,
                                    item.medication.id,
                                    cursorStr,
                                    moment,
                                    item.quantite,
                                    item.log
                                  )
                                }
                                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              />
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-xs font-semibold ${
                                    isChecked
                                      ? 'text-emerald-900 line-through dark:text-emerald-200'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {item.medication.nom}{' '}
                                  <span className="font-normal text-slate-600 dark:text-slate-300">
                                    {item.medication.dosage}
                                  </span>
                                </p>
                                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                                  <span>
                                    Qté : {item.quantite} ({item.medication.forme})
                                  </span>
                                  <span>• Stock : {item.medication.stock_actuel}</span>
                                  {item.log && (
                                    <span className="inline-flex items-center gap-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                                      <Clock className="h-2.5 w-2.5" />
                                      Pris à {format(parseISO(item.log.takenAt), 'HH:mm')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </label>

                            {/* Icône Info (i) : survol desktop + clic mobile */}
                            <div className="relative shrink-0 group">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenTooltipKey(isTooltipOpen ? null : rowKey)
                                }
                                className="rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-medical-600 dark:hover:bg-slate-700 dark:hover:text-medical-300"
                                aria-label={`Instructions pour ${item.medication.nom}`}
                              >
                                <Info className="h-4 w-4" />
                              </button>
                              <div
                                className={`pointer-events-none absolute right-0 top-7 z-20 w-52 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white shadow-lg transition dark:border-slate-700 ${
                                  isTooltipOpen
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                {instructionText}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Section En réserve / si besoin */}
              {reserveMeds.length > 0 && (
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/20">
                  <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                    En réserve / si besoin
                  </span>
                  <div className="space-y-1.5">
                    {reserveMeds.map(({ prescription, medication }) => {
                      const log = logIndex.get(`${cursorStr}_${medication.id}_matin`);
                      const rowKey = `${cursorStr}_${medication.id}_matin`;
                      const isChecked = Boolean(log);
                      const isTooltipOpen = openTooltipKey === rowKey;

                      return (
                        <div
                          key={rowKey}
                          className="relative flex items-center justify-between gap-2 rounded-lg border border-indigo-200/70 bg-white px-2.5 py-2 dark:border-indigo-900/40 dark:bg-slate-900/80"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={busyKey === rowKey}
                              onChange={() =>
                                handleToggle(
                                  prescription,
                                  medication.id,
                                  cursorStr,
                                  'matin',
                                  1,
                                  log
                                )
                              }
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {medication.nom}{' '}
                                <span className="font-normal text-slate-500">
                                  {medication.dosage}
                                </span>
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                Stock : {medication.stock_actuel} u.
                                {log
                                  ? ` • Pris à ${format(parseISO(log.takenAt), 'HH:mm')}`
                                  : ' • Cocher uniquement si pris'}
                              </p>
                            </div>
                          </label>

                          <div className="relative shrink-0 group">
                            <button
                              type="button"
                              onClick={() => setOpenTooltipKey(isTooltipOpen ? null : rowKey)}
                              className="rounded-full p-1 text-slate-400 hover:text-indigo-600"
                              aria-label={`Instructions pour ${medication.nom}`}
                            >
                              <Info className="h-4 w-4" />
                            </button>
                            <div
                              className={`pointer-events-none absolute right-0 top-7 z-20 w-52 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] text-white shadow-lg transition ${
                                isTooltipOpen
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              En réserve / si besoin
                              {medication.instructions_prise
                                ? ` — ${medication.instructions_prise}`
                                : ''}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VUE SEMAINE */}
          {mode === 'week' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80">
              <div className="grid min-w-[540px] grid-cols-7 divide-x divide-slate-200 dark:divide-slate-800">
                {weekDays.map((day) => {
                  const dStr = format(day, 'yyyy-MM-dd');
                  const items = getScheduledItemsForDate(dStr);
                  const isToday = isSameDay(day, today);
                  return (
                    <div key={dStr} className="p-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCursorDate(day);
                          setMode('day');
                        }}
                        className={`mb-2 w-full rounded-lg px-1 py-1 text-center text-[11px] font-semibold transition ${
                          isToday
                            ? 'bg-medical-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className="capitalize">{format(day, 'EEE', { locale: fr })}</div>
                        <div>{format(day, 'dd.MM')}</div>
                      </button>

                      <div className="space-y-1">
                        {items.length === 0 ? (
                          <p className="py-2 text-center text-[10px] text-slate-400">—</p>
                        ) : (
                          items.map((item) => {
                            const key = `${dStr}_${item.medication.id}_${item.moment}`;
                            const checked = Boolean(item.log);
                            return (
                              <button
                                key={key}
                                type="button"
                                disabled={busyKey === key}
                                onClick={() =>
                                  handleToggle(
                                    item.prescription,
                                    item.medication.id,
                                    dStr,
                                    item.moment,
                                    item.quantite,
                                    item.log
                                  )
                                }
                                className={`flex w-full items-center gap-1 rounded-md border px-1.5 py-1 text-left text-[10px] transition ${
                                  checked
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-medical-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                }`}
                                title={`${MOMENT_LABELS[item.moment]} — ${item.medication.nom} ${item.medication.dosage}`}
                              >
                                <span
                                  className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                    checked
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : 'border-slate-400 bg-white dark:bg-slate-900'
                                  }`}
                                >
                                  {checked && <Check className="h-2.5 w-2.5" />}
                                </span>
                                <span className="truncate">
                                  {MOMENT_LABELS[item.moment][0]}•{item.medication.nom}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VUE MOIS */}
          {mode === 'month' && (
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/80">
              <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-slate-400">
                {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthGridDays.map((day) => {
                  const dStr = format(day, 'yyyy-MM-dd');
                  const items = getScheduledItemsForDate(dStr);
                  const taken = items.filter((i) => Boolean(i.log)).length;
                  const total = items.length;
                  const inMonth = isSameMonth(day, cursorDate);
                  const isToday = isSameDay(day, today);

                  let dotColor = 'bg-slate-300 dark:bg-slate-700';
                  if (total > 0) {
                    if (taken === total) dotColor = 'bg-emerald-500';
                    else if (taken > 0) dotColor = 'bg-amber-500';
                    else if (day < today) dotColor = 'bg-rose-400';
                  }

                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => {
                        setCursorDate(day);
                        setMode('day');
                      }}
                      className={`flex flex-col items-center rounded-lg border p-1.5 text-[11px] transition ${
                        isToday
                          ? 'border-medical-500 bg-medical-50 font-bold text-medical-800 dark:bg-medical-950/50 dark:text-medical-200'
                          : inMonth
                            ? 'border-slate-200/70 bg-white text-slate-700 hover:border-medical-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                            : 'border-transparent bg-slate-50/50 text-slate-400 dark:bg-slate-900/30 dark:text-slate-600'
                      }`}
                    >
                      <span>{format(day, 'd')}</span>
                      {total > 0 && (
                        <span className="mt-1 flex items-center gap-1 text-[9px] text-slate-500 dark:text-slate-400">
                          <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                          {taken}/{total}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
