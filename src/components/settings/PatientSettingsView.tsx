import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Stethoscope,
  Trash2,
  UserCircle2,
} from 'lucide-react';
import {
  DEFAULT_GLUCOSE_THRESHOLDS_GL,
  DEFAULT_THRESHOLDS_MMOL,
} from '../../config/defaultPatient';
import type {
  CareTeamMember,
  CareTeamRole,
  EmergencyContact,
  PatientProfile,
  ThresholdRange,
} from '../../types';
import {
  calculateAge,
  formatSwissDateTime,
} from '../../utils/formatters';
import {
  convertGlucoseThresholds,
  validateAllThresholds,
} from '../../utils/validators';
import { DatePicker } from '../common/DatePicker';
import { MedicalDisclaimerBanner } from '../common/MedicalDisclaimerBanner';
import { ThresholdBar } from '../common/ThresholdBar';

interface PatientSettingsViewProps {
  profile: PatientProfile;
  saving: boolean;
  onSave: (updated: PatientProfile) => Promise<void>;
  onClose: () => void;
}

const BLOOD_TYPES = ['Inconnu', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const CARE_ROLES: CareTeamRole[] = [
  'Médecin traitant',
  'Cardiologue',
  'Néphrologue',
  'Infirmière CMS',
  'Pharmacie',
  'Autre',
];

type ThresholdKey = keyof PatientProfile['thresholds'];

export const PatientSettingsView: React.FC<PatientSettingsViewProps> = ({
  profile,
  saving,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<PatientProfile>(() => structuredClone(profile));
  const [openSections, setOpenSections] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: false,
    4: true,
    5: true,
  });
  const [isDirty, setIsDirty] = useState(false);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);
  const [confirmResetThresholds, setConfirmResetThresholds] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Champs temporaires d'ajout de tags
  const [newAllergy, setNewAllergy] = useState('');
  const [newCondition, setNewCondition] = useState('');
  const [newClinicalNote, setNewClinicalNote] = useState('');
  const [newCustomSymptom, setNewCustomSymptom] = useState('');

  useEffect(() => {
    setDraft(structuredClone(profile));
    setIsDirty(false);
  }, [profile]);

  // Protection navigateur contre la fermeture d'onglet avec modifications non enregistrées
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const updateDraft = (updater: (prev: PatientProfile) => PatientProfile) => {
    setDraft((prev) => updater(prev));
    setIsDirty(true);
    setSaveSuccess(false);
  };

  const thresholdValidations = useMemo(
    () => validateAllThresholds(draft.thresholds),
    [draft.thresholds]
  );

  const hasValidationErrors = useMemo(
    () => Object.values(thresholdValidations).some((r) => !r.valid),
    [thresholdValidations]
  );

  const patientAge = useMemo(() => calculateAge(draft.birthDate), [draft.birthDate]);

  const toggleSection = (idx: number) => {
    setOpenSections((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleAttemptClose = () => {
    if (isDirty) {
      setShowUnsavedPrompt(true);
    } else {
      onClose();
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasValidationErrors) return;
    await onSave(draft);
    setIsDirty(false);
    setSaveSuccess(true);
  };

  const handleSwitchGlucoseUnit = (targetUnit: 'mmol/L' | 'g/L') => {
    if (targetUnit === draft.glucoseUnit) return;
    updateDraft((prev) => ({
      ...prev,
      glucoseUnit: targetUnit,
      thresholds: {
        ...prev.thresholds,
        glucose: convertGlucoseThresholds(prev.thresholds.glucose, targetUnit),
      },
    }));
  };

  const handleResetSuggestedThresholds = () => {
    updateDraft((prev) => ({
      ...prev,
      thresholds: {
        ...structuredClone(DEFAULT_THRESHOLDS_MMOL),
        glucose:
          prev.glucoseUnit === 'g/L'
            ? structuredClone(DEFAULT_GLUCOSE_THRESHOLDS_GL)
            : structuredClone(DEFAULT_THRESHOLDS_MMOL.glucose),
      },
      weightAlertRules: {
        acceptableDeltaKg: 1.0,
        rapidGainKg: 1.5,
        rapidGainDays: 3,
      },
    }));
    setConfirmResetThresholds(false);
  };

  const updateSingleThreshold = (
    key: ThresholdKey,
    field: keyof ThresholdRange,
    rawVal: string
  ) => {
    const num = Number(rawVal);
    updateDraft((prev) => ({
      ...prev,
      thresholds: {
        ...prev.thresholds,
        [key]: {
          ...prev.thresholds[key],
          [field]: Number.isFinite(num) ? num : 0,
        },
      },
    }));
  };

  const addEmergencyContact = () => {
    const next: EmergencyContact = {
      id: `ec-${Date.now()}`,
      name: '',
      relationship: 'Proche',
      phone: '+41 79 ',
      isPrimary: draft.emergencyContacts.length === 0,
    };
    updateDraft((prev) => ({
      ...prev,
      emergencyContacts: [...prev.emergencyContacts, next],
    }));
  };

  const addCareTeamMember = () => {
    const next: CareTeamMember = {
      id: `ct-${Date.now()}`,
      role: 'Médecin traitant',
      name: '',
      facility: '',
      phone: '+41 21 ',
      addressOrEmail: '',
    };
    updateDraft((prev) => ({
      ...prev,
      careTeam: [...prev.careTeam, next],
    }));
  };

  const thresholdMeta: Array<{
    key: ThresholdKey;
    label: string;
    unit: string;
    step: string;
  }> = [
    { key: 'systolic', label: 'Pression systolique', unit: 'mmHg', step: '1' },
    { key: 'diastolic', label: 'Pression diastolique', unit: 'mmHg', step: '1' },
    { key: 'heartRate', label: 'Pouls au repos', unit: 'BPM', step: '1' },
    {
      key: 'glucose',
      label: 'Glycémie (protéger la zone basse)',
      unit: draft.glucoseUnit,
      step: draft.glucoseUnit === 'g/L' ? '0.01' : '0.1',
    },
    { key: 'spo2', label: 'Saturation en oxygène (SpO2)', unit: '%', step: '1' },
    { key: 'temperature', label: 'Température corporelle', unit: '°C', step: '0.1' },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-3 py-4 pb-24 sm:px-6 md:pb-10">
      <form onSubmit={handleSave} className="space-y-4">
        {/* Barre supérieure fixe/collante */}
        <div className="sticky top-14 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3.5 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleAttemptClose}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Retour au suivi</span>
            </button>
            <div>
              <h1 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Profil & Réglages patiente
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Référence unique pour les seuils, l’agent IA et la fiche PDF A4
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isDirty && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-300">
                <AlertCircle className="h-3.5 w-3.5" />
                Modifications non enregistrées
              </span>
            )}
            {saveSuccess && !isDirty && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                Enregistré
              </span>
            )}
            <button
              type="submit"
              disabled={saving || hasValidationErrors}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Sauvegarde…' : 'Enregistrer'}</span>
            </button>
          </div>
        </div>

        {/* Modale de garde "Modifications non enregistrées" */}
        {showUnsavedPrompt && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-sm dark:border-amber-800 dark:bg-amber-950/60">
            <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
              Quitter sans enregistrer vos modifications ?
            </p>
            <p className="mt-1 text-xs text-amber-900/90 dark:text-amber-300">
              Vous avez modifié le profil ou les seuils de surveillance. Ces changements seront
              perdus si vous quittez maintenant.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Ignorer les modifications et quitter
              </button>
              <button
                type="button"
                onClick={() => setShowUnsavedPrompt(false)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Continuer l’édition
              </button>
            </div>
          </div>
        )}

        {/* SECTION 1 : Identité & Données biométriques */}
        <AccordionSection
          index={1}
          title="1. Identité & Données biométriques"
          subtitle="État civil, âge calculé, taille, poids de référence, groupe sanguin et allergies"
          icon={<UserCircle2 className="h-5 w-5 text-sky-600 dark:text-sky-400" />}
          open={openSections[1]}
          onToggle={() => toggleSection(1)}
        >
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Prénom">
              <input
                type="text"
                required
                value={draft.firstName}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, firstName: e.target.value }))
                }
                className="input-std"
              />
            </Field>

            <Field label="Nom">
              <input
                type="text"
                required
                value={draft.lastName}
                onChange={(e) => updateDraft((p) => ({ ...p, lastName: e.target.value }))}
                className="input-std"
              />
            </Field>

            <Field
              label={`Date de naissance ${patientAge !== null ? `(${patientAge} ans)` : ''}`}
            >
              <DatePicker
                value={draft.birthDate}
                onChange={(val) => updateDraft((p) => ({ ...p, birthDate: val }))}
              />
            </Field>

            <Field label="Sexe">
              <select
                value={draft.gender ?? 'F'}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    gender: e.target.value as PatientProfile['gender'],
                  }))
                }
                className="input-std"
              >
                <option value="F">Féminin</option>
                <option value="M">Masculin</option>
                <option value="Autre">Autre</option>
              </select>
            </Field>

            <Field label="Taille (cm)">
              <input
                type="number"
                min={100}
                max={230}
                value={draft.heightCm}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, heightCm: Number(e.target.value) || 0 }))
                }
                className="input-std"
              />
            </Field>

            <Field label="Poids de référence habituel (kg)">
              <input
                type="number"
                step="0.1"
                min={25}
                max={200}
                value={draft.referenceWeightKg}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    referenceWeightKg: Number(e.target.value) || 0,
                  }))
                }
                className="input-std"
              />
            </Field>

            <Field label="Date du poids de référence">
              <DatePicker
                value={
                  draft.referenceWeightDate ??
                  new Date().toISOString().slice(0, 10)
                }
                onChange={(val) =>
                  updateDraft((p) => ({
                    ...p,
                    referenceWeightDate: val,
                  }))
                }
              />
            </Field>

            <Field label="Groupe sanguin">
              <select
                value={draft.bloodType ?? 'Inconnu'}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, bloodType: e.target.value }))
                }
                className="input-std"
              >
                {BLOOD_TYPES.map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {/* Allergies / Intolérances */}
          <div className="mt-4 space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Allergies & Intolérances connues
            </label>
            <div className="flex flex-wrap gap-1.5">
              {draft.allergies.map((allergy, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-900 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:ring-rose-800"
                >
                  {allergy}
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({
                        ...p,
                        allergies: p.allergies.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-rose-600 hover:text-rose-800"
                    aria-label="Retirer cette allergie"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newAllergy}
                onChange={(e) => setNewAllergy(e.target.value)}
                placeholder="Ajouter une allergie ou intolérance (ex. Pénicilline)…"
                className="input-std flex-1"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newAllergy.trim()) return;
                  updateDraft((p) => ({
                    ...p,
                    allergies: [...p.allergies, newAllergy.trim()],
                  }));
                  setNewAllergy('');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>
          </div>
        </AccordionSection>

        {/* SECTION 2 : Contacts d'urgence & Équipe médicale */}
        <AccordionSection
          index={2}
          title="2. Contacts d'urgence & Équipe médicale"
          subtitle="Proches (avec contact principal pour la fiche PDF A4) et réseau de soins (CMS, médecins)"
          icon={<HeartHandshake className="h-5 w-5 text-rose-600 dark:text-rose-400" />}
          open={openSections[2]}
          onToggle={() => toggleSection(2)}
        >
          <div className="space-y-5">
            {/* Proches */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Proches / Contacts d’urgence
                </h3>
                <button
                  type="button"
                  onClick={addEmergencyContact}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter un proche
                </button>
              </div>

              {draft.emergencyContacts.map((contact, idx) => (
                <div
                  key={contact.id}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <input
                    type="text"
                    placeholder="Prénom & Nom"
                    value={contact.name}
                    onChange={(e) =>
                      updateDraft((p) => {
                        const list = [...p.emergencyContacts];
                        list[idx] = { ...list[idx], name: e.target.value };
                        return { ...p, emergencyContacts: list };
                      })
                    }
                    className="input-std sm:col-span-4"
                  />
                  <input
                    type="text"
                    placeholder="Lien (ex. Fils, Fille)"
                    value={contact.relationship}
                    onChange={(e) =>
                      updateDraft((p) => {
                        const list = [...p.emergencyContacts];
                        list[idx] = { ...list[idx], relationship: e.target.value };
                        return { ...p, emergencyContacts: list };
                      })
                    }
                    className="input-std sm:col-span-3"
                  />
                  <input
                    type="tel"
                    placeholder="+41 79 000 00 00"
                    value={contact.phone}
                    onChange={(e) =>
                      updateDraft((p) => {
                        const list = [...p.emergencyContacts];
                        list[idx] = { ...list[idx], phone: e.target.value };
                        return { ...p, emergencyContacts: list };
                      })
                    }
                    className="input-std sm:col-span-3"
                  />
                  <div className="flex items-center justify-between gap-2 sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      <input
                        type="radio"
                        name="primaryEmergencyContact"
                        checked={contact.isPrimary}
                        onChange={() =>
                          updateDraft((p) => ({
                            ...p,
                            emergencyContacts: p.emergencyContacts.map((c, i) => ({
                              ...c,
                              isPrimary: i === idx,
                            })),
                          }))
                        }
                      />
                      PDF
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          emergencyContacts: p.emergencyContacts.filter((_, i) => i !== idx),
                        }))
                      }
                      className="rounded p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label="Supprimer ce contact"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Équipe médicale */}
            <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Équipe de soins (Canton de Vaud / Suisse)
                </h3>
                <button
                  type="button"
                  onClick={addCareTeamMember}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter un intervenant
                </button>
              </div>

              {draft.careTeam.map((member, idx) => (
                <div
                  key={member.id}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      value={member.role}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const list = [...p.careTeam];
                          list[idx] = { ...list[idx], role: e.target.value as CareTeamRole };
                          return { ...p, careTeam: list };
                        })
                      }
                      className="input-std"
                    >
                      {CARE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Nom (ex. Dr Marc Monnier)"
                      value={member.name}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const list = [...p.careTeam];
                          list[idx] = { ...list[idx], name: e.target.value };
                          return { ...p, careTeam: list };
                        })
                      }
                      className="input-std"
                    />
                    <input
                      type="text"
                      placeholder="Cabinet / Centre CMS"
                      value={member.facility ?? ''}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const list = [...p.careTeam];
                          list[idx] = { ...list[idx], facility: e.target.value };
                          return { ...p, careTeam: list };
                        })
                      }
                      className="input-std"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="tel"
                      placeholder="+41 21 000 00 00"
                      value={member.phone ?? ''}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const list = [...p.careTeam];
                          list[idx] = { ...list[idx], phone: e.target.value };
                          return { ...p, careTeam: list };
                        })
                      }
                      className="input-std sm:w-52"
                    />
                    <input
                      type="text"
                      placeholder="Adresse à Lausanne / Vaud ou e-mail"
                      value={member.addressOrEmail ?? ''}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const list = [...p.careTeam];
                          list[idx] = { ...list[idx], addressOrEmail: e.target.value };
                          return { ...p, careTeam: list };
                        })
                      }
                      className="input-std flex-1"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          careTeam: p.careTeam.filter((_, i) => i !== idx),
                        }))
                      }
                      className="rounded p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label="Supprimer cet intervenant"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </AccordionSection>

        {/* SECTION 3 : Antécédents, Mode de vie & Points de vigilance clinique */}
        <AccordionSection
          index={3}
          title="3. Antécédents, Mode de vie & Vigilance clinique"
          subtitle="Tabagisme, sédentarité, conditions suivies, consignes IA et symptômes personnalisés"
          icon={<Stethoscope className="h-5 w-5 text-teal-600 dark:text-teal-400" />}
          open={openSections[3]}
          onToggle={() => toggleSection(3)}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Statut tabagique">
                <select
                  value={draft.smokingStatus ?? 'Fumeuse active'}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      smokingStatus: e.target.value as PatientProfile['smokingStatus'],
                    }))
                  }
                  className="input-std"
                >
                  <option value="Non-fumeuse">Non-fumeuse</option>
                  <option value="Ancienne fumeuse">Ancienne fumeuse</option>
                  <option value="Fumeuse active">Fumeuse active</option>
                </select>
              </Field>
              <Field label="Précision tabagisme">
                <input
                  type="text"
                  value={draft.smokingNote ?? ''}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, smokingNote: e.target.value }))
                  }
                  placeholder="Ex. longtemps Marlboro rouges"
                  className="input-std"
                />
              </Field>

              <Field label="Niveau d'activité physique">
                <select
                  value={draft.activityLevel ?? 'Très sédentaire / < 1000 pas/j'}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      activityLevel: e.target.value as PatientProfile['activityLevel'],
                    }))
                  }
                  className="input-std"
                >
                  <option value="Très sédentaire / < 1000 pas/j">
                    Très sédentaire / &lt; 1000 pas/j
                  </option>
                  <option value="Faible">Faible</option>
                  <option value="Modérée">Modérée</option>
                  <option value="Active">Active</option>
                </select>
              </Field>
              <Field label="Précision mobilité">
                <input
                  type="text"
                  value={draft.activityNote ?? ''}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, activityNote: e.target.value }))
                  }
                  className="input-std"
                />
              </Field>
            </div>

            {/* Antécédents suivis */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Antécédents & Conditions suivies (affichés sur le PDF et envoyés à l’IA)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(draft.conditions ?? []).map((cond, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-medium text-sky-900 ring-1 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:ring-sky-800"
                  >
                    {cond}
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          conditions: (p.conditions ?? []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-sky-600 hover:text-sky-900"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCondition}
                  onChange={(e) => setNewCondition(e.target.value)}
                  placeholder="Ajouter un antécédent (ex. Insuffisance rénale légère)…"
                  className="input-std flex-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newCondition.trim()) return;
                    updateDraft((p) => ({
                      ...p,
                      conditions: [...(p.conditions ?? []), newCondition.trim()],
                    }));
                    setNewCondition('');
                  }}
                  className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white dark:bg-slate-700"
                >
                  Ajouter
                </button>
              </div>
            </div>

            {/* Points de vigilance clinique */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Points de vigilance clinique particuliers (cruciaux pour l’agent IA & le PDF)
              </label>
              <div className="space-y-1.5">
                {draft.clinicalNotes.map((note, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/60"
                  >
                    <span>{note}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          clinicalNotes: p.clinicalNotes.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newClinicalNote}
                  onChange={(e) => setNewClinicalNote(e.target.value)}
                  placeholder="Ajouter une consigne de vigilance…"
                  className="input-std flex-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newClinicalNote.trim()) return;
                    updateDraft((p) => ({
                      ...p,
                      clinicalNotes: [...p.clinicalNotes, newClinicalNote.trim()],
                    }));
                    setNewClinicalNote('');
                  }}
                  className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white dark:bg-slate-700"
                >
                  Ajouter
                </button>
              </div>
            </div>

            {/* Symptômes rapides personnalisables */}
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Symptômes rapides personnalisés (ajoutés aux chips sous les lignes de saisie)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {draft.customSymptoms.map((symp) => (
                  <span
                    key={symp.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
                  >
                    {symp.label}
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          customSymptoms: p.customSymptoms.filter((s) => s.id !== symp.id),
                        }))
                      }
                      className="text-indigo-600 hover:text-indigo-900"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCustomSymptom}
                  onChange={(e) => setNewCustomSymptom(e.target.value)}
                  placeholder="Nouveau chip de symptôme (ex. Palpitations, Chevilles gonflées)…"
                  className="input-std flex-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newCustomSymptom.trim()) return;
                    const id = `cs-${Date.now()}`;
                    updateDraft((p) => ({
                      ...p,
                      customSymptoms: [
                        ...p.customSymptoms,
                        { id, label: newCustomSymptom.trim() },
                      ],
                    }));
                    setNewCustomSymptom('');
                  }}
                  className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Ajouter chip
                </button>
              </div>
            </div>
          </div>
        </AccordionSection>

        {/* SECTION 4 : Seuils personnalisés de surveillance (Éditeur visuel 5 zones) */}
        <AccordionSection
          index={4}
          title="4. Seuils personnalisés de surveillance (5 zones)"
          subtitle="Rouge bas | Orange bas | Vert (zone de confort) | Orange haut | Rouge haut + Règles de poids"
          icon={<Sliders className="h-5 w-5 text-amber-600 dark:text-amber-400" />}
          open={openSections[4]}
          onToggle={() => toggleSection(4)}
        >
          <div className="space-y-5">
            {/* Unité glycémie + Réinitialisation */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Unité de glycémie :
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => handleSwitchGlucoseUnit('mmol/L')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      draft.glucoseUnit === 'mmol/L'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    mmol/L (Suisse)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchGlucoseUnit('g/L')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      draft.glucoseUnit === 'g/L'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    g/L
                  </button>
                </div>
              </div>

              {confirmResetThresholds ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                    Rétablir les seuils suggérés ?
                  </span>
                  <button
                    type="button"
                    onClick={handleResetSuggestedThresholds}
                    className="rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Oui, réinitialiser
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetThresholds(false)}
                    className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetThresholds(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Réinitialiser aux valeurs de départ suggérées
                </button>
              )}
            </div>

            {/* Éditeurs à 5 zones pour les 6 constantes */}
            <div className="space-y-4">
              {thresholdMeta.map(({ key, label, unit, step }) => {
                const range = draft.thresholds[key];
                const validation = thresholdValidations[key];
                const isSpo2 = key === 'spo2';

                return (
                  <div
                    key={key}
                    className={`space-y-3 rounded-xl border p-3.5 ${
                      validation.valid
                        ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/50'
                        : 'border-rose-400 bg-rose-50/40 dark:border-rose-700 dark:bg-rose-950/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {label}{' '}
                        <span className="text-xs font-normal text-slate-500">({unit})</span>
                      </span>
                      {!validation.valid && (
                        <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          {validation.error}
                        </span>
                      )}
                    </div>

                    <ThresholdBar
                      range={range}
                      unit={unit}
                      isSpo2Ceiling={isSpo2 && range.greenMax === 100}
                    />

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <Field label="Orange bas (min)">
                        <input
                          type="number"
                          step={step}
                          value={range.orangeLowMin}
                          onChange={(e) =>
                            updateSingleThreshold(key, 'orangeLowMin', e.target.value)
                          }
                          className="input-std border-amber-300"
                        />
                      </Field>
                      <Field label="Vert confort (min)">
                        <input
                          type="number"
                          step={step}
                          value={range.greenMin}
                          onChange={(e) =>
                            updateSingleThreshold(key, 'greenMin', e.target.value)
                          }
                          className="input-std border-emerald-300"
                        />
                      </Field>
                      <Field label="Vert confort (max)">
                        <input
                          type="number"
                          step={step}
                          max={isSpo2 ? 100 : undefined}
                          value={range.greenMax}
                          onChange={(e) =>
                            updateSingleThreshold(key, 'greenMax', e.target.value)
                          }
                          className="input-std border-emerald-300"
                        />
                      </Field>
                      <Field label="Orange haut (max)">
                        <input
                          type="number"
                          step={step}
                          max={isSpo2 ? 100 : undefined}
                          value={range.orangeHighMax}
                          onChange={(e) =>
                            updateSingleThreshold(key, 'orangeHighMax', e.target.value)
                          }
                          className="input-std border-amber-300"
                        />
                      </Field>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Règles d'alerte Poids */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Règles de surveillance du Poids (rétention hydrique cardio-rénale)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Variation acceptable autour réf. (± kg)">
                  <input
                    type="number"
                    step="0.1"
                    min={0.2}
                    max={10}
                    value={draft.weightAlertRules.acceptableDeltaKg}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        weightAlertRules: {
                          ...p.weightAlertRules,
                          acceptableDeltaKg: Number(e.target.value) || 1.0,
                        },
                      }))
                    }
                    className="input-std"
                  />
                </Field>
                <Field label="Seuil de prise rapide (+ kg)">
                  <input
                    type="number"
                    step="0.1"
                    min={0.5}
                    max={10}
                    value={draft.weightAlertRules.rapidGainKg}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        weightAlertRules: {
                          ...p.weightAlertRules,
                          rapidGainKg: Number(e.target.value) || 1.5,
                        },
                      }))
                    }
                    className="input-std"
                  />
                </Field>
                <Field label="Fenêtre de prise rapide (jours)">
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={draft.weightAlertRules.rapidGainDays}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        weightAlertRules: {
                          ...p.weightAlertRules,
                          rapidGainDays: Number(e.target.value) || 3,
                        },
                      }))
                    }
                    className="input-std"
                  />
                </Field>
              </div>
            </div>

            {/* Validation médicale optionnelle */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Date de dernière validation médicale (optionnel)">
                <DatePicker
                  value={
                    draft.lastMedicalValidation?.date ??
                    new Date().toISOString().slice(0, 10)
                  }
                  onChange={(val) =>
                    updateDraft((p) => ({
                      ...p,
                      lastMedicalValidation: {
                        ...p.lastMedicalValidation,
                        date: val,
                      },
                    }))
                  }
                />
              </Field>
              <Field label="Validé avec (médecin / infirmière CMS)">
                <input
                  type="text"
                  placeholder="Ex. Dr Marc Monnier (Lausanne)"
                  value={draft.lastMedicalValidation?.validatedBy ?? ''}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      lastMedicalValidation: {
                        date:
                          p.lastMedicalValidation?.date ??
                          new Date().toISOString().slice(0, 10),
                        validatedBy: e.target.value,
                      },
                    }))
                  }
                  className="input-std"
                />
              </Field>
            </div>
          </div>
        </AccordionSection>

        {/* SECTION 5 : UX & Traçabilité */}
        <AccordionSection
          index={5}
          title="5. Traçabilité & Cadre de surveillance médicale"
          subtitle="Horodatage des seuils et avertissement réglementaire"
          icon={<ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
          open={openSections[5]}
          onToggle={() => toggleSection(5)}
        >
          <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <span>Dernière mise à jour enregistrée du profil et des seuils :</span>
              <strong className="tabular-nums text-slate-900 dark:text-white">
                {formatSwissDateTime(profile.updatedAt)}
              </strong>
            </div>
            <MedicalDisclaimerBanner />
          </div>
        </AccordionSection>
      </form>

      <style>{`
        .input-std {
          height: 2.35rem;
          width: 100%;
          border-radius: 0.5rem;
          border: 1px solid rgb(226 232 240);
          background-color: #ffffff;
          padding: 0 0.75rem;
          font-size: 0.8125rem;
          color: rgb(15 23 42);
        }
        .dark .input-std {
          border-color: rgb(51 65 85);
          background-color: rgb(30 41 59);
          color: rgb(248 250 252);
        }
        .input-std:focus {
          outline: 2px solid rgba(2, 132, 199, 0.35);
          border-color: rgb(2 132 199);
        }
      `}</style>
    </div>
  );
};

const AccordionSection: React.FC<{
  index: number;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, subtitle, icon, open, onToggle, children }) => (
  <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center justify-between gap-3 p-4 text-left"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800">
          {icon}
        </span>
        <div>
          <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
            {title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
      </div>
      {open ? (
        <ChevronUp className="h-5 w-5 text-slate-400" />
      ) : (
        <ChevronDown className="h-5 w-5 text-slate-400" />
      )}
    </button>
    {open && (
      <div className="border-t border-slate-100 p-4 pt-4 dark:border-slate-800">
        {children}
      </div>
    )}
  </section>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <label className="block space-y-1">
    <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
      {label}
    </span>
    {children}
  </label>
);
