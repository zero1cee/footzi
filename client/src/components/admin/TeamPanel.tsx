import React, { useCallback, useEffect, useState } from 'react';
import { Shield, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import {
  ASSIGNABLE_STAFF_ROLES,
  ROLE_METADATA,
  StaffRole,
  getRoleLabel,
} from '@/utils/rbac';
import { CARD_CLASS, INPUT_CLASS, formatISTDate } from './adminUtils';

interface TeamMember {
  _id: string;
  name: string;
  email: string;
  role: string;
  phone?: string;
  createdAt?: string;
}

interface Props {
  token: string;
  isReadOnly: boolean;
  currentUserId?: string;
  currentUserEmail?: string;
  onMessage: (message: string) => void;
}

const ROLE_ORDER: StaffRole[] = [
  'admin',
  'inventory_operator',
  'procurement_manager',
  'fulfillment_operator',
  'reports_viewer',
  'demo_admin',
];

const emptyCreateForm = {
  name: '',
  email: '',
  password: '',
  phone: '',
  role: 'inventory_operator' as (typeof ASSIGNABLE_STAFF_ROLES)[number],
};

export const TeamPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  currentUserId,
  currentUserEmail,
  onMessage,
}) => {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(emptyCreateForm);
  const [createError, setCreateError] = useState<string | null>(null);
  const [savingCreate, setSavingCreate] = useState(false);

  const [roleTarget, setRoleTarget] = useState<TeamMember | null>(null);
  const [nextRole, setNextRole] = useState<string>('');
  const [roleError, setRoleError] = useState<string | null>(null);
  const [savingRole, setSavingRole] = useState(false);

  const createDialogRef = useDialogA11y<HTMLDivElement>(createOpen, () => {
    if (!savingCreate) setCreateOpen(false);
  });
  const roleDialogRef = useDialogA11y<HTMLDivElement>(Boolean(roleTarget), () => {
    if (!savingRole) setRoleTarget(null);
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getTeamMembers(token);
      setMembers(Array.isArray(res.members) ? res.members : []);
    } catch (err: any) {
      setError(err.message || 'Could not load team directory');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreateModal = () => {
    setCreateForm(emptyCreateForm);
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || savingCreate) return;

    const trimmedName = createForm.name.trim();
    const trimmedEmail = createForm.email.trim().toLowerCase();
    if (trimmedName.length < 2) {
      setCreateError('Full name must be at least 2 characters.');
      return;
    }
    if (!trimmedEmail.includes('@')) {
      setCreateError('Enter a valid email address.');
      return;
    }
    if (createForm.password.length < 8) {
      setCreateError('Temporary password must be at least 8 characters.');
      return;
    }

    setSavingCreate(true);
    setCreateError(null);
    try {
      const res = await adminService.createTeamMember(
        {
          name: trimmedName,
          email: trimmedEmail,
          password: createForm.password,
          role: createForm.role,
          phone: createForm.phone.trim() || undefined,
        },
        token
      );
      setCreateOpen(false);
      onMessage(res.message || `Added ${trimmedEmail}`);
      await load();
    } catch (err: any) {
      setCreateError(err.message || 'Could not create team member');
    } finally {
      setSavingCreate(false);
    }
  };

  const openRoleModal = (member: TeamMember) => {
    setRoleTarget(member);
    setNextRole(member.role);
    setRoleError(null);
  };

  const handleRoleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleTarget || isReadOnly || savingRole) return;
    if (nextRole === roleTarget.role) {
      setRoleTarget(null);
      return;
    }

    setSavingRole(true);
    setRoleError(null);
    try {
      const res = await adminService.updateTeamMemberRole(roleTarget._id, nextRole, token);
      onMessage(res.message || `Updated role for ${roleTarget.email}`);
      setRoleTarget(null);
      await load();
    } catch (err: any) {
      setRoleError(err.message || 'Could not update staff role');
    } finally {
      setSavingRole(false);
    }
  };

  const isProtectedMember = (member: TeamMember): { locked: boolean; reason?: string } => {
    if (member.role === 'demo_admin' || member.email.toLowerCase() === 'demo-admin@footzi.in') {
      return { locked: true, reason: 'Protected demo account' };
    }
    if (
      (currentUserId && member._id === currentUserId) ||
      (currentUserEmail && member.email.toLowerCase() === currentUserEmail.toLowerCase())
    ) {
      return { locked: true, reason: 'Current session' };
    }
    return { locked: false };
  };

  return (
    <div className="space-y-5">
      {/* Header & Directory */}
      <div className={CARD_CLASS}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F0F2EE]">
          <div>
            <h2 className="text-lg font-semibold text-[#111311] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#3B664A]" aria-hidden="true" />
              Team &amp; Role Access Control
            </h2>
            <p className="text-xs text-[#6E736D] mt-0.5">
              Assign scoped operations roles enforced on every API endpoint and dashboard panel.
            </p>
          </div>
          {!isReadOnly && (
            <Button
              size="sm"
              onClick={openCreateModal}
              className="!rounded-xl !bg-[#111311] text-white hover:!bg-[#232723] gap-1.5 self-start sm:self-auto"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Staff Member
            </Button>
          )}
        </div>

        {loading && (
          <p className="py-8 text-center text-xs text-[#6E736D]">Loading team access directory…</p>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="mt-4 p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3"
          >
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        )}

        {!loading && !error && members.length === 0 && (
          <p className="py-8 text-center text-xs text-[#6E736D]">
            No team members found yet. Add an operator or manager to delegate operations safely.
          </p>
        )}

        {!loading && !error && members.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E8E3] text-[10px] uppercase tracking-wider text-[#6E736D]">
                  <th className="py-2.5 pr-4 font-semibold">Team Member</th>
                  <th className="py-2.5 px-3 font-semibold">Assigned Role</th>
                  <th className="py-2.5 px-3 font-semibold hidden md:table-cell">Phone</th>
                  <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Added</th>
                  <th className="py-2.5 pl-3 font-semibold text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2EE]">
                {members.map((member) => {
                  const guard = isProtectedMember(member);
                  return (
                    <tr key={member._id} className="hover:bg-[#FAFBF9]">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[#111311]">{member.name}</p>
                        <p className="text-[11px] text-[#6E736D]">{member.email}</p>
                      </td>
                      <td className="py-3 px-3">
                        <Badge variant={member.role === 'admin' ? 'subtle' : 'sand'}>
                          {getRoleLabel(member.role)}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-[#454A44] hidden md:table-cell">
                        {member.phone || '—'}
                      </td>
                      <td className="py-3 px-3 text-[#6E736D] hidden sm:table-cell">
                        {formatISTDate(member.createdAt)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        {guard.locked ? (
                          <span className="text-[11px] text-[#6E736D] font-medium">
                            {guard.reason}
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isReadOnly}
                            onClick={() => openRoleModal(member)}
                          >
                            Change Role
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role Matrix Reference */}
      <div className={CARD_CLASS}>
        <h3 className="text-sm font-semibold text-[#111311] flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-[#3B664A]" aria-hidden="true" />
          Role Capabilities Matrix
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {ROLE_ORDER.map((roleKey) => {
            const meta = ROLE_METADATA[roleKey];
            return (
              <div
                key={roleKey}
                className="rounded-2xl border border-[#E5E8E3] bg-[#FAFBF9] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111311]">{meta.label}</span>
                  <span className="font-mono text-[10px] text-[#6E736D]">{roleKey}</span>
                </div>
                <p className="text-[11px] text-[#454A44] leading-relaxed">{meta.summary}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Staff Member Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={createDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-staff-modal-title"
            className="bg-white rounded-[24px] max-w-md w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#F0F2EE] pb-3">
              <h3 id="add-staff-modal-title" className="text-lg font-medium text-[#111311] flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#3B664A]" aria-hidden="true" />
                Add Staff Member
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => !savingCreate && setCreateOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#F3F5F2] text-[#6E736D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3" noValidate>
              {createError && (
                <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {createError}
                </div>
              )}

              <div>
                <label htmlFor="staff-name" className="block text-[11px] font-medium text-[#454A44] mb-1">
                  Full Name *
                </label>
                <input
                  id="staff-name"
                  className={INPUT_CLASS}
                  value={createForm.name}
                  onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Aarav Verma"
                  required
                />
              </div>

              <div>
                <label htmlFor="staff-email" className="block text-[11px] font-medium text-[#454A44] mb-1">
                  Work Email *
                </label>
                <input
                  id="staff-email"
                  type="email"
                  className={INPUT_CLASS}
                  value={createForm.email}
                  onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="aarav.ops@footzi.in"
                  required
                />
              </div>

              <div>
                <label htmlFor="staff-phone" className="block text-[11px] font-medium text-[#454A44] mb-1">
                  Phone (Optional)
                </label>
                <input
                  id="staff-phone"
                  className={INPUT_CLASS}
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+91 98110 12345"
                />
              </div>

              <div>
                <label htmlFor="staff-password" className="block text-[11px] font-medium text-[#454A44] mb-1">
                  Temporary Password (min 8 chars) *
                </label>
                <input
                  id="staff-password"
                  type="password"
                  className={INPUT_CLASS}
                  value={createForm.password}
                  onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Minimum 8 characters"
                  required
                />
              </div>

              <div>
                <label htmlFor="staff-role" className="block text-[11px] font-medium text-[#454A44] mb-1">
                  Assigned Operations Role *
                </label>
                <select
                  id="staff-role"
                  className={INPUT_CLASS}
                  value={createForm.role}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      role: e.target.value as (typeof ASSIGNABLE_STAFF_ROLES)[number],
                    }))
                  }
                >
                  {ASSIGNABLE_STAFF_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_METADATA[r].label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#6E736D] mt-1">
                  {ROLE_METADATA[createForm.role].summary}
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#F0F2EE]">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={savingCreate}
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  isLoading={savingCreate}
                  disabled={savingCreate || isReadOnly}
                  className="!bg-[#111311] text-white"
                >
                  Create Account
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Role Modal */}
      {roleTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={roleDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-role-modal-title"
            className="bg-white rounded-[24px] max-w-md w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#F0F2EE] pb-3">
              <h3 id="change-role-modal-title" className="text-lg font-medium text-[#111311]">
                Change Access Role
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => !savingRole && setRoleTarget(null)}
                className="p-1.5 rounded-full hover:bg-[#F3F5F2] text-[#6E736D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRoleUpdate} className="space-y-3">
              {roleError && (
                <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {roleError}
                </div>
              )}

              <div className="rounded-xl bg-[#FAFBF9] border border-[#E5E8E3] p-3 text-xs">
                <p className="font-semibold text-[#111311]">{roleTarget.name}</p>
                <p className="text-[#6E736D]">{roleTarget.email}</p>
                <p className="text-[11px] text-[#454A44] mt-1">
                  Current role: <strong>{getRoleLabel(roleTarget.role)}</strong>
                </p>
              </div>

              <div>
                <label htmlFor="next-staff-role" className="block text-[11px] font-medium text-[#454A44] mb-1">
                  New Role
                </label>
                <select
                  id="next-staff-role"
                  className={INPUT_CLASS}
                  value={nextRole}
                  onChange={(e) => setNextRole(e.target.value)}
                >
                  {ASSIGNABLE_STAFF_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_METADATA[r].label}
                    </option>
                  ))}
                  <option value="customer">Revoke Ops Access (Standard Customer)</option>
                </select>
                <p className="text-[11px] text-[#6E736D] mt-1">
                  {nextRole === 'customer'
                    ? 'Removes access to /admin and all internal staff APIs while keeping customer storefront history.'
                    : ROLE_METADATA[nextRole as StaffRole]?.summary}
                </p>
              </div>

              {nextRole === 'admin' && roleTarget.role !== 'admin' && (
                <div className="rounded-xl bg-[#F6EFE2] border border-[#E7D9C6] p-3 text-[11px] text-[#4A3B23]">
                  Promoting to <strong>Owner / Super Admin</strong> grants full catalog, customer export, settings, and team role management powers.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#F0F2EE]">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={savingRole}
                  onClick={() => setRoleTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  isLoading={savingRole}
                  disabled={savingRole || nextRole === roleTarget.role || isReadOnly}
                  className="!bg-[#111311] text-white"
                >
                  Confirm Role Update
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
