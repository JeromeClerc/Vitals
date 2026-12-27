import { useCallback, useEffect, useMemo, useState } from 'react';
import { createDefaultPatientProfile } from '../config/defaultPatient';
import {
  ALL_VITAL_TABS,
  assignPatientToCaregiver,
  createPatient,
  deletePatientRecord,
  fetchOrganizationTeam,
  inviteCaregiver,
  removeOrganizationMember,
  revokeInvitation,
  subscribeToPatients,
  updateMemberRole,
  updatePatientProfileRecord,
  updatePatientTrackedVitals,
} from '../services/patientDirectoryService';
import type {
  AppUser,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationRole,
  PatientProfile,
  PatientRecord,
  VitalModuleTab,
} from '../types';

export function usePatients(user: AppUser | null) {
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [activePatientId, setActivePatientId] = useState<string | null>(null);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(user));
  const [saving, setSaving] = useState<boolean>(false);

  const loadTeam = useCallback(async (u: AppUser) => {
    if (u.accountType !== 'organization') {
      setMembers([]);
      setInvitations([]);
      return;
    }
    try {
      const team = await fetchOrganizationTeam(u);
      setMembers(team.members);
      setInvitations(team.invitations);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setPatients([]);
      setActivePatientId(null);
      setMembers([]);
      setInvitations([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    void loadTeam(user);

    const unsub = subscribeToPatients(
      user,
      (list) => {
        setPatients(list);
        setActivePatientId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
        setLoading(false);
        void loadTeam(user);
      },
      () => {
        setLoading(false);
      }
    );

    return unsub;
  }, [user, loadTeam]);

  const activePatient = useMemo(
    () => patients.find((p) => p.id === activePatientId) ?? patients[0] ?? null,
    [patients, activePatientId]
  );

  const activeProfile: PatientProfile = useMemo(
    () => activePatient?.profile ?? createDefaultPatientProfile(activePatientId ?? 'default-patient'),
    [activePatient, activePatientId]
  );

  const trackedVitals: VitalModuleTab[] = useMemo(() => {
    const list = activePatient?.trackedVitals;
    return list && list.length > 0 ? list : ALL_VITAL_TABS;
  }, [activePatient]);

  const canManagePatients = useMemo(() => {
    if (!user) return false;
    if (user.accountType !== 'organization') return true;
    return user.orgRole === 'admin' || user.orgRole === 'manager';
  }, [user]);

  const canManageCaregivers = useMemo(() => {
    if (!user || user.accountType !== 'organization') return false;
    return user.orgRole === 'admin' || user.orgRole === 'manager';
  }, [user]);

  const canAddPatient = useMemo(() => {
    if (!user || !canManagePatients) return false;
    if (user.accountType === 'private') return patients.length < 2;
    return true;
  }, [user, canManagePatients, patients.length]);

  const addPatient = useCallback(
    async (payload: {
      firstName: string;
      lastName: string;
      birthDate?: string;
      assignedUserId?: string;
      trackedVitals?: VitalModuleTab[];
    }) => {
      if (!user) return null;
      setSaving(true);
      try {
        const created = await createPatient(user, payload);
        setActivePatientId(created.id);
        return created;
      } finally {
        setSaving(false);
      }
    },
    [user]
  );

  const updateActiveProfile = useCallback(
    async (updated: PatientProfile) => {
      if (!user || !activePatient) return;
      setSaving(true);
      try {
        await updatePatientProfileRecord(user, activePatient.id, updated);
      } finally {
        setSaving(false);
      }
    },
    [user, activePatient]
  );

  const updateTrackedVitals = useCallback(
    async (patientId: string, nextTracked: VitalModuleTab[]) => {
      if (!user) return;
      await updatePatientTrackedVitals(user, patientId, nextTracked);
    },
    [user]
  );

  const assignPatient = useCallback(
    async (patientId: string, assignedUserId: string) => {
      if (!user) return;
      const member = members.find((m) => m.id === assignedUserId);
      await assignPatientToCaregiver(user, patientId, assignedUserId, member?.displayName);
    },
    [user, members]
  );

  const deletePatient = useCallback(
    async (patientId: string) => {
      if (!user) return;
      await deletePatientRecord(user, patientId);
    },
    [user]
  );

  const inviteMember = useCallback(
    async (email: string, role: OrganizationRole) => {
      if (!user) return null;
      const inv = await inviteCaregiver(user, email, role);
      await loadTeam(user);
      return inv;
    },
    [user, loadTeam]
  );

  const changeMemberRole = useCallback(
    async (memberId: string, role: OrganizationRole) => {
      if (!user) return;
      await updateMemberRole(user, memberId, role);
      await loadTeam(user);
    },
    [user, loadTeam]
  );

  const removeMember = useCallback(
    async (memberId: string) => {
      if (!user) return;
      await removeOrganizationMember(user, memberId);
      await loadTeam(user);
    },
    [user, loadTeam]
  );

  const cancelInvitation = useCallback(
    async (invitationId: string) => {
      if (!user) return;
      await revokeInvitation(user, invitationId);
      await loadTeam(user);
    },
    [user, loadTeam]
  );

  return {
    patients,
    activePatient,
    activePatientId: activePatient?.id ?? null,
    activeProfile,
    trackedVitals,
    members,
    invitations,
    loading,
    saving,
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
  };
}
