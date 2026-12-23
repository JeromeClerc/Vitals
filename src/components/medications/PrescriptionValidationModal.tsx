import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  GitCompare,
  Plus,
  ScanBarcode,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExtractedPrescriptionJson,
  IntakeMoment,
  MedicationFrequency,
  Prescription,
  PrescriptionMedication,
  SwissmedicPackItem,
} from '../../types';
import {
  detectDuplicateMedications,
  INTAKE_MOMENTS,
  MOMENT_LABELS,
  normalizeFrequency,
  type DuplicateMedicationConflict,
} from '../../services/medicationEngine';
import {
  preselectSwissmedicPack,
  searchSwissmedicFuzzy,
} from '../../services/swissmedicService';
import { generateMedicationDocId } from '../../services/medicationFirestoreService';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface PrescriptionValidationModalProps {
  open: boolean;
  initialDraft: ExtractedPrescriptionJson;
  sourceFileName?: string;
  extractionWarning?: string;
  usedAi: boolean;
  activePrescriptions: Prescription[];
  onClose: () => void;
  onSaveValidated: (
    prescription: Prescription,
    conflicts: DuplicateMedicationConflict[],
    resolutions: Record<string, 'keep_old' | 'use_new'>
  ) => Promise<void>;
}

interface EditableMedRow {
  id: string;
  nom: string;
  dosage: string;
  forme: string;
  gtin?: string;
  quantite_boite_prescrite: number | null;
  taille_emballage: number;
  unites_entamees: number;
  prises_par_jour: Record<IntakeMoment, number>;
  instructions_prise: string;
  frequence: MedicationFrequency;
  jours_semaine: number[];
  en_reserve: boolean;
  seuil_alerte_reserve: number;
  duree_jours: string;
}

const WEEK_DAYS = [
  { iso: 1, short: 'Lun' },
  { iso: 2, short: 'Mar' },
  { iso: 3, short: 'Mer' },
  { iso: 4, short: 'Jeu' },
  { iso: 5, short: 'Ven' },
  { iso: 6, short: 'Sam' },
  { iso: 7, short: 'Dim' },
];

function buildInitialRows(draft: ExtractedPrescriptionJson): EditableMedRow[] {
  return draft.medicaments.map((med) => {
    const matches = searchSwissmedicFuzzy(med.nom, med.dosage, med.forme).slice(0, 8);
    const preselected = preselectSwissmedicPack(matches, med.quantite_boite_prescrite);

    const slotMap: Record<IntakeMoment, number> = {
      matin: 0,
      midi: 0,
      soir: 0,
      coucher: 0,
    };
    for (const s of med.prises_par_jour) {
      slotMap[s.moment] = s.quantite;
    }

    const taille =
      preselected?.taille_emballage ??
      med.quantite_boite_prescrite ??
      matches[0]?.taille_emballage ??
      30;

    return {
      id: generateMedicationDocId('med'),
      nom: med.nom,
      dosage: med.dosage,
      forme: med.forme || preselected?.forme || 'comprimé',
      gtin: preselected?.gtin,
      quantite_boite_prescrite: med.quantite_boite_prescrite,
      taille_emballage: taille,
      unites_entamees: 0,
      prises_par_jour: slotMap,
      instructions_prise: med.instructions_prise || '',
      frequence: normalizeFrequency(med.frequence, med.en_reserve),
      jours_semaine: [1, 2, 3, 4, 5],
      en_reserve: med.en_reserve,
      seuil_alerte_reserve: 4,
      duree_jours: med.duree_jours ? String(med.duree_jours) : '',
    };
  });
}

function formatPosologySummary(med: PrescriptionMedication): string {
  if (med.en_reserve) {
    return `En réserve / si besoin${med.instructions_prise ? ` • ${med.instructions_prise}` : ''}`;
  }
  const slots = med.prises_par_jour
    .map((s) => `${MOMENT_LABELS[s.moment]}: ${s.quantite}`)
    .join(' | ');
  return `${slots || '1 prise'}${med.instructions_prise ? ` • ${med.instructions_prise}` : ''}`;
}

export const PrescriptionValidationModal: React.FC<PrescriptionValidationModalProps> = ({
  open,
  initialDraft,
  sourceFileName,
  extractionWarning,
  usedAi,
  activePrescriptions,
  onClose,
  onSaveValidated,
}) => {
  const [medecin, setMedecin] = useState(initialDraft.medecin);
  const [dateEmission, setDateEmission] = useState(initialDraft.date_emission);
  const [portee, setPortee] = useState(initialDraft.portee || '1 traitement');
  const [rows, setRows] = useState<EditableMedRow[]>(() => buildInitialRows(initialDraft));
  const [scanningRowId, setScanningRowId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Étape de comparaison de doublons (si médicaments déjà actifs)
  const [pendingPrescription, setPendingPrescription] = useState<Prescription | null>(null);
  const [conflicts, setConflicts] = useState<DuplicateMedicationConflict[]>([]);
  const [resolutions, setResolutions] = useState<Record<string, 'keep_old' | 'use_new'>>({});

  const swissmedicOptionsByRow = useMemo(() => {
    const map = new Map<string, SwissmedicPackItem[]>();
    for (const row of rows) {
      map.set(row.id, searchSwissmedicFuzzy(row.nom, row.dosage, row.forme).slice(0, 8));
    }
    return map;
  }, [rows]);

  if (!open) return null;

  const updateRow = (id: string, patch: Partial<EditableMedRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: generateMedicationDocId('med'),
        nom: '',
        dosage: '',
        forme: 'comprimé',
        quantite_boite_prescrite: null,
        taille_emballage: 30,
        unites_entamees: 0,
        prises_par_jour: { matin: 1, midi: 0, soir: 0, coucher: 0 },
        instructions_prise: '',
        frequence: 'quotidien',
        jours_semaine: [1, 2, 3, 4, 5],
        en_reserve: false,
        seuil_alerte_reserve: 4,
        duree_jours: '',
      },
    ]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const buildPrescriptionObject = (): Prescription | null => {
    const validRows = rows.filter((r) => r.nom.trim().length > 0);
    if (validRows.length === 0) {
      setErrorMsg('Ajoutez au moins un médicament avec son nom avant de valider.');
      return null;
    }

    const nowIso = new Date().toISOString();
    const medicaments: PrescriptionMedication[] = validRows.map((r) => {
      const slots = INTAKE_MOMENTS.filter((m) => r.prises_par_jour[m] > 0).map((m) => ({
        moment: m,
        quantite: r.prises_par_jour[m],
      }));

      const taille = Math.max(1, Math.round(Number(r.taille_emballage) || 1));
      const entamees = Math.max(0, Math.min(taille, Number(r.unites_entamees) || 0));
      const stockActuel = Math.max(0, Number((taille - entamees).toFixed(2)));
      const dureeNum = Number(r.duree_jours);

      return {
        id: r.id,
        nom: r.nom.trim(),
        dosage: r.dosage.trim(),
        forme: r.forme.trim() || 'comprimé',
        gtin: r.gtin,
        taille_emballage: taille,
        stock_initial: stockActuel,
        stock_actuel: stockActuel,
        prises_par_jour: slots.length > 0 ? slots : [{ moment: 'matin', quantite: 1 }],
        instructions_prise: r.instructions_prise.trim() || undefined,
        frequence: r.en_reserve ? 'si_besoin' : r.frequence,
        jours_semaine:
          r.frequence === 'jours_specifiques' || r.frequence === 'hebdomadaire'
            ? r.jours_semaine
            : undefined,
        en_reserve: r.en_reserve,
        seuil_alerte_reserve: r.en_reserve ? Math.max(1, r.seuil_alerte_reserve) : undefined,
        duree_jours: Number.isFinite(dureeNum) && dureeNum > 0 ? Math.round(dureeNum) : null,
        active: true,
      };
    });

    return {
      id: generateMedicationDocId('rx'),
      medecin: medecin.trim() || 'Médecin prescripteur non précisé',
      date_emission: dateEmission || new Date().toISOString().slice(0, 10),
      portee: portee.trim() || '1 traitement',
      status: 'active',
      sourceFileName,
      createdAt: nowIso,
      updatedAt: nowIso,
      medicaments,
    };
  };

  const handleValidateClick = async () => {
    setErrorMsg(null);
    const candidate = buildPrescriptionObject();
    if (!candidate) return;

    const { conflicts: detected } = detectDuplicateMedications(
      candidate.medicaments,
      activePrescriptions
    );

    if (detected.length > 0) {
      const defaults: Record<string, 'keep_old' | 'use_new'> = {};
      for (const c of detected) {
        defaults[c.incomingMedId] = 'use_new';
      }
      setConflicts(detected);
      setResolutions(defaults);
      setPendingPrescription(candidate);
      return;
    }

    setSaving(true);
    try {
      await onSaveValidated(candidate, [], {});
      onClose();
    } catch {
      setErrorMsg('Erreur lors de l’enregistrement de l’ordonnance.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmConflicts = async () => {
    if (!pendingPrescription) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveValidated(pendingPrescription, conflicts, resolutions);
      onClose();
    } catch {
      setErrorMsg('Erreur lors de la mise à jour du traitement.');
    } finally {
      setSaving(false);
    }
  };

  const scanningRow = rows.find((r) => r.id === scanningRowId) ?? null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Relecture et validation de l'ordonnance"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            {pendingPrescription ? (
              <GitCompare className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            ) : (
              <ShieldCheck className="h-5 w-5 text-medical-600 dark:text-medical-400" />
            )}
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {pendingPrescription
                  ? 'Comparaison des traitements déjà actifs'
                  : 'Relecture & validation humaine de l’ordonnance'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pendingPrescription
                  ? 'Un ou plusieurs médicaments existent déjà. Choisissez la posologie à conserver.'
                  : 'Aucune donnée n’est ajoutée au semainier tant que vous ne cliquez pas sur « Valider l’ordonnance ».'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {pendingPrescription ? (
            /* MODALE DE COMPARAISON CÔTE À CÔTE (DOUBLONS) */
            <div className="space-y-4">
              {conflicts.map((conflict) => {
                const selected = resolutions[conflict.incomingMedId] ?? 'use_new';
                return (
                  <div
                    key={conflict.incomingMedId}
                    className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-800/60 dark:bg-amber-950/20"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {conflict.incomingMedication.nom}
                      </h3>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                        Modification probable détectée
                      </span>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      {/* Ancienne posologie */}
                      <button
                        type="button"
                        onClick={() =>
                          setResolutions((prev) => ({
                            ...prev,
                            [conflict.incomingMedId]: 'keep_old',
                          }))
                        }
                        className={`rounded-xl border p-3 text-left transition ${
                          selected === 'keep_old'
                            ? 'border-medical-500 bg-medical-50/70 ring-2 ring-medical-500/30 dark:border-medical-400 dark:bg-medical-950/40'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Ancienne posologie
                          </span>
                          {selected === 'keep_old' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-medical-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                              <Check className="h-3 w-3" /> Conservée
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {conflict.existingMedication.nom} {conflict.existingMedication.dosage}
                        </p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {formatPosologySummary(conflict.existingMedication)}
                        </p>
                        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          Ordonnance du {conflict.existingPrescriptionDate} ({conflict.existingPrescriptionDoctor}) • Stock actuel : {conflict.existingMedication.stock_actuel}
                        </p>
                      </button>

                      {/* Nouvelle posologie */}
                      <button
                        type="button"
                        onClick={() =>
                          setResolutions((prev) => ({
                            ...prev,
                            [conflict.incomingMedId]: 'use_new',
                          }))
                        }
                        className={`rounded-xl border p-3 text-left transition ${
                          selected === 'use_new'
                            ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/30 dark:border-emerald-400 dark:bg-emerald-950/40'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                            Nouvelle posologie
                          </span>
                          {selected === 'use_new' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                              <Check className="h-3 w-3" /> Sélectionnée
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {conflict.incomingMedication.nom} {conflict.incomingMedication.dosage}
                        </p>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {formatPosologySummary(conflict.incomingMedication)}
                        </p>
                        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          Nouvelle ordonnance du {pendingPrescription.date_emission} • Stock initial : {conflict.incomingMedication.stock_actuel}
                        </p>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ÉTAPE B & C : RELECTURE + SWISSMEDIC + VALIDATION */
            <>
              {extractionWarning && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{extractionWarning}</span>
                </div>
              )}

              {usedAi && (
                <div className="rounded-xl border border-medical-200 bg-medical-50/70 px-3.5 py-2 text-xs text-medical-800 dark:border-medical-800 dark:bg-medical-950/30 dark:text-medical-200">
                  Extraction IA effectuée. Vérifiez la taille exacte de chaque boîte délivrée en
                  pharmacie avant de valider.
                </div>
              )}

              {/* En-tête de l'ordonnance */}
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Médecin prescripteur
                  </label>
                  <input
                    type="text"
                    value={medecin}
                    onChange={(e) => setMedecin(e.target.value)}
                    placeholder="Dr. ..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Date d’émission
                  </label>
                  <input
                    type="date"
                    value={dateEmission}
                    onChange={(e) => setDateEmission(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Portée de l’ordonnance
                  </label>
                  <input
                    type="text"
                    value={portee}
                    onChange={(e) => setPortee(e.target.value)}
                    placeholder="1 traitement"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Liste des médicaments */}
              <div className="space-y-4">
                {rows.map((row, idx) => {
                  const swissOptions = swissmedicOptionsByRow.get(row.id) ?? [];
                  const stockReel = Math.max(
                    0,
                    (Number(row.taille_emballage) || 0) - (Number(row.unites_entamees) || 0)
                  );

                  return (
                    <div
                      key={row.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900/80"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-medical-700 dark:text-medical-300">
                          Médicament #{idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setScanningRowId(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            title="Scanner le code-barres de la boîte"
                          >
                            <ScanBarcode className="h-3.5 w-3.5 text-medical-600 dark:text-medical-400" />
                            Scanner boîte
                          </button>
                          {rows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeRow(row.id)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                              aria-label="Supprimer ce médicament"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Nom, dosage, forme */}
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Nom du médicament *
                          </label>
                          <input
                            type="text"
                            value={row.nom}
                            onChange={(e) => updateRow(row.id, { nom: e.target.value })}
                            placeholder="Ex: Co-Dafalgan"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Dosage
                          </label>
                          <input
                            type="text"
                            value={row.dosage}
                            onChange={(e) => updateRow(row.id, { dosage: e.target.value })}
                            placeholder="Ex: 500mg/30mg"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Forme galénique
                          </label>
                          <input
                            type="text"
                            value={row.forme}
                            onChange={(e) => updateRow(row.id, { forme: e.target.value })}
                            placeholder="Ex: comprimé"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      {/* Étape B : Conditionnement Swissmedic + Stock réel */}
                      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            Conditionnement (Base Swissmedic) & Stock initial réel
                          </span>
                          {row.quantite_boite_prescrite === null && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                              Taille non précisée sur l’ordonnance — à confirmer
                            </span>
                          )}
                        </div>

                        {swissOptions.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {swissOptions.map((opt) => {
                              const isSelected =
                                row.gtin === opt.gtin ||
                                (!row.gtin && row.taille_emballage === opt.taille_emballage);
                              return (
                                <button
                                  key={opt.gtin}
                                  type="button"
                                  onClick={() =>
                                    updateRow(row.id, {
                                      taille_emballage: opt.taille_emballage,
                                      gtin: opt.gtin,
                                      dosage: row.dosage || opt.dosage,
                                      forme: opt.forme,
                                    })
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                    isSelected
                                      ? 'border-medical-500 bg-medical-100 text-medical-900 dark:border-medical-400 dark:bg-medical-900/50 dark:text-medical-100'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                  }`}
                                >
                                  Boîte de {opt.taille_emballage} {opt.unite} ({opt.dosage})
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                              Taille exacte de la boîte (unités)
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={row.taille_emballage}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  taille_emballage: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                              Unités déjà entamées
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={row.taille_emballage}
                              value={row.unites_entamees}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  unites_entamees: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div className="flex flex-col justify-end">
                            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                              Stock initial réel : {stockReel} u.
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Mode en réserve / Fréquence / Durée */}
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                        <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={row.en_reserve}
                            onChange={(e) =>
                              updateRow(row.id, {
                                en_reserve: e.target.checked,
                                frequence: e.target.checked ? 'si_besoin' : 'quotidien',
                              })
                            }
                            className="h-4 w-4 rounded border-slate-300 text-medical-600"
                          />
                          En réserve / si besoin
                        </label>

                        {row.en_reserve ? (
                          <div>
                            <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                              Seuil d’alerte stock bas (&lt; unités)
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={row.seuil_alerte_reserve}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  seuil_alerte_reserve: Math.max(1, Number(e.target.value) || 4),
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                              Fréquence
                            </label>
                            <select
                              value={row.frequence}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  frequence: e.target.value as MedicationFrequency,
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              <option value="quotidien">Quotidien</option>
                              <option value="tous_les_2_jours">Tous les 2 jours</option>
                              <option value="jours_specifiques">Jours spécifiques</option>
                              <option value="hebdomadaire">Hebdomadaire</option>
                            </select>
                          </div>
                        )}

                        <div>
                          <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                            Durée (jours, optionnel)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={row.duree_jours}
                            onChange={(e) => updateRow(row.id, { duree_jours: e.target.value })}
                            placeholder="Illimité si vide"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      {/* Jours spécifiques si besoin */}
                      {!row.en_reserve &&
                        (row.frequence === 'jours_specifiques' ||
                          row.frequence === 'hebdomadaire') && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {WEEK_DAYS.map((day) => {
                              const active = row.jours_semaine.includes(day.iso);
                              return (
                                <button
                                  key={day.iso}
                                  type="button"
                                  onClick={() => {
                                    const next = active
                                      ? row.jours_semaine.filter((d) => d !== day.iso)
                                      : [...row.jours_semaine, day.iso].sort();
                                    updateRow(row.id, {
                                      jours_semaine: next.length > 0 ? next : [day.iso],
                                    });
                                  }}
                                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                                    active
                                      ? 'bg-medical-600 text-white'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {day.short}
                                </button>
                              );
                            })}
                          </div>
                        )}

                      {/* Plages horaires (Matin / Midi / Soir / Coucher) */}
                      {!row.en_reserve && (
                        <div className="mt-3">
                          <span className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Posologie par plage horaire (quantité)
                          </span>
                          <div className="grid grid-cols-4 gap-2">
                            {INTAKE_MOMENTS.map((moment) => (
                              <div
                                key={moment}
                                className="rounded-lg border border-slate-200 p-2 dark:border-slate-700"
                              >
                                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  {MOMENT_LABELS[moment]}
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step={0.5}
                                  value={row.prises_par_jour[moment]}
                                  onChange={(e) =>
                                    updateRow(row.id, {
                                      prises_par_jour: {
                                        ...row.prises_par_jour,
                                        [moment]: Math.max(0, Number(e.target.value) || 0),
                                      },
                                    })
                                  }
                                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Instructions de prise */}
                      <div className="mt-3">
                        <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Instructions de prise (affichées dans l’infobulle du semainier)
                        </label>
                        <input
                          type="text"
                          value={row.instructions_prise}
                          onChange={(e) =>
                            updateRow(row.id, { instructions_prise: e.target.value })
                          }
                          placeholder="Ex: Au milieu du repas, À jeun, Avec un grand verre d'eau..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={addEmptyRow}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-600 hover:border-medical-400 hover:text-medical-700 dark:border-slate-700 dark:text-slate-300"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter un médicament
                </button>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
          {pendingPrescription ? (
            <>
              <button
                type="button"
                onClick={() => setPendingPrescription(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Revenir à la relecture
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmConflicts}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Enregistrement...' : 'Confirmer et enregistrer'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleValidateClick}
                className="inline-flex items-center gap-1.5 rounded-lg bg-medical-600 px-4 py-2 text-xs font-semibold text-white hover:bg-medical-700 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                {saving ? 'Validation...' : 'Valider l’ordonnance'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scanner GTIN pour résoudre le conditionnement pendant la validation */}
      <BarcodeScannerModal
        open={Boolean(scanningRow)}
        medicationHint={scanningRow?.nom}
        mode="select_pack"
        onClose={() => setScanningRowId(null)}
        onConfirm={(pack) => {
          if (!scanningRow) return;
          updateRow(scanningRow.id, {
            gtin: pack.gtin,
            taille_emballage: pack.taille_emballage,
            dosage: scanningRow.dosage || pack.dosage,
            forme: pack.forme,
          });
        }}
      />
    </div>
  );
};
