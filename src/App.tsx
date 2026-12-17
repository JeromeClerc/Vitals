import React, { useState } from 'react';
import { BarChart3, Loader2, Scale, Thermometer } from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import { MedicalDisclaimerBanner } from './components/common/MedicalDisclaimerBanner';
import { PdfExportModal } from './components/export/PdfExportModal';
import { DesktopSplitLayout } from './components/layout/DesktopSplitLayout';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { DailyOverviewTimeline } from './components/overview/DailyOverviewTimeline';
import { PatientSettingsView } from './components/settings/PatientSettingsView';
import { StatsDashboard } from './components/stats/StatsDashboard';
import { BloodPressureModule } from './components/vitals/BloodPressureModule';
import { SingleVitalModule } from './components/vitals/SingleVitalModule';
import { useAuth } from './hooks/useAuth';
import { usePatientProfile } from './hooks/usePatientProfile';
import { useTheme } from './hooks/useTheme';
import { useVitals } from './hooks/useVitals';
import { exportVitalsToCsv, exportVitalsToExcel } from './services/exportService';
import type {
  MobileNavTab,
  MoreSubTab,
  PatientProfile,
  PeriodFilter,
  RightPanelTab,
  VitalModuleTab,
} from './types';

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
    profile,
    saving: savingProfile,
    updateProfile,
  } = usePatientProfile(user?.uid ?? null);

  const {
    bpEntries,
    vitalEntries,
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
  } = useVitals(user?.uid ?? null, profile);

  // États de navigation Desktop (>= 768px) & Mobile (< 768px)
  const [desktopLeftTab, setDesktopLeftTab] = useState<VitalModuleTab>('bp');
  const [desktopRightTab, setDesktopRightTab] = useState<RightPanelTab>('overview');
  const [mobileTab, setMobileTab] = useState<MobileNavTab>('overview');
  const [moreSubTab, setMoreSubTab] = useState<MoreSubTab>('temperature');

  // Vues modales / écrans secondaires
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>({ preset: '30d' });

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

  const patientFullName = `${profile.firstName} ${profile.lastName}`.trim() || 'Patiente';

  const handleSaveProfile = async (updated: PatientProfile) => {
    await updateProfile(updated);
    await syncThresholdRecalculation(updated);
  };

  const handleExportExcel = () => {
    exportVitalsToExcel(profile, bpEntries, vitalEntries, periodFilter);
  };

  const handleExportCsv = () => {
    exportVitalsToCsv(profile, bpEntries, vitalEntries, periodFilter);
  };

  const renderVitalModule = (module: VitalModuleTab) => {
    if (module === 'bp') {
      return (
        <BloodPressureModule
          profile={profile}
          entries={bpEntries}
          aiAnalyzingId={aiAnalyzingId}
          onAdd={addBloodPressure}
          onUpdate={updateBloodPressure}
          onDelete={deleteBloodPressure}
        />
      );
    }
    return (
      <SingleVitalModule
        type={module}
        profile={profile}
        allVitalEntries={vitalEntries}
        aiAnalyzingId={aiAnalyzingId}
        onAdd={addVital}
        onUpdate={updateVital}
        onDelete={deleteVital}
      />
    );
  };

  const renderOverview = () => (
    <DailyOverviewTimeline
      overviews={dailyOverviews}
      bpEntries={bpEntries}
      vitalEntries={vitalEntries}
      profile={profile}
      onLoadSampleData={loadSampleData}
    />
  );

  const renderStats = () => (
    <StatsDashboard
      profile={profile}
      bpEntries={bpEntries}
      vitalEntries={vitalEntries}
      periodFilter={periodFilter}
      onChangePeriod={setPeriodFilter}
      onOpenPdfModal={() => setIsPdfModalOpen(true)}
      onExportExcel={handleExportExcel}
      onExportCsv={handleExportCsv}
    />
  );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        user={user}
        patientFullName={patientFullName}
        isDark={isDark}
        isSettingsOpen={isSettingsOpen}
        onLogoClick={() => setIsSettingsOpen(false)}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenPdfExport={() => setIsPdfModalOpen(true)}
        onExportExcel={handleExportExcel}
        onExportCsv={handleExportCsv}
        onSignOut={signOut}
      />

      {isSettingsOpen ? (
        <main className="flex-1">
          <PatientSettingsView
            profile={profile}
            saving={savingProfile}
            onSave={handleSaveProfile}
            onClose={() => setIsSettingsOpen(false)}
          />
        </main>
      ) : (
        <>
          {/* VUE TABLETTE & DESKTOP (>= 768px) : Corps divisé 50% / 50% */}
          <DesktopSplitLayout
            activeLeftTab={desktopLeftTab}
            onSelectLeftTab={setDesktopLeftTab}
            activeRightTab={desktopRightTab}
            onSelectRightTab={setDesktopRightTab}
            leftContent={renderVitalModule(desktopLeftTab)}
            rightContent={desktopRightTab === 'overview' ? renderOverview() : renderStats()}
          />

          {/* VUE SMARTPHONE (< 768px) : Contenu plein écran + Barre fixe en bas (sans footer) */}
          <main className="flex-1 px-3 py-3.5 pb-24 md:hidden">
            <div className="mb-3">
              <MedicalDisclaimerBanner compact />
            </div>

            {mobileTab === 'overview' && (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {renderOverview()}
              </div>
            )}

            {mobileTab === 'bp' && (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {renderVitalModule('bp')}
              </div>
            )}

            {mobileTab === 'glucose' && (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {renderVitalModule('glucose')}
              </div>
            )}

            {mobileTab === 'spo2' && (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {renderVitalModule('spo2')}
              </div>
            )}

            {mobileTab === 'more' && (
              <div className="space-y-3">
                {/* Regroupement clair : Température, Poids et Statistiques */}
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setMoreSubTab('temperature')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                      moreSubTab === 'temperature'
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Thermometer className="h-3.5 w-3.5" />
                    <span>Température</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMoreSubTab('weight')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                      moreSubTab === 'weight'
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Scale className="h-3.5 w-3.5" />
                    <span>Poids</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMoreSubTab('stats')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                      moreSubTab === 'stats'
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span>Statistiques</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  {moreSubTab === 'temperature' && renderVitalModule('temperature')}
                  {moreSubTab === 'weight' && renderVitalModule('weight')}
                  {moreSubTab === 'stats' && renderStats()}
                </div>
              </div>
            )}
          </main>

          <MobileBottomNav activeTab={mobileTab} onSelectTab={setMobileTab} />
          <Footer />
        </>
      )}

      {isPdfModalOpen && (
        <PdfExportModal
          profile={profile}
          bpEntries={bpEntries}
          vitalEntries={vitalEntries}
          periodFilter={periodFilter}
          onChangePeriod={setPeriodFilter}
          onClose={() => setIsPdfModalOpen(false)}
        />
      )}
    </div>
  );
};

export default App;
