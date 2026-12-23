import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  IntakeMoment,
  MedicationIntakeLog,
  Prescription,
  StockNotificationSettings,
} from '../types';
import {
  computeMedicationStockForecast,
  DEFAULT_STOCK_NOTIFICATION_SETTINGS,
  type DuplicateMedicationConflict,
  type StockForecast,
} from '../services/medicationEngine';
import {
  adjustMedicationStock,
  deletePrescriptionWithIntakes,
  saveStockNotificationSettings,
  saveValidatedPrescriptionWithConflictResolutions,
  subscribeToMedicationIntakes,
  subscribeToPrescriptions,
  subscribeToStockNotificationSettings,
  toggleMedicationIntakeBatch,
  upsertPrescription,
} from '../services/medicationFirestoreService';

export function useMedications(uid: string | null) {
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [intakeLogs, setIntakeLogs] = useState<MedicationIntakeLog[]>([]);
  const [notificationSettings, setNotificationSettings] = useState<StockNotificationSettings>(
    DEFAULT_STOCK_NOTIFICATION_SETTINGS
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!uid) {
      setPrescriptions([]);
      setIntakeLogs([]);
      setNotificationSettings(DEFAULT_STOCK_NOTIFICATION_SETTINGS);
      setLoading(false);
      return;
    }

    setLoading(true);
    let prescReady = false;
    let intakesReady = false;

    const checkReady = () => {
      if (prescReady && intakesReady) setLoading(false);
    };

    const unsubPresc = subscribeToPrescriptions(uid, (data) => {
      setPrescriptions(data);
      prescReady = true;
      checkReady();
    });

    const unsubIntakes = subscribeToMedicationIntakes(uid, (data) => {
      setIntakeLogs(data);
      intakesReady = true;
      checkReady();
    });

    const unsubNotif = subscribeToStockNotificationSettings(uid, (settings) => {
      setNotificationSettings(settings);
    });

    return () => {
      unsubPresc();
      unsubIntakes();
      unsubNotif();
    };
  }, [uid]);

  const activePrescriptions = useMemo(
    () => prescriptions.filter((p) => p.status === 'active'),
    [prescriptions]
  );

  const archivedPrescriptions = useMemo(
    () => prescriptions.filter((p) => p.status === 'archived'),
    [prescriptions]
  );

  const stockForecasts = useMemo<StockForecast[]>(() => {
    const list: StockForecast[] = [];
    for (const presc of activePrescriptions) {
      for (const med of presc.medicaments) {
        if (!med.active) continue;
        list.push(computeMedicationStockForecast(presc, med, notificationSettings));
      }
    }
    return list;
  }, [activePrescriptions, notificationSettings]);

  const stockAlerts = useMemo(
    () => stockForecasts.filter((f) => f.needsAlert),
    [stockForecasts]
  );

  const saveValidatedPrescription = useCallback(
    async (
      newPrescription: Prescription,
      conflicts: DuplicateMedicationConflict[],
      resolutions: Record<string, 'keep_old' | 'use_new'>
    ) => {
      if (!uid) return;
      await saveValidatedPrescriptionWithConflictResolutions(
        uid,
        newPrescription,
        conflicts,
        resolutions,
        activePrescriptions
      );
    },
    [uid, activePrescriptions]
  );

  const updatePrescription = useCallback(
    async (prescription: Prescription) => {
      if (!uid) return;
      await upsertPrescription(uid, prescription);
    },
    [uid]
  );

  const deletePrescription = useCallback(
    async (prescriptionId: string) => {
      if (!uid) return;
      await deletePrescriptionWithIntakes(uid, prescriptionId);
    },
    [uid]
  );

  const toggleIntake = useCallback(
    async (
      prescription: Prescription,
      medicationId: string,
      date: string,
      moment: IntakeMoment,
      quantite: number,
      existingLog?: MedicationIntakeLog
    ) => {
      if (!uid) return;
      await toggleMedicationIntakeBatch(uid, {
        prescription,
        medicationId,
        date,
        moment,
        quantite,
        existingLog,
        allLogs: intakeLogs,
      });
    },
    [uid, intakeLogs]
  );

  const updateStock = useCallback(
    async (
      prescription: Prescription,
      medicationId: string,
      newStockValue: number,
      extra?: { gtin?: string; taille_emballage?: number }
    ) => {
      if (!uid) return;
      await adjustMedicationStock(uid, prescription, medicationId, newStockValue, extra);
    },
    [uid]
  );

  const updateNotificationSettings = useCallback(
    async (settings: StockNotificationSettings) => {
      if (!uid) return;
      await saveStockNotificationSettings(uid, settings);
    },
    [uid]
  );

  return {
    prescriptions,
    activePrescriptions,
    archivedPrescriptions,
    intakeLogs,
    notificationSettings,
    stockForecasts,
    stockAlerts,
    loading,
    saveValidatedPrescription,
    updatePrescription,
    deletePrescription,
    toggleIntake,
    updateStock,
    updateNotificationSettings,
  };
}
