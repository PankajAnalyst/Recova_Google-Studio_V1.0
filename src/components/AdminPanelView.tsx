import { CustomSelect } from './CustomSelect';
import { useCallback, useEffect, useState } from 'react';
import {
  api,
  type AdminAuditLogItem,
  type AdminInviteItem,
  type AdminUserItem,
} from '../lib/api';
import {
  MODULE_LIST,
  ROLE_PRESET_KEYS,
  ROLE_PRESET_META,
  type DataScope,
  type ModuleKey,
  type ModulePermission,
  type RolePreset,
} from '../shared/rbac';
import { formatDateShort, type UserProfile } from '../shared/ats';
import { Plus, RotateCcw, Shield, Trash2, UserX, X } from 'lucide-react';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';

interface AdminPanelViewProps {
  currentUser: UserProfile;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onPermissionsChanged: () => void;
}

export function AdminPanelView({
  currentUser,
  onNotify,
  onPermissionsChanged,
}: AdminPanelViewProps) {
  const [subTab, setSubTab] = useState<'access' | 'invites' | 'audit'>('access');
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [invites, setInvites] = useState<AdminInviteItem[]>([]);
  const [logs, setLogs] = useState<AdminAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [draftPreset, setDraftPreset] = useState<RolePreset>('recruiter');
  const [draftPerms, setDraftPerms] = useState<Record<ModuleKey, ModulePermission & { isOverride: boolean }> | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invPreset, setInvPreset] = useState<RolePreset>('commercial');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const runConfirm = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
    } finally {
      setConfirmBusy(false);
      setConfirmDialog(null);
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, lRes] = await Promise.all([api.getAdminUsers(), api.getAdminAuditLogs()]);
      setUsersList(uRes.users);
      setInvites(uRes.invites);
      setLogs(lRes.logs);
      setSelectedUserId((prev) => {
        if (prev && uRes.users.some((u) => u.id === prev)) return prev;
        return uRes.users[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Admin Panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedUser = usersList.find((u) => u.id === selectedUserId) ?? null;

  useEffect(() => {
    if (!selectedUser) {
      setDraftPerms(null);
      return;
    }
    setDraftPreset(selectedUser.role);
    setDraftPerms(structuredClone(selectedUser.permissions));
    setDirty(false);
  }, [selectedUser]);

  const handlePresetChange = (nextPreset: RolePreset) => {
    setDraftPreset(nextPreset);
    const defaults = ROLE_PRESET_META[nextPreset].defaults;
    const nextMap = {} as Record<ModuleKey, ModulePermission & { isOverride: boolean }>;
    for (const m of MODULE_LIST) {
      nextMap[m.key] = { ...defaults[m.key], isOverride: false };
    }
    setDraftPerms(nextMap);
    setDirty(true);
  };

  const toggleFlag = (
    moduleKey: ModuleKey,
    field: 'canView' | 'canEdit' | 'canDelete' | 'canExport',
  ) => {
    if (!draftPerms) return;
    const cur = draftPerms[moduleKey];
    const nextVal = !cur[field];
    const updated: ModulePermission & { isOverride: boolean } = {
      ...cur,
      [field]: nextVal,
      isOverride: true,
    };
    // Turning off View clears edit/delete/export; turning on edit/delete/export auto-enables View
    if (field === 'canView' && !nextVal) {
      updated.canEdit = false;
      updated.canDelete = false;
      updated.canExport = false;
    } else if (field !== 'canView' && nextVal) {
      updated.canView = true;
    }
    setDraftPerms({ ...draftPerms, [moduleKey]: updated });
    setDirty(true);
  };

  const changeScope = (moduleKey: ModuleKey, scope: DataScope) => {
    if (!draftPerms) return;
    setDraftPerms({
      ...draftPerms,
      [moduleKey]: { ...draftPerms[moduleKey], dataScope: scope, isOverride: true },
    });
    setDirty(true);
  };

  const handleSave = () => {
    if (!selectedUser || !draftPerms) return;
    const base = ROLE_PRESET_META[draftPreset].defaults;
    const overrides = MODULE_LIST.filter((m) => {
      const d = draftPerms[m.key];
      const b = base[m.key];
      return (
        d.canView !== b.canView ||
        d.canEdit !== b.canEdit ||
        d.canDelete !== b.canDelete ||
        d.canExport !== b.canExport ||
        d.dataScope !== b.dataScope
      );
    }).map((m) => ({
      moduleKey: m.key,
      canView: draftPerms[m.key].canView,
      canEdit: draftPerms[m.key].canEdit,
      canDelete: draftPerms[m.key].canDelete,
      canExport: draftPerms[m.key].canExport,
      dataScope: draftPerms[m.key].dataScope,
    }));

    setConfirmDialog({
      title: 'Save Access Permissions?',
      scopeLabel: `${selectedUser.fullName} · ${selectedUser.email}`,
      message: `Apply updated module access and ${overrides.length} custom override${overrides.length === 1 ? '' : 's'}?`,
      fromValue: ROLE_PRESET_META[selectedUser.role]?.label || selectedUser.role,
      toValue: ROLE_PRESET_META[draftPreset].label,
      consequence: 'Server-side permissions and data scope rules take effect immediately.',
      tone: 'warning',
      confirmLabel: 'Save Permissions',
      onConfirm: async () => {
        setSaving(true);
        try {
          await api.updateUserAccess(selectedUser.id, {
            rolePreset: draftPreset,
            overrides,
            resetOverrides: overrides.length === 0,
          });
          onNotify(`Saved access permissions for ${selectedUser.fullName}.`);
          setDirty(false);
          await loadAll();
          onPermissionsChanged();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to save permissions.', 'error');
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handleResetDefaults = () => {
    if (!selectedUser) return;
    setConfirmDialog({
      title: 'Reset to Preset Defaults?',
      scopeLabel: `${selectedUser.fullName} · ${selectedUser.email}`,
      message: `Discard all custom module overrides and restore ${ROLE_PRESET_META[draftPreset].label} defaults?`,
      fromValue: `${overrideCount} custom override${overrideCount === 1 ? '' : 's'}`,
      toValue: `${ROLE_PRESET_META[draftPreset].label} Defaults`,
      tone: 'warning',
      confirmLabel: 'Reset Defaults',
      onConfirm: async () => {
        setSaving(true);
        try {
          await api.updateUserAccess(selectedUser.id, {
            rolePreset: draftPreset,
            resetOverrides: true,
          });
          onNotify(`Reset ${selectedUser.fullName} to ${ROLE_PRESET_META[draftPreset].label} defaults.`);
          setDirty(false);
          await loadAll();
          onPermissionsChanged();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to reset permissions.', 'error');
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handleToggleActive = (target: AdminUserItem) => {
    const deactivating = target.isActive;
    setConfirmDialog({
      title: deactivating ? 'Deactivate User Account?' : 'Reactivate User Account?',
      scopeLabel: `${target.fullName} · ${target.email}`,
      message: deactivating
        ? `Revoke active access for ${target.fullName}? They will not be able to access Recova HR until reactivated.`
        : `Restore active access for ${target.fullName}?`,
      fromValue: deactivating ? 'Active' : 'Inactive',
      toValue: deactivating ? 'Inactive' : 'Active',
      tone: deactivating ? 'danger' : 'info',
      confirmLabel: deactivating ? 'Deactivate User' : 'Reactivate User',
      onConfirm: async () => {
        try {
          await api.updateUserStatus(target.id, !target.isActive);
          onNotify(
            `${target.fullName} ${target.isActive ? 'deactivated' : 'reactivated'}.`,
          );
          await loadAll();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to update user status.', 'error');
        }
      },
    });
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createInvite({
        fullName: invName.trim(),
        email: invEmail.trim(),
        rolePreset: invPreset,
      });
      onNotify(`Pre-assigned ${ROLE_PRESET_META[invPreset].label} access for ${invEmail.trim()}.`);
      setInvName('');
      setInvEmail('');
      setInviteOpen(false);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save invite.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInvite = (inv: AdminInviteItem) => {
    setConfirmDialog({
      title: 'Remove Pending Invite?',
      scopeLabel: `${inv.fullName} · ${inv.email}`,
      message: 'This pre-assigned role invitation will be deleted permanently.',
      fromValue: ROLE_PRESET_META[inv.rolePreset as RolePreset]?.label || inv.rolePreset,
      toValue: 'Removed',
      tone: 'danger',
      confirmLabel: 'Remove Invite',
      onConfirm: async () => {
        try {
          await api.deleteInvite(inv.id);
          onNotify('Pending invite removed.');
          await loadAll();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to delete invite.', 'error');
        }
      },
    });
  };

  const overrideCount = draftPerms
    ? MODULE_LIST.filter((m) => {
        const d = draftPerms[m.key];
        const b = ROLE_PRESET_META[draftPreset].defaults[m.key];
        return (
          d.canView !== b.canView ||
          d.canEdit !== b.canEdit ||
          d.canDelete !== b.canDelete ||
          d.canExport !== b.canExport ||
          d.dataScope !== b.dataScope
        );
      }).length
    : 0;

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">Admin Panel</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Assign role presets, customize module visibility and actions, and enforce row-level data scope server-side.
          </p>
        </div>
        <button
          onClick={() => setInviteOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Pre-Assign User Access</span>
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-6 border-b border-[#E2E8F0] shrink-0">
        {(
          [
            ['access', `Users & Permissions (${usersList.length})`],
            ['invites', `Pending Invites (${invites.length})`],
            ['audit', 'Access Audit Log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === id
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="bg-white border border-[#FECACA] rounded-lg p-6 text-sm text-[#B91C1C] shrink-0">
          {error}
        </div>
      ) : loading ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 min-h-72 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          <div className="lg:col-span-8 min-h-80 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
        </div>
      ) : subTab === 'access' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* User Directory */}
          <section className="lg:col-span-4 min-h-[220px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[#E2E8F0] text-xs font-semibold text-[#0F172A] shrink-0">
              Team Directory
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#E2E8F0]">
              {usersList.map((u) => {
                const selected = u.id === selectedUserId;
                return (
                  <button
                    key={u.id}
                    onClick={() => setSelectedUserId(u.id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      selected ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">
                        {u.fullName}
                        {u.id === currentUser.id && (
                          <span className="ml-1 font-normal text-[#64748B]">(You)</span>
                        )}
                      </span>
                      {!u.isActive && (
                        <span className="text-[11px] font-medium text-[#B91C1C] shrink-0">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate mt-0.5">{u.email}</div>
                    <div className="text-[11px] text-[#475569] mt-1 flex items-center gap-1.5">
                      <span>{ROLE_PRESET_META[u.role]?.label || u.role}</span>
                      {u.overrideCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-[#B45309] font-medium font-mono tabular-nums">
                            {u.overrideCount} override{u.overrideCount > 1 ? 's' : ''}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Permission Matrix Editor */}
          <section className="lg:col-span-8 min-h-[300px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
            {!selectedUser || !draftPerms ? (
              <div className="p-8 text-sm text-[#64748B]">Select a team member to configure access.</div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-start justify-between gap-4 shrink-0">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Shield className="w-4 h-4 text-[#1D4ED8]" />
                      <h2 className="text-sm font-semibold text-[#0F172A]">
                        {selectedUser.fullName}
                      </h2>
                      {overrideCount > 0 && (
                        <span className="text-[11px] font-medium text-[#B45309]">
                          · {overrideCount} custom override{overrideCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B]">{selectedUser.email}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <CustomSelect
                      value={draftPreset}
                      onChange={(e) => handlePresetChange(e.target.value as RolePreset)}
                      className="h-8 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#0F172A] font-medium"
                    >
                      {ROLE_PRESET_KEYS.map((k) => (
                        <option key={k} value={k}>
                          Preset: {ROLE_PRESET_META[k].label}
                        </option>
                      ))}
                    </CustomSelect>
                    {selectedUser.id !== currentUser.id && (
                      <button
                        onClick={() => handleToggleActive(selectedUser)}
                        className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-[#475569] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>{selectedUser.isActive ? 'Deactivate' : 'Reactivate'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="px-5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#475569] shrink-0">
                  {ROLE_PRESET_META[draftPreset].description}
                </div>

                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA] sticky top-0 z-10">
                      <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                        <th className="px-5 py-2.5">Module</th>
                        <th className="px-3 py-2.5 text-center">View</th>
                        <th className="px-3 py-2.5 text-center">Edit</th>
                        <th className="px-3 py-2.5 text-center">Delete</th>
                        <th className="px-3 py-2.5 text-center">Export</th>
                        <th className="px-5 py-2.5">Data Scope</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {MODULE_LIST.map((m) => {
                        const perm = draftPerms[m.key];
                        const base = ROLE_PRESET_META[draftPreset].defaults[m.key];
                        const isOverridden =
                          perm.canView !== base.canView ||
                          perm.canEdit !== base.canEdit ||
                          perm.canDelete !== base.canDelete ||
                          perm.canExport !== base.canExport ||
                          perm.dataScope !== base.dataScope;

                        return (
                          <tr
                            key={m.key}
                            className={`h-12 ${
                              m.group === 'Restricted' ? 'bg-[#F8FAFC]/60' : 'hover:bg-[#F8FAFC]'
                            }`}
                          >
                            <td className="px-5 py-2">
                              <div className="text-xs font-medium text-[#0F172A] flex items-center gap-1.5">
                                <span>{m.label}</span>
                                {m.group === 'Restricted' && (
                                  <span className="text-[10px] font-medium text-[#6D28D9]">
                                    · Restricted
                                  </span>
                                )}
                                {isOverridden && (
                                  <span className="text-[10px] font-medium text-[#B45309]">
                                    · Override
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#64748B]">{m.description}</div>
                            </td>
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.canView}
                                onChange={() => toggleFlag(m.key, 'canView')}
                                className="cursor-pointer accent-[#1D4ED8]"
                              />
                            </td>
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={perm.canEdit}
                                onChange={() => toggleFlag(m.key, 'canEdit')}
                                className="cursor-pointer accent-[#1D4ED8]"
                              />
                            </td>
                            <td className="px-3 py-2 text-center">
                              {m.supportsDelete ? (
                                <input
                                  type="checkbox"
                                  checked={perm.canDelete}
                                  onChange={() => toggleFlag(m.key, 'canDelete')}
                                  className="cursor-pointer accent-[#1D4ED8]"
                                />
                              ) : (
                                <span className="text-xs text-[#CBD5E1]">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {m.supportsExport ? (
                                <input
                                  type="checkbox"
                                  checked={perm.canExport}
                                  onChange={() => toggleFlag(m.key, 'canExport')}
                                  className="cursor-pointer accent-[#1D4ED8]"
                                />
                              ) : (
                                <span className="text-xs text-[#CBD5E1]">—</span>
                              )}
                            </td>
                            <td className="px-5 py-2">
                              {m.supportsDataScope ? (
                                <CustomSelect
                                  value={perm.dataScope}
                                  disabled={!perm.canView}
                                  onChange={(e) =>
                                    changeScope(m.key, e.target.value as DataScope)
                                  }
                                  className="h-7 px-2 text-xs bg-white border border-[#E2E8F0] rounded text-[#334155] disabled:opacity-40"
                                >
                                  <option value="own">Own Records</option>
                                  <option value="all">All Records</option>
                                </CustomSelect>
                              ) : (
                                <span className="text-xs text-[#94A3B8]">Module-wide</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <button
                    onClick={handleResetDefaults}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset to Preset Defaults</span>
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving || !dirty}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-40"
                  >
                    {saving ? 'Saving...' : 'Save Access Changes'}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      ) : subTab === 'invites' ? (
        <section className="flex-1 min-h-[240px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
          {invites.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#0F172A]">No pending access invites</p>
              <p className="text-xs text-[#64748B]">
                Pre-assign Accounts / Commercial team members by email so they receive the exact permissions on their first Google Sign-In.
              </p>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA] sticky top-0 z-10">
                  <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                    <th className="px-5 py-2.5">Name</th>
                    <th className="px-3 py-2.5">Email</th>
                    <th className="px-3 py-2.5">Assigned Preset</th>
                    <th className="px-3 py-2.5">Created</th>
                    <th className="px-5 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {invites.map((inv) => (
                    <tr key={inv.id} className="h-11">
                      <td className="px-5 py-2 text-xs font-medium text-[#0F172A]">{inv.fullName}</td>
                      <td className="px-3 py-2 text-xs text-[#475569]">{inv.email}</td>
                      <td className="px-3 py-2 text-xs text-[#0F172A]">
                        {ROLE_PRESET_META[inv.rolePreset as RolePreset]?.label || inv.rolePreset}
                      </td>
                      <td className="px-3 py-2 text-xs font-mono tabular-nums text-[#64748B]">
                        {formatDateShort(inv.createdAt.slice(0, 10))}
                      </td>
                      <td className="px-5 py-2 text-right">
                        <button
                          onClick={() => handleDeleteInvite(inv)}
                          className="p-1.5 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                          title="Remove invite"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="flex-1 min-h-[240px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#E2E8F0]">
            {logs.length === 0 ? (
              <div className="p-8 text-xs text-[#64748B]">No audit entries recorded yet.</div>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-[#0F172A] truncate">{l.summary}</div>
                    <div className="text-[11px] text-[#64748B]">
                      {l.actorName || 'System'} · {l.entityType} · {l.action}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[#64748B] shrink-0">
                    {formatDateShort(l.createdAt.slice(0, 10))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Pre-Assign Invite Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F172A]/40 backdrop-blur-[1px]">
          <div className="w-full max-w-md max-h-[90dvh] flex flex-col bg-white border border-[#DDE3EA] rounded-xl shadow-2xl overflow-hidden">
            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A]">Pre-Assign User Access</h3>
              <button onClick={() => setInviteOpen(false)} className="text-[#64748B] hover:text-[#0F172A] shrink-0 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateInvite} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              <div className="rounded-lg bg-[#EEF9FA] border border-[#CFF0F3] px-3 py-2 text-xs text-[#0F5F66]">
                When this person signs in with Google for the first time, they automatically receive this role preset.
              </div>
              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-3.5 space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Full Name *</label>
                  <input
                    required
                    value={invName}
                    onChange={(e) => setInvName(e.target.value)}
                    placeholder="e.g. Neha Sharma"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Google Email *</label>
                  <input
                    required
                    type="email"
                    value={invEmail}
                    onChange={(e) => setInvEmail(e.target.value)}
                    placeholder="accounts@company.com"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Role Preset</label>
                  <CustomSelect
                    value={invPreset}
                    onChange={(e) => setInvPreset(e.target.value as RolePreset)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {ROLE_PRESET_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {ROLE_PRESET_META[k].label}
                      </option>
                    ))}
                  </CustomSelect>
                  <p className="text-[11px] text-[#475569] mt-1.5">
                    {ROLE_PRESET_META[invPreset].description}
                  </p>
                </div>
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="px-3 py-1.5 text-xs text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  Save Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        dialog={confirmDialog}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmDialog(null);
        }}
        onConfirm={runConfirm}
      />
    </div>
  );
}
