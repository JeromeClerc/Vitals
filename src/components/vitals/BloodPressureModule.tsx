import React, { useState } from 'react';
import { format } from 'date-fns';
import { HeartPulse, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { NewBpPayload } from '../../hooks/useVitals';
import type {
  BloodPressureContext,
  BloodPressureEntry,
  PatientProfile,
  QuickSymptom,
} from '../../types';
import {
  BP_CONTEXT_LABELS,
  combineDateAndTimeToIso,
  formatSymptomsList,
  formatSwissDateTime,
} from '../../utils/formatters';
import { validateBloodPressureInput } from '../../utils/validators';
import { DatePicker } from '../common/DatePicker';
import { StatusBadge } from '../common/StatusBadge';
import { SymptomChips } from '../common/SymptomChips';
import { TimePicker } from '../common/TimePicker';
import { getPastelRowClasses, HighlightedNumber } from './VitalRowStyles';

interface BloodPressureModuleProps {
  profile: PatientProfile;
  entries: BloodPressureEntry[];
  aiAnalyzingId: string | null;
  onAdd: (payload: NewBpPayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const BloodPressureModule: React.FC<BloodPressureModuleProps> = ({
  profile,
  entries,
  aiAnalyzingId,
  onAdd,
  onDelete,
}) => {
  const [dateStr, setDateStr] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [timeStr, setTimeStr] = useState(() => format(new Date(), 'HH:mm'));
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [context, setContext] = useState<BloodPressureContext>('repos');
  const [symptoms, setSymptoms] = useState<QuickSymptom[]>(['ras']);
  const [customSymptomIds, setCustomSymptomIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const sysNum = Number(systolic);
    const diaNum = Number(diastolic);
    const hrNum = Number(heartRate);

    const validationError = validateBloodPressureInput(sysNum, diaNum, hrNum);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    try {
      await onAdd({
        measuredAt: combineDateAndTimeToIso(dateStr, timeStr),
        systolic: Math.round(sysNum),
        diastolic: Math.round(diaNum),
        heartRate: Math.round(hrNum),
        context,
        symptoms,
        customSymptomIds: customSymptomIds.length > 0 ? customSymptomIds : undefined,
        note: note.trim() || undefined,
      });

      // Réinitialiser les champs de saisie tout en actualisant l'heure
      setSystolic('');
      setDiastolic('');
      setHeartRate('');
      setSymptoms(['ras']);
      setCustomSymptomIds([]);
      setNote('');
      setDateStr(format(new Date(), 'yyyy-MM-dd'));
      setTimeStr(format(new Date(), 'HH:mm'));
    } catch (err: unknown) {
      setFormError((err as Error)?.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* En-tête du module avec rappel discret de la cible personnalisée */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
            <HeartPulse className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Pression artérielle & Pouls
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Zone confort {profile.firstName} :{' '}
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {profile.thresholds.systolic.greenMin}–{profile.thresholds.systolic.greenMax} /{' '}
                {profile.thresholds.diastolic.greenMin}–{profile.thresholds.diastolic.greenMax}{' '}
                mmHg
              </span>{' '}
              • Pouls{' '}
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {profile.thresholds.heartRate.greenMin}–{profile.thresholds.heartRate.greenMax} BPM
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Formulaire de saisie rapide */}
      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
      >
        {/* Ligne principale : Date + Heure + SYS + DIA + Pouls + Contexte + Bouton "+" */}
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker value={dateStr} onChange={setDateStr} />
          <TimePicker value={timeStr} onChange={setTimeStr} />

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              inputMode="numeric"
              required
              placeholder="SYS"
              aria-label="Systolique (mmHg)"
              value={systolic}
              onChange={(e) => setSystolic(e.target.value)}
              className="h-10 w-[72px] rounded-lg border border-slate-200 bg-white px-2.5 text-center text-sm font-semibold tabular-nums text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-sm font-bold text-slate-400">/</span>
            <input
              type="number"
              inputMode="numeric"
              required
              placeholder="DIA"
              aria-label="Diastolique (mmHg)"
              value={diastolic}
              onChange={(e) => setDiastolic(e.target.value)}
              className="h-10 w-[68px] rounded-lg border border-slate-200 bg-white px-2.5 text-center text-sm font-semibold tabular-nums text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-[11px] font-medium text-slate-500">mmHg</span>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              inputMode="numeric"
              required
              placeholder="Pouls"
              aria-label="Pouls (BPM)"
              value={heartRate}
              onChange={(e) => setHeartRate(e.target.value)}
              className="h-10 w-[72px] rounded-lg border border-slate-200 bg-white px-2.5 text-center text-sm font-semibold tabular-nums text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-[11px] font-medium text-slate-500">BPM</span>
          </div>

          <select
            value={context}
            aria-label="Contexte de la prise"
            onChange={(e) => setContext(e.target.value as BloodPressureContext)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-sm focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {(Object.keys(BP_CONTEXT_LABELS) as BloodPressureContext[]).map((ctx) => (
              <option key={ctx} value={ctx}>
                {BP_CONTEXT_LABELS[ctx]}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={saving}
            title="Enregistrer la mesure"
            aria-label="Enregistrer la mesure de tension"
            className="ml-auto inline-flex h-10 min-w-[44px] items-center justify-center gap-1 rounded-lg bg-sky-600 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-500/40 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-5 w-5" />}
            <span className=" sm:inline">Ajouter</span>
          </button>
        </div>

        {/* Sous la ligne : Chips de symptômes rapides + Note optionnelle */}
        <div className="space-y-2 pt-1">
          <SymptomChips
            selected={symptoms}
            selectedCustomIds={customSymptomIds}
            customCatalog={profile.customSymptoms}
            onChange={(nextSymp, nextCustom) => {
              setSymptoms(nextSymp);
              setCustomSymptomIds(nextCustom);
            }}
          />

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note ou ressenti optionnel (ex. au lever du fauteuil, après marche…)"
            className="h-9 w-full rounded-lg border border-slate-200/90 bg-white px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        {formError && (
          <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {formError}
          </p>
        )}
      </form>

      {/* Historique chronologique inversé */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Historique ({entries.length})
          </h3>
          <span className="text-[11px] text-slate-400">Plus récent en haut</span>
        </div>

        {entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Aucune mesure de tension enregistrée pour le moment.
          </div>
        ) : (
          <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
            {entries.map((entry) => {
              const symptomsText = formatSymptomsList(
                entry.symptoms,
                entry.customSymptomIds,
                profile.customSymptoms
              );
              const isAnalyzing = aiAnalyzingId === entry.id;

              return (
                <article
                  key={entry.id}
                  className={`rounded-xl border p-3 transition ${getPastelRowClasses(
                    entry.globalStatus
                  )}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {/* Valeurs avec mise en évidence individuelle des seuls chiffres hors zone verte */}
                    <div className="flex flex-wrap items-center gap-1.5 text-base">
                      <HighlightedNumber
                        value={entry.systolic}
                        status={entry.fieldStatuses.systolic}
                      />
                      <span className="text-slate-400 font-medium">/</span>
                      <HighlightedNumber
                        value={entry.diastolic}
                        unit="mmHg"
                        status={entry.fieldStatuses.diastolic}
                      />
                      <span className="mx-1 text-slate-400">•</span>
                      <HighlightedNumber
                        value={entry.heartRate}
                        unit="bpm"
                        status={entry.fieldStatuses.heartRate}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <StatusBadge status={entry.globalStatus} />
                      {confirmDeleteId === entry.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(entry.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                          >
                            Confirmer
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          aria-label="Supprimer cette mesure"
                          title="Supprimer"
                          className="rounded-md p-1 text-slate-400 transition hover:bg-white/70 hover:text-rose-600 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Métadonnées : Date/Heure, contexte, symptômes */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-medium tabular-nums">
                      {formatSwissDateTime(entry.measuredAt)}
                    </span>
                    {entry.context && (
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                        {BP_CONTEXT_LABELS[entry.context]}
                      </span>
                    )}
                    {symptomsText !== 'RAS' && (
                      <span className="rounded bg-amber-100/90 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                        Symptômes : {symptomsText}
                      </span>
                    )}
                  </div>

                  {entry.note && (
                    <p className="mt-1.5 text-xs italic text-slate-700 dark:text-slate-300">
                      « {entry.note} »
                    </p>
                  )}

                  {/* Synthèse clinique / IA */}
                  {(entry.aiAnalysis || isAnalyzing) && (
                    <div className="mt-2 rounded-lg border border-white/70 bg-white/75 px-2.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/65 dark:text-slate-300">
                      {isAnalyzing ? (
                        <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Analyse contextuelle Gemini en cours…
                        </span>
                      ) : (
                        entry.aiAnalysis && (
                          <div className="space-y-0.5">
                            <p className="flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                              <Sparkles className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                              {entry.aiAnalysis.shortLabel}
                            </p>
                            <p>{entry.aiAnalysis.explanation}</p>
                            {entry.globalStatus !== 'green' && (
                              <p className="font-medium text-slate-800 dark:text-slate-200">
                                Conseil : {entry.aiAnalysis.suggestedAction}
                              </p>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
