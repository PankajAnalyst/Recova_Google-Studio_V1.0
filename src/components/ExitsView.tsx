import { useEffect, useState } from 'react';
import { api, type ExitItem } from '../lib/api';
import { FNF_STATUS_OPTIONS, formatDateShort } from '../shared/ats';
import { Plus } from 'lucide-react';
import { BulkImportControls } from './BulkImportControls';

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

  const handleUpdate = async (exitId: number, patch: Record<string, unknown>, label: string) => {
    try {
      await api.updateExit(exitId, patch);
      onNotify(label);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleCreateReplacement = async (exit: ExitItem) => {
    try {
      await api.createReplacementFromExit(exit.id);
      onNotify(`Replacement opening created for ${exit.clientName} · ${exit.designation}.`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create replacement.', 'error');
    }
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
        <BulkImportControls
          moduleKey="exits"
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
          <div className="flex-1 min-h-0 overflow-auto">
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
                      <input
                        type="checkbox"
                        checked={ex.assetsReturned}
                        onChange={(e) =>
                          handleUpdate(
                            ex.id,
                            { assetsReturned: e.target.checked },
                            `Assets marked ${e.target.checked ? 'returned' : 'pending'} for ${ex.candidateName}.`,
                          )
                        }
                        className="cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <select
                        value={ex.fnfStatus}
                        onChange={(e) =>
                          handleUpdate(
                            ex.id,
                            { fnfStatus: e.target.value },
                            `F&F status updated to ${e.target.value}.`,
                          )
                        }
                        className="h-7 px-2 text-xs bg-white border border-[#E2E8F0] rounded text-[#334155]"
                      >
                        {FNF_STATUS_OPTIONS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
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
        )}
      </div>
    </div>
  );
}
