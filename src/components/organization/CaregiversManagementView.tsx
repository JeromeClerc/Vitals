import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  Mail,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AppUser,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationRole,
} from '../../types';

interface CaregiversManagementViewProps {
  user: AppUser;
  members: OrganizationMember[];
  invitations: OrganizationInvitation[];
  canManageCaregivers: boolean;
  onBack: () => void;
  onInvite: (email: string, role: OrganizationRole) => Promise<OrganizationInvitation | null>;
  onChangeRole: (memberId: string, role: OrganizationRole) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onRevokeInvitation: (invitationId: string) => Promise<void>;
}

const ROLE_LABELS: Record<OrganizationRole, { label: string; desc: string }> = {
  admin: {
    label: 'Administrateur',
    desc: 'Gère les soignants, les rôles et tous les dossiers patients.',
  },
  manager: {
    label: 'Responsable patients',
    desc: 'Ajoute, modifie et supprime les patients ; peut inviter des soignants.',
  },
  caregiver: {
    label: 'Soignant',
    desc: 'Consulte les profils patients, saisit les constantes et peut réattribuer un patient.',
  },
};

export const CaregiversManagementView: React.FC<CaregiversManagementViewProps> = ({
  user,
  members,
  invitations,
  canManageCaregivers,
  onBack,
  onInvite,
  onChangeRole,
  onRemoveMember,
  onRevokeInvitation,
}) => {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrganizationRole>('caregiver');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isAdmin = user.orgRole === 'admin';

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!inviteEmail.trim()) return;
    setSubmitting(true);
    try {
      await onInvite(inviteEmail.trim(), inviteRole);
      setInviteEmail('');
      setFeedback('Invitation envoyée par e-mail avec succès.');
    } catch (err) {
      setError((err as Error)?.message || "Impossible d'envoyer l'invitation.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInviteLink = async (inv: OrganizationInvitation) => {
    const link = inv.inviteUrl || `${window.location.origin}/?invite=${inv.token}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(inv.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-5 pb-24 sm:px-6 md:pb-8">
      {/* En-tête */}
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
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Gestion des soignants
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user.organizationName || 'Organisation'} • Invitations par e-mail et attribution des rôles
            </p>
          </div>
        </div>
      </div>

      {/* Explication des rôles */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        {(['admin', 'manager', 'caregiver'] as OrganizationRole[]).map((role) => (
          <div
            key={role}
            className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Shield className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              {ROLE_LABELS[role].label}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {ROLE_LABELS[role].desc}
            </p>
          </div>
        ))}
      </div>

      {/* Formulaire d'invitation */}
      {canManageCaregivers && (
        <form
          onSubmit={handleInviteSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inviter un soignant par e-mail
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Adresse e-mail professionnelle
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="infirmiere@cabinet.ch"
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Rôle attribué
              </label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as OrganizationRole)}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="caregiver">Soignant</option>
                <option value="manager">Responsable patients</option>
                {isAdmin && <option value="admin">Administrateur</option>}
              </select>
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {submitting ? 'Envoi…' : 'Envoyer invitation'}
              </button>
            </div>
          </div>

          {feedback && (
            <p className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {feedback}
            </p>
          )}
          {error && (
            <p className="mt-2.5 text-xs font-medium text-rose-700 dark:text-rose-400">{error}</p>
          )}
        </form>
      )}

      {/* Liste des soignants actifs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Équipe soignante ({members.length})
          </h2>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {members.map((member) => {
            const isSelf = member.id === user.uid;
            return (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {member.displayName}
                    {isSelf && (
                      <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
                        Vous
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{member.email}</p>
                </div>

                <div className="flex items-center gap-2">
                  {isAdmin && !isSelf ? (
                    <select
                      value={member.role}
                      onChange={(e) => onChangeRole(member.id, e.target.value as OrganizationRole)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="caregiver">Soignant</option>
                      <option value="manager">Responsable patients</option>
                      <option value="admin">Administrateur</option>
                    </select>
                  ) : (
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {ROLE_LABELS[member.role].label}
                    </span>
                  )}

                  {isAdmin && !isSelf && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Retirer ${member.displayName} de l'organisation ?`)) {
                          void onRemoveMember(member.id);
                        }
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      title="Retirer ce soignant"
                      aria-label="Retirer ce soignant"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Invitations en attente */}
      {invitations.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Invitations en attente ({invitations.length})
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {inv.email}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Rôle : {ROLE_LABELS[inv.role].label} • Code :{' '}
                    <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{inv.token}</code>
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyInviteLink(inv)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {copiedId === inv.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copier lien
                      </>
                    )}
                  </button>
                  {canManageCaregivers && (
                    <button
                      type="button"
                      onClick={() => onRevokeInvitation(inv.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      title="Révoquer l'invitation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
