import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  Check,
  Droplets,
  Loader2,
  Pencil,
  Plus,
  Scale,
  Thermometer,
  Trash2,
  TrendingUp,
  Wind,
  X,
} from 'lucide-react';
import type { NewVitalPayload } from '../../hooks/useVitals';
import {
  detectRapidWeightGain,
  evaluateHeartRateField,
  evaluateThreshold,
} from '../../services/evaluationEngine';
import type {
  BloodPressureContext,
  HeartRateEntry,
  PatientProfile,
  QuickSymptom,
  StatusLevel,
  VitalEntry,
  VitalModuleTab,
  VitalType,
  VitalUnit,
} from '../../types';
import {
  BP_CONTEXT_LABELS,
  combineDateAndTimeToIso,
  formatSymptomsList,
  formatSwissDate,
  formatSwissDateTime,
  GLUCOSE_CONTEXT_LABELS,
} from '../../utils/formatters';
import { validateHeartRateInput, validateVitalInput } from '../../utils/validators';
import { DatePicker } from '../common/DatePicker';
import { HeartRateContextFields } from '../common/HeartRateContextFields';
import { QuickSymptomsField } from '../common/QuickSymptomsField';
import { StatusBadge } from '../common/StatusBadge';
import { TimePicker } from '../common/TimePicker';
import { getPastelRowClasses, HighlightedNumber } from './VitalRowStyles';

interface SingleVitalModuleProps {
  type: VitalType;
  profile: PatientProfile;
  allVitalEntries: VitalEntry[];
  aiAnalyzingId: string | null;
  getLinkedHeartRate?: (recordId: string) => HeartRateEntry | undefined;
  onAdd: (payload: NewVitalPayload) => Promise<void>;
  onUpdate: (id: string, payload: NewVitalPayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCreateCustomSymptom?: (
    label: string,
    sourceModule: VitalModuleTab
  ) => Promise<string | undefined>;
}

export const SingleVitalModule: React.FC<SingleVitalModuleProps> = ({
  type,
  profile,
  allVitalEntries,
  aiAnalyzingId,
  getLinkedHeartRate,
  onAdd,
  onUpdate,
  onDelete,
  onCreateCustomSymptom,
}) => {
  const [dateStr, setDateStr] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [timeStr, setTimeStr] = useState(() => format(new Date(), 'HH:mm'));
  const [valueStr, setValueStr] = useState('');
  const [spo2HeartRateStr, setSpo2HeartRateStr] = useState('');
  const [spo2Context, setSpo2Context] = useState<BloodPressureContext>('repos');
  const [glucoseContext, setGlucoseContext] = useState<'a_jeun' | 'post_prandial'>('a_jeun');
  const [symptoms, setSymptoms] = useState<QuickSymptom[]>(['ras']);
  const [customSymptomIds, setCustomSymptomIds] = useState<string[]>([]);
  const [symptomSource, setSymptomSource] = useState<VitalModuleTab>(type);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDateStr, setEditDateStr] = useState('');
  const [editTimeStr, setEditTimeStr] = useState('');
  const [editValueStr, setEditValueStr] = useState('');
  const [editSpo2HeartRateStr, setEditSpo2HeartRateStr] = useState('');
  const [editSpo2Context, setEditSpo2Context] = useState<BloodPressureContext>('repos');
  const [editUnit, setEditUnit] = useState<VitalUnit>('mmol/L');
  const [editGlucoseContext, setEditGlucoseContext] = useState<'a_jeun' | 'post_prandial'>(
    'a_jeun'
  );
  const [editSymptoms, setEditSymptoms] = useState<QuickSymptom[]>(['ras']);
  const [editCustomSymptomIds, setEditCustomSymptomIds] = useState<string[]>([]);
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setEditingId(null);
    setEditError(null);
    setConfirmDeleteId(null);
    setFormError(null);
    setSpo2HeartRateStr('');
    setSpo2Context('repos');
    setSymptomSource(type);
  }, [type]);

  const entries = useMemo(
    () => allVitalEntries.filter((v) => v.type === type),
    [allVitalEntries, type]
  );

  const config = useMemo(() => {
    switch (type) {
      case 'glucose':
        return {
          title: 'Glycémie (taux de sucre)',
          unit: profile.glucoseUnit as VitalUnit,
          step: profile.glucoseUnit === 'g/L' ? '0.01' : '0.1',
          placeholder: profile.glucoseUnit === 'g/L' ? '1.05' : '5.8',
          targetLabel: `Zone confort : ${profile.thresholds.glucose.greenMin}–${profile.thresholds.glucose.greenMax} ${profile.glucoseUnit} (vigilance basse < ${profile.thresholds.glucose.greenMin})`,
          icon: Droplets,
          iconColor: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
        };
      case 'spo2':
        return {
          title: 'Saturation en oxygène (SpO2) & Pouls',
          unit: '%' as VitalUnit,
          step: '1',
          placeholder: '96',
          targetLabel: `Zone confort SpO2 : ${profile.thresholds.spo2.greenMin}–${profile.thresholds.spo2.greenMax} % • Pouls oxymètre (optionnel) : ${profile.thresholds.heartRate.greenMin}–${profile.thresholds.heartRate.greenMax} BPM`,
          icon: Wind,
          iconColor: 'bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400',
        };
      case 'temperature':
        return {
          title: 'Température corporelle',
          unit: '°C' as VitalUnit,
          step: '0.1',
          placeholder: '36.7',
          targetLabel: `Zone confort : ${profile.thresholds.temperature.greenMin}–${profile.thresholds.temperature.greenMax} °C (prise frontale)`,
          icon: Thermometer,
          iconColor: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
        };
      case 'weight': {
        const refDateLabel = profile.referenceWeightDate
          ? ` au ${formatSwissDate(profile.referenceWeightDate)}`
          : '';
        return {
          title: 'Poids corporel',
          unit: 'kg' as VitalUnit,
          step: '0.1',
          placeholder: String(profile.referenceWeightKg),
          targetLabel: `Poids de référence : ~${profile.referenceWeightKg} kg${refDateLabel} (±${profile.weightAlertRules.acceptableDeltaKg} kg • alerte +${profile.weightAlertRules.rapidGainKg} kg / ${profile.weightAlertRules.rapidGainDays}j)`,
          icon: Scale,
          iconColor: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
        };
      }
    }
  }, [type, profile]);

  const Icon = config.icon;

  const startEditing = (entry: VitalEntry) => {
    const parsed = parseISO(entry.measuredAt);
    const linkedHr = type === 'spo2' ? getLinkedHeartRate?.(entry.id) : undefined;
    setEditingId(entry.id);
    setConfirmDeleteId(null);
    setEditError(null);
    setEditDateStr(format(parsed, 'yyyy-MM-dd'));
    setEditTimeStr(format(parsed, 'HH:mm'));
    setEditValueStr(String(entry.value));
    setEditSpo2HeartRateStr(linkedHr ? String(linkedHr.value) : '');
    const rawSpo2Ctx = entry.context ?? linkedHr?.context;
    setEditSpo2Context(
      rawSpo2Ctx && rawSpo2Ctx in BP_CONTEXT_LABELS
        ? (rawSpo2Ctx as BloodPressureContext)
        : 'repos'
    );
    setEditUnit(entry.unit);
    setEditGlucoseContext(entry.context === 'post_prandial' ? 'post_prandial' : 'a_jeun');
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

    const parsed = Number(editValueStr.replace(',', '.'));
    const unitToUse = type === 'glucose' ? editUnit : config.unit;
    const validationErr = validateVitalInput(type, parsed, unitToUse);
    if (validationErr) {
      setEditError(validationErr);
      return;
    }

    let hrNum: number | undefined;
    if (type === 'spo2' && editSpo2HeartRateStr.trim() !== '') {
      hrNum = Number(editSpo2HeartRateStr.trim());
      const hrErr = validateHeartRateInput(hrNum);
      if (hrErr) {
        setEditError(hrErr);
        return;
      }
    }

    setUpdating(true);
    try {
      await onUpdate(editingId, {
        type,
        measuredAt: combineDateAndTimeToIso(editDateStr, editTimeStr),
        value: Number(parsed.toFixed(type === 'spo2' ? 0 : 2)),
        unit: unitToUse,
        heartRate: type === 'spo2' && hrNum !== undefined ? Math.round(hrNum) : undefined,
        context:
          type === 'glucose'
            ? editGlucoseContext
            : type === 'spo2'
              ? editSpo2Context
              : undefined,
        symptoms: editSymptoms,
        customSymptomIds: editCustomSymptomIds.length > 0 ? editCustomSymptomIds : undefined,
        symptomSource: type,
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

    const parsed = Number(valueStr.replace(',', '.'));
    const validationErr = validateVitalInput(type, parsed, config.unit);
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    let hrNum: number | undefined;
    if (type === 'spo2' && spo2HeartRateStr.trim() !== '') {
      hrNum = Number(spo2HeartRateStr.trim());
      const hrErr = validateHeartRateInput(hrNum);
      if (hrErr) {
        setFormError(hrErr);
        return;
      }
    }

    setSaving(true);
    try {
      await onAdd({
        type,
        measuredAt: combineDateAndTimeToIso(dateStr, timeStr),
        value: Number(parsed.toFixed(type === 'spo2' ? 0 : 2)),
        unit: config.unit,
        heartRate: type === 'spo2' && hrNum !== undefined ? Math.round(hrNum) : undefined,
        context:
          type === 'glucose'
            ? glucoseContext
            : type === 'spo2'
              ? spo2Context
              : undefined,
        symptoms,
        customSymptomIds: customSymptomIds.length > 0 ? customSymptomIds : undefined,
        symptomSource,
        note: note.trim() || undefined,
      });

      setValueStr('');
      setSpo2HeartRateStr('');
      setSpo2Context('repos');
      setSymptoms(['ras']);
      setCustomSymptomIds([]);
      setSymptomSource(type);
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
      <div className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${config.iconColor}`}>
          <Icon className="h-4 w-4" />
        </span>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{config.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{config.targetLabel}</p>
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
              inputMode="decimal"
              step={config.step}
              required
              placeholder={config.placeholder}
              aria-label={`${config.title} (${config.unit})`}
              value={valueStr}
              onChange={(e) => setValueStr(e.target.value)}
              className="h-10 w-24 rounded-lg border border-slate-200 bg-white px-3 text-center text-sm font-semibold tabular-nums text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {config.unit}
            </span>
          </div>

          {type === 'spo2' && (
            <HeartRateContextFields
              heartRate={spo2HeartRateStr}
              onHeartRateChange={setSpo2HeartRateStr}
              context={spo2Context}
              onContextChange={setSpo2Context}
              source="spo2"
              variant="create"
            />
          )}

          {type === 'glucose' && (
            <div
              className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800"
              role="group"
              aria-label="Contexte glycémique"
            >
              <button
                type="button"
                onClick={() => setGlucoseContext('a_jeun')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  glucoseContext === 'a_jeun'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                À jeun
              </button>
              <button
                type="button"
                onClick={() => setGlucoseContext('post_prandial')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  glucoseContext === 'post_prandial'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Après repas
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            title="Enregistrer la mesure"
            className="ml-auto inline-flex h-10 min-w-[44px] items-center justify-center gap-1 rounded-lg bg-sky-600 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-500/40 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-5 w-5" />}
            <span>Ajouter</span>
          </button>
        </div>

        <QuickSymptomsField
          sourceModule={type}
          symptoms={symptoms}
          customSymptomIds={customSymptomIds}
          note={note}
          customCatalog={profile.customSymptoms}
          variant="create"
          placeholder="Note, contexte ou nouveau symptôme…"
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
            Aucune saisie enregistrée pour cette constante.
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
              const linkedHr = type === 'spo2' ? getLinkedHeartRate?.(entry.id) : undefined;

              if (isEditingThis) {
                return (
                  <form
                    key={entry.id}
                    onSubmit={handleSaveEdit}
                    className="space-y-3 rounded-xl border-2 border-sky-500 bg-white p-3.5 shadow-md dark:border-sky-400 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sky-700 dark:text-sky-300">
                        Modification de la mesure ({config.title})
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
                          inputMode="decimal"
                          step={type === 'glucose' && editUnit === 'g/L' ? '0.01' : config.step}
                          required
                          aria-label={`Modifier ${config.title}`}
                          value={editValueStr}
                          onChange={(e) => setEditValueStr(e.target.value)}
                          className="h-10 w-24 rounded-lg border border-slate-300 bg-white px-3 text-center text-sm font-semibold tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {type === 'glucose' ? editUnit : config.unit}
                        </span>
                      </div>

                      {type === 'spo2' && (
                        <HeartRateContextFields
                          heartRate={editSpo2HeartRateStr}
                          onHeartRateChange={setEditSpo2HeartRateStr}
                          context={editSpo2Context}
                          onContextChange={setEditSpo2Context}
                          source="spo2"
                          variant="edit"
                        />
                      )}

                      {type === 'glucose' && (
                        <div
                          className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800"
                          role="group"
                          aria-label="Modifier contexte glycémique"
                        >
                          <button
                            type="button"
                            onClick={() => setEditGlucoseContext('a_jeun')}
                            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                              editGlucoseContext === 'a_jeun'
                                ? 'bg-sky-600 text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            À jeun
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditGlucoseContext('post_prandial')}
                            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                              editGlucoseContext === 'post_prandial'
                                ? 'bg-sky-600 text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Après repas
                          </button>
                        </div>
                      )}
                    </div>

                    <QuickSymptomsField
                      sourceModule={type}
                      symptoms={editSymptoms}
                      customSymptomIds={editCustomSymptomIds}
                      note={editNote}
                      customCatalog={profile.customSymptoms}
                      variant="edit"
                      placeholder="Note, contexte ou nouveau symptôme…"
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

              const weightTrend =
                type === 'weight'
                  ? detectRapidWeightGain(
                      entry.value,
                      entry.measuredAt,
                      entries,
                      profile,
                      entry.id
                    )
                  : null;

              // Statut individuel du chiffre principal (sans confondre avec un BPM lié ou un symptôme critique)
              let primaryNumberStatus: StatusLevel = entry.status;
              if (type === 'spo2') {
                primaryNumberStatus = evaluateThreshold(entry.value, profile.thresholds.spo2);
              } else if (type === 'temperature') {
                primaryNumberStatus = evaluateThreshold(
                  entry.value,
                  profile.thresholds.temperature
                );
              } else if (type === 'glucose') {
                const normVal =
                  entry.unit === profile.glucoseUnit
                    ? entry.value
                    : entry.unit === 'g/L'
                      ? Number((entry.value / 0.18).toFixed(2))
                      : Number((entry.value * 0.18).toFixed(2));
                primaryNumberStatus = evaluateThreshold(normVal, profile.thresholds.glucose);
              } else if (type === 'weight') {
                const hasCritSymp = entry.symptoms.some((s) =>
                  ['vaseuse_vertige', 'essoufflement', 'douleur'].includes(s)
                );
                if (
                  hasCritSymp &&
                  !weightTrend?.hasRapidGain &&
                  Math.abs(weightTrend?.deltaFromRefKg ?? 0) <=
                    profile.weightAlertRules.acceptableDeltaKg
                ) {
                  primaryNumberStatus = 'green';
                }
              }

              const linkedHrFieldStatus: StatusLevel | undefined = linkedHr
                ? evaluateHeartRateField(linkedHr.value, profile.thresholds)
                : undefined;

              return (
                <article
                  key={entry.id}
                  className={`rounded-xl border p-3 transition ${getPastelRowClasses(
                    entry.status
                  )}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-base">
                      <HighlightedNumber
                        value={entry.value}
                        unit={entry.unit}
                        status={primaryNumberStatus}
                      />

                      {type === 'spo2' && linkedHr && (
                        <>
                          <span className="text-slate-400">•</span>
                          <HighlightedNumber
                            value={linkedHr.value}
                            unit="bpm"
                            status={linkedHrFieldStatus ?? 'green'}
                          />
                        </>
                      )}

                      {type === 'glucose' && entry.context && (
                        <span className="rounded-md bg-white/85 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                          {GLUCOSE_CONTEXT_LABELS[entry.context] ?? entry.context}
                        </span>
                      )}

                      {weightTrend?.hasRapidGain && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                          <TrendingUp className="h-3 w-3" />+{weightTrend.gainKg} kg /{' '}
                          {weightTrend.daysSpan}j
                        </span>
                      )}

                      {weightTrend &&
                        weightTrend.daysSinceRef !== null &&
                        weightTrend.daysSinceRef >= 0 && (
                          <span className="rounded-md bg-white/85 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-700 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                            {weightTrend.deltaFromRefKg >= 0 ? '+' : ''}
                            {weightTrend.deltaFromRefKg} kg vs réf.
                            {weightTrend.daysSinceRef > 0
                              ? ` (${weightTrend.daysSinceRef}j)`
                              : ' (jour réf.)'}
                          </span>
                        )}

                      {weightTrend &&
                        weightTrend.daysSinceRef !== null &&
                        weightTrend.daysSinceRef < 0 &&
                        profile.referenceWeightDate && (
                          <span className="rounded-md bg-slate-100/90 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            Avant réf. du {formatSwissDate(profile.referenceWeightDate)}
                          </span>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={entry.status} />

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
                            className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white"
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
                    {type === 'spo2' && (entry.context || linkedHr?.context) && (
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                        {BP_CONTEXT_LABELS[
                          (entry.context ?? linkedHr?.context) as BloodPressureContext
                        ] ??
                          entry.context ??
                          linkedHr?.context}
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

                  {(entry.aiNote || isAnalyzing) && (
                    <p className="mt-2 rounded-lg border border-white/70 bg-white/75 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/65 dark:text-slate-300">
                      {isAnalyzing ? 'Analyse IA Gemini en cours…' : entry.aiNote}
                    </p>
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
