import { CustomSelect } from './CustomSelect';
import { useEffect, useState } from 'react';
import { api, type ExitItem } from '../lib/api';
import { FNF_STATUS_OPTIONS, formatDateShort } from '../shared/ats';
import { Plus } from 'lucide-react';
import { BulkImportControls } from './BulkImportControls';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';
import { EditModeToggle } from './EditModeToggle';

interface ExitsViewProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
  canEdit?: boolean;
}

export function ExitsView({ onNotify, refreshKey, onMutated, canEdit = true }: ExitsViewProps) {
  const [exits, setExits] = useState<ExitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getExits()
      .then((res) => {
        if (active) setExits(res.exits);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load exits.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const confirmUpdate = (
    exit: ExitItem,
    title: string,
    fromValue: string,
    toValue: string,
    patch: Record<string, unknown>,
    label: string,
    tone: 'info' | 'warning' | 'danger' = 'info',
  ) => {
    setConfirmDialog({
      title,
      scopeLabel: `${exit.candidateName} · ${exit.employeeCode}`,
      message: `Update exit record for ${exit.candidateName}?`,
      fromValue,
      toValue,
      tone,
      confirmLabel: 'Confirm Change',
      onConfirm: async () => {
        try {
          await api.updateExit(exit.id, patch);
          onNotify(label);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
        }
      },
    });
  };

  const handleCreateReplacement = (exit: ExitItem) => {
    setConfirmDialog({
      title: 'Create Replacement Opening?',
      scopeLabel: `${exit.clientName} · ${exit.designation}`,
      message: `Spin up a new replacement job opening linked to ${exit.candidateName}'s exit?`,
      fromValue: 'No Replacement',
      toValue: 'Linked Opening Created',
      tone: 'info',
      confirmLabel: 'Create Opening',
      onConfirm: async () => {
        try {
          await api.createReplacementFromExit(exit.id);
          onNotify(`Replacement opening created for ${exit.clientName} · ${exit.designation}.`);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Failed to create replacement.', 'error');
        }
      },
    });
  };

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
      <div className="shrink-0 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">Exit Management</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Track notice period, last working day, asset return, full-and-final settlement, and spin up replacement openings in one click.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && (
            <EditModeToggle
              active={editMode}
              onToggle={() => setEditMode((v) => !v)}
              title={
                editMode
                  ? 'Lock inline exit status and asset toggles'
                  : 'Enable inline asset return and F&F status editing'
              }
            />
          )}
          <BulkImportControls
            moduleKey="exits"
            canEdit={canEdit}
            onImported={onMutated}
            compact
          />
        </div>
      </div>

      <div className="flex-1 min-h-[240px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
        {error ? (
          <div className="p-6 text-sm text-[#B91C1C]">{error}</div>
        ) : loading ? (
          <div className="p-6 space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 bg-[#F8FAFC] rounded animate-pulse" />
            ))}
          </div>
        ) : exits.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-[#0F172A]">No exits recorded</p>
            <p className="text-xs text-[#64748B]">
              Initiate an exit from the Joined Employees roster when an employee resigns or rolls off.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-[#DDE3EA] overflow-y-auto flex-1 min-h-0">
              {exits.map((ex) => (
                <div key={ex.id} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A] truncate">
                        {ex.candidateName}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#64748B]">
                        {ex.employeeCode} · {ex.employeeStatus}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[#334155] shrink-0">
                      {ex.exitType}
                    </span>
                  </div>
                  <div className="text-xs text-[#475569] truncate">
                    {ex.clientName} · {ex.designation}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-[#475569]">
                    <span>Resigned: {formatDateShort(ex.resignationDate)}</span>
                    <span>·</span>
                    <span>LWD: {formatDateShort(ex.actualLwd || ex.officialLwd)}</span>
                  </div>
                  {(ex.exitReason || ex.handoverNotes) && (
                    <div className="text-[11px] text-[#64748B] truncate">
                      {ex.exitReason || ex.handoverNotes}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#F0F4F9]">
                    <div className="flex items-center gap-2">
                      {canEdit && editMode ? (
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#334155]">
                          <input
                            type="checkbox"
                            checked={ex.assetsReturned}
                            onChange={(e) => {
                              const nextVal = e.target.checked;
                              confirmUpdate(
                                ex,
                                'Confirm Asset Return Update',
                                ex.assetsReturned ? 'Assets Returned' : 'Assets Pending',
                                nextVal ? 'Assets Returned' : 'Assets Pending',
                                { assetsReturned: nextVal },
                                `Assets marked ${nextVal ? 'returned' : 'pending'} for ${ex.candidateName}.`,
                                nextVal ? 'info' : 'warning',
                              );
                            }}
                          />
                          <span>Assets</span>
                        </label>
                      ) : (
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                            ex.assetsReturned
                              ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                              : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                          }`}
                        >
                          {ex.assetsReturned ? 'Assets Returned' : 'Assets Pending'}
                        </span>
                      )}

                      {canEdit && editMode ? (
                        <CustomSelect
                          value={ex.fnfStatus}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            if (!nextVal || nextVal === ex.fnfStatus) return;
                            confirmUpdate(
                              ex,
                              'Confirm F&F Status Change',
                              ex.fnfStatus,
                              nextVal,
                              { fnfStatus: nextVal },
                              `F&F status updated to ${nextVal}.`,
                              nextVal.toLowerCase().includes('settled') || nextVal.toLowerCase().includes('closed')
                                ? 'warning'
                                : 'info',
                            );
                          }}
                          className="h-7 px-2 text-[11px] bg-white border border-[#DDE3EA] rounded text-[#334155]"
                        >
                          {FNF_STATUS_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </CustomSelect>
                      ) : (
                        <span className="text-[11px] text-[#475569]">{ex.fnfStatus}</span>
                      )}
                    </div>

                    {ex.replacementOpeningId ? (
                      <span className="text-xs font-mono tabular-nums text-[#15803D]">
                        Opening #{ex.replacementOpeningId}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCreateReplacement(ex)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Replace
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Client · Role</th>
                  <th className="px-3 py-2.5">Type & Reason</th>
                  <th className="px-3 py-2.5">Resigned / LWD</th>
                  <th className="px-3 py-2.5 text-center">Assets</th>
                  <th className="px-3 py-2.5">F&F Status</th>
                  <th className="px-4 py-2.5 text-right">Replacement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {exits.map((ex) => (
                  <tr key={ex.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-[#0F172A]">{ex.candidateName}</div>
                      <div className="text-[11px] font-mono tabular-nums text-[#64748B]">
                        {ex.employeeCode} · {ex.employeeStatus}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#475569]">
                      <div>{ex.clientName}</div>
                      <div className="text-[11px] text-[#64748B]">{ex.designation}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#475569] max-w-[200px]">
                      <div className="font-medium text-[#334155]">{ex.exitType}</div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        {ex.exitReason || ex.handoverNotes || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs font-mono tabular-nums text-[#475569]">
                      <div>{formatDateShort(ex.resignationDate)}</div>
                      <div className="text-[11px] text-[#64748B]">
                        LWD: {formatDateShort(ex.actualLwd || ex.officialLwd)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center">
                      {canEdit && editMode ? (
                        <input
                          type="checkbox"
                          checked={ex.assetsReturned}
                          onChange={(e) => {
                            const nextVal = e.target.checked;
                            confirmUpdate(
                              ex,
                              'Confirm Asset Return Update',
                              ex.assetsReturned ? 'Assets Returned' : 'Assets Pending',
                              nextVal ? 'Assets Returned' : 'Assets Pending',
                              { assetsReturned: nextVal },
                              `Assets marked ${nextVal ? 'returned' : 'pending'} for ${ex.candidateName}.`,
                              nextVal ? 'info' : 'warning',
                            );
                          }}
                          className="cursor-pointer"
                        />
                      ) : (
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                            ex.assetsReturned
                              ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                              : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                          }`}
                        >
                          {ex.assetsReturned ? 'Returned' : 'Pending'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {canEdit && editMode ? (
                        <CustomSelect
                          value={ex.fnfStatus}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            if (!nextVal || nextVal === ex.fnfStatus) return;
                            confirmUpdate(
                              ex,
                              'Confirm F&F Status Change',
                              ex.fnfStatus,
                              nextVal,
                              { fnfStatus: nextVal },
                              `F&F status updated to ${nextVal}.`,
                              nextVal.toLowerCase().includes('settled') || nextVal.toLowerCase().includes('closed')
                                ? 'warning'
                                : 'info',
                            );
                          }}
                          className="h-7 px-2 text-xs bg-white border border-[#E2E8F0] rounded text-[#334155]"
                        >
                          {FNF_STATUS_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </CustomSelect>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-[#F4F6F8] text-[#334155] border border-[#E2E6EC]">
                          {ex.fnfStatus}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {ex.replacementOpeningId ? (
                        <span className="text-xs font-mono tabular-nums text-[#15803D]">
                          Opening #{ex.replacementOpeningId}
                        </span>
                      ) : (
                        <button
                          onClick={() => handleCreateReplacement(ex)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Create Opening
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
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
