import React, { useMemo } from 'react';
import { parseISO } from 'date-fns';
import { Download, Printer, X } from 'lucide-react';
import { detectRapidWeightGain } from '../../services/evaluationEngine';
import {
  computeMedicalReportSummary,
  downloadMedicalPdfA4,
} from '../../services/exportService';
import type {
  BloodPressureEntry,
  HeartRateEntry,
  PatientProfile,
  PeriodFilter,
  PeriodPreset,
  VitalEntry,
} from '../../types';
import {
  calculateAge,
  formatShortDayMonth,
  formatSwissDate,
  formatSwissTime,
} from '../../utils/formatters';

interface PdfExportModalProps {
  profile: PatientProfile;
  bpEntries: BloodPressureEntry[];
  vitalEntries: VitalEntry[];
  heartRates: HeartRateEntry[];
  periodFilter: PeriodFilter;
  onChangePeriod: (next: PeriodFilter) => void;
  onClose: () => void;
}

const PRESETS: Array<{ id: PeriodPreset; label: string }> = [
  { id: '7d', label: '7 jours (CMS)' },
  { id: '30d', label: '30 jours (Médecin)' },
  { id: '3m', label: '3 mois (Cardio)' },
  { id: '1y', label: '1 an' },
  { id: 'all', label: 'Tout' },
];

export const PdfExportModal: React.FC<PdfExportModalProps> = ({
  profile,
  bpEntries,
  vitalEntries,
  heartRates,
  periodFilter,
  onChangePeriod,
  onClose,
}) => {
  const report = useMemo(
    () =>
      computeMedicalReportSummary(
        profile,
        bpEntries,
        vitalEntries,
        periodFilter,
        heartRates
      ),
    [profile, bpEntries, vitalEntries, periodFilter, heartRates]
  );

  const age = calculateAge(profile.birthDate);
  const primaryContact =
    profile.emergencyContacts.find((c) => c.isPrimary) ?? profile.emergencyContacts[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Aperçu et export PDF médical A4 1 page"
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 backdrop-blur-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-3 text-white print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold">Fiche médicale A4 (1 page stricte)</span>
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangePeriod({ ...periodFilter, preset: p.id })}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  periodFilter.preset === p.id
                    ? 'bg-sky-500 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadMedicalPdfA4(
                profile,
                bpEntries,
                vitalEntries,
                periodFilter,
                heartRates
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow hover:bg-rose-500"
          >
            <Download className="h-4 w-4" />
            <span>Télécharger le PDF (.pdf)</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600"
          >
            <Printer className="h-4 w-4" />
            <span className="hidden sm:inline">Imprimer A4</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'aperçu PDF"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3 sm:p-6">
        <div
          id="vitals-a4-print-sheet"
          className="mx-auto flex w-full max-w-[210mm] flex-col justify-between rounded bg-white p-[10mm] text-slate-900 shadow-2xl"
          style={{ minHeight: '297mm', maxHeight: '297mm', overflow: 'hidden' }}
        >
          <div className="space-y-3">
            {/* 1. EN-TÊTE COMPACT */}
            <header className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-1.5">
                <h1 className="text-[14px] font-bold text-slate-900">
                  Synthèse de suivi à domicile — {profile.firstName} {profile.lastName}
                </h1>
                <div className="text-[10.5px] text-slate-600">
                  <span>
                    Du <strong>{report.periodStartLabel}</strong> au{' '}
                    <strong>{report.periodEndLabel}</strong>
                  </span>
                  <span className="mx-1.5">|</span>
                  <span>Généré le {report.generatedAtLabel}</span>
                </div>
              </div>

              <div className="mt-1.5 grid grid-cols-12 gap-3 text-[10.5px] leading-snug">
                <div className="col-span-5 space-y-0.5">
                  <p>
                    <strong>Née le :</strong> {formatSwissDate(profile.birthDate)}
                    {age !== null ? ` (${age} ans)` : ''} • <strong>Taille :</strong>{' '}
                    {profile.heightCm} cm
                  </p>
                  <p>
                    <strong>Poids réf. :</strong> ~{profile.referenceWeightKg} kg
                    {report.weightStats.refDateLabel
                      ? ` (${report.weightStats.refDateLabel})`
                      : ''}{' '}
                    • <strong>Gr. sanguin :</strong> {profile.bloodType || 'Inconnu'}
                  </p>
                  <p className="truncate">
                    <strong>Allergies :</strong>{' '}
                    {profile.allergies.join(', ') || 'Aucune documentée'}
                  </p>
                </div>

                <div className="col-span-7 space-y-0.5 border-l border-slate-200 pl-3">
                  <p className="truncate">
                    <strong>Antécédents :</strong>{' '}
                    {(profile.conditions ?? []).join(' • ') || 'Suivi chronique'}
                  </p>
                  {profile.clinicalNotes.slice(0, 2).map((n, i) => (
                    <p key={i} className="truncate text-slate-700">
                      • {n}
                    </p>
                  ))}
                </div>
              </div>
            </header>

            {/* 2. 5 MINI-CARTES SUR UNE LIGNE */}
            <section className="grid grid-cols-5 gap-2">
              <MiniKpiCard
                title="Tension (mmHg)"
                main={
                  report.bpStats.avgSys !== null
                    ? `${report.bpStats.avgSys}/${report.bpStats.avgDia}`
                    : '—'
                }
                sub={`Min-Max: ${
                  report.bpStats.minSys !== null
                    ? `${report.bpStats.minSys}-${report.bpStats.maxSys}/${report.bpStats.minDia}-${report.bpStats.maxDia}`
                    : '—'
                }`}
                target={`Cible ${profile.thresholds.systolic.greenMin}-${profile.thresholds.systolic.greenMax}/${profile.thresholds.diastolic.greenMin}-${profile.thresholds.diastolic.greenMax}`}
                alerts={report.bpStats.alerts}
              />
              <MiniKpiCard
                title="Pouls unifié (BPM)"
                main={report.hrStats.avg !== null ? `${report.hrStats.avg} bpm` : '—'}
                sub={
                  report.hrStats.min !== null
                    ? `Min-Max: ${report.hrStats.min}–${report.hrStats.max} (${report.hrStats.count})`
                    : '—'
                }
                target={
                  report.hrStats.fromOxymeterCount > 0
                    ? `Tensiomètre + ${report.hrStats.fromOxymeterCount} Oxymètre`
                    : `Cible ${profile.thresholds.heartRate.greenMin}–${profile.thresholds.heartRate.greenMax} bpm`
                }
                alerts={report.hrStats.alerts}
              />
              <MiniKpiCard
                title="Poids (kg)"
                main={
                  report.weightStats.latest !== null
                    ? `${report.weightStats.latest} kg (${
                        report.weightStats.deltaRef! >= 0 ? '+' : ''
                      }${report.weightStats.deltaRef}${
                        report.weightStats.daysSinceRef !== null &&
                        report.weightStats.daysSinceRef >= 0
                          ? ` / ${report.weightStats.daysSinceRef}j`
                          : ''
                      })`
                    : '—'
                }
                sub={
                  report.weightStats.min !== null
                    ? `Min-Max: ${report.weightStats.min}–${report.weightStats.max} kg`
                    : '—'
                }
                target={
                  report.weightStats.hasRapidGain
                    ? '▲ Hausse rapide'
                    : `Réf. ~${profile.referenceWeightKg} kg${
                        report.weightStats.refDateLabel
                          ? ` (${report.weightStats.refDateLabel})`
                          : ''
                      }`
                }
                alerts={report.weightStats.alerts}
              />
              <MiniKpiCard
                title={`Glycémie (${profile.glucoseUnit})`}
                main={
                  report.glucoseStats.avg !== null
                    ? `${report.glucoseStats.avg} ${profile.glucoseUnit}`
                    : '—'
                }
                sub={
                  report.glucoseStats.min !== null
                    ? `Min-Max: ${report.glucoseStats.min}–${report.glucoseStats.max}`
                    : '—'
                }
                target={`Épisodes bas : ${report.glucoseStats.lowEpisodes}`}
                alerts={report.glucoseStats.alerts}
              />
              <MiniKpiCard
                title="SpO2 & Temp."
                main={
                  report.spo2TempStats.spo2Avg !== null
                    ? `SpO2 ${report.spo2TempStats.spo2Avg}%`
                    : 'SpO2 —'
                }
                sub={
                  report.spo2TempStats.spo2Min !== null
                    ? `Min SpO2 : ${report.spo2TempStats.spo2Min}%`
                    : '—'
                }
                target={
                  report.spo2TempStats.tempAvg !== null
                    ? `Temp. moy ${report.spo2TempStats.tempAvg}°C`
                    : 'Temp. —'
                }
                alerts={report.spo2TempStats.alerts}
              />
            </section>

            {/* 3. GRAPHIQUES VECTORIELS SVG NETS */}
            <section className="space-y-2">
              <VectorSvgBpChart
                bpEntries={report.bpFiltered}
                hrEntries={report.hrFiltered}
                profile={profile}
              />
              <div className="grid grid-cols-2 gap-2">
                <VectorSvgWeightChart entries={report.weightFiltered} profile={profile} />
                <VectorSvgGlucoseChart entries={report.glucoseFiltered} profile={profile} />
              </div>
            </section>

            {/* 4. TABLEAU DES ÉPISODES NOTABLES & SYMPTÔMES */}
            <section>
              <h2 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-800">
                Épisodes notables & symptômes (ordre chronologique inversé)
              </h2>
              <table className="w-full border-collapse border border-slate-300 text-[10px]">
                <thead>
                  <tr className="bg-slate-100 text-left font-bold text-slate-800">
                    <th className="border border-slate-300 px-2 py-1 w-[92px]">Date / Heure</th>
                    <th className="border border-slate-300 px-2 py-1 w-[155px]">Constante(s)</th>
                    <th className="border border-slate-300 px-2 py-1 w-[66px]">Statut</th>
                    <th className="border border-slate-300 px-2 py-1">Symptômes / Note</th>
                    <th className="border border-slate-300 px-2 py-1 w-[92px]">Source / Ctx</th>
                  </tr>
                </thead>
                <tbody>
                  {report.notableEpisodes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="border border-slate-300 px-3 py-2.5 text-center italic text-slate-500"
                      >
                        Aucun événement hors seuil ni symptôme notable sur la période sélectionnée.
                      </td>
                    </tr>
                  ) : (
                    report.notableEpisodes.map((ep) => (
                      <tr key={ep.id} className="odd:bg-white even:bg-slate-50/70">
                        <td className="border border-slate-300 px-2 py-1 tabular-nums">
                          {formatSwissDate(ep.measuredAt)} {formatSwissTime(ep.measuredAt)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 font-semibold">
                          {ep.constantSummary}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 font-bold">
                          {ep.status === 'red'
                            ? '● ALERTE'
                            : ep.status === 'orange'
                              ? '▲ Vigilance'
                              : '✓ Confort'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 truncate max-w-[230px]">
                          {ep.symptomsAndNote}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-slate-600">
                          {ep.shortContext}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {report.extraEpisodesCount > 0 && (
                <p className="mt-1 text-[9.5px] italic text-slate-600">
                  + {report.extraEpisodesCount} autres événements enregistrés sur la période (voir
                  export CSV/Excel).
                </p>
              )}
            </section>
          </div>

          {/* 5. PIED DE PAGE (1 LIGNE STRICTE) */}
          <footer className="flex items-center justify-between gap-2 border-t border-slate-300 pt-1.5 text-[9.5px] text-slate-600">
            <span>
              Suivi Vitals — Surveillance uniquement (ne pose aucun diagnostic et ne modifie aucun
              traitement).
            </span>
            <strong className="shrink-0 text-slate-900">
              Contact proche :{' '}
              {primaryContact
                ? `${primaryContact.name} / ${primaryContact.phone}`
                : 'Non renseigné'}
            </strong>
          </footer>
        </div>
      </div>
    </div>
  );
};

const MiniKpiCard: React.FC<{
  title: string;
  main: string;
  sub: string;
  target: string;
  alerts: number;
}> = ({ title, main, sub, target, alerts }) => (
  <div
    className={`rounded border px-2 py-1.5 text-[10px] leading-tight ${
      alerts > 0 ? 'border-amber-500 bg-amber-50/30' : 'border-slate-300 bg-white'
    }`}
  >
    <p className="font-bold text-slate-700 truncate">{title}</p>
    <p className="mt-0.5 text-[11.5px] font-bold text-slate-900 tabular-nums truncate">{main}</p>
    <p className="mt-0.5 text-[9px] text-slate-600 truncate">{sub}</p>
    <p className="text-[9px] text-slate-600 truncate">{target}</p>
    <p className={`mt-0.5 font-bold ${alerts > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
      Alertes (O/R) : {alerts}
    </p>
  </div>
);

const VectorSvgBpChart: React.FC<{
  bpEntries: BloodPressureEntry[];
  hrEntries: HeartRateEntry[];
  profile: PatientProfile;
}> = ({ bpEntries, hrEntries, profile }) => {
  const width = 680;
  const height = 148;
  const padL = 32;
  const padR = 14;
  const padT = 22;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = [
    ...bpEntries.flatMap((e) => [e.systolic, e.diastolic]),
    ...hrEntries.map((h) => h.value),
  ];
  const minY = Math.min(55, ...(allVals.length ? allVals : [60])) - 5;
  const maxY = Math.max(165, ...(allVals.length ? allVals : [160])) + 5;

  const allTs = [
    ...bpEntries.map((e) => parseISO(e.measuredAt).getTime()),
    ...hrEntries.map((h) => parseISO(h.measuredAt).getTime()),
  ].sort((a, b) => a - b);
  const minTs = allTs[0] ?? 0;
  const maxTs = allTs[allTs.length - 1] ?? 1;

  const mapY = (v: number) => padT + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;
  const mapXByTs = (ts: number) =>
    maxTs === minTs ? padL + plotW / 2 : padL + ((ts - minTs) / (maxTs - minTs)) * plotW;

  const sysPoints = bpEntries
    .map((e) => `${mapXByTs(parseISO(e.measuredAt).getTime())},${mapY(e.systolic)}`)
    .join(' ');
  const diaPoints = bpEntries
    .map((e) => `${mapXByTs(parseISO(e.measuredAt).getTime())},${mapY(e.diastolic)}`)
    .join(' ');
  const hrPoints = hrEntries
    .map((h) => `${mapXByTs(parseISO(h.measuredAt).getTime())},${mapY(h.value)}`)
    .join(' ');

  return (
    <div className="rounded border border-slate-300 p-1.5">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[42mm] w-full">
        <text x={8} y={13} fontSize="10" fontWeight="bold" fill="#0f172a">
          Tension artérielle (SYS / DIA) &amp; Pouls unifié (● Tensiomètre / ○ Oxymètre) — Confort SYS (
          {profile.thresholds.systolic.greenMin}–{profile.thresholds.systolic.greenMax} mmHg)
        </text>
        <rect
          x={padL}
          y={mapY(profile.thresholds.systolic.greenMax)}
          width={plotW}
          height={Math.max(
            2,
            mapY(profile.thresholds.systolic.greenMin) -
              mapY(profile.thresholds.systolic.greenMax)
          )}
          fill="#dcfce7"
        />
        {[80, 120, 150].map((tick) => (
          <g key={tick}>
            <line
              x1={padL}
              x2={padL + plotW}
              y1={mapY(tick)}
              y2={mapY(tick)}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
            <text x={4} y={mapY(tick) + 3} fontSize="8.5" fill="#64748b">
              {tick}
            </text>
          </g>
        ))}

        {bpEntries.length === 0 && hrEntries.length === 0 ? (
          <text x={padL + 16} y={padT + plotH / 2} fontSize="10" fill="#94a3b8">
            Aucune mesure de tension ni de pouls sur cette période.
          </text>
        ) : (
          <>
            {bpEntries.map((e) => {
              const px = mapXByTs(parseISO(e.measuredAt).getTime());
              return (
                <line
                  key={e.id}
                  x1={px}
                  x2={px}
                  y1={mapY(e.systolic)}
                  y2={mapY(e.diastolic)}
                  stroke="#cbd5e1"
                  strokeWidth="1.5"
                />
              );
            })}
            {sysPoints && (
              <polyline fill="none" stroke="#0369a1" strokeWidth="2" points={sysPoints} />
            )}
            {diaPoints && (
              <polyline fill="none" stroke="#0f766e" strokeWidth="1.7" points={diaPoints} />
            )}
            {hrPoints && (
              <polyline
                fill="none"
                stroke="#7c3aed"
                strokeWidth="1.35"
                strokeDasharray="3 2"
                points={hrPoints}
              />
            )}
            {hrEntries.map((h) => {
              const px = mapXByTs(parseISO(h.measuredAt).getTime());
              return h.source === 'spo2' ? (
                <circle
                  key={`hr-pt-${h.id}`}
                  cx={px}
                  cy={mapY(h.value)}
                  r="2.6"
                  fill="#ffffff"
                  stroke="#7c3aed"
                  strokeWidth="1.4"
                />
              ) : (
                <circle
                  key={`hr-pt-${h.id}`}
                  cx={px}
                  cy={mapY(h.value)}
                  r="2.2"
                  fill="#7c3aed"
                />
              );
            })}
            {bpEntries.map((e) => {
              const px = mapXByTs(parseISO(e.measuredAt).getTime());
              return (
                <g key={`pt-${e.id}`}>
                  <circle cx={px} cy={mapY(e.systolic)} r="2.8" fill="#0369a1" />
                  <circle cx={px} cy={mapY(e.diastolic)} r="2.3" fill="#0f766e" />
                </g>
              );
            })}
            {allTs.length > 0 &&
              [
                minTs,
                ...(maxTs > minTs ? [Math.round((minTs + maxTs) / 2), maxTs] : []),
              ].map((ts, idx) => (
                <text
                  key={idx}
                  x={mapXByTs(ts) - 10}
                  y={height - 4}
                  fontSize="8.5"
                  fill="#64748b"
                >
                  {formatShortDayMonth(new Date(ts))}
                </text>
              ))}
          </>
        )}
      </svg>
    </div>
  );
};

const VectorSvgWeightChart: React.FC<{
  entries: VitalEntry[];
  profile: PatientProfile;
}> = ({ entries, profile }) => {
  const width = 330;
  const height = 116;
  const padL = 28;
  const padR = 12;
  const padT = 22;
  const padB = 18;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = entries.map((e) => e.value);
  const minY = Math.min(profile.referenceWeightKg - 2, ...(vals.length ? vals : [50])) - 0.4;
  const maxY = Math.max(profile.referenceWeightKg + 2, ...(vals.length ? vals : [52])) + 0.4;
  const mapY = (v: number) => padT + plotH - ((v - minY) / Math.max(0.5, maxY - minY)) * plotH;
  const mapX = (i: number) =>
    entries.length <= 1 ? padL + plotW / 2 : padL + (i / (entries.length - 1)) * plotW;

  const points = entries.map((e, i) => `${mapX(i)},${mapY(e.value)}`).join(' ');

  return (
    <div className="rounded border border-slate-300 p-1.5">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[33mm] w-full">
        <text x={6} y={13} fontSize="9.5" fontWeight="bold" fill="#0f172a">
          Poids (kg) — Réf. ~{profile.referenceWeightKg} kg
          {profile.referenceWeightDate
            ? ` (${formatSwissDate(profile.referenceWeightDate)})`
            : ''}
        </text>
        <line
          x1={padL}
          x2={padL + plotW}
          y1={mapY(profile.referenceWeightKg)}
          y2={mapY(profile.referenceWeightKg)}
          stroke="#10b981"
          strokeDasharray="3 2"
        />
        <text x={3} y={mapY(profile.referenceWeightKg) + 3} fontSize="8" fill="#047857">
          {profile.referenceWeightKg}
        </text>
        {entries.length === 0 ? (
          <text x={padL + 10} y={padT + plotH / 2} fontSize="9.5" fill="#94a3b8">
            Aucune pesée sur la période.
          </text>
        ) : (
          <>
            <polyline fill="none" stroke="#1e293b" strokeWidth="1.8" points={points} />
            {entries.map((e, i) => {
              const rapid = detectRapidWeightGain(e.value, e.measuredAt, entries, profile, e.id);
              return (
                <circle
                  key={e.id}
                  cx={mapX(i)}
                  cy={mapY(e.value)}
                  r={rapid.hasRapidGain ? 4 : 2.6}
                  fill={rapid.hasRapidGain ? '#dc2626' : '#0284c7'}
                />
              );
            })}
          </>
        )}
      </svg>
    </div>
  );
};

const VectorSvgGlucoseChart: React.FC<{
  entries: VitalEntry[];
  profile: PatientProfile;
}> = ({ entries, profile }) => {
  const width = 330;
  const height = 116;
  const padL = 28;
  const padR = 12;
  const padT = 22;
  const padB = 18;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const low = profile.thresholds.glucose.greenMin;
  const vals = entries.map((e) => e.value);
  const minY = Math.max(0, Math.min(low * 0.7, ...(vals.length ? vals : [low])) - 0.3);
  const maxY = Math.max(
    profile.thresholds.glucose.greenMax * 1.1,
    ...(vals.length ? vals : [profile.thresholds.glucose.greenMax])
  );
  const mapY = (v: number) => padT + plotH - ((v - minY) / Math.max(0.5, maxY - minY)) * plotH;
  const mapX = (i: number) =>
    entries.length <= 1 ? padL + plotW / 2 : padL + (i / (entries.length - 1)) * plotW;

  const points = entries.map((e, i) => `${mapX(i)},${mapY(e.value)}`).join(' ');

  return (
    <div className="rounded border border-slate-300 p-1.5">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[33mm] w-full">
        <text x={6} y={13} fontSize="9.5" fontWeight="bold" fill="#0f172a">
          Glycémie ({profile.glucoseUnit}) — ● À jeun / □ Après repas
        </text>
        <rect
          x={padL}
          y={mapY(low)}
          width={plotW}
          height={Math.max(2, padT + plotH - mapY(low))}
          fill="#ffe4e6"
        />
        <line
          x1={padL}
          x2={padL + plotW}
          y1={mapY(low)}
          y2={mapY(low)}
          stroke="#e11d48"
          strokeWidth="0.9"
        />
        <text x={2} y={mapY(low) + 3} fontSize="8" fill="#be123c">
          &lt;{low}
        </text>
        {entries.length === 0 ? (
          <text x={padL + 10} y={padT + plotH / 2} fontSize="9.5" fill="#94a3b8">
            Aucune glycémie sur la période.
          </text>
        ) : (
          <>
            <polyline fill="none" stroke="#64748b" strokeWidth="1.3" points={points} />
            {entries.map((e, i) =>
              e.context === 'post_prandial' ? (
                <rect
                  key={e.id}
                  x={mapX(i) - 2.6}
                  y={mapY(e.value) - 2.6}
                  width="5.2"
                  height="5.2"
                  fill="#ffffff"
                  stroke={e.value < low ? '#dc2626' : '#d97706'}
                  strokeWidth="1.5"
                />
              ) : (
                <circle
                  key={e.id}
                  cx={mapX(i)}
                  cy={mapY(e.value)}
                  r="2.8"
                  fill={e.value < low ? '#dc2626' : '#0284c7'}
                />
              )
            )}
          </>
        )}
      </svg>
    </div>
  );
};
