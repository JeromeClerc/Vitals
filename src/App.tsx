import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import { DismissibleDisclaimer } from './components/common/DismissibleDisclaimer';
import { MobileDashboard } from './components/dashboard/MobileDashboard';
import { WeeklyPlannerView } from './components/dashboard/WeeklyPlannerView';
import { PdfExportModal } from './components/export/PdfExportModal';
import { DesktopSplitLayout } from './components/layout/DesktopSplitLayout';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { PrescriptionsView } from './components/medications/PrescriptionsView';
import { TreatmentReportView } from './components/medications/TreatmentReportView';
import { CaregiversManagementView } from './components/organization/CaregiversManagementView';
import { DailyOverviewTimeline } from './components/overview/DailyOverviewTimeline';
import { PatientsManagementView } from './components/patients/PatientsManagementView';
import { PatientSettingsView } from './components/settings/PatientSettingsView';
import { StatsDashboard } from './components/stats/StatsDashboard';
import { BloodPressureModule } from './components/vitals/BloodPressureModule';
import { SingleVitalModule } from './components/vitals/SingleVitalModule';
import { useAuth } from './hooks/useAuth';
import { useMedications } from './hooks/useMedications';
import { usePatients } from './hooks/usePatients';
import { useTheme } from './hooks/useTheme';
import { useVitals } from './hooks/useVitals';
import { exportVitalsToCsv, exportVitalsToExcel } from './services/exportService';
import type {
  MobileDashboardSlide,
  MobileNavTab,
  PatientProfile,
  PeriodFilter,
  RightPanelTab,
  VitalModuleTab,
} from './types';

type ActiveView = 'main' | 'settings' | 'prescriptions' | 'report' | 'patients' | 'caregivers';

export const App: React.FC = () => {
  const { isDark, toggleTheme } = useTheme();
  const {
    user,
    loading: authLoading,
    error: authError,
    clearError,
    signIn,
    register,
    loginDemo,
    sendReset,
    signOut,
  } = useAuth();

  const {
    patients,
    activePatient,
    activePatientId,
    activeProfile: profile,
    trackedVitals,
    members,
    invitations,
    saving: savingProfile,
    canManagePatients,
    canManageCaregivers,
    canAddPatient,
    setActivePatientId,
    addPatient,
    updateActiveProfile,
    updateTrackedVitals,
    assignPatient,
    deletePatient,
    inviteMember,
    changeMemberRole,
    removeMember,
    cancelInvitation,
  } = usePatients(user);

  const {
    bpEntries,
    vitalEntries,
    heartRates,
    getLinkedHeartRate,
    dailyOverviews,
    aiAnalyzingId,
    addBloodPressure,
    updateBloodPressure,
    addVital,
    updateVital,
    deleteBloodPressure,
    deleteVital,
    syncThresholdRecalculation,
    loadSampleData,
  } = useVitals(activePatientId, profile);

  const {
    prescriptions,
    activePrescriptions,
    archivedPrescriptions,
    intakeLogs,
    notificationSettings,
    stockForecasts,
    stockAlerts,
    saveValidatedPrescription,
    updatePrescription,
    deletePrescription,
    toggleIntake,
    updateStock,
    updateNotificationSettings,
  } = useMedications(activePatientId);

  // États de navigation Desktop (>= 768px) & Mobile (< 768px)
  const [desktopLeftTab, setDesktopLeftTab] = useState<VitalModuleTab>('bp');
  const [desktopRightTab, setDesktopRightTab] = useState<RightPanelTab>('overview');
  const [mobileTab, setMobileTab] = useState<MobileNavTab>('home');
  const [dashboardSlide, setDashboardSlide] = useState<MobileDashboardSlide>('overview');

  // Vues modales / écrans secondaires
  const [activeView, setActiveView] = useState<ActiveView>('main');
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>({ preset: '30d' });

  // S'assure que l'onglet actif desktop fait partie des constantes suivies pour le patient actif
  useEffect(() => {
    if (trackedVitals.length > 0 && !trackedVitals.includes(desktopLeftTab)) {
      setDesktopLeftTab(trackedVitals[0]);
    }
  }, [trackedVitals, desktopLeftTab]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-sky-600" />
          <span>Initialisation sécurisée de Vitals…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        error={authError}
        onClearError={clearError}
        onSignIn={signIn}
        onRegister={register}
        onLoginDemo={loginDemo}
        onResetPassword={sendReset}
      />
    );
  }

  const patientFullName = `${profile.firstName} ${profile.lastName}`.trim() || 'Patient';

  const handleSaveProfile = async (updated: PatientProfile) => {
    await updateActiveProfile(updated);
    await syncThresholdRecalculation(updated);
  };

  const handleCreateCustomSymptom = async (
    label: string,
    _sourceModule: VitalModuleTab
  ): Promise<string | undefined> => {
    const clean = label.trim();
    if (!clean) return undefined;
    const existing = profile.customSymptoms.find(
      (item) => item.label.toLowerCase() === clean.toLowerCase()
    );
    if (existing) return existing.id;

    const newId = `cs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await updateActiveProfile({
      ...profile,
      customSymptoms: [...profile.customSymptoms, { id: newId, label: clean }],
    });
    return newId;
  };

  const handleExportExcel = () => {
    exportVitalsToExcel(profile, bpEntries, vitalEntries, periodFilter, heartRates);
  };

  const handleExportCsv = () => {
    exportVitalsToCsv(profile, bpEntries, vitalEntries, periodFilter, heartRates);
  };

  const renderVitalModule = (module: VitalModuleTab) => {
    if (module === 'bp') {
      return (
        <BloodPressureModule
          profile={profile}
          entries={bpEntries}
          aiAnalyzingId={aiAnalyzingId}
          getLinkedHeartRate={getLinkedHeartRate}
          onAdd={addBloodPressure}
          onUpdate={updateBloodPressure}
          onDelete={deleteBloodPressure}
          onCreateCustomSymptom={handleCreateCustomSymptom}
        />
      );
    }
    return (
      <SingleVitalModule
        type={module}
        profile={profile}
        allVitalEntries={vitalEntries}
        aiAnalyzingId={aiAnalyzingId}
        getLinkedHeartRate={getLinkedHeartRate}
        onAdd={addVital}
        onUpdate={updateVital}
        onDelete={deleteVital}
        onCreateCustomSymptom={handleCreateCustomSymptom}
      />
    );
  };

  const renderOverview = () => (
    <DailyOverviewTimeline
      overviews={dailyOverviews}
      bpEntries={bpEntries}
      vitalEntries={vitalEntries}
      heartRates={heartRates}
      getLinkedHeartRate={getLinkedHeartRate}
      profile={profile}
      onLoadSampleData={loadSampleData}
    />
  );

  const renderStats = () => (
    <StatsDashboard
      profile={profile}
      bpEntries={bpEntries}
      vitalEntries={vitalEntries}
      heartRates={heartRates}
      periodFilter={periodFilter}
      onChangePeriod={setPeriodFilter}
      onOpenPdfModal={() => setIsPdfModalOpen(true)}
      onExportExcel={handleExportExcel}
      onExportCsv={handleExportCsv}
    />
  );

  const renderWeeklyPlanner = () => (
    <WeeklyPlannerView
      activePrescriptions={activePrescriptions}
      intakeLogs={intakeLogs}
      stockAlerts={stockAlerts}
      onToggleIntake={toggleIntake}
      onOpenPrescriptions={() => setActiveView('prescriptions')}
    />
  );

  const activeViewBadge =
    activeView === 'settings'
      ? 'Profil & Réglages'
      : activeView === 'prescriptions'
        ? 'Mes ordonnances'
        : activeView === 'report'
          ? 'Rapport de traitement'
          : activeView === 'patients'
            ? 'Gestion des patients'
            : activeView === 'caregivers'
              ? 'Gestion des soignants'
              : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        user={user}
        patientFullName={patientFullName}
        patients={patients}
        activePatientId={activePatientId}
        onSelectPatient={setActivePatientId}
        isDark={isDark}
        activeViewBadge={activeViewBadge}
        stockAlertCount={stockAlerts.length}
        onLogoClick={() => setActiveView('main')}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setActiveView('settings')}
        onOpenPatients={() => setActiveView('patients')}
        onOpenCaregivers={
          user.accountType === 'organization' ? () => setActiveView('caregivers') : undefined
        }
        onOpenPrescriptions={() => setActiveView('prescriptions')}
        onOpenTreatmentReport={() => setActiveView('report')}
        onOpenPdfExport={() => setIsPdfModalOpen(true)}
        onExportExcel={handleExportExcel}
        onExportCsv={handleExportCsv}
        onSignOut={signOut}
      />

      {activeView === 'settings' ? (
        <main className="flex-1">
          <PatientSettingsView
            profile={profile}
            saving={savingProfile}
            onSave={handleSaveProfile}
            onClose={() => setActiveView('main')}
          />
        </main>
      ) : activeView === 'patients' ? (
        <main className="flex-1">
          <PatientsManagementView
            user={user}
            patients={patients}
            activePatient={activePatient}
            members={members}
            canManagePatients={canManagePatients}
            canAddPatient={canAddPatient}
            onSelectPatient={setActivePatientId}
            onAddPatient={addPatient}
            onDeletePatient={deletePatient}
            onAssignPatient={assignPatient}
            onUpdateTrackedVitals={updateTrackedVitals}
            onOpenPatientSettings={() => setActiveView('settings')}
            onBack={() => setActiveView('main')}
            renderOverview={renderOverview}
            renderStats={renderStats}
            renderWeeklyPlanner={renderWeeklyPlanner}
            renderVitalModule={renderVitalModule}
          />
        </main>
      ) : activeView === 'caregivers' && user.accountType === 'organization' ? (
        <main className="flex-1">
          <CaregiversManagementView
            user={user}
            members={members}
            invitations={invitations}
            canManageCaregivers={canManageCaregivers}
            onBack={() => setActiveView('main')}
            onInvite={inviteMember}
            onChangeRole={changeMemberRole}
            onRemoveMember={removeMember}
            onRevokeInvitation={cancelInvitation}
          />
        </main>
      ) : activeView === 'prescriptions' ? (
        <main className="flex-1">
          <PrescriptionsView
            activePrescriptions={activePrescriptions}
            archivedPrescriptions={archivedPrescriptions}
            stockForecasts={stockForecasts}
            stockAlerts={stockAlerts}
            notificationSettings={notificationSettings}
            onBack={() => setActiveView('main')}
            onSaveValidatedPrescription={saveValidatedPrescription}
            onUpdatePrescription={updatePrescription}
            onDeletePrescription={deletePrescription}
            onUpdateStock={updateStock}
            onSaveNotificationSettings={updateNotificationSettings}
          />
        </main>
      ) : activeView === 'report' ? (
        <main className="flex-1">
          <TreatmentReportView
            profile={profile}
            prescriptions={prescriptions}
            intakeLogs={intakeLogs}
            onBack={() => setActiveView('main')}
          />
        </main>
      ) : (
        <>
          {/* VUE TABLETTE & DESKTOP (>= 768px) : Gauche 50% constantes / Droite 50% (Haut Semainier, Bas État général & Stats) */}
          <DesktopSplitLayout
            activeLeftTab={desktopLeftTab}
            availableLeftTabs={trackedVitals}
            onSelectLeftTab={setDesktopLeftTab}
            activeRightTab={desktopRightTab}
            onSelectRightTab={setDesktopRightTab}
            leftContent={renderVitalModule(desktopLeftTab)}
            topRightContent={renderWeeklyPlanner()}
            rightContent={desktopRightTab === 'overview' ? renderOverview() : renderStats()}
          />

          {/* VUE SMARTPHONE (< 768px) : Contenu plein écran + Barre fixe en bas (sans footer) */}
          <main className="flex-1 px-3 py-3.5 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:hidden">
            <DismissibleDisclaimer key={user.uid} uid={user.uid} />

            {mobileTab === 'home' ? (
              <MobileDashboard
                activeSlide={dashboardSlide}
                onSelectSlide={setDashboardSlide}
                slides={{
                  overview: renderOverview(),
                  stats: renderStats(),
                  weekly: renderWeeklyPlanner(),
                }}
              />
            ) : (
              <div
                key={mobileTab}
                className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                {renderVitalModule(mobileTab)}
              </div>
            )}
          </main>

          <MobileBottomNav
            activeTab={mobileTab}
            onSelectTab={(tab) => {
              setMobileTab(tab);
              window.scrollTo({ top: 0 });
            }}
          />
          <Footer />
        </>
      )}

      {isPdfModalOpen && (
        <PdfExportModal
          profile={profile}
          bpEntries={bpEntries}
          vitalEntries={vitalEntries}
          heartRates={heartRates}
          periodFilter={periodFilter}
          onChangePeriod={setPeriodFilter}
          onClose={() => setIsPdfModalOpen(false)}
        />
      )}
    </div>
  );
};

export default App;
