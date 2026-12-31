import { CustomSelect } from './CustomSelect';
import { useEffect, useState } from 'react';
import { api, type OfferQueueItem } from '../lib/api';
import {
  BGV_STATUS_OPTIONS,
  OFFER_ACCEPTANCE_OPTIONS,
  formatDateShort,
  todayIso,
} from '../shared/ats';
import { CheckCircle2, X } from 'lucide-react';
import { BulkImportControls } from './BulkImportControls';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';

interface OffersViewProps {
  onOpenCandidate: (appId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
  canEdit?: boolean;
}

export function OffersView({
  onOpenCandidate,
  onNotify,
  refreshKey,
  onMutated,
  canEdit = true,
}: OffersViewProps) {
  const [items, setItems] = useState<OfferQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<OfferQueueItem | null>(null);
  const [joining, setJoining] = useState<OfferQueueItem | null>(null);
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

  // Offer form state
  const [offeredTotalCtc, setOfferedTotalCtc] = useState('');
  const [offeredFixedCtc, setOfferedFixedCtc] = useState('');
  const [offeredVariableCtc, setOfferedVariableCtc] = useState('');
  const [offerReleasedDate, setOfferReleasedDate] = useState('');
  const [acceptanceStatus, setAcceptanceStatus] = useState('Released');
  const [expectedDoj, setExpectedDoj] = useState('');
  const [docsCollected, setDocsCollected] = useState(false);
  const [mailAckReceived, setMailAckReceived] = useState(false);
  const [bgvStatus, setBgvStatus] = useState('Pending');
  const [remarks, setRemarks] = useState('');

  // Join form state
  const [actualDoj, setActualDoj] = useState(todayIso());
  const [finalCtc, setFinalCtc] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getOffers()
      .then((res) => {
        if (active) setItems(res.offers);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load offers.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const openEdit = (item: OfferQueueItem) => {
    setEditing(item);
    setOfferedTotalCtc(item.offeredTotalCtc !== null ? String(item.offeredTotalCtc) : '');
    setOfferedFixedCtc(item.offeredFixedCtc !== null ? String(item.offeredFixedCtc) : '');
    setOfferedVariableCtc(item.offeredVariableCtc !== null ? String(item.offeredVariableCtc) : '');
    setOfferReleasedDate(item.offerReleasedDate || todayIso());
    setAcceptanceStatus(item.acceptanceStatus || 'Released');
    setExpectedDoj(item.expectedDoj || '');
    setDocsCollected(Boolean(item.docsCollected));
    setMailAckReceived(Boolean(item.mailAckReceived));
    setBgvStatus(item.bgvStatus || 'Pending');
    setRemarks(item.remarks || '');
  };

  const openJoin = (item: OfferQueueItem) => {
    setJoining(item);
    setActualDoj(item.expectedDoj || todayIso());
    setFinalCtc(
      item.offeredTotalCtc !== null
        ? String(item.offeredTotalCtc)
        : item.expectedCtc !== null
          ? String(item.expectedCtc)
          : '',
    );
  };

  const executeSaveOffer = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await api.saveOffer(editing.applicationId, {
        offeredTotalCtc: offeredTotalCtc ? Number(offeredTotalCtc) : null,
        offeredFixedCtc: offeredFixedCtc ? Number(offeredFixedCtc) : null,
        offeredVariableCtc: offeredVariableCtc ? Number(offeredVariableCtc) : null,
        offerReleasedDate: offerReleasedDate || null,
        acceptanceStatus,
        expectedDoj: expectedDoj || null,
        docsCollected,
        mailAckReceived,
        bgvStatus,
        remarks: remarks.trim() || null,
      });
      onNotify(`Saved offer details for ${editing.candidateName}.`);
      setEditing(null);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Offer save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const prevStatus = editing.acceptanceStatus || 'Released';
    if (acceptanceStatus !== prevStatus) {
      const lower = acceptanceStatus.toLowerCase();
      const tone =
        lower.includes('declin') || lower.includes('revok') || lower.includes('drop')
          ? 'danger'
          : 'warning';
      setConfirmDialog({
        title: 'Confirm Offer Status Update',
        scopeLabel: `${editing.candidateName} · ${editing.clientName}`,
        message: 'Save offer details and apply this acceptance status change?',
        fromValue: prevStatus,
        toValue: acceptanceStatus,
        tone,
        confirmLabel: 'Save Offer',
        onConfirm: executeSaveOffer,
      });
      return;
    }
    void executeSaveOffer();
  };

  const handleMarkJoined = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joining) return;
    setConfirmDialog({
      title: 'Finalize Candidate Onboarding?',
      scopeLabel: `${joining.candidateName} · ${joining.clientName}`,
      message: `Create an official employee record with DOJ ${actualDoj}${finalCtc ? ` and CTC ${finalCtc} LPA` : ''}?`,
      fromValue: joining.acceptanceStatus || 'Offer Stage',
      toValue: 'Joined Employee',
      consequence: 'This converts the candidate into an active employee in Joined Employees and generates an employee code.',
      tone: 'warning',
      confirmLabel: 'Confirm Onboarding',
      onConfirm: async () => {
        setSaving(true);
        try {
          const res = await api.markJoined(joining.applicationId, {
            doj: actualDoj,
            finalCtc: finalCtc ? Number(finalCtc) : null,
          });
          onNotify(`${joining.candidateName} marked as Joined (${res.employee.employeeCode}).`);
          setJoining(null);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to mark joined.', 'error');
        } finally {
          setSaving(false);
        }
      },
    });
  };

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
      <div className="shrink-0 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            Offers &amp; Pre-Onboarding DOJ
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Track client selections, offer release, acceptance status, BGV, documents, and convert confirmed joiners into Joined Employees.
          </p>
        </div>
        <BulkImportControls
          moduleKey="offers"
          canEdit={canEdit}
          onImported={onMutated}
          compact
        />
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
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-[#0F172A]">No candidates in offer queue yet</p>
            <p className="text-xs text-[#64748B]">
              Move a candidate to &ldquo;Final Select&rdquo; to manage their offer and DOJ here.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-[#DDE3EA] overflow-y-auto flex-1 min-h-0">
              {items.map((item) => (
                <div key={item.applicationId} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenCandidate(item.applicationId)}
                        className="text-sm font-semibold text-[#0F172A] hover:text-[#1D4ED8] text-left truncate block cursor-pointer"
                      >
                        {item.candidateName}
                      </button>
                      <div className="text-xs text-[#475569] truncate">
                        {item.clientName} · {item.profileName}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#0F172A] shrink-0">
                      {item.offeredTotalCtc !== null ? `${item.offeredTotalCtc} LPA` : '—'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#475569]">
                    <span className="font-medium text-[#334155]">
                      {item.employeeCode
                        ? `Joined (${item.employeeCode})`
                        : item.acceptanceStatus || 'Pending Offer'}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      DOJ: {formatDateShort(item.expectedDoj || item.actualDoj)}
                    </span>
                    <span>·</span>
                    <span>BGV: {item.bgvStatus || 'Pending'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#F0F4F9]">
                    <span className="text-[11px] text-[#64748B]">
                      {item.docsCollected ? 'Docs OK' : 'Docs Pending'} · {item.mailAckReceived ? 'Ack OK' : 'Ack Pending'}
                    </span>
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        Edit Offer
                      </button>
                      {!item.employeeId && (
                        <button
                          type="button"
                          onClick={() => openJoin(item)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Join
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                  <th className="px-4 py-2.5">Candidate</th>
                  <th className="px-3 py-2.5">Client · Role</th>
                  <th className="px-3 py-2.5 text-right">Offered CTC</th>
                  <th className="px-3 py-2.5">Acceptance</th>
                  <th className="px-3 py-2.5">Expected DOJ</th>
                  <th className="px-3 py-2.5">Checks</th>
                  <th className="px-3 py-2.5">BGV</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {items.map((item) => (
                  <tr key={item.applicationId} className="h-12 hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2">
                      <button
                        onClick={() => onOpenCandidate(item.applicationId)}
                        className="text-xs font-medium text-[#0F172A] hover:text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        {item.candidateName}
                      </button>
                      <div className="text-[11px] text-[#64748B]">{item.ownerName}</div>
                    </td>
                    <td className="px-3 py-2 text-xs text-[#475569]">
                      {item.clientName} · {item.profileName}
                    </td>
                    <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#0F172A]">
                      {item.offeredTotalCtc !== null ? `${item.offeredTotalCtc} LPA` : '—'}
                    </td>
                    <td className="px-3 py-2 text-xs font-medium text-[#334155]">
                      {item.employeeCode
                        ? `Joined (${item.employeeCode})`
                        : item.acceptanceStatus || 'Pending Offer'}
                    </td>
                    <td className="px-3 py-2 text-xs font-mono tabular-nums text-[#475569]">
                      {formatDateShort(item.expectedDoj || item.actualDoj)}
                    </td>
                    <td className="px-3 py-2 text-xs text-[#475569]">
                      {[
                        item.docsCollected ? 'Docs OK' : 'Docs Pending',
                        item.mailAckReceived ? 'Ack OK' : 'Ack Pending',
                      ].join(' · ')}
                    </td>
                    <td className="px-3 py-2 text-xs text-[#475569]">{item.bgvStatus || 'Pending'}</td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          onClick={() => openEdit(item)}
                          className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          Edit Offer
                        </button>
                        {!item.employeeId && (
                          <button
                            onClick={() => openJoin(item)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark Joined
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Edit Offer Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F172A]/40 backdrop-blur-[1px]">
          <div className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-white border border-[#DDE3EA] rounded-xl shadow-2xl overflow-hidden">
            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A] truncate">
                Offer Details · {editing.candidateName}
              </h3>
              <button onClick={() => setEditing(null)} className="text-[#64748B] hover:text-[#0F172A] shrink-0 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOffer} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              <div className="rounded-xl bg-[#F2F3FF] border border-[#DFE2FE] p-3.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#3730A3] mb-2">
                  Compensation Breakdown (LPA)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">Total CTC</label>
                    <input
                      type="number"
                      step="0.5"
                      value={offeredTotalCtc}
                      onChange={(e) => setOfferedTotalCtc(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">Fixed CTC</label>
                    <input
                      type="number"
                      step="0.5"
                      value={offeredFixedCtc}
                      onChange={(e) => setOfferedFixedCtc(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">Variable CTC</label>
                    <input
                      type="number"
                      step="0.5"
                      value={offeredVariableCtc}
                      onChange={(e) => setOfferedVariableCtc(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                    />
                  </div>
                </div>
              </div>
              <div className="rounded-xl bg-[#EEF9FA] border border-[#CFF0F3] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Release Date</label>
                  <input
                    type="date"
                    value={offerReleasedDate}
                    onChange={(e) => setOfferReleasedDate(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Acceptance Status</label>
                  <CustomSelect
                    value={acceptanceStatus}
                    onChange={(e) => setAcceptanceStatus(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {OFFER_ACCEPTANCE_OPTIONS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Expected DOJ</label>
                  <input
                    type="date"
                    value={expectedDoj}
                    onChange={(e) => setExpectedDoj(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">BGV Status</label>
                  <CustomSelect
                    value={bgvStatus}
                    onChange={(e) => setBgvStatus(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {BGV_STATUS_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
              </div>
              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-6 text-xs text-[#334155]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={docsCollected}
                      onChange={(e) => setDocsCollected(e.target.checked)}
                    />
                    <span>Documents Collected</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mailAckReceived}
                      onChange={(e) => setMailAckReceived(e.target.checked)}
                    />
                    <span>Mail Acknowledgement Received</span>
                  </label>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Remarks</label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-3 py-1.5 text-xs text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  Save Offer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark Joined Modal */}
      {joining && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F172A]/40 backdrop-blur-[1px]">
          <div className="w-full max-w-md max-h-[90dvh] flex flex-col bg-white border border-[#DDE3EA] rounded-xl shadow-2xl overflow-hidden">
            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-[#ECFDF5] border-b border-[#BBF7D0] flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A]">Confirm Onboarding</h3>
              <button onClick={() => setJoining(null)} className="text-[#64748B] hover:text-[#0F172A] shrink-0 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleMarkJoined} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-xs text-[#78350F]">
                Creates an employee record for <strong>{joining.candidateName}</strong> in Joined Employees with an auto-generated employee code.
              </div>
              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-3.5 space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Actual Date of Joining *</label>
                  <input
                    type="date"
                    required
                    value={actualDoj}
                    onChange={(e) => setActualDoj(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Final CTC (LPA)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={finalCtc}
                    onChange={(e) => setFinalCtc(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setJoining(null)}
                  className="px-3 py-1.5 text-xs text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer"
                >
                  Review &amp; Join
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
