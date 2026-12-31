import { CustomSelect } from './CustomSelect';
import { useMemo, useState } from 'react';
import {
  api,
  type DeploymentItem,
  type DeploymentSummary,
  type EmployeeItem,
  type RateCardItem,
} from '../lib/api';
import {
  DEPLOYMENT_STATUSES,
  EXP_SLABS,
  PAYMENT_TERMS_OPTIONS,
  computeDeploymentMetrics,
  formatInr,
  formatLpa,
  getExpSlabTone,
} from '../shared/rbac';
import { formatDateShort } from '../shared/ats';
import { Plus, Trash2, X } from 'lucide-react';
import { BulkImportControls } from './BulkImportControls';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';

interface DeploymentsTabProps {
  deployments: DeploymentItem[];
  summary: DeploymentSummary;
  rateCards: RateCardItem[];
  joinedEmployees: EmployeeItem[];
  canEdit: boolean;
  canDelete: boolean;
  onMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const STATUS_TABS = ['All', ...DEPLOYMENT_STATUSES] as const;

export function DeploymentsTab({
  deployments,
  summary,
  rateCards,
  joinedEmployees,
  canEdit,
  canDelete,
  onMutated,
  onNotify,
}: DeploymentsTabProps) {
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DeploymentItem | null>(null);
  const [saving, setSaving] = useState(false);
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

  // Form fields
  const [employeeId, setEmployeeId] = useState('');
  const [rateCardId, setRateCardId] = useState('');
  const [consultantName, setConsultantName] = useState('');
  const [clientName, setClientName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [expSlab, setExpSlab] = useState<string>('5-8');
  const [dailyRateInr, setDailyRateInr] = useState('12000');
  const [billableDaysPerMonth, setBillableDaysPerMonth] = useState('22');
  const [costCtcLpa, setCostCtcLpa] = useState('14.5');
  const [poNumber, setPoNumber] = useState('');
  const [poStartDate, setPoStartDate] = useState('');
  const [poEndDate, setPoEndDate] = useState('');
  const [billingStatus, setBillingStatus] = useState<string>('Active');
  const [paymentTerms, setPaymentTerms] = useState<string>('Net 30');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return deployments;
    return deployments.filter((d) => d.billingStatus === statusFilter);
  }, [deployments, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setEmployeeId('');
    setRateCardId('');
    setConsultantName('');
    setClientName('CNH');
    setRoleTitle('');
    setExpSlab('5-8');
    setDailyRateInr('12771');
    setBillableDaysPerMonth('22');
    setCostCtcLpa('14.5');
    setPoNumber('');
    setPoStartDate('');
    setPoEndDate('');
    setBillingStatus('Active');
    setPaymentTerms('Net 30');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (d: DeploymentItem) => {
    setEditing(d);
    setEmployeeId(d.employeeId ? String(d.employeeId) : '');
    setRateCardId(d.rateCardId ? String(d.rateCardId) : '');
    setConsultantName(d.consultantName);
    setClientName(d.clientName);
    setRoleTitle(d.roleTitle);
    setExpSlab(d.expSlab);
    setDailyRateInr(String(d.dailyRateInr));
    setBillableDaysPerMonth(String(d.billableDaysPerMonth || 22));
    setCostCtcLpa(String(d.costCtcLpa));
    setPoNumber(d.poNumber || '');
    setPoStartDate(d.poStartDate || '');
    setPoEndDate(d.poEndDate || '');
    setBillingStatus(d.billingStatus);
    setPaymentTerms(d.paymentTerms || 'Net 30');
    setNotes(d.notes || '');
    setModalOpen(true);
  };

  const handlePickEmployee = (empIdStr: string) => {
    setEmployeeId(empIdStr);
    const emp = joinedEmployees.find((e) => String(e.id) === empIdStr);
    if (!emp) return;
    setConsultantName(emp.candidateName);
    setClientName(emp.clientName);
    setRoleTitle(emp.designation);
    if (emp.finalCtc !== null) setCostCtcLpa(String(emp.finalCtc));
    setPoStartDate(emp.doj);
  };

  const handlePickRateCard = (rcIdStr: string) => {
    setRateCardId(rcIdStr);
    const rc = rateCards.find((r) => String(r.id) === rcIdStr);
    if (!rc) return;
    setDailyRateInr(String(rc.dailyRateInr));
    setExpSlab(rc.expSlab);
    if (!clientName) setClientName(rc.clientName);
  };

  const live = computeDeploymentMetrics(
    Number(dailyRateInr) || 0,
    Number(billableDaysPerMonth) || 22,
    Number(costCtcLpa) || 0,
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        employeeId: employeeId ? Number(employeeId) : null,
        rateCardId: rateCardId ? Number(rateCardId) : null,
        consultantName: consultantName.trim(),
        clientName: clientName.trim(),
        roleTitle: roleTitle.trim(),
        expSlab,
        dailyRateInr: Number(dailyRateInr),
        billableDaysPerMonth: Number(billableDaysPerMonth) || 22,
        costCtcLpa: Number(costCtcLpa),
        poNumber: poNumber.trim() || null,
        poStartDate: poStartDate || null,
        poEndDate: poEndDate || null,
        billingStatus,
        paymentTerms,
        notes: notes.trim() || null,
      };
      if (editing) {
        await api.updateDeployment(editing.id, payload);
        onNotify(`Updated deployment for ${payload.consultantName}.`);
      } else {
        await api.createDeployment(payload);
        onNotify(`Added deployment for ${payload.consultantName}.`);
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save deployment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (item: DeploymentItem) => {
    setConfirmDialog({
      title: 'Delete Deployment Record?',
      scopeLabel: `${item.consultantName} · ${item.clientName}`,
      message: `Permanently delete this IT deployment (${item.roleTitle})?`,
      fromValue: `${item.billingStatus} · ₹${formatInr(item.dailyRateInr)}/day`,
      toValue: 'Deleted',
      consequence: 'Monthly billing and margin rollups will recalculate immediately.',
      tone: 'danger',
      confirmLabel: 'Delete Deployment',
      onConfirm: async () => {
        try {
          await api.deleteDeployment(item.id);
          onNotify('Deployment deleted.');
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const daysUntilPoEnd = (dateStr: string | null) => {
    if (!dateStr) return null;
    const diff = (new Date(`${dateStr}T00:00:00`).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return Math.ceil(diff);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* KPI Rollup Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 shrink-0">
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="text-[11px] font-medium text-[#64748B]">Active Deployments</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
            {summary.activeCount}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Billable consultants</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="text-[11px] font-medium text-[#64748B]">Monthly Billing</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#1D4ED8] mt-1">
            ₹{formatLpa(summary.totalMonthlyBillingLpa)}L
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Active run-rate / mo</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="text-[11px] font-medium text-[#64748B]">Annualized Margin</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#15803D] mt-1">
            ₹{formatLpa(summary.totalAnnualMarginLpa)}L
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Gross revenue − CTC</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="text-[11px] font-medium text-[#64748B]">Avg Margin %</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
            {summary.avgMarginPct.toFixed(1)}%
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Across active POs</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <div className="text-[11px] font-medium text-[#64748B]">Ending Soon</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#B45309] mt-1">
            {summary.endingSoonCount}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Needs renewal / exit</div>
        </div>
      </div>

      {/* Filters & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-2 shrink-0">
        <div className="flex items-center gap-5">
          {STATUS_TABS.map((t) => (
            <button
              key={t}
              onClick={() => setStatusFilter(t)}
              className={`pb-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === t
                  ? 'border-[#1D4ED8] text-[#1D4ED8]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <BulkImportControls
            moduleKey="deployments"
            canEdit={canEdit}
            onImported={onMutated}
            compact
          />
          {canEdit && (
            <button
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Deployment</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-[260px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA] sticky top-0 z-10">
              <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                <th className="px-4 py-2.5">Consultant</th>
                <th className="px-3 py-2.5">Client · Role</th>
                <th className="px-3 py-2.5 text-right">Daily Rate (₹)</th>
                <th className="px-3 py-2.5 text-right">Monthly Bill</th>
                <th className="px-3 py-2.5 text-right">Cost CTC (L)</th>
                <th className="px-3 py-2.5 text-right">Margin (Yr)</th>
                <th className="px-3 py-2.5">PO & Renewal</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-xs text-[#64748B]">
                    No IT deployments in this view.
                  </td>
                </tr>
              ) : (
                filtered.map((d) => {
                  const daysLeft = daysUntilPoEnd(d.poEndDate);
                  const expiringSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;
                  return (
                    <tr
                      key={d.id}
                      onClick={() => canEdit && openEdit(d)}
                      className={`h-12 ${canEdit ? 'hover:bg-[#F8FAFC] cursor-pointer' : ''}`}
                    >
                      <td className="px-4 py-2">
                        <div className="text-xs font-medium text-[#0F172A]">{d.consultantName}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#64748B]">
                          <span
                            className={`inline-flex items-center px-1.5 py-0 rounded-full text-[10px] font-mono tabular-nums font-semibold ${getExpSlabTone(
                              d.expSlab,
                            )}`}
                          >
                            {d.expSlab}
                          </span>
                          <span>·</span>
                          <span className="font-mono">{d.paymentTerms}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs font-medium text-[#334155]">{d.clientName}</div>
                        <div className="text-[11px] text-[#64748B] truncate max-w-[180px]">
                          {d.roleTitle}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-end min-w-[66px] px-2.5 py-0.5 rounded-md text-xs font-mono tabular-nums font-semibold ${getExpSlabTone(
                            d.expSlab,
                          )}`}
                        >
                          {formatInr(d.dailyRateInr)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#0F172A]">
                        ₹{formatLpa(d.monthlyBillingLpa)}L
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#334155]">
                        {formatLpa(d.costCtcLpa)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right text-xs font-mono tabular-nums font-semibold ${
                          d.grossMarginLpa >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatLpa(d.grossMarginLpa)}L ({d.marginPct.toFixed(0)}%)
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs font-mono text-[#334155]">{d.poNumber || '—'}</div>
                        <div
                          className={`text-[11px] font-mono tabular-nums ${
                            expiringSoon ? 'text-[#B45309] font-medium' : 'text-[#64748B]'
                          }`}
                        >
                          Ends {formatDateShort(d.poEndDate)}
                          {expiringSoon ? ` (${daysLeft}d)` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <span
                          className={`text-xs font-medium ${
                            d.billingStatus === 'Active'
                              ? 'text-[#15803D]'
                              : d.billingStatus === 'Ending Soon'
                                ? 'text-[#B45309]'
                                : d.billingStatus === 'Hold'
                                  ? 'text-[#475569]'
                                  : 'text-[#B91C1C]'
                          }`}
                        >
                          {d.billingStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Deployment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/40 backdrop-blur-[1px]">
          <div className="w-full max-w-2xl bg-white border border-[#DDE3EA] rounded-xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {editing ? 'Edit IT Deployment' : 'Add IT Deployment'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-[#64748B] hover:text-[#0F172A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-3.5">
              {/* Smart Auto-Fill Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#EEF9FA] border border-[#CFF0F3] rounded-xl p-3.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#0F5F66] mb-1">
                    Link Joined Employee (Auto-fills CTC)
                  </label>
                  <CustomSelect
                    value={employeeId}
                    onChange={(e) => handlePickEmployee(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-[#DDE3EA] rounded"
                  >
                    <option value="">Manual entry...</option>
                    {joinedEmployees.map((emp) => (
                      <option key={emp.id} value={String(emp.id)}>
                        {emp.candidateName} ({emp.clientName} · {emp.employeeCode})
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#0F5F66] mb-1">
                    Apply Rate Card (Auto-fills Daily Rate)
                  </label>
                  <CustomSelect
                    value={rateCardId}
                    onChange={(e) => handlePickRateCard(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-[#DDE3EA] rounded"
                  >
                    <option value="">Select rate card...</option>
                    {rateCards.map((rc) => (
                      <option key={rc.id} value={String(rc.id)}>
                        {rc.clientName} · {rc.expSlab} · ₹{formatInr(rc.dailyRateInr)}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
              </div>

              <div className="rounded-xl bg-[#F0F6FF] border border-[#DCEAFE] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Consultant Name *
                  </label>
                  <input
                    required
                    value={consultantName}
                    onChange={(e) => setConsultantName(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Client *</label>
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Role / Designation *
                  </label>
                  <input
                    required
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Exp Slab</label>
                  <CustomSelect
                    value={expSlab}
                    onChange={(e) => setExpSlab(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {EXP_SLABS.map((s) => (
                      <option key={s} value={s}>
                        {s} Years
                      </option>
                    ))}
                  </CustomSelect>
                </div>
              </div>

              <div className="rounded-xl bg-[#F2F3FF] border border-[#DFE2FE] p-3.5 grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Daily Rate (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={dailyRateInr}
                    onChange={(e) => setDailyRateInr(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Days / Month
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={billableDaysPerMonth}
                    onChange={(e) => setBillableDaysPerMonth(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Cost CTC (LPA) *
                  </label>
                  <input
                    required
                    type="number"
                    step="0.1"
                    min="0"
                    value={costCtcLpa}
                    onChange={(e) => setCostCtcLpa(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>

              {/* Live Billing & Margin Preview */}
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3 grid grid-cols-4 gap-2 text-center">
                <div>
                  <div className="text-[10px] uppercase text-[#92400E]">Monthly Bill</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#1D4ED8] mt-0.5">
                    ₹{formatLpa(live.monthlyBillingLpa)}L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#92400E]">Annual Bill</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#B45309] mt-0.5">
                    ₹{formatLpa(live.annualBillingLpa)}L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#92400E]">Gross Margin</div>
                  <div
                    className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${
                      live.grossMarginLpa >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    ₹{formatLpa(live.grossMarginLpa)}L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#92400E]">Margin %</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#0F172A] mt-0.5">
                    {live.marginPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-3.5 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">PO Number</label>
                    <input
                      value={poNumber}
                      onChange={(e) => setPoNumber(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">PO Start</label>
                    <input
                      type="date"
                      value={poStartDate}
                      onChange={(e) => setPoStartDate(e.target.value)}
                      className="w-full h-9 px-2 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">PO End</label>
                    <input
                      type="date"
                      value={poEndDate}
                      onChange={(e) => setPoEndDate(e.target.value)}
                      className="w-full h-9 px-2 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">Status</label>
                    <CustomSelect
                      value={billingStatus}
                      onChange={(e) => setBillingStatus(e.target.value)}
                      className="w-full h-9 px-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                    >
                      {DEPLOYMENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </CustomSelect>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">
                      Payment Terms
                    </label>
                    <CustomSelect
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                    >
                      {PAYMENT_TERMS_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </CustomSelect>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">Notes</label>
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2 border-t border-[#DDE3EA]">
                {editing && canDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      handleDelete(editing);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-3 py-1.5 text-xs text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : editing ? 'Save Deployment' : 'Add Deployment'}
                  </button>
                </div>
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
