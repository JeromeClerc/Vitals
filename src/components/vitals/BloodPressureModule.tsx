import React, { useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  Check,
  HeartPulse,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { NewBpPayload } from '../../hooks/useVitals';
import { evaluateHeartRateField } from '../../services/evaluationEngine';
import type {
  BloodPressureContext,
  BloodPressureEntry,
  HeartRateEntry,
  PatientProfile,
  QuickSymptom,
  VitalModuleTab,
} from '../../types';
import {
  BP_CONTEXT_LABELS,
  combineDateAndTimeToIso,
  formatSymptomsList,
  formatSwissDateTime,
} from '../../utils/formatters';
import { validateBloodPressureInput } from '../../utils/validators';
import { DatePicker } from '../common/DatePicker';
import { HeartRateContextFields } from '../common/HeartRateContextFields';
import { QuickSymptomsField } from '../common/QuickSymptomsField';
import { StatusBadge } from '../common/StatusBadge';
import { TimePicker } from '../common/TimePicker';
import { getPastelRowClasses, HighlightedNumber } from './VitalRowStyles';

interface BloodPressureModuleProps {
  profile: PatientProfile;
  entries: BloodPressureEntry[];
  aiAnalyzingId: string | null;
  getLinkedHeartRate?: (recordId: string) => HeartRateEntry | undefined;
  onAdd: (payload: NewBpPayload) => Promise<void>;
  onUpdate: (id: string, payload: NewBpPayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCreateCustomSymptom?: (
    label: string,
    sourceModule: VitalModuleTab
  ) => Promise<string | undefined>;
}

export const BloodPressureModule: React.FC<BloodPressureModuleProps> = ({
  profile,
  entries,
  aiAnalyzingId,
  getLinkedHeartRate,
  onAdd,
  onUpdate,
  onDelete,
  onCreateCustomSymptom,
}) => {
  const [dateStr, setDateStr] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [timeStr, setTimeStr] = useState(() => format(new Date(), 'HH:mm'));
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [context, setContext] = useState<BloodPressureContext>('repos');
  const [symptoms, setSymptoms] = useState<QuickSymptom[]>(['ras']);
  const [customSymptomIds, setCustomSymptomIds] = useState<string[]>([]);
  const [symptomSource, setSymptomSource] = useState<VitalModuleTab>('bp');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDateStr, setEditDateStr] = useState('');
  const [editTimeStr, setEditTimeStr] = useState('');
  const [editSystolic, setEditSystolic] = useState('');
  const [editDiastolic, setEditDiastolic] = useState('');
  const [editHeartRate, setEditHeartRate] = useState('');
  const [editContext, setEditContext] = useState<BloodPressureContext>('repos');
  const [editSymptoms, setEditSymptoms] = useState<QuickSymptom[]>(['ras']);
  const [editCustomSymptomIds, setEditCustomSymptomIds] = useState<string[]>([]);
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resolveBpmForEntry = (entry: BloodPressureEntry): number | undefined => {
    const linked = getLinkedHeartRate?.(entry.id);
    if (linked && typeof linked.value === 'number') return linked.value;
    if (typeof entry.heartRate === 'number') return entry.heartRate;
    return undefined;
  };

  const startEditing = (entry: BloodPressureEntry) => {
    const parsed = parseISO(entry.measuredAt);
    const currentBpm = resolveBpmForEntry(entry);
    setEditingId(entry.id);
    setConfirmDeleteId(null);
    setEditError(null);
    setEditDateStr(format(parsed, 'yyyy-MM-dd'));
    setEditTimeStr(format(parsed, 'HH:mm'));
    setEditSystolic(String(entry.systolic));
    setEditDiastolic(String(entry.diastolic));
    setEditHeartRate(typeof currentBpm === 'number' ? String(currentBpm) : '');
    setEditContext(entry.context ?? 'repos');
    setEditSymptoms(entry.symptoms.length > 0 ? entry.symptoms : ['ras']);
    setEditCustomSymptomIds(entry.customSymptomIds ?? []);
    setEditNote(entry.note ?? '');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    setEditError(null);

    const sysNum = Number(editSystolic);
    const diaNum = Number(editDiastolic);
    const hrTrim = editHeartRate.trim();
    const hrNum = hrTrim !== '' ? Number(hrTrim) : undefined;

    const validationError = validateBloodPressureInput(sysNum, diaNum, hrNum);
    if (validationError) {
      setEditError(validationError);
      return;
    }

    setUpdating(true);
    try {
      await onUpdate(editingId, {
        measuredAt: combineDateAndTimeToIso(editDateStr, editTimeStr),
        systolic: Math.round(sysNum),
        diastolic: Math.round(diaNum),
        heartRate: hrNum !== undefined ? Math.round(hrNum) : undefined,
        context: editContext,
        symptoms: editSymptoms,
        customSymptomIds: editCustomSymptomIds.length > 0 ? editCustomSymptomIds : undefined,
        symptomSource: 'bp',
        note: editNote.trim() || undefined,
      });
      setEditingId(null);
    } catch (err: unknown) {
      setEditError((err as Error)?.message || 'Erreur lors de la mise à jour.');
    } finally {
      setUpdating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const sysNum = Number(systolic);
    const diaNum = Number(diastolic);
    const hrTrimmed = heartRate.trim();
    const hrNum = hrTrimmed !== '' ? Number(hrTrimmed) : undefined;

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
        heartRate: hrNum !== undefined ? Math.round(hrNum) : undefined,
        context,
        symptoms,
        customSymptomIds: customSymptomIds.length > 0 ? customSymptomIds : undefined,
        symptomSource,
        note: note.trim() || undefined,
      });

      setSystolic('');
      setDiastolic('');
      setHeartRate('');
      setSymptoms(['ras']);
      setCustomSymptomIds([]);
      setSymptomSource('bp');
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
              • Pouls (optionnel){' '}
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {profile.thresholds.heartRate.greenMin}–{profile.thresholds.heartRate.greenMax} BPM
              </span>
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
      >
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker value={dateStr} onChange={setDateStr} />
          <TimePicker value={timeStr} onChange={setTimeStr} />

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              inputMode="numeric"
              required
              placeholder="SYS *"
              aria-label="Systolique (mmHg, obligatoire)"
              value={systolic}
              onChange={(e) => setSystolic(e.target.value)}
              className="h-10 w-[72px] rounded-lg border border-slate-200 bg-white px-2.5 text-center text-sm font-semibold tabular-nums text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-sm font-bold text-slate-400">/</span>
            <input
              type="number"
              inputMode="numeric"
              required
              placeholder="DIA *"
              aria-label="Diastolique (mmHg, obligatoire)"
              value={diastolic}
              onChange={(e) => setDiastolic(e.target.value)}
              className="h-10 w-[70px] rounded-lg border border-slate-200 bg-white px-2.5 text-center text-sm font-semibold tabular-nums text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-[11px] font-medium text-slate-500">mmHg</span>
          </div>

          <HeartRateContextFields
            heartRate={heartRate}
            onHeartRateChange={setHeartRate}
            context={context}
            onContextChange={setContext}
            source="blood_pressure"
            variant="create"
          />

          <button
            type="submit"
            disabled={saving}
            title="Enregistrer la mesure"
            aria-label="Enregistrer la mesure de tension"
            className="ml-auto inline-flex h-10 min-w-[44px] items-center justify-center gap-1 rounded-lg bg-sky-600 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-500/40 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-5 w-5" />}
            <span className="sm:inline">Ajouter</span>
          </button>
        </div>

        <QuickSymptomsField
          sourceModule="bp"
          symptoms={symptoms}
          customSymptomIds={customSymptomIds}
          note={note}
          customCatalog={profile.customSymptoms}
          variant="create"
          placeholder="Note, ressenti (ex. au lever du fauteuil…) ou nouveau symptôme…"
          onCreateCustomSymptom={onCreateCustomSymptom}
          onChange={(payload) => {
            setSymptomSource(payload.sourceModule);
            setSymptoms(payload.symptoms);
            setCustomSymptomIds(payload.customSymptomIds);
            setNote(payload.note);
          }}
        />

        {formError && (
          <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {formError}
          </p>
        )}
      </form>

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
              const isEditingThis = editingId === entry.id;
              const symptomsText = formatSymptomsList(
                entry.symptoms,
                entry.customSymptomIds,
                profile.customSymptoms
              );
              const isAnalyzing = aiAnalyzingId === entry.id;
              const effectiveBpm = resolveBpmForEntry(entry);
              const bpmFieldStatus =
                typeof effectiveBpm === 'number'
                  ? evaluateHeartRateField(effectiveBpm, profile.thresholds)
                  : undefined;

              if (isEditingThis) {
                return (
                  <form
                    key={entry.id}
                    onSubmit={handleSaveEdit}
                    className="space-y-3 rounded-xl border-2 border-sky-500 bg-white p-3.5 shadow-md dark:border-sky-400 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sky-700 dark:text-sky-300">
                        Modification de la mesure
                      </span>
                      <button
                        type="button"
                        onClick={cancelEditing}
                        aria-label="Annuler la modification"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <DatePicker value={editDateStr} onChange={setEditDateStr} />
                      <TimePicker value={editTimeStr} onChange={setEditTimeStr} />

                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          inputMode="numeric"
                          required
                          placeholder="SYS *"
                          aria-label="Modifier systolique (mmHg)"
                          value={editSystolic}
                          onChange={(e) => setEditSystolic(e.target.value)}
                          className="h-10 w-[70px] rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-semibold tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                        <span className="text-sm font-bold text-slate-400">/</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          required
                          placeholder="DIA *"
                          aria-label="Modifier diastolique (mmHg)"
                          value={editDiastolic}
                          onChange={(e) => setEditDiastolic(e.target.value)}
                          className="h-10 w-[68px] rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-semibold tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                        <span className="text-[11px] font-medium text-slate-500">mmHg</span>
                      </div>

                      <HeartRateContextFields
                        heartRate={editHeartRate}
                        onHeartRateChange={setEditHeartRate}
                        context={editContext}
                        onContextChange={setEditContext}
                        source="blood_pressure"
                        variant="edit"
                      />
                    </div>

                    <QuickSymptomsField
                      sourceModule="bp"
                      symptoms={editSymptoms}
                      customSymptomIds={editCustomSymptomIds}
                      note={editNote}
                      customCatalog={profile.customSymptoms}
                      variant="edit"
                      placeholder="Note, ressenti ou nouveau symptôme…"
                      onCreateCustomSymptom={onCreateCustomSymptom}
                      onChange={(payload) => {
                        setEditSymptoms(payload.symptoms);
                        setEditCustomSymptomIds(payload.customSymptomIds);
                        setEditNote(payload.note);
                      }}
                    />

                    {editError && (
                      <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                        {editError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={updating}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
                      >
                        {updating ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        <span>Enregistrer</span>
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <article
                  key={entry.id}
                  className={`rounded-xl border p-3 transition ${getPastelRowClasses(
                    entry.globalStatus
                  )}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-base">
                      <HighlightedNumber
                        value={entry.systolic}
                        status={entry.fieldStatuses.systolic}
                      />
                      <span className="font-medium text-slate-400">/</span>
                      <HighlightedNumber
                        value={entry.diastolic}
                        unit="mmHg"
                        status={entry.fieldStatuses.diastolic}
                      />
                      {typeof effectiveBpm === 'number' && (
                        <>
                          <span className="mx-1 text-slate-400">•</span>
                          <HighlightedNumber
                            value={effectiveBpm}
                            unit="bpm"
                            status={bpmFieldStatus ?? entry.fieldStatuses.heartRate ?? 'green'}
                          />
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={entry.globalStatus} />

                      <button
                        type="button"
                        onClick={() => startEditing(entry)}
                        aria-label="Modifier cette mesure"
                        title="Modifier"
                        className="rounded-md p-1 text-slate-500 transition hover:bg-white/80 hover:text-sky-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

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
