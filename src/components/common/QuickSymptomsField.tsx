import React, { useState } from 'react';
import { PlusCircle } from 'lucide-react';
import type {
  CustomSymptomItem,
  QuickSymptom,
  VitalModuleTab,
} from '../../types';
import { SymptomChips } from './SymptomChips';

export interface SymptomsSelectionPayload {
  /** Onglet de saisie dont émanent les symptômes ('bp' | 'glucose' | 'spo2' | 'temperature' | 'weight') */
  sourceModule: VitalModuleTab;
  symptoms: QuickSymptom[];
  customSymptomIds: string[];
  note: string;
}

interface QuickSymptomsFieldProps {
  /** Identifiant de l'onglet de saisie émetteur */
  sourceModule: VitalModuleTab;
  symptoms: QuickSymptom[];
  customSymptomIds?: string[];
  note: string;
  customCatalog?: CustomSymptomItem[];
  variant?: 'create' | 'edit';
  placeholder?: string;
  onChange: (payload: SymptomsSelectionPayload) => void;
  /** Permet de créer à la volée un nouveau chip de symptôme réutilisable depuis le champ texte */
  onCreateCustomSymptom?: (
    label: string,
    sourceModule: VitalModuleTab
  ) => Promise<string | undefined>;
}

const MODULE_ARIA_LABELS: Record<VitalModuleTab, string> = {
  bp: 'Pression artérielle',
  glucose: 'Glycémie',
  spo2: 'SpO2',
  temperature: 'Température',
  weight: 'Poids',
};

/**
 * Composant unique et réutilisable pour les 5 onglets de saisie regroupant :
 * 1. Les chips cliquables de symptômes rapides (standards + personnalisés),
 * 2. Le champ texte de note / précision permettant également d'enregistrer un nouveau chip de symptôme,
 * 3. Le retour structuré `{ sourceModule, symptoms, customSymptomIds, note }` indiquant l'onglet émetteur.
 */
export const QuickSymptomsField: React.FC<QuickSymptomsFieldProps> = ({
  sourceModule,
  symptoms,
  customSymptomIds = [],
  note,
  customCatalog = [],
  variant = 'create',
  placeholder = 'Note, précision ou nouveau symptôme à ajouter…',
  onChange,
  onCreateCustomSymptom,
}) => {
  const [creatingChip, setCreatingChip] = useState(false);

  const isEdit = variant === 'edit';
  const moduleLabel = MODULE_ARIA_LABELS[sourceModule];
  const trimmedText = note.trim();

  const canCreateChip =
    Boolean(onCreateCustomSymptom) &&
    trimmedText.length >= 2 &&
    trimmedText.length <= 40 &&
    !customCatalog.some(
      (item) => item.label.toLowerCase() === trimmedText.toLowerCase()
    );

  const handleChipsChange = (
    nextSymptoms: QuickSymptom[],
    nextCustomIds: string[]
  ) => {
    onChange({
      sourceModule,
      symptoms: nextSymptoms,
      customSymptomIds: nextCustomIds,
      note,
    });
  };

  const handleNoteChange = (nextNote: string) => {
    onChange({
      sourceModule,
      symptoms,
      customSymptomIds,
      note: nextNote,
    });
  };

  const handleAddAsSymptomChip = async () => {
    if (!onCreateCustomSymptom || !canCreateChip || creatingChip) return;
    setCreatingChip(true);
    try {
      const createdId = await onCreateCustomSymptom(trimmedText, sourceModule);
      if (createdId) {
        const withoutRas = symptoms.filter((s) => s !== 'ras');
        const nextCustom = customSymptomIds.includes(createdId)
          ? customSymptomIds
          : [...customSymptomIds, createdId];
        onChange({
          sourceModule,
          symptoms: withoutRas,
          customSymptomIds: nextCustom,
          note: '',
        });
      }
    } finally {
      setCreatingChip(false);
    }
  };

  return (
    <div
      className="space-y-2 pt-1"
      data-symptom-source={sourceModule}
      aria-label={`Symptômes et observations (${moduleLabel})`}
    >
      <SymptomChips
        selected={symptoms}
        selectedCustomIds={customSymptomIds}
        customCatalog={customCatalog}
        onChange={handleChipsChange}
      />

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={note}
          onChange={(e) => handleNoteChange(e.target.value)}
          placeholder={placeholder}
          aria-label={`Note ou nouveau symptôme (${moduleLabel})`}
          className={`h-9 flex-1 rounded-lg bg-white px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 ${
            isEdit ? 'border border-slate-300' : 'border border-slate-200/90'
          }`}
        />

        {canCreateChip && (
          <button
            type="button"
            disabled={creatingChip}
            onClick={handleAddAsSymptomChip}
            title={`Ajouter « ${trimmedText} » comme bouton de symptôme réutilisable`}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>+ Symptôme</span>
          </button>
        )}
      </div>
    </div>
  );
};
