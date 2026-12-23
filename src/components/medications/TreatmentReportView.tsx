import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  Sparkles,
  Stethoscope,
  Users,
} from 'lucide-react';
import { format, parseISO, subDays, isValid } from 'date-fns';
import type {
  DetailedObservanceRow,
  MedicationIntakeLog,
  ObservanceLevel,
  ObservanceSyntheticReport,
  PatientProfile,
  Prescription,
} from '../../types';
import {
  buildDetailedObservanceRows,
  computeDeterministicObservanceReport,
  MOMENT_LABELS,
} from '../../services/medicationEngine';
import { generateSyntheticObservanceWithGemini } from '../../services/prescriptionAiService';

interface TreatmentReportViewProps {
  profile: PatientProfile;
  prescriptions: Prescription[];
  intakeLogs: MedicationIntakeLog[];
  onBack: () => void;
}

type ReportTab = 'synthetic' | 'detailed';
type RangePreset = '7d' | '30d' | '90d' | 'custom';

function getObservanceBadgeStyle(level: ObservanceLevel): string {
  switch (level) {
    case 'Traitement bien pris':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200';
    case 'Pris avec quelques écarts':
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200';
    case 'Pris avec beaucoup d’écarts':
      return 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200';
    case 'Mal pris ou pas pris du tout':
      return 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200';
  }
}

function formatDateCH(isoDate: string): string {
  const d = parseISO(isoDate);
  return isValid(d) ? format(d, 'dd.MM.yyyy') : isoDate;
}

export const TreatmentReportView: React.FC<TreatmentReportViewProps> = ({
  profile,
  prescriptions,
  intakeLogs,
  onBack,
}) => {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [tab, setTab] = useState<ReportTab>('synthetic');
  const [preset, setPreset] = useState<RangePreset>('30d');
  const [customStart, setCustomStart] = useState(format(subDays(new Date(), 29), 'yyyy-MM-dd'));
  const [customEnd, setCustomEnd] = useState(todayStr);
  const [reverseChrono, setReverseChrono] = useState(true);

  const { startDateStr, endDateStr } = useMemo(() => {
    if (preset === 'custom') {
      return { startDateStr: customStart, endDateStr: customEnd };
    }
    const days = preset === '7d' ? 6 : preset === '30d' ? 29 : 89;
    return {
      startDateStr: format(subDays(new Date(), days), 'yyyy-MM-dd'),
      endDateStr: todayStr,
    };
  }, [preset, customStart, customEnd, todayStr]);

  const detailedRows = useMemo<DetailedObservanceRow[]>(
    () => buildDetailedObservanceRows(prescriptions, intakeLogs, startDateStr, endDateStr),
    [prescriptions, intakeLogs, startDateStr, endDateStr]
  );

  const baselineReport = useMemo<ObservanceSyntheticReport>(
    () => computeDeterministicObservanceReport(prescriptions, intakeLogs, startDateStr, endDateStr),
    [prescriptions, intakeLogs, startDateStr, endDateStr]
  );

  const [syntheticReport, setSyntheticReport] = useState<ObservanceSyntheticReport>(baselineReport);
  const [loadingAi, setLoadingAi] = useState(false);

  useEffect(() => {
    setSyntheticReport(baselineReport);
  }, [baselineReport]);

  const handleRunAiSynthesis = async () => {
    setLoadingAi(true);
    try {
      const enriched = await generateSyntheticObservanceWithGemini(
        baselineReport,
        detailedRows,
        profile
      );
      setSyntheticReport(enriched);
    } finally {
      setLoadingAi(false);
    }
  };

  const rowsGroupedByDay = useMemo(() => {
    const map = new Map<string, DetailedObservanceRow[]>();
    for (const row of detailedRows) {
      const list = map.get(row.date) ?? [];
      list.push(row);
      map.set(row.date, list);
    }
    const entries = Array.from(map.entries());
    entries.sort((a, b) => (reverseChrono ? b[0].localeCompare(a[0]) : a[0].localeCompare(b[0])));
    return entries;
  }, [detailedRows, reverseChrono]);

  const handleExportCsv = () => {
    const header = ['Date', 'Plage', 'Médicament', 'Dosage', 'Quantité', 'Statut', 'Heure réelle', 'Écart'];
    const lines = detailedRows.map((r) => [
      formatDateCH(r.date),
      MOMENT_LABELS[r.moment],
      r.medicationName,
      r.dosage,
      String(r.quantite),
      r.status,
      r.takenAt ? format(parseISO(r.takenAt), 'HH:mm') : '',
      r.deviationLabel ?? '',
    ]);
    const csvContent = [header, ...lines]
      .map((cols) => cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Vitals_Rapport_Observance_${startDateStr}_${endDateStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 pb-24 sm:px-6 md:pb-8">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Retour
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Rapport de traitement & Observance
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Patiente : {profile.firstName} {profile.lastName} • Du {formatDateCH(startDateStr)} au{' '}
              {formatDateCH(endDateStr)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimer
          </button>
        </div>
      </div>

      {/* Filtres de période */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 print:hidden">
        {(['7d', '30d', '90d', 'custom'] as RangePreset[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPreset(p)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              preset === p
                ? 'bg-medical-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {p === '7d' ? '7 jours' : p === '30d' ? '30 jours' : p === '90d' ? '3 mois' : 'Personnalisée'}
          </button>
        ))}

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Du</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <span className="text-slate-500">au</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        )}
      </div>

      {/* Onglets double vue */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 print:hidden">
        <button
          type="button"
          onClick={() => setTab('synthetic')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'synthetic'
              ? 'border-medical-600 text-medical-700 dark:border-medical-400 dark:text-medical-300'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          <Users className="h-4 w-4" />
          Vue synthétique (Patient & Proches)
        </button>
        <button
          type="button"
          onClick={() => setTab('detailed')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
            tab === 'detailed'
              ? 'border-medical-600 text-medical-700 dark:border-medical-400 dark:text-medical-300'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          <Stethoscope className="h-4 w-4" />
          Vue détaillée (Personnel médical)
        </button>
      </div>

      {/* VUE SYNTHÉTIQUE */}
      {tab === 'synthetic' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Évaluation globale d’observance
                </span>
                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                  <span
                    className={`rounded-xl border px-3 py-1 text-sm font-bold ${getObservanceBadgeStyle(
                      syntheticReport.level
                    )}`}
                  >
                    {syntheticReport.level}
                  </span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {syntheticReport.totalTaken} / {syntheticReport.totalExpected} prises validées (
                    {syntheticReport.adherenceRatePercent} %)
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={loadingAi}
                onClick={handleRunAiSynthesis}
                className="inline-flex items-center gap-1.5 rounded-xl border border-medical-200 bg-medical-50 px-3 py-1.5 text-xs font-semibold text-medical-700 hover:bg-medical-100 disabled:opacity-50 dark:border-medical-800 dark:bg-medical-950/40 dark:text-medical-300 print:hidden"
              >
                {loadingAi ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {syntheticReport.usedAi ? 'Régénérer l’analyse IA' : 'Analyser avec l’IA Gemini'}
              </button>
            </div>

            {/* Barre de progression */}
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  syntheticReport.adherenceRatePercent >= 90
                    ? 'bg-emerald-500'
                    : syntheticReport.adherenceRatePercent >= 75
                      ? 'bg-amber-500'
                      : syntheticReport.adherenceRatePercent >= 50
                        ? 'bg-orange-500'
                        : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, syntheticReport.adherenceRatePercent)}%` }}
              />
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {syntheticReport.summary}
            </p>

            {syntheticReport.attentionPoints.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Points d’attention
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {syntheticReport.attentionPoints.map((pt, idx) => (
                    <li key={idx}>• {pt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VUE DÉTAILLÉE (MÉDICALE) */}
      {tab === 'detailed' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between print:hidden">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {detailedRows.length} ligne(s) collectée(s) sur la période
            </p>
            <button
              type="button"
              onClick={() => setReverseChrono((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {reverseChrono ? 'Plus récent en haut' : 'Ordre chronologique'}
            </button>
          </div>

          {rowsGroupedByDay.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              <FileSpreadsheet className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2">Aucune donnée d’observance sur cette période.</p>
            </div>
          ) : (
            rowsGroupedByDay.map(([dateStr, rows]) => (
              <div
                key={dateStr}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100">
                  {formatDateCH(dateStr)}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="px-4 py-2 font-medium">Plage</th>
                        <th className="px-4 py-2 font-medium">Médicament & dosage</th>
                        <th className="px-4 py-2 font-medium">Statut</th>
                        <th className="px-4 py-2 font-medium">Heure réelle</th>
                        <th className="px-4 py-2 font-medium">Écart éventuel</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {rows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-2 font-medium text-slate-600 dark:text-slate-300">
                            {MOMENT_LABELS[row.moment]}
                          </td>
                          <td className="px-4 py-2 font-semibold text-slate-900 dark:text-slate-100">
                            {row.medicationName}{' '}
                            <span className="font-normal text-slate-500">{row.dosage}</span>
                            <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                              (×{row.quantite})
                            </span>
                          </td>
                          <td className="px-4 py-2">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                row.status === 'Pris'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                                  : row.status === 'En réserve'
                                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200'
                                    : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="px-4 py-2 font-mono text-slate-700 dark:text-slate-300">
                            {row.takenAt ? format(parseISO(row.takenAt), 'HH:mm') : '—'}
                          </td>
                          <td className="px-4 py-2 text-slate-600 dark:text-slate-400">
                            {row.deviationLabel ? (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                                {row.deviationLabel}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Avertissement médical obligatoire */}
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Avertissement : Ce rapport est un outil de suivi d’observance uniquement. Il ne constitue
        pas un diagnostic médical et ne recommande aucune modification de traitement.
      </p>
    </div>
  );
};
