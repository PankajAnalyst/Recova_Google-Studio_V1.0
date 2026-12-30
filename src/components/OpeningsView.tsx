import { useState } from 'react';
import { api, type ClientItem, type OpeningItem } from '../lib/api';
import { WORKING_MODE_OPTIONS, type UserProfile } from '../shared/ats';
import { Plus, X } from 'lucide-react';
import { BulkImportControls } from './BulkImportControls';

interface OpeningsViewProps {
  user: UserProfile;
  clients: ClientItem[];
  openings: OpeningItem[];
  team: UserProfile[];
  onMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function OpeningsView({
  user,
  clients,
  openings,
  team,
  onMutated,
  onNotify,
}: OpeningsViewProps) {
  const [showClientModal, setShowClientModal] = useState(false);
  const [showOpeningModal, setShowOpeningModal] = useState(false);

  // Client form
  const [clientName, setClientName] = useState('');
  const [clientLocation, setClientLocation] = useState('');
  const [clientNotes, setClientNotes] = useState('');

  // Opening form
  const [openingClientId, setOpeningClientId] = useState(clients[0] ? String(clients[0].id) : '');
  const [profileName, setProfileName] = useState('');
  const [hiringManager, setHiringManager] = useState('');
  const [requiredSkills, setRequiredSkills] = useState('');
  const [jobLocation, setJobLocation] = useState('');
  const [workMode, setWorkMode] = useState('Hybrid');
  const [headcount, setHeadcount] = useState('1');
  const [budgetMaxLpa, setBudgetMaxLpa] = useState('');
  const [saving, setSaving] = useState(false);

  const canEditOpenings = Boolean(user.permissions?.openings?.canEdit);
  const canManageRoles = Boolean(
    user.permissions?.admin?.canView && user.permissions?.admin?.canEdit,
  );

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    setSaving(true);
    try {
      await api.createClient({
        name: clientName.trim(),
        location: clientLocation.trim() || undefined,
        contactNotes: clientNotes.trim() || undefined,
      });
      setClientName('');
      setClientLocation('');
      setClientNotes('');
      setShowClientModal(false);
      onNotify('Client created.');
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create client.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateOpening = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClientId = openingClientId || (clients[0] ? String(clients[0].id) : '');
    if (!targetClientId || !profileName.trim()) return;
    setSaving(true);
    try {
      await api.createOpening({
        clientId: Number(targetClientId),
        profileName: profileName.trim(),
        hiringManager: hiringManager.trim() || null,
        requiredSkills: requiredSkills.trim() || null,
        jobLocation: jobLocation.trim() || null,
        workMode,
        headcount: Number(headcount) || 1,
        budgetMaxLpa: budgetMaxLpa ? Number(budgetMaxLpa) : null,
      });
      setProfileName('');
      setHiringManager('');
      setRequiredSkills('');
      setJobLocation('');
      setHeadcount('1');
      setBudgetMaxLpa('');
      setShowOpeningModal(false);
      onNotify('Opening created.');
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create opening.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: number, status: string) => {
    try {
      await api.updateOpening(id, { status });
      onNotify(`Opening status updated to ${status}.`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleToggleRole = async (member: UserProfile) => {
    const nextRole = member.role === 'admin' ? 'recruiter' : 'admin';
    try {
      await api.updateRole(member.id, nextRole);
      onNotify(`Updated ${member.fullName} to ${nextRole}.`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update role.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            Clients, Openings & Team
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Manage client mandates, replacement requisitions, and team role permissions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <BulkImportControls
            moduleKey="openings"
            canEdit={canEditOpenings}
            onImported={onMutated}
            compact
          />
          {canEditOpenings && (
            <>
              <button
                onClick={() => setShowClientModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Client</span>
              </button>
              <button
                onClick={() => {
                  if (!openingClientId && clients[0]) setOpeningClientId(String(clients[0].id));
                  setShowOpeningModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Opening</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Clients Overview */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0F172A]">Active Clients</h2>
          <span className="text-xs font-mono tabular-nums text-[#64748B]">{clients.length} clients</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-px bg-[#E2E8F0]">
          {clients.map((c) => {
            const clientOpenings = openings.filter((o) => o.clientId === c.id);
            return (
              <div key={c.id} className="bg-white p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#0F172A]">{c.name}</span>
                  <span className="text-xs font-mono tabular-nums text-[#64748B]">
                    {clientOpenings.filter((o) => o.status === 'Open').length} open
                  </span>
                </div>
                <div className="text-xs text-[#64748B]">{c.location || 'Location unspecified'}</div>
                {c.contactNotes && (
                  <div className="text-xs text-[#475569] truncate">{c.contactNotes}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Openings Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0F172A]">Job Openings & Requisitions</h2>
          <span className="text-xs font-mono tabular-nums text-[#64748B]">
            {openings.length} total
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
              <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                <th className="px-5 py-2.5">Client · Profile</th>
                <th className="px-3 py-2.5">Hiring Manager</th>
                <th className="px-3 py-2.5">Location · Mode</th>
                <th className="px-3 py-2.5 text-right">Budget</th>
                <th className="px-3 py-2.5 text-right">Pipeline / Joined</th>
                <th className="px-3 py-2.5 text-right">Headcount</th>
                <th className="px-5 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {openings.map((o) => (
                <tr key={o.id} className="h-12 hover:bg-[#F8FAFC]">
                  <td className="px-5 py-2">
                    <div className="text-xs font-medium text-[#0F172A]">
                      {o.clientName} · {o.profileName}
                      {o.replacementForEmployeeId && (
                        <span className="ml-2 text-[11px] font-normal text-[#B45309]">
                          · Replacement
                        </span>
                      )}
                    </div>
                    {o.requiredSkills && (
                      <div className="text-[11px] text-[#64748B] truncate max-w-xs">
                        {o.requiredSkills}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-[#475569]">{o.hiringManager || '—'}</td>
                  <td className="px-3 py-2 text-xs text-[#475569]">
                    {[o.jobLocation || '—', o.workMode || '—'].join(' · ')}
                  </td>
                  <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#334155]">
                    {o.budgetMaxLpa !== null ? `${o.budgetMaxLpa} LPA` : '—'}
                  </td>
                  <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#475569]">
                    {o.candidateCount} / <span className="text-[#15803D]">{o.joinedCount}</span>
                  </td>
                  <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#0F172A]">
                    {o.headcount}
                  </td>
                  <td className="px-5 py-2">
                    {canEditOpenings ? (
                      <select
                        value={o.status}
                        onChange={(e) => handleStatusChange(o.id, e.target.value)}
                        className="h-7 px-2 text-xs bg-white border border-[#E2E8F0] rounded text-[#334155]"
                      >
                        <option value="Open">Open</option>
                        <option value="On Hold">On Hold</option>
                        <option value="Filled">Filled</option>
                        <option value="Closed">Closed</option>
                      </select>
                    ) : (
                      <span className="text-xs font-medium text-[#334155]">{o.status}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Admin Team Access */}
      {canManageRoles && (
        <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-semibold text-[#0F172A]">Team Access & Roles</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Admins view the full master database. Recruiters view only their own records plus duplicate owner checks.
            </p>
          </div>
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
              <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                <th className="px-5 py-2.5">Member</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {team.map((m) => (
                <tr key={m.id} className="h-11">
                  <td className="px-5 py-2 text-xs font-medium text-[#0F172A]">
                    {m.fullName}
                    {m.id === user.id && <span className="ml-1.5 text-[#64748B]">(you)</span>}
                  </td>
                  <td className="px-3 py-2 text-xs text-[#475569]">{m.email}</td>
                  <td className="px-3 py-2 text-xs font-medium text-[#0F172A] capitalize">{m.role}</td>
                  <td className="px-5 py-2 text-right">
                    {m.id !== user.id && (
                      <button
                        onClick={() => handleToggleRole(m)}
                        className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        Switch to {m.role === 'admin' ? 'Recruiter' : 'Admin'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Client Modal */}
      {showClientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/30">
          <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">Add Client</h3>
              <button onClick={() => setShowClientModal(false)} className="text-[#64748B] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClient} className="p-5 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">Client Name *</label>
                <input
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">Location</label>
                <input
                  value={clientLocation}
                  onChange={(e) => setClientLocation(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">Account Notes</label>
                <textarea
                  rows={2}
                  value={clientNotes}
                  onChange={(e) => setClientNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowClientModal(false)}
                  className="px-3 py-1.5 text-xs text-[#334155] border border-[#E2E8F0] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  Save Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Opening Modal */}
      {showOpeningModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/30">
          <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">Add Opening</h3>
              <button onClick={() => setShowOpeningModal(false)} className="text-[#64748B] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOpening} className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Client *</label>
                  <select
                    required
                    value={openingClientId}
                    onChange={(e) => setOpeningClientId(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Hiring Manager</label>
                  <input
                    value={hiringManager}
                    onChange={(e) => setHiringManager(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Profile / Role Name *</label>
                  <input
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="e.g. Senior React Engineer"
                    className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Required Skills</label>
                  <input
                    value={requiredSkills}
                    onChange={(e) => setRequiredSkills(e.target.value)}
                    placeholder="React, TypeScript, Node.js"
                    className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Job Location</label>
                  <input
                    value={jobLocation}
                    onChange={(e) => setJobLocation(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Work Mode</label>
                  <select
                    value={workMode}
                    onChange={(e) => setWorkMode(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
                  >
                    {WORKING_MODE_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Headcount</label>
                  <input
                    type="number"
                    min="1"
                    value={headcount}
                    onChange={(e) => setHeadcount(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Max Budget (LPA)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={budgetMaxLpa}
                    onChange={(e) => setBudgetMaxLpa(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowOpeningModal(false)}
                  className="px-3 py-1.5 text-xs text-[#334155] border border-[#E2E8F0] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  Save Opening
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
