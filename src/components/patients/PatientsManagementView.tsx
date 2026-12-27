import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit3,
  HeartPulse,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AppUser,
  OrganizationMember,
  PatientRecord,
  VitalModuleTab,
} from '../../types';
import { ALL_VITAL_TABS } from '../../services/patientDirectoryService';
import { resolveSwipeIndex } from '../../utils/swipe';

interface PatientsManagementViewProps {
  user: AppUser;
  patients: PatientRecord[];
  activePatient: PatientRecord | null;
  members: OrganizationMember[];
  canManagePatients: boolean;
  canAddPatient: boolean;
  onSelectPatient: (patientId: string) => void;
  onAddPatient: (payload: {
    firstName: string;
    lastName: string;
    birthDate?: string;
    assignedUserId?: string;
    trackedVitals?: VitalModuleTab[];
  }) => Promise<PatientRecord | null>;
  onDeletePatient: (patientId: string) => Promise<void>;
  onAssignPatient: (patientId: string, assignedUserId: string) => Promise<void>;
  onUpdateTrackedVitals: (patientId: string, trackedVitals: VitalModuleTab[]) => Promise<void>;
  onOpenPatientSettings: () => void;
  onBack: () => void;
  renderOverview: () => React.ReactNode;
  renderStats: () => React.ReactNode;
  renderWeeklyPlanner: () => React.ReactNode;
  renderVitalModule: (tab: VitalModuleTab) => React.ReactNode;
}

const VITAL_LABELS: Record<VitalModuleTab, string> = {
  bp: 'Pression artérielle',
  glucose: 'Glycémie',
  spo2: 'SpO₂',
  temperature: 'Température',
  weight: 'Poids',
};

type PatientViewTab = 'overview' | 'stats' | 'weekly' | 'entry';

export const PatientsManagementView: React.FC<PatientsManagementViewProps> = ({
  user,
  patients,
  activePatient,
  members,
  canManagePatients,
  canAddPatient,
  onSelectPatient,
  onAddPatient,
  onDeletePatient,
  onAssignPatient,
  onUpdateTrackedVitals,
  onOpenPatientSettings,
  onBack,
  renderOverview,
  renderStats,
  renderWeeklyPlanner,
  renderVitalModule,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<PatientViewTab>('overview');
  const [entryVitalTab, setEntryVitalTab] = useState<VitalModuleTab>('bp');
  const [showAddModal, setShowAddModal] = useState(false);

  // Formulaire ajout patient
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newBirthDate, setNewBirthDate] = useState('');
  const [newAssignedId, setNewAssignedId] = useState(user.uid);
  const [newTracked, setNewTracked] = useState<VitalModuleTab[]>([...ALL_VITAL_TABS]);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Swipe horizontal entre patients
  const touchStartRef = useRef<{ x: number; y: number; t: number } | null>(null);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) => {
      const full = `${p.profile.lastName} ${p.profile.firstName} ${p.profile.firstName} ${p.profile.lastName}`.toLowerCase();
      return full.includes(q);
    });
  }, [patients, searchQuery]);

  const currentIndex = useMemo(() => {
    if (!activePatient) return 0;
    const idx = patients.findIndex((p) => p.id === activePatient.id);
    return idx >= 0 ? idx : 0;
  }, [patients, activePatient]);

  const goRelativePatient = (delta: -1 | 1) => {
    if (patients.length <= 1) return;
    const nextIdx = Math.max(0, Math.min(patients.length - 1, currentIndex + delta));
    if (nextIdx !== currentIndex) {
      onSelectPatient(patients[nextIdx].id);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      t: Date.now(),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1 || patients.length <= 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    const durationMs = Date.now() - touchStartRef.current.t;
    touchStartRef.current = null;
    if (Math.abs(dx) <= Math.abs(dy)) return;
    const nextIdx = resolveSwipeIndex({
      index: currentIndex,
      count: patients.length,
      deltaX: dx,
      durationMs,
      width: window.innerWidth || 360,
    });
    if (nextIdx !== currentIndex && patients[nextIdx]) {
      onSelectPatient(patients[nextIdx].id);
    }
  };

  const activeTracked = activePatient?.trackedVitals?.length
    ? activePatient.trackedVitals
    : ALL_VITAL_TABS;

  const effectiveEntryTab: VitalModuleTab = activeTracked.includes(entryVitalTab)
    ? entryVitalTab
    : activeTracked[0] ?? 'bp';

  const handleToggleTrackedVital = async (vital: VitalModuleTab) => {
    if (!activePatient) return;
    const exists = activeTracked.includes(vital);
    const next = exists
      ? activeTracked.filter((v) => v !== vital)
      : [...activeTracked, vital];
    if (next.length === 0) return;
    await onUpdateTrackedVitals(activePatient.id, next);
  };

  const handleCreatePatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newFirstName.trim() || !newLastName.trim()) {
      setFormError('Le prénom et le nom de famille sont obligatoires.');
      return;
    }
    setCreating(true);
    try {
      await onAddPatient({
        firstName: newFirstName.trim(),
        lastName: newLastName.trim(),
        birthDate: newBirthDate || undefined,
        assignedUserId: newAssignedId || user.uid,
        trackedVitals: newTracked.length > 0 ? newTracked : [...ALL_VITAL_TABS],
      });
      setNewFirstName('');
      setNewLastName('');
      setNewBirthDate('');
      setNewTracked([...ALL_VITAL_TABS]);
      setShowAddModal(false);
    } catch (err) {
      setFormError((err as Error)?.message || 'Erreur lors de la création du patient.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-5 pb-24 sm:px-6 md:pb-8">
      {/* Barre supérieure */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
              Gestion & suivi des patients
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tri alphabétique par nom de famille • Balayez horizontalement pour naviguer
            </p>
          </div>
        </div>

        {canAddPatient && (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" />
            Ajouter un patient
          </button>
        )}
      </div>

      {/* Champ de recherche par nom ou prénom + ruban horizontal des patients */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un patient par nom ou prénom…"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Navigation Précédent / Suivant */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentIndex <= 0}
              onClick={() => goRelativePatient(-1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Patient précédent"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[56px] text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
              {patients.length > 0 ? `${currentIndex + 1} / ${patients.length}` : '0 / 0'}
            </span>
            <button
              type="button"
              disabled={currentIndex >= patients.length - 1}
              onClick={() => goRelativePatient(1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Patient suivant"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scroll horizontal des vignettes patients (tri alphabétique) */}
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {filteredPatients.map((p) => {
            const selected = activePatient?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPatient(p.id)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                  selected
                    ? 'border-sky-500 bg-sky-50 font-semibold text-sky-900 shadow-xs dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <span className="uppercase">{p.profile.lastName}</span> {p.profile.firstName}
              </button>
            );
          })}
          {filteredPatients.length === 0 && (
            <span className="text-xs text-slate-400">Aucun patient trouvé pour cette recherche.</span>
          )}
        </div>
      </div>

      {/* Zone du patient actif (compatible swipe gauche / droite) */}
      {!activePatient ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Users className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
            Aucun dossier patient enregistré
          </p>
        </div>
      ) : (
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="space-y-4"
        >
          {/* Fiche résumé + réattribution + constantes suivies */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  <span className="uppercase">{activePatient.profile.lastName}</span>{' '}
                  {activePatient.profile.firstName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Né(e) le {activePatient.profile.birthDate || 'non renseigné'} • Taille{' '}
                  {activePatient.profile.heightCm} cm • Poids réf.{' '}
                  {activePatient.profile.referenceWeightKg} kg
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {user.accountType === 'organization' && members.length > 0 && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800">
                    <UserCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Référent :</span>
                    <select
                      value={activePatient.assignedUserId || ''}
                      onChange={(e) => onAssignPatient(activePatient.id, e.target.value)}
                      className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none dark:text-slate-100"
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id} className="text-slate-900">
                          {m.displayName}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {canManagePatients && (
                  <>
                    <button
                      type="button"
                      onClick={onOpenPatientSettings}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Modifier le profil
                    </button>

                    {patients.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Supprimer définitivement le dossier de ${activePatient.profile.firstName} ${activePatient.profile.lastName} ?`
                            )
                          ) {
                            void onDeletePatient(activePatient.id);
                          }
                        }}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
                        title="Supprimer ce patient"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Cases à cocher : sélection des paramètres vitaux à suivre */}
            <div className="mt-3.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Paramètres vitaux suivis pour ce patient
              </span>
              <div className="flex flex-wrap gap-2">
                {ALL_VITAL_TABS.map((vital) => {
                  const checked = activeTracked.includes(vital);
                  return (
                    <label
                      key={vital}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        checked
                          ? 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-100'
                          : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => void handleToggleTrackedVital(vital)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                      />
                      {VITAL_LABELS[vital]}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Onglets de visualisation du patient : État général, Statistiques, Semainier, Saisie */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50/70 p-2 rounded-t-2xl dark:border-slate-800 dark:bg-slate-900/60">
              {(
                [
                  { id: 'overview', label: 'État général', icon: Activity },
                  { id: 'stats', label: 'Statistiques', icon: BarChart3 },
                  { id: 'weekly', label: 'Semainier', icon: CalendarDays },
                  { id: 'entry', label: 'Saisie des constantes', icon: HeartPulse },
                ] as Array<{
                  id: PatientViewTab;
                  label: string;
                  icon: React.FC<{ className?: string }>;
                }>
              ).map((t) => {
                const Icon = t.icon;
                const active = activeSubTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveSubTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:text-sky-300 dark:ring-slate-700'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="p-4">
              {activeSubTab === 'overview' && renderOverview()}
              {activeSubTab === 'stats' && renderStats()}
              {activeSubTab === 'weekly' && renderWeeklyPlanner()}
              {activeSubTab === 'entry' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    {activeTracked.map((vital) => (
                      <button
                        key={vital}
                        type="button"
                        onClick={() => setEntryVitalTab(vital)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          effectiveEntryTab === vital
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {VITAL_LABELS[vital]}
                      </button>
                    ))}
                  </div>
                  {renderVitalModule(effectiveEntryTab)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modale d'ajout d'un nouveau patient */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreatePatientSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Nouveau dossier patient
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Prénom *
                  </label>
                  <input
                    type="text"
                    required
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nom de famille *
                  </label>
                  <input
                    type="text"
                    required
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Date de naissance
                </label>
                <input
                  type="date"
                  value={newBirthDate}
                  onChange={(e) => setNewBirthDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {user.accountType === 'organization' && members.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Soignant référent
                  </label>
                  <select
                    value={newAssignedId}
                    onChange={(e) => setNewAssignedId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Constantes vitales à suivre
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_VITAL_TABS.map((vital) => {
                    const checked = newTracked.includes(vital);
                    return (
                      <label
                        key={vital}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewTracked((prev) =>
                              prev.includes(vital)
                                ? prev.length > 1
                                  ? prev.filter((v) => v !== vital)
                                  : prev
                                : [...prev, vital]
                            )
                          }
                        />
                        {VITAL_LABELS[vital]}
                      </label>
                    );
                  })}
                </div>
              </div>

              {formError && <p className="text-xs text-rose-600">{formError}</p>}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {creating ? 'Création…' : 'Créer le patient'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
