import React, { useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Database,
  Sparkles,
} from 'lucide-react';
import {
  evaluateHeartRateField,
  evaluateThreshold,
} from '../../services/evaluationEngine';
import {
  enrichDailySummaryWithGemini,
  isGeminiConfigured,
} from '../../services/geminiService';
import type {
  BloodPressureEntry,
  DailyHealthOverview,
  DailyStatusLevel,
  HeartRateEntry,
  PatientProfile,
  VitalEntry,
} from '../../types';
import {
  BP_CONTEXT_LABELS,
  formatSymptomsList,
  formatSwissTime,
  formatTimelineDayLabel,
  GLUCOSE_CONTEXT_LABELS,
  HEART_RATE_SOURCE_LABELS,
  VITAL_TYPE_LABELS,
} from '../../utils/formatters';
import { DailyStatusBadge, StatusBadge } from '../common/StatusBadge';
import { HighlightedNumber } from '../vitals/VitalRowStyles';

interface DailyOverviewTimelineProps {
  overviews: DailyHealthOverview[];
  bpEntries: BloodPressureEntry[];
  vitalEntries: VitalEntry[];
  heartRates: HeartRateEntry[];
  getLinkedHeartRate?: (recordId: string) => HeartRateEntry | undefined;
  profile: PatientProfile;
  onLoadSampleData?: () => Promise<void>;
}

const CARD_BORDER_BY_LEVEL: Record<DailyStatusLevel, string> = {
  stable:
    'border-emerald-200/90 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20',
  to_watch:
    'border-yellow-300/90 bg-yellow-50/45 dark:border-yellow-900/60 dark:bg-yellow-950/20',
  vigilance:
    'border-amber-300/90 bg-amber-50/55 dark:border-amber-800/70 dark:bg-amber-950/25',
  alert: 'border-rose-300/95 bg-rose-50/65 dark:border-rose-800/80 dark:bg-rose-950/30',
};

export const DailyOverviewTimeline: React.FC<DailyOverviewTimelineProps> = ({
  overviews,
  bpEntries,
  vitalEntries,
  heartRates,
  getLinkedHeartRate,
  profile,
  onLoadSampleData,
}) => {
  const [expandedDate, setExpandedDate] = useState<string | null>(() =>
    overviews[0]?.date ?? null
  );
  const [aiSummaries, setAiSummaries] = useState<Record<string, string>>({});
  const [loadingAiDate, setLoadingAiDate] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const toggleExpand = (date: string) => {
    setExpandedDate((prev) => (prev === date ? null : date));
  };

  const handleEnrichAi = async (overview: DailyHealthOverview) => {
    if (!isGeminiConfigured || loadingAiDate) return;
    setLoadingAiDate(overview.date);
    try {
      const dayBp = bpEntries.filter(
        (b) => format(parseISO(b.measuredAt), 'yyyy-MM-dd') === overview.date
      );
      const dayVitals = vitalEntries.filter(
        (v) => format(parseISO(v.measuredAt), 'yyyy-MM-dd') === overview.date
      );
      const dayHr = heartRates.filter(
        (h) => format(parseISO(h.measuredAt), 'yyyy-MM-dd') === overview.date
      );
      const text = await enrichDailySummaryWithGemini(
        overview,
        dayBp,
        dayVitals,
        profile,
        dayHr
      );
      setAiSummaries((prev) => ({ ...prev, [overview.date]: text }));
    } finally {
      setLoadingAiDate(null);
    }
  };

  if (overviews.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Aucune mesure enregistrée
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Dès la première saisie de tension, glycémie, SpO2, température ou poids, la synthèse
          quotidienne « État général du jour » apparaîtra ici.
        </p>
        {onLoadSampleData && (
          <button
            type="button"
            disabled={seeding}
            onClick={async () => {
              setSeeding(true);
              try {
                await onLoadSampleData();
              } finally {
                setSeeding(false);
              }
            }}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
          >
            <Database className="h-4 w-4" />
            {seeding ? 'Chargement…' : 'Charger un jeu de suivi réaliste sur 8 jours'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            État général du jour
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Croisement quotidien des constantes, corrélations SpO₂/Tension ↔ BPM et tendances glissantes
          </p>
        </div>
      </div>

      <div className="relative space-y-3 before:absolute before:bottom-3 before:left-4 before:top-3 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
        {overviews.map((day) => {
          const isOpen = expandedDate === day.date;
          const dayBp = bpEntries.filter(
            (b) => format(parseISO(b.measuredAt), 'yyyy-MM-dd') === day.date
          );
          const dayVitals = vitalEntries.filter(
            (v) => format(parseISO(v.measuredAt), 'yyyy-MM-dd') === day.date
          );
          const dayStandaloneHr = heartRates.filter(
            (h) =>
              !h.linkedRecordId &&
              format(parseISO(h.measuredAt), 'yyyy-MM-dd') === day.date
          );
          const summaryText = aiSummaries[day.date] ?? day.summary;

          return (
            <div key={day.date} className="relative pl-9">
              <span
                className={`absolute left-2.5 top-4 h-3.5 w-3.5 rounded-full ring-4 ring-white dark:ring-slate-900 ${
                  day.status === 'stable'
                    ? 'bg-emerald-500'
                    : day.status === 'to_watch'
                      ? 'bg-yellow-500'
                      : day.status === 'vigilance'
                        ? 'bg-orange-500'
                        : 'bg-rose-600'
                }`}
              />

              <div
                className={`rounded-xl border transition shadow-sm ${
                  CARD_BORDER_BY_LEVEL[day.status]
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(day.date)}
                  aria-expanded={isOpen}
                  className="flex w-full flex-col gap-2 p-3.5 text-left"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {formatTimelineDayLabel(day.date)}
                      </span>
                      <DailyStatusBadge status={day.status} />
                      <TrendIndicator arrow={day.trendArrow} />
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span>
                        {dayBp.length + dayVitals.length + dayStandaloneHr.length} mesure(s)
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {day.keySignals.map((sig, i) => (
                      <span
                        key={i}
                        className="rounded-md bg-white/85 px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200/80 dark:bg-slate-800/80 dark:text-slate-300 dark:ring-slate-700"
                      >
                        {sig}
                      </span>
                    ))}
                  </div>

                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                    {summaryText}
                  </p>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-200/70 bg-white/80 p-3.5 space-y-2.5 rounded-b-xl dark:border-slate-800 dark:bg-slate-900/75">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Détail chronologique du jour
                      </span>
                      {isGeminiConfigured && !aiSummaries[day.date] && (
                        <button
                          type="button"
                          onClick={() => handleEnrichAi(day)}
                          disabled={loadingAiDate === day.date}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-300"
                        >
                          <Sparkles className="h-3 w-3" />
                          {loadingAiDate === day.date
                            ? 'Synthèse Gemini…'
                            : 'Affiner avec Gemini IA'}
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {dayBp.map((bp) => {
                        const symp = formatSymptomsList(
                          bp.symptoms,
                          bp.customSymptomIds,
                          profile.customSymptoms
                        );
                        const linkedHr = getLinkedHeartRate?.(bp.id);
                        const effectiveBpm = linkedHr?.value ?? bp.heartRate;
                        const bpmFieldStatus =
                          typeof effectiveBpm === 'number'
                            ? evaluateHeartRateField(effectiveBpm, profile.thresholds)
                            : undefined;

                        return (
                          <div
                            key={bp.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/70"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold tabular-nums text-slate-500">
                                {formatSwissTime(bp.measuredAt)}
                              </span>
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                Tension :
                              </span>
                              <HighlightedNumber
                                value={bp.systolic}
                                status={bp.fieldStatuses.systolic}
                              />
                              <span>/</span>
                              <HighlightedNumber
                                value={bp.diastolic}
                                unit="mmHg"
                                status={bp.fieldStatuses.diastolic}
                              />
                              {typeof effectiveBpm === 'number' && (
                                <>
                                  <span>•</span>
                                  <HighlightedNumber
                                    value={effectiveBpm}
                                    unit="bpm"
                                    status={bpmFieldStatus ?? bp.fieldStatuses.heartRate ?? 'green'}
                                  />
                                </>
                              )}
                              {bp.context && (
                                <span className="text-slate-500">
                                  ({BP_CONTEXT_LABELS[bp.context]})
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {symp !== 'RAS' && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                                  {symp}
                                </span>
                              )}
                              <StatusBadge status={bp.globalStatus} />
                            </div>
                          </div>
                        );
                      })}

                      {dayVitals.map((v) => {
                        const symp = formatSymptomsList(
                          v.symptoms,
                          v.customSymptomIds,
                          profile.customSymptoms
                        );
                        const linkedHr = v.type === 'spo2' ? getLinkedHeartRate?.(v.id) : undefined;
                        const primaryStatus =
                          v.type === 'spo2'
                            ? evaluateThreshold(v.value, profile.thresholds.spo2)
                            : v.status;

                        return (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/70"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold tabular-nums text-slate-500">
                                {formatSwissTime(v.measuredAt)}
                              </span>
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {VITAL_TYPE_LABELS[v.type]} :
                              </span>
                              <HighlightedNumber
                                value={v.value}
                                unit={v.unit}
                                status={primaryStatus}
                              />
                              {linkedHr && (
                                <>
                                  <span>•</span>
                                  <HighlightedNumber
                                    value={linkedHr.value}
                                    unit="bpm"
                                    status={evaluateHeartRateField(
                                      linkedHr.value,
                                      profile.thresholds
                                    )}
                                  />
                                </>
                              )}
                              {v.type === 'glucose' && v.context && (
                                <span className="text-slate-500">
                                  ({GLUCOSE_CONTEXT_LABELS[v.context] ?? v.context})
                                </span>
                              )}
                              {v.type === 'spo2' && (v.context || linkedHr?.context) && (
                                <span className="text-slate-500">
                                  (
                                  {BP_CONTEXT_LABELS[
                                    (v.context ?? linkedHr?.context) as keyof typeof BP_CONTEXT_LABELS
                                  ] ??
                                    v.context ??
                                    linkedHr?.context}
                                  )
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {symp !== 'RAS' && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                                  {symp}
                                </span>
                              )}
                              <StatusBadge status={v.status} />
                            </div>
                          </div>
                        );
                      })}

                      {dayStandaloneHr.map((hr) => (
                        <div
                          key={hr.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/70"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold tabular-nums text-slate-500">
                              {formatSwissTime(hr.measuredAt)}
                            </span>
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              Pouls ({HEART_RATE_SOURCE_LABELS[hr.source]}) :
                            </span>
                            <HighlightedNumber
                              value={hr.value}
                              unit="bpm"
                              status={evaluateHeartRateField(hr.value, profile.thresholds)}
                            />
                          </div>
                          <StatusBadge status={hr.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const TrendIndicator: React.FC<{ arrow: 'up' | 'flat' | 'down' }> = ({ arrow }) => {
  if (arrow === 'up') {
    return (
      <span
        title="Amélioration par rapport aux 3–4 derniers jours"
        className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100/80 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
      >
        <ArrowUpRight className="h-3.5 w-3.5" />
        En progrès
      </span>
    );
  }
  if (arrow === 'down') {
    return (
      <span
        title="Dérive ou vigilance accrue par rapport aux 3–4 derniers jours"
        className="inline-flex items-center gap-0.5 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-300"
      >
        <ArrowDownRight className="h-3.5 w-3.5" />
        En baisse
      </span>
    );
  }
  return (
    <span
      title="Tendance stable par rapport aux 3–4 derniers jours"
      className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
    >
      <ArrowRight className="h-3.5 w-3.5" />
      Constant
    </span>
  );
};
