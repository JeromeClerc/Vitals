import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Bell,
  Camera,
  Check,
  Edit3,
  FileText,
  Loader2,
  Package,
  Plus,
  ScanBarcode,
  Trash2,
  Upload,
} from 'lucide-react';
import { format, parseISO, isValid } from 'date-fns';
import type {
  ExtractedPrescriptionJson,
  IntakeMoment,
  Prescription,
  PrescriptionMedication,
  StockNotificationSettings,
  SwissmedicPackItem,
} from '../../types';
import {
  INTAKE_MOMENTS,
  MOMENT_LABELS,
  type DuplicateMedicationConflict,
  type StockForecast,
} from '../../services/medicationEngine';
import {
  createBlankPrescriptionDraft,
  extractPrescriptionFromFiles,
} from '../../services/prescriptionAiService';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { PrescriptionValidationModal } from './PrescriptionValidationModal';

interface PrescriptionsViewProps {
  activePrescriptions: Prescription[];
  archivedPrescriptions: Prescription[];
  stockForecasts: StockForecast[];
  stockAlerts: StockForecast[];
  notificationSettings: StockNotificationSettings;
  onBack: () => void;
  onSaveValidatedPrescription: (
    prescription: Prescription,
    conflicts: DuplicateMedicationConflict[],
    resolutions: Record<string, 'keep_old' | 'use_new'>
  ) => Promise<void>;
  onUpdatePrescription: (prescription: Prescription) => Promise<void>;
  onDeletePrescription: (prescriptionId: string) => Promise<void>;
  onUpdateStock: (
    prescription: Prescription,
    medicationId: string,
    newStockValue: number,
    extra?: { gtin?: string; taille_emballage?: number }
  ) => Promise<void>;
  onSaveNotificationSettings: (settings: StockNotificationSettings) => Promise<void>;
}

type ViewTab = 'active' | 'archived' | 'alerts';

function formatDateCH(isoDate: string): string {
  const d = parseISO(isoDate);
  return isValid(d) ? format(d, 'dd.MM.yyyy') : isoDate;
}

export const PrescriptionsView: React.FC<PrescriptionsViewProps> = ({
  activePrescriptions,
  archivedPrescriptions,
  stockForecasts,
  stockAlerts,
  notificationSettings,
  onBack,
  onSaveValidatedPrescription,
  onUpdatePrescription,
  onDeletePrescription,
  onUpdateStock,
  onSaveNotificationSettings,
}) => {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>('active');
  const [extracting, setExtracting] = useState(false);

  // Validation modal state (Étapes B & C)
  const [validationState, setValidationState] = useState<{
    draft: ExtractedPrescriptionJson;
    fileName?: string;
    warning?: string;
    usedAi: boolean;
  } | null>(null);

  // Barcode scan target for stock refill
  const [scanTarget, setScanTarget] = useState<{
    prescription: Prescription;
    medication: PrescriptionMedication;
  } | null>(null);

  // Inline edit state for a medication on an active prescription
  const [editingMed, setEditingMed] = useState<{
    prescription: Prescription;
    medication: PrescriptionMedication;
    instructions: string;
    stock: string;
    slots: Record<IntakeMoment, number>;
  } | null>(null);

  // Notification settings form
  const [notifForm, setNotifForm] = useState<StockNotificationSettings>(notificationSettings);
  const [notifSaved, setNotifSaved] = useState(false);

  const forecastByMedKey = new Map<string, StockForecast>();
  for (const f of stockForecasts) {
    forecastByMedKey.set(`${f.prescriptionId}_${f.medicationId}`, f);
  }

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setExtracting(true);
    try {
      const result = await extractPrescriptionFromFiles(files);
      setValidationState({
        draft: result.data,
        fileName: files.map((f) => f.name).join(', '),
        warning: result.warning,
        usedAi: result.usedAi,
      });
    } finally {
      setExtracting(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleOpenManualDraft = () => {
    setValidationState({
      draft: createBlankPrescriptionDraft(),
      usedAi: false,
    });
  };

  const handleBarcodeAddBox = async (pack: SwissmedicPackItem) => {
    if (!scanTarget) return;
    const { prescription, medication } = scanTarget;
    const nextStock = medication.stock_actuel + pack.taille_emballage;
    await onUpdateStock(prescription, medication.id, nextStock, {
      gtin: pack.gtin,
      taille_emballage: pack.taille_emballage,
    });
  };

  const openEditMedication = (prescription: Prescription, medication: PrescriptionMedication) => {
    const slots: Record<IntakeMoment, number> = {
      matin: 0,
      midi: 0,
      soir: 0,
      coucher: 0,
    };
    for (const s of medication.prises_par_jour) {
      slots[s.moment] = s.quantite;
    }
    setEditingMed({
      prescription,
      medication,
      instructions: medication.instructions_prise ?? '',
      stock: String(medication.stock_actuel),
      slots,
    });
  };

  const handleSaveEditedMedication = async () => {
    if (!editingMed) return;
    const { prescription, medication, instructions, stock, slots } = editingMed;
    const nextSlots = INTAKE_MOMENTS.filter((m) => slots[m] > 0).map((m) => ({
      moment: m,
      quantite: slots[m],
    }));

    const updated: Prescription = {
      ...prescription,
      medicaments: prescription.medicaments.map((m) =>
        m.id === medication.id
          ? {
              ...m,
              instructions_prise: instructions.trim() || undefined,
              stock_actuel: Math.max(0, Number(stock) || 0),
              prises_par_jour:
                nextSlots.length > 0 ? nextSlots : m.prises_par_jour,
            }
          : m
      ),
    };
    await onUpdatePrescription(updated);
    setEditingMed(null);
  };

  const handleDeleteMedicationFromPrescription = async (
    prescription: Prescription,
    medicationId: string
  ) => {
    if (!window.confirm('Supprimer ce médicament de l’ordonnance active ?')) return;
    const remaining = prescription.medicaments.filter((m) => m.id !== medicationId);
    if (remaining.length === 0) {
      await onDeletePrescription(prescription.id);
      return;
    }
    await onUpdatePrescription({
      ...prescription,
      medicaments: remaining,
    });
  };

  const handleSaveNotif = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveNotificationSettings(notifForm);
    setNotifSaved(true);
    window.setTimeout(() => setNotifSaved(false), 2500);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 pb-24 sm:px-6 md:pb-8">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Retour
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Mes ordonnances & Stocks
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Extraction IA sécurisée, référentiel Swissmedic et suivi des stocks
            </p>
          </div>
        </div>
      </div>

      {/* Avertissement médical sobre */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
        Suivi uniquement : l’application et l’IA ne posent aucun diagnostic et ne modifient aucun
        traitement. Toute ordonnance nécessite votre validation explicite.
      </div>

      {/* Zone d'ajout d'ordonnance */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Ajouter une ordonnance
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Prenez une photo, importez un PDF/image ou saisissez manuellement. Vous relirez chaque
          conditionnement avant activation dans le semainier.
        </p>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => handleFilesSelected(e.target.files)}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,image/jpeg,image/png"
          multiple
          className="hidden"
          onChange={(e) => handleFilesSelected(e.target.files)}
        />

        <div className="mt-3 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={extracting}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-medical-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-medical-700 disabled:opacity-50"
          >
            {extracting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            Prendre une photo
          </button>

          <button
            type="button"
            disabled={extracting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Upload className="h-4 w-4" />
            Importer PDF / JPG / PNG
          </button>

          <button
            type="button"
            disabled={extracting}
            onClick={handleOpenManualDraft}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
          >
            <Plus className="h-4 w-4" />
            Saisie manuelle
          </button>
        </div>

        {extracting && (
          <p className="mt-2.5 flex items-center gap-2 text-xs text-medical-700 dark:text-medical-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Analyse IA de l’ordonnance en cours (étape A)...
          </p>
        )}
      </div>

      {/* Bandeau d'alertes stock */}
      {stockAlerts.length > 0 && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-3.5 dark:border-orange-800/60 dark:bg-orange-950/30">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-800 dark:text-orange-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {stockAlerts.length} alerte(s) de réapprovisionnement
          </div>
          <ul className="mt-1.5 space-y-1 text-xs text-orange-800/90 dark:text-orange-200/90">
            {stockAlerts.map((a) => (
              <li key={`${a.prescriptionId}_${a.medicationId}`}>
                • <strong>{a.medicationName}</strong> {a.dosage} — {a.alertReason} (stock :{' '}
                {a.stockActuel} u.)
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Onglets */}
      <div className="flex gap-1.5 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('active')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
            activeTab === 'active'
              ? 'border-medical-600 text-medical-700 dark:border-medical-400 dark:text-medical-300'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Actives ({activePrescriptions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('archived')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
            activeTab === 'archived'
              ? 'border-medical-600 text-medical-700 dark:border-medical-400 dark:text-medical-300'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          <Archive className="h-3.5 w-3.5" />
          Archives ({archivedPrescriptions.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setNotifForm(notificationSettings);
            setActiveTab('alerts');
          }}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
            activeTab === 'alerts'
              ? 'border-medical-600 text-medical-700 dark:border-medical-400 dark:text-medical-300'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          <Bell className="h-3.5 w-3.5" />
          Alertes e-mail
        </button>
      </div>

      {/* Contenu Actives */}
      {activeTab === 'active' && (
        <div className="space-y-4">
          {activePrescriptions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900/60">
              <Package className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                Aucune ordonnance active
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Ajoutez une ordonnance ci-dessus pour alimenter le semainier et le suivi des stocks.
              </p>
            </div>
          ) : (
            activePrescriptions.map((presc) => (
              <div
                key={presc.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {presc.medecin}
                      </h3>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                        {presc.portee}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Émise le {formatDateCH(presc.date_emission)}
                      {presc.sourceFileName ? ` • Fichier : ${presc.sourceFileName}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePrescription({
                          ...presc,
                          status: 'archived',
                          archivedAt: new Date().toISOString(),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archiver
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Supprimer définitivement cette ordonnance ?')) {
                          onDeletePrescription(presc.id);
                        }
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      aria-label="Supprimer l'ordonnance"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 space-y-2.5">
                  {presc.medicaments
                    .filter((m) => m.active)
                    .map((med) => {
                      const forecast = forecastByMedKey.get(`${presc.id}_${med.id}`);
                      return (
                        <div
                          key={med.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/40"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {med.nom}
                              </span>
                              {med.dosage && (
                                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                  {med.dosage}
                                </span>
                              )}
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                ({med.forme})
                              </span>
                              {med.en_reserve && (
                                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200">
                                  En réserve
                                </span>
                              )}
                            </div>

                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                              {med.en_reserve
                                ? 'À prendre si besoin'
                                : med.prises_par_jour
                                    .map((s) => `${MOMENT_LABELS[s.moment]} (${s.quantite})`)
                                    .join(' • ')}
                              {med.instructions_prise ? ` — ${med.instructions_prise}` : ''}
                            </p>

                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                              <span
                                className={`rounded-md px-2 py-0.5 font-semibold ${
                                  forecast?.needsAlert
                                    ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200'
                                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                                }`}
                              >
                                Stock : {med.stock_actuel} / {med.taille_emballage} u.
                              </span>
                              {forecast && !forecast.enReserve && forecast.daysRemaining !== null && (
                                <span className="text-slate-500 dark:text-slate-400">
                                  ~{forecast.daysRemaining} jour(s) restants
                                  {forecast.runoutDate
                                    ? ` (fin vers le ${formatDateCH(forecast.runoutDate)})`
                                    : ''}
                                </span>
                              )}
                              {forecast?.alertReason && (
                                <span className="font-medium text-orange-700 dark:text-orange-300">
                                  • {forecast.alertReason}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setScanTarget({ prescription: presc, medication: med })}
                              className="inline-flex items-center gap-1 rounded-lg border border-medical-200 bg-medical-50 px-2.5 py-1.5 text-xs font-medium text-medical-700 hover:bg-medical-100 dark:border-medical-800 dark:bg-medical-950/40 dark:text-medical-300"
                              title="Scanner une nouvelle boîte pour ajouter au stock"
                            >
                              <ScanBarcode className="h-3.5 w-3.5" />
                              + Boîte
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMedication(presc, med)}
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              title="Modifier posologie, instructions ou stock"
                              aria-label="Modifier"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMedicationFromPrescription(presc, med.id)}
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800"
                              title="Supprimer ce médicament"
                              aria-label="Supprimer ce médicament"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Contenu Archives (lecture seule) */}
      {activeTab === 'archived' && (
        <div className="space-y-3">
          {archivedPrescriptions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400">
              Aucune ordonnance archivée pour le moment. Les ordonnances « 1 traitement » passent
              automatiquement ici une fois terminées.
            </div>
          ) : (
            archivedPrescriptions.map((presc) => (
              <div
                key={presc.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 opacity-90 dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {presc.medecin}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Émise le {formatDateCH(presc.date_emission)} • {presc.portee}
                      {presc.archivedAt ? ` • Archivée le ${formatDateCH(presc.archivedAt)}` : ''}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Archive (lecture seule)
                  </span>
                </div>
                <ul className="mt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {presc.medicaments.map((m) => (
                    <li key={m.id}>
                      • <strong>{m.nom}</strong> {m.dosage} ({m.forme})
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      )}

      {/* Paramètres d'alertes e-mail */}
      {activeTab === 'alerts' && (
        <form
          onSubmit={handleSaveNotif}
          className="max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Rappels par e-mail avant rupture de stock
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Un contrôle quotidien vérifie automatiquement les stocks et envoie un e-mail avant
              rupture afin d’anticiper le passage en pharmacie.
            </p>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={notifForm.enabled}
              onChange={(e) => setNotifForm({ ...notifForm, enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-medical-600"
            />
            Activer les rappels automatiques par e-mail
          </label>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Adresse e-mail de notification (patient, proche ou aidant)
            </label>
            <input
              type="email"
              value={notifForm.email}
              onChange={(e) => setNotifForm({ ...notifForm, email: e.target.value })}
              placeholder="prenom.nom@exemple.ch"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Délai avant rupture (traitements réguliers)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={21}
                  value={notifForm.alertDaysBeforeRunout}
                  onChange={(e) =>
                    setNotifForm({
                      ...notifForm,
                      alertDaysBeforeRunout: Math.max(1, Number(e.target.value) || 6),
                    })
                  }
                  className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <span className="text-xs text-slate-500">jours (recommandé : 5 à 7 j.)</span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Seuil fixe « en réserve / si besoin »
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={notifForm.reserveLowThreshold}
                  onChange={(e) =>
                    setNotifForm({
                      ...notifForm,
                      reserveLowThreshold: Math.max(1, Number(e.target.value) || 4),
                    })
                  }
                  className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <span className="text-xs text-slate-500">unités restantes</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-medical-600 px-4 py-2 text-xs font-semibold text-white hover:bg-medical-700"
            >
              <Check className="h-4 w-4" />
              Enregistrer les paramètres
            </button>
            {notifSaved && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Paramètres enregistrés
              </span>
            )}
          </div>
        </form>
      )}

      {/* Modale d'édition rapide d'un médicament actif */}
      {editingMed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Modifier {editingMed.medication.nom} {editingMed.medication.dosage}
            </h3>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Stock actuel (unités)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={editingMed.stock}
                  onChange={(e) => setEditingMed({ ...editingMed, stock: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {!editingMed.medication.en_reserve && (
                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Posologie par plage
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {INTAKE_MOMENTS.map((moment) => (
                      <div key={moment}>
                        <label className="block text-[11px] text-slate-500">
                          {MOMENT_LABELS[moment]}
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={editingMed.slots[moment]}
                          onChange={(e) =>
                            setEditingMed({
                              ...editingMed,
                              slots: {
                                ...editingMed.slots,
                                [moment]: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Instructions de prise
                </label>
                <input
                  type="text"
                  value={editingMed.instructions}
                  onChange={(e) => setEditingMed({ ...editingMed, instructions: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMed(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleSaveEditedMedication}
                className="rounded-lg bg-medical-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-medical-700"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale de validation (Étapes B & C + Comparaison doublons) */}
      {validationState && (
        <PrescriptionValidationModal
          open
          initialDraft={validationState.draft}
          sourceFileName={validationState.fileName}
          extractionWarning={validationState.warning}
          usedAi={validationState.usedAi}
          activePrescriptions={activePrescriptions}
          onClose={() => setValidationState(null)}
          onSaveValidated={onSaveValidatedPrescription}
        />
      )}

      {/* Modale scan code-barres pour réapprovisionner le stock */}
      <BarcodeScannerModal
        open={Boolean(scanTarget)}
        medicationHint={
          scanTarget ? `${scanTarget.medication.nom} ${scanTarget.medication.dosage}` : undefined
        }
        mode="add_box"
        onClose={() => setScanTarget(null)}
        onConfirm={handleBarcodeAddBox}
      />
    </div>
  );
};
