import React, { useMemo } from 'react';
import { isValid, isWithinInterval, parseISO } from 'date-fns';
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, FileSpreadsheet, FileText } from 'lucide-react';
import {
  detectRapidWeightGain,
  filterByPeriod,
  resolvePeriodBounds,
} from '../../services/evaluationEngine';
import type {
  BloodPressureEntry,
  PatientProfile,
  PeriodFilter,
  PeriodPreset,
  VitalEntry,
} from '../../types';
import {
  formatShortDayMonth,
  formatSwissDate,
  formatSwissDateTime,
} from '../../utils/formatters';
import { DatePicker } from '../common/DatePicker';

interface StatsDashboardProps {
  profile: PatientProfile;
  bpEntries: BloodPressureEntry[];
  vitalEntries: VitalEntry[];
  periodFilter: PeriodFilter;
  onChangePeriod: (next: PeriodFilter) => void;
  onOpenPdfModal: () => void;
  onExportExcel: () => void;
  onExportCsv: () => void;
}

const PERIOD_PRESETS: Array<{ id: PeriodPreset; label: string }> = [
  { id: '7d', label: '7j' },
  { id: '30d', label: '30j' },
  { id: '3m', label: '3 mois' },
  { id: '1y', label: '1 an' },
  { id: 'all', label: 'Tout' },
  { id: 'custom', label: 'Personnalisée' },
];

export const StatsDashboard: React.FC<StatsDashboardProps> = ({
  profile,
  bpEntries,
  vitalEntries,
  periodFilter,
  onChangePeriod,
  onOpenPdfModal,
  onExportExcel,
  onExportCsv,
}) => {
  const bpFiltered = useMemo(
    () =>
      filterByPeriod(bpEntries, periodFilter).sort(
        (a, b) => parseISO(a.measuredAt).getTime() - parseISO(b.measuredAt).getTime()
      ),
    [bpEntries, periodFilter]
  );

  const vitalsFiltered = useMemo(
    () =>
      filterByPeriod(vitalEntries, periodFilter).sort(
        (a, b) => parseISO(a.measuredAt).getTime() - parseISO(b.measuredAt).getTime()
      ),
    [vitalEntries, periodFilter]
  );

  const bounds = useMemo(() => {
    const allTs = [
      ...bpEntries.map((b) => b.measuredAt),
      ...vitalEntries.map((v) => v.measuredAt),
    ];
    return resolvePeriodBounds(periodFilter, allTs);
  }, [bpEntries, vitalEntries, periodFilter]);

  const bpChartData = useMemo(
    () =>
      bpFiltered.map((b) => ({
        id: b.id,
        label: formatShortDayMonth(b.measuredAt),
        fullDate: formatSwissDateTime(b.measuredAt),
        systolic: b.systolic,
        diastolic: b.diastolic,
        heartRate: typeof b.heartRate === 'number' ? b.heartRate : null,
      })),
    [bpFiltered]
  );

  const weightEntries = useMemo(
    () => vitalsFiltered.filter((v) => v.type === 'weight'),
    [vitalsFiltered]
  );

  const weightChartData = useMemo(() => {
    const items: Array<{
      id: string;
      ts: number;
      label: string;
      fullDate: string;
      weight: number;
      rapidGain: boolean;
      gainKg: number;
      isRefAnchor?: boolean;
    }> = weightEntries.map((w) => {
      const trend = detectRapidWeightGain(w.value, w.measuredAt, weightEntries, profile, w.id);
      const deltaStr =
        trend.daysSinceRef !== null && trend.daysSinceRef >= 0
          ? ` (${trend.deltaFromRefKg >= 0 ? '+' : ''}${trend.deltaFromRefKg} kg en ${trend.daysSinceRef}j vs réf.)`
          : '';
      return {
        id: w.id,
        ts: parseISO(w.measuredAt).getTime(),
        label: formatShortDayMonth(w.measuredAt),
        fullDate: `${formatSwissDateTime(w.measuredAt)}${deltaStr}`,
        weight: w.value,
        rapidGain: trend.hasRapidGain,
        gainKg: trend.gainKg,
        isRefAnchor: false,
      };
    });

    if (profile.referenceWeightDate) {
      const refD = parseISO(profile.referenceWeightDate);
      if (isValid(refD) && isWithinInterval(refD, { start: bounds.start, end: bounds.end })) {
        const sameDayExists = weightEntries.some(
          (w) => w.measuredAt.slice(0, 10) === profile.referenceWeightDate
        );
        if (!sameDayExists) {
          items.push({
            id: '__ref_weight_anchor__',
            ts: refD.getTime(),
            label: `${formatShortDayMonth(refD)} (Réf.)`,
            fullDate: `Poids de référence du ${formatSwissDate(refD)} (${profile.referenceWeightKg} kg)`,
            weight: profile.referenceWeightKg,
            rapidGain: false,
            gainKg: 0,
            isRefAnchor: true,
          });
        }
      }
    }

    return items.sort((a, b) => a.ts - b.ts);
  }, [weightEntries, profile, bounds]);

  const glucoseChartData = useMemo(
    () =>
      vitalsFiltered
        .filter((v) => v.type === 'glucose')
        .map((g) => ({
          id: g.id,
          label: formatShortDayMonth(g.measuredAt),
          fullDate: formatSwissDateTime(g.measuredAt),
          value: g.value,
          fasting: g.context !== 'post_prandial' ? g.value : null,
          postMeal: g.context === 'post_prandial' ? g.value : null,
          isLow: g.value < profile.thresholds.glucose.greenMin,
          contextLabel: g.context === 'post_prandial' ? 'Après repas' : 'À jeun',
        })),
    [vitalsFiltered, profile.thresholds.glucose.greenMin]
  );

  const spo2TempData = useMemo(() => {
    const spo2 = vitalsFiltered.filter((v) => v.type === 'spo2');
    const temp = vitalsFiltered.filter((v) => v.type === 'temperature');
    const combined = [
      ...spo2.map((s) => ({
        ts: parseISO(s.measuredAt).getTime(),
        label: formatShortDayMonth(s.measuredAt),
        fullDate: formatSwissDateTime(s.measuredAt),
        spo2: s.value as number | null,
        temperature: null as number | null,
      })),
      ...temp.map((t) => ({
        ts: parseISO(t.measuredAt).getTime(),
        label: formatShortDayMonth(t.measuredAt),
        fullDate: formatSwissDateTime(t.measuredAt),
        spo2: null as number | null,
        temperature: t.value as number | null,
      })),
    ].sort((a, b) => a.ts - b.ts);
    return combined;
  }, [vitalsFiltered]);

  const rapidWeightWarning = weightChartData.some((w) => w.rapidGain);

  return (
    <div className="space-y-5">
      {/* Barre de filtres de période + boutons directs d'export */}
      <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Période">
            {PERIOD_PRESETS.map((preset) => {
              const active = periodFilter.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onChangePeriod({
                      ...periodFilter,
                      preset: preset.id,
                      customStart:
                        periodFilter.customStart ?? bounds.start.toISOString().slice(0, 10),
                      customEnd:
                        periodFilter.customEnd ?? bounds.end.toISOString().slice(0, 10),
                    })
                  }
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Boutons directs d'export de la période active */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenPdfModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>PDF A4 (1 page)</span>
            </button>
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <span>CSV</span>
            </button>
          </div>
        </div>

        {periodFilter.preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-700">
            <span className="font-medium text-slate-600 dark:text-slate-300">Du</span>
            <DatePicker
              value={periodFilter.customStart ?? bounds.start.toISOString().slice(0, 10)}
              onChange={(val) => onChangePeriod({ ...periodFilter, customStart: val })}
            />
            <span className="font-medium text-slate-600 dark:text-slate-300">au</span>
            <DatePicker
              value={periodFilter.customEnd ?? bounds.end.toISOString().slice(0, 10)}
              onChange={(val) => onChangePeriod({ ...periodFilter, customEnd: val })}
            />
          </div>
        )}

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Plage active : du <strong>{formatSwissDate(bounds.start)}</strong> au{' '}
          <strong>{formatSwissDate(bounds.end)}</strong> ({bpFiltered.length} tension(s),{' '}
          {vitalsFiltered.length} autre(s) constante(s))
        </p>
      </div>

      {/* 1. GRAPHIQUE PRIORITAIRE : Tension (SYS / DIA) + Pouls avec zone verte de confort */}
      <ChartCard
        title="1. Tension artérielle (SYS / DIA) & Pouls"
        subtitle={`Zone de confort systolique teintée en vert (${profile.thresholds.systolic.greenMin}–${profile.thresholds.systolic.greenMax} mmHg)`}
      >
        {bpChartData.length === 0 ? (
          <EmptyChart label="Aucune mesure de tension sur cette période." />
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={bpChartData} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    fontSize: '12px',
                    borderColor: '#cbd5e1',
                  }}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate ?? ''}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceArea
                  y1={profile.thresholds.systolic.greenMin}
                  y2={profile.thresholds.systolic.greenMax}
                  fill="#10b981"
                  fillOpacity={0.14}
                  label={{
                    value: 'Confort SYS',
                    position: 'insideTopRight',
                    fontSize: 10,
                    fill: '#047857',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="systolic"
                  name="Systolique (mmHg)"
                  stroke="#0284c7"
                  strokeWidth={2.4}
                  dot={{ r: 3.5 }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="diastolic"
                  name="Diastolique (mmHg)"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  connectNulls
                  dataKey="heartRate"
                  name="Pouls (BPM)"
                  stroke="#7c3aed"
                  strokeWidth={1.7}
                  strokeDasharray="4 3"
                  dot={{ r: 2.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>

      {/* 2. GRAPHIQUE POIDS avec marqueur automatique de hausse rapide */}
      <ChartCard
        title="2. Évolution du Poids (kg)"
        subtitle={`Poids de référence : ~${profile.referenceWeightKg} kg${
          profile.referenceWeightDate
            ? ` (établi le ${formatSwissDate(profile.referenceWeightDate)})`
            : ''
        } • Marqueur rouge si prise rapide (+1 à +2 kg sur 2–3 jours)`}
        badge={
          rapidWeightWarning ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-300">
              <AlertTriangle className="h-3 w-3" />
              Hausse rapide détectée
            </span>
          ) : undefined
        }
      >
        {weightChartData.length === 0 ? (
          <EmptyChart label="Aucune pesée sur cette période." />
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weightChartData} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis
                  domain={[
                    (dataMin: number) => Math.floor(Math.min(dataMin, profile.referenceWeightKg - 1.5)),
                    (dataMax: number) => Math.ceil(Math.max(dataMax, profile.referenceWeightKg + 1.5)),
                  ]}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate ?? ''}
                />
                <ReferenceLine
                  y={profile.referenceWeightKg}
                  stroke="#10b981"
                  strokeDasharray="4 4"
                  label={{
                    value: `Réf. ${profile.referenceWeightKg} kg${
                      profile.referenceWeightDate
                        ? ` (${formatShortDayMonth(profile.referenceWeightDate)})`
                        : ''
                    }`,
                    position: 'insideBottomRight',
                    fontSize: 10,
                    fill: '#047857',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="weight"
                  name="Poids (kg)"
                  stroke="#334155"
                  strokeWidth={2.2}
                  dot={(props) => {
                    const { cx, cy, payload } = props;
                    if (typeof cx !== 'number' || typeof cy !== 'number') return <g key={props.key} />;
                    if (payload?.isRefAnchor) {
                      return (
                        <circle
                          key={payload.id}
                          cx={cx}
                          cy={cy}
                          r={4.5}
                          fill="#10b981"
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                      );
                    }
                    if (payload?.rapidGain) {
                      return (
                        <g key={payload.id}>
                          <circle cx={cx} cy={cy} r={6} fill="#ef4444" fillOpacity={0.25} />
                          <circle cx={cx} cy={cy} r={4} fill="#dc2626" stroke="#ffffff" strokeWidth={1} />
                        </g>
                      );
                    }
                    return <circle key={payload.id} cx={cx} cy={cy} r={3.5} fill="#0284c7" />;
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>

      {/* 3. GRAPHIQUE GLYCÉMIE : À jeun vs Après repas + mise en évidence zone basse */}
      <ChartCard
        title={`3. Glycémie (${profile.glucoseUnit}) — À jeun vs Après repas`}
        subtitle={`Mise en évidence des épisodes bas (< ${profile.thresholds.glucose.greenMin} ${profile.glucoseUnit})`}
      >
        {glucoseChartData.length === 0 ? (
          <EmptyChart label="Aucune mesure de glycémie sur cette période." />
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={glucoseChartData}
                margin={{ top: 8, right: 12, left: -14, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 'auto']} tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload;
                    return p ? `${p.fullDate} (${p.contextLabel})` : '';
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceArea
                  y1={0}
                  y2={profile.thresholds.glucose.greenMin}
                  fill="#f43f5e"
                  fillOpacity={0.12}
                  label={{
                    value: 'Zone basse (hypoglycémie)',
                    position: 'insideBottomRight',
                    fontSize: 10,
                    fill: '#be123c',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  name="Tendance"
                  stroke="#94a3b8"
                  strokeWidth={1.4}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="fasting"
                  name="À jeun"
                  stroke="#0284c7"
                  strokeWidth={0}
                  connectNulls={false}
                  dot={{ r: 4.5, fill: '#0284c7' }}
                />
                <Line
                  type="monotone"
                  dataKey="postMeal"
                  name="Après repas"
                  stroke="#d97706"
                  strokeWidth={0}
                  connectNulls={false}
                  dot={{ r: 4.5, fill: '#f59e0b', stroke: '#b45309', strokeWidth: 1.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>

      {/* 4. GRAPHIQUE SpO2 & Température */}
      <ChartCard
        title="4. Saturation SpO2 (%) & Température (°C)"
        subtitle={`Cibles : SpO2 ≥ ${profile.thresholds.spo2.greenMin} % • Température ${profile.thresholds.temperature.greenMin}–${profile.thresholds.temperature.greenMax} °C`}
      >
        {spo2TempData.length === 0 ? (
          <EmptyChart label="Aucune mesure de SpO2 ou température sur cette période." />
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={spo2TempData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="spo2" domain={[85, 100]} tick={{ fontSize: 11 }} />
                <YAxis
                  yAxisId="temp"
                  orientation="right"
                  domain={[35, 40]}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate ?? ''}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine
                  yAxisId="spo2"
                  y={profile.thresholds.spo2.greenMin}
                  stroke="#0d9488"
                  strokeDasharray="3 3"
                />
                <Line
                  yAxisId="spo2"
                  type="monotone"
                  connectNulls
                  dataKey="spo2"
                  name="SpO2 (%)"
                  stroke="#0d9488"
                  strokeWidth={2.2}
                  dot={{ r: 3.5 }}
                />
                <Line
                  yAxisId="temp"
                  type="monotone"
                  connectNulls
                  dataKey="temperature"
                  name="Température (°C)"
                  stroke="#ea580c"
                  strokeWidth={2}
                  dot={{ r: 3.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>
    </div>
  );
};

const ChartCard: React.FC<{
  title: string;
  subtitle: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, badge, children }) => (
  <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>
      {badge}
    </div>
    {children}
  </div>
);

const EmptyChart: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
    {label}
  </div>
);
