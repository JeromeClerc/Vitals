import { createDefaultPatientProfile } from '../config/defaultPatient';
import type {
  AppUser,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationRole,
  PatientProfile,
  PatientRecord,
  VitalModuleTab,
} from '../types';
import { apiRequest, isApiConfigured } from './apiClient';

const DIRECTORY_EVENT = 'vitals-directory-changed';
export const ALL_VITAL_TABS: VitalModuleTab[] = [
  'bp',
  'glucose',
  'spo2',
  'temperature',
  'weight',
];

function patientsStorageKey(scopeId: string): string {
  return `vitals_patients_dir_${scopeId}_v1`;
}

function orgMembersStorageKey(orgId: string): string {
  return `vitals_org_members_${orgId}_v1`;
}

function orgInvitesStorageKey(orgId: string): string {
  return `vitals_org_invites_${orgId}_v1`;
}

function notifyDirectoryChanged(): void {
  window.dispatchEvent(new CustomEvent(DIRECTORY_EVENT));
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function sortPatientsAlphabetically(patients: PatientRecord[]): PatientRecord[] {
  return [...patients].sort((a, b) => {
    const lastCmp = (a.profile.lastName || '').localeCompare(b.profile.lastName || '', 'fr-CH', {
      sensitivity: 'base',
    });
    if (lastCmp !== 0) return lastCmp;
    return (a.profile.firstName || '').localeCompare(b.profile.firstName || '', 'fr-CH', {
      sensitivity: 'base',
    });
  });
}

function getScopeId(user: AppUser): string {
  return user.accountType === 'organization' && user.organizationId
    ? `org_${user.organizationId}`
    : `usr_${user.uid}`;
}

function seedLocalPatientsIfEmpty(user: AppUser): PatientRecord[] {
  const key = patientsStorageKey(getScopeId(user));
  const existing = readLocal<PatientRecord[] | null>(key, null);
  if (existing && existing.length > 0) {
    return sortPatientsAlphabetically(existing);
  }

  const now = new Date().toISOString();
  const baseProfile = createDefaultPatientProfile(`pat_${user.uid}_1`);

  const seeded: PatientRecord[] = [
    {
      id: baseProfile.id,
      ownerUserId: user.uid,
      organizationId: user.organizationId ?? null,
      assignedUserId: user.uid,
      assignedUserName: user.displayName || user.email || 'Soignant principal',
      trackedVitals: [...ALL_VITAL_TABS],
      profile: {
        ...baseProfile,
        firstName: 'Monique',
        lastName: 'Rochat',
      },
      createdAt: now,
      updatedAt: now,
    },
  ];

  if (user.accountType === 'organization' || user.accountType === 'independent') {
    const secondId = `pat_${user.uid}_2`;
    const secondProfile = createDefaultPatientProfile(secondId);
    seeded.push({
      id: secondId,
      ownerUserId: user.uid,
      organizationId: user.organizationId ?? null,
      assignedUserId: user.uid,
      assignedUserName: user.displayName || user.email || 'Soignant principal',
      trackedVitals: ['bp', 'spo2', 'weight'],
      profile: {
        ...secondProfile,
        firstName: 'Henri',
        lastName: 'Bovet',
        birthDate: '1948-11-12',
        gender: 'M',
        heightCm: 172,
        referenceWeightKg: 74,
      },
      createdAt: now,
      updatedAt: now,
    });
  }

  localStorage.setItem(key, JSON.stringify(seeded));
  return sortPatientsAlphabetically(seeded);
}

function seedLocalOrgMembersIfEmpty(user: AppUser): OrganizationMember[] {
  if (!user.organizationId) return [];
  const key = orgMembersStorageKey(user.organizationId);
  const existing = readLocal<OrganizationMember[] | null>(key, null);
  if (existing && existing.length > 0) return existing;

  const seeded: OrganizationMember[] = [
    {
      id: user.uid,
      email: user.email || 'direction@cabinet.ch',
      displayName: user.displayName || 'Administratrice',
      role: user.orgRole || 'admin',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'local-nurse-2',
      email: 'julie.morel@cabinet-leman.ch',
      displayName: 'Julie Morel (Infirmière)',
      role: 'caregiver',
      createdAt: new Date().toISOString(),
    },
  ];
  localStorage.setItem(key, JSON.stringify(seeded));
  return seeded;
}

export async function fetchPatients(user: AppUser): Promise<PatientRecord[]> {
  if (isApiConfigured) {
    const res = await apiRequest<{ patients: PatientRecord[] }>('/patients');
    return sortPatientsAlphabetically(res.patients || []);
  }
  return seedLocalPatientsIfEmpty(user);
}

export function subscribeToPatients(
  user: AppUser,
  onData: (patients: PatientRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  let cancelled = false;
  const load = async () => {
    try {
      const list = await fetchPatients(user);
      if (!cancelled) onData(list);
    } catch (err) {
      if (!cancelled) onError?.(err as Error);
    }
  };
  void load();
  const handler = () => {
    void load();
  };
  window.addEventListener(DIRECTORY_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    cancelled = true;
    window.removeEventListener(DIRECTORY_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export async function createPatient(
  user: AppUser,
  payload: {
    firstName: string;
    lastName: string;
    birthDate?: string;
    assignedUserId?: string;
    trackedVitals?: VitalModuleTab[];
  }
): Promise<PatientRecord> {
  const tracked =
    payload.trackedVitals && payload.trackedVitals.length > 0
      ? payload.trackedVitals
      : [...ALL_VITAL_TABS];

  if (isApiConfigured) {
    const baseProfile = createDefaultPatientProfile('temp');
    const res = await apiRequest<{ patient: PatientRecord }>('/patients', {
      method: 'POST',
      body: {
        assignedUserId: payload.assignedUserId || user.uid,
        trackedVitals: tracked,
        profile: {
          ...baseProfile,
          firstName: payload.firstName.trim(),
          lastName: payload.lastName.trim(),
          birthDate: payload.birthDate || '',
        },
      },
    });
    notifyDirectoryChanged();
    return res.patient;
  }

  const current = seedLocalPatientsIfEmpty(user);
  if (user.accountType === 'private' && current.length >= 2) {
    throw new Error('Un compte Proche aidant / Privé est limité à 2 patients maximum.');
  }

  const id = `pat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const profile = createDefaultPatientProfile(id);
  const now = new Date().toISOString();
  const members = user.organizationId ? seedLocalOrgMembersIfEmpty(user) : [];
  const assignedMember = members.find((m) => m.id === (payload.assignedUserId || user.uid));

  const newPatient: PatientRecord = {
    id,
    ownerUserId: user.uid,
    organizationId: user.organizationId ?? null,
    assignedUserId: payload.assignedUserId || user.uid,
    assignedUserName: assignedMember?.displayName || user.displayName || user.email || '',
    trackedVitals: tracked,
    profile: {
      ...profile,
      firstName: payload.firstName.trim(),
      lastName: payload.lastName.trim(),
      birthDate: payload.birthDate || '',
      updatedAt: now,
    },
    createdAt: now,
    updatedAt: now,
  };

  const next = sortPatientsAlphabetically([...current, newPatient]);
  localStorage.setItem(patientsStorageKey(getScopeId(user)), JSON.stringify(next));
  notifyDirectoryChanged();
  return newPatient;
}

export async function updatePatientProfileRecord(
  user: AppUser,
  patientId: string,
  profile: PatientProfile,
  trackedVitals?: VitalModuleTab[]
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}`, {
      method: 'PUT',
      body: {
        profile: { ...profile, id: patientId, updatedAt: new Date().toISOString() },
        ...(trackedVitals ? { trackedVitals } : {}),
      },
    });
    notifyDirectoryChanged();
    return;
  }

  const current = seedLocalPatientsIfEmpty(user);
  const next = current.map((p) =>
    p.id === patientId
      ? {
          ...p,
          profile: { ...profile, id: patientId, updatedAt: new Date().toISOString() },
          trackedVitals: trackedVitals ?? p.trackedVitals,
          updatedAt: new Date().toISOString(),
        }
      : p
  );
  localStorage.setItem(patientsStorageKey(getScopeId(user)), JSON.stringify(next));
  notifyDirectoryChanged();
}

export async function updatePatientTrackedVitals(
  user: AppUser,
  patientId: string,
  trackedVitals: VitalModuleTab[]
): Promise<void> {
  if (trackedVitals.length === 0) {
    throw new Error('Sélectionnez au moins un paramètre vital à suivre.');
  }
  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}/tracked-vitals`, {
      method: 'PATCH',
      body: { trackedVitals },
    });
    notifyDirectoryChanged();
    return;
  }

  const current = seedLocalPatientsIfEmpty(user);
  const next = current.map((p) =>
    p.id === patientId ? { ...p, trackedVitals, updatedAt: new Date().toISOString() } : p
  );
  localStorage.setItem(patientsStorageKey(getScopeId(user)), JSON.stringify(next));
  notifyDirectoryChanged();
}

export async function assignPatientToCaregiver(
  user: AppUser,
  patientId: string,
  assignedUserId: string,
  assignedUserName?: string
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}/assign`, {
      method: 'PATCH',
      body: { assignedUserId },
    });
    notifyDirectoryChanged();
    return;
  }

  const current = seedLocalPatientsIfEmpty(user);
  const next = current.map((p) =>
    p.id === patientId
      ? {
          ...p,
          assignedUserId,
          assignedUserName: assignedUserName || p.assignedUserName,
          updatedAt: new Date().toISOString(),
        }
      : p
  );
  localStorage.setItem(patientsStorageKey(getScopeId(user)), JSON.stringify(next));
  notifyDirectoryChanged();
}

export async function deletePatientRecord(user: AppUser, patientId: string): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(`/patients/${encodeURIComponent(patientId)}`, {
      method: 'DELETE',
    });
    notifyDirectoryChanged();
    return;
  }

  const current = seedLocalPatientsIfEmpty(user);
  const next = current.filter((p) => p.id !== patientId);
  localStorage.setItem(patientsStorageKey(getScopeId(user)), JSON.stringify(next));
  notifyDirectoryChanged();
}

// ============================================================================
// Gestion des soignants (Comptes Entreprise / Organisation)
// ============================================================================

export async function fetchOrganizationTeam(user: AppUser): Promise<{
  members: OrganizationMember[];
  invitations: OrganizationInvitation[];
}> {
  if (user.accountType !== 'organization' || !user.organizationId) {
    return { members: [], invitations: [] };
  }

  if (isApiConfigured) {
    const res = await apiRequest<{
      members: OrganizationMember[];
      invitations: OrganizationInvitation[];
    }>('/organization/members');
    return {
      members: res.members || [],
      invitations: res.invitations || [],
    };
  }

  return {
    members: seedLocalOrgMembersIfEmpty(user),
    invitations: readLocal<OrganizationInvitation[]>(
      orgInvitesStorageKey(user.organizationId),
      []
    ).filter((i) => i.status === 'pending'),
  };
}

export async function inviteCaregiver(
  user: AppUser,
  email: string,
  role: OrganizationRole
): Promise<OrganizationInvitation> {
  if (isApiConfigured) {
    const res = await apiRequest<{ invitation: OrganizationInvitation }>(
      '/organization/invitations',
      {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), role },
      }
    );
    notifyDirectoryChanged();
    return res.invitation;
  }

  if (!user.organizationId) {
    throw new Error('Organisation introuvable.');
  }
  const token = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const inv: OrganizationInvitation = {
    id: `inv_${Date.now()}`,
    email: email.trim().toLowerCase(),
    role,
    token,
    status: 'pending',
    inviteUrl: `${window.location.origin}/?invite=${token}`,
    createdAt: new Date().toISOString(),
  };
  const key = orgInvitesStorageKey(user.organizationId);
  const existing = readLocal<OrganizationInvitation[]>(key, []);
  localStorage.setItem(key, JSON.stringify([inv, ...existing]));
  notifyDirectoryChanged();
  return inv;
}

export async function updateMemberRole(
  user: AppUser,
  memberId: string,
  role: OrganizationRole
): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(`/organization/members/${encodeURIComponent(memberId)}/role`, {
      method: 'PATCH',
      body: { role },
    });
    notifyDirectoryChanged();
    return;
  }
  if (!user.organizationId) return;
  const key = orgMembersStorageKey(user.organizationId);
  const members = seedLocalOrgMembersIfEmpty(user).map((m) =>
    m.id === memberId ? { ...m, role } : m
  );
  localStorage.setItem(key, JSON.stringify(members));
  notifyDirectoryChanged();
}

export async function removeOrganizationMember(user: AppUser, memberId: string): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(`/organization/members/${encodeURIComponent(memberId)}`, {
      method: 'DELETE',
    });
    notifyDirectoryChanged();
    return;
  }
  if (!user.organizationId) return;
  const key = orgMembersStorageKey(user.organizationId);
  const members = seedLocalOrgMembersIfEmpty(user).filter((m) => m.id !== memberId);
  localStorage.setItem(key, JSON.stringify(members));
  notifyDirectoryChanged();
}

export async function revokeInvitation(user: AppUser, invitationId: string): Promise<void> {
  if (isApiConfigured) {
    await apiRequest(`/organization/invitations/${encodeURIComponent(invitationId)}`, {
      method: 'DELETE',
    });
    notifyDirectoryChanged();
    return;
  }
  if (!user.organizationId) return;
  const key = orgInvitesStorageKey(user.organizationId);
  const list = readLocal<OrganizationInvitation[]>(key, []).filter((i) => i.id !== invitationId);
  localStorage.setItem(key, JSON.stringify(list));
  notifyDirectoryChanged();
}
