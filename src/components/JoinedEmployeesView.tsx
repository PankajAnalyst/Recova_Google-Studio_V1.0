import { CustomSelect } from './CustomSelect';
import { useEffect, useState } from 'react';
import { api, type EmployeeItem } from '../lib/api';
import { EXIT_TYPES, calculateDaysSince, formatDateShort, todayIso } from '../shared/ats';
import { LogOut, X } from 'lucide-react';
import { BulkImportControls } from './BulkImportControls';

interface JoinedEmployeesViewProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
  onJumpToExits: () => void;
  canEdit?: boolean;
}

const STATUS_TABS = ['All', 'Active', 'Serving Notice', 'Exited'] as const;

export function JoinedEmployeesView({
  onNotify,
  refreshKey,
  onMutated,
  onJumpToExits,
  canEdit = true,
}: JoinedEmployeesViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [exitingEmp, setExitingEmp] = useState<EmployeeItem | null>(null);
  const [resignationDate, setResignationDate] = useState(todayIso());
  const [exitType, setExitType] = useState<string>('Voluntary');
  const [officialLwd, setOfficialLwd] = useState('');
  const [exitReason, setExitReason] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [createReplacement, setCreateReplacement] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getEmployees(statusFilter)
      .then((res) => {
        if (active) setEmployees(res.employees);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load joined employees.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, refreshKey]);

  const handleInitiateExit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exitingEmp) return;
    setSaving(true);
    try {
      const res = await api.initiateExit(exitingEmp.id, {
        resignationDate,
        exitType,
        officialLwd: officialLwd || null,
        exitReason: exitReason.trim() || null,
        handoverNotes: handoverNotes.trim() || null,
        createReplacementOpening: createReplacement,
      });
      onNotify(
        res.replacementOpeningId
          ? `Exit initiated for ${exitingEmp.candidateName} and replacement opening created.`
          : `Exit initiated for ${exitingEmp.candidateName}.`,
      );
      setExitingEmp(null);
      setExitReason('');
      setHandoverNotes('');
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to initiate exit.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
      <div className="shrink-0 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">Joined Employees</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Dedicated roster of onboarded candidates with client assignment, recruiter credit, tenure, and exit initiation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <BulkImportControls
            moduleKey="joined"
            canEdit={canEdit}
            onImported={onMutated}
            compact
          />
          <button
            onClick={onJumpToExits}
            className="text-xs font-medium text-[#1967D2] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            View Exit Management →
          </button>
        </div>
      </div>

      {/* Status tabs */}
      <div className="shrink-0 flex items-center gap-5 border-b border-[#E2E8F0] overflow-x-auto">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setStatusFilter(tab)}
            className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === tab
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-[240px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
        {error ? (
          <div className="p-6 text-sm text-[#B91C1C]">{error}</div>
        ) : loading ? (
          <div className="p-6 space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 bg-[#F8FAFC] rounded animate-pulse" />
            ))}
          </div>
        ) : employees.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-[#0F172A]">No employees in this view</p>
            <p className="text-xs text-[#64748B]">
              Confirm joiners inside Offers & DOJ to populate this module.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-[#DDE3EA] overflow-y-auto flex-1 min-h-0">
              {employees.map((emp) => {
                const tenureDays = calculateDaysSince(emp.doj);
                return (
                  <div key={emp.id} className="p-3.5 space-y-2 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F172A] truncate">
                          {emp.candidateName}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#64748B]">
                          {emp.employeeCode} · {emp.primaryPhone}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          emp.status === 'Active'
                            ? 'text-[#15803D]'
                            : emp.status === 'Serving Notice'
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {emp.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#475569] truncate">
                      {emp.clientName} · {emp.designation}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-[#475569]">
                      <span>DOJ {formatDateShort(emp.doj)}</span>
                      <span>·</span>
                      <span>{emp.finalCtc !== null ? `${emp.finalCtc} LPA` : '—'}</span>
                      <span>·</span>
                      <span>{tenureDays}d</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#F0F4F9]">
                      <span className="text-[11px] text-[#64748B] truncate">
                        Recruiter: {emp.recruiterName}
                      </span>
                      {emp.status === 'Active' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setExitingEmp(emp);
                            setResignationDate(todayIso());
                            setOfficialLwd('');
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Initiate Exit
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onJumpToExits}
                          className="text-xs font-medium text-[#475569] cursor-pointer"
                        >
                          Manage Exit
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Client · Designation</th>
                  <th className="px-3 py-2.5">Recruiter</th>
                  <th className="px-3 py-2.5">DOJ</th>
                  <th className="px-3 py-2.5 text-right">Final CTC</th>
                  <th className="px-3 py-2.5 text-right">Tenure</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {employees.map((emp) => {
                  const tenureDays = calculateDaysSince(emp.doj);
                  return (
                    <tr key={emp.id} className="h-12 hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2 text-xs font-mono tabular-nums font-medium text-[#0F172A]">
                        {emp.employeeCode}
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs font-medium text-[#0F172A]">{emp.candidateName}</div>
                        <div className="text-[11px] font-mono tabular-nums text-[#64748B]">
                          {emp.primaryPhone}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-xs text-[#475569]">
                        {emp.clientName} · {emp.designation}
                      </td>
                      <td className="px-3 py-2 text-xs text-[#475569]">{emp.recruiterName}</td>
                      <td className="px-3 py-2 text-xs font-mono tabular-nums text-[#475569]">
                        {formatDateShort(emp.doj)}
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#0F172A]">
                        {emp.finalCtc !== null ? `${emp.finalCtc} LPA` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#475569]">
                        {tenureDays}d
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`text-xs font-medium ${
                            emp.status === 'Active'
                              ? 'text-[#15803D]'
                              : emp.status === 'Serving Notice'
                                ? 'text-[#B45309]'
                                : 'text-[#B91C1C]'
                          }`}
                        >
                          {emp.status}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        {emp.status === 'Active' ? (
                          <button
                            onClick={() => {
                              setExitingEmp(emp);
                              setResignationDate(todayIso());
                              setOfficialLwd('');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            Initiate Exit
                          </button>
                        ) : (
                          <button
                            onClick={onJumpToExits}
                            className="text-xs text-[#64748B] hover:text-[#0F172A] hover:underline cursor-pointer"
                          >
                            Manage Exit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Initiate Exit Modal */}
      {exitingEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F172A]/40 backdrop-blur-[1px]">
          <div className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-white border border-[#DDE3EA] rounded-xl shadow-2xl overflow-hidden">
            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A] truncate">
                Initiate Exit · {exitingEmp.candidateName} ({exitingEmp.employeeCode})
              </h3>
              <button onClick={() => setExitingEmp(null)} className="text-[#64748B] hover:text-[#0F172A] shrink-0 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleInitiateExit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[11px] text-[#78350F]">
                This moves <strong>{exitingEmp.candidateName}</strong> to Serving Notice / Exited inside Exit Management.
              </div>
              <div className="rounded-xl bg-[#F0F6FF] border border-[#DCEAFE] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Resignation Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={resignationDate}
                    onChange={(e) => setResignationDate(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Exit Type</label>
                  <CustomSelect
                    value={exitType}
                    onChange={(e) => setExitType(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {EXIT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Official Last Working Day (LWD)
                  </label>
                  <input
                    type="date"
                    value={officialLwd}
                    onChange={(e) => setOfficialLwd(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>
              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-3.5 space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Exit Reason</label>
                  <input
                    value={exitReason}
                    onChange={(e) => setExitReason(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Handover Notes
                  </label>
                  <textarea
                    rows={2}
                    value={handoverNotes}
                    onChange={(e) => setHandoverNotes(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createReplacement}
                    onChange={(e) => setCreateReplacement(e.target.checked)}
                  />
                  <span>Automatically open a linked Replacement Opening for {exitingEmp.clientName}</span>
                </label>
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExitingEmp(null)}
                  className="px-3 py-1.5 text-xs text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md cursor-pointer"
                >
                  Confirm Exit Initiation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
