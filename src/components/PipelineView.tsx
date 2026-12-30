import { useEffect, useState } from 'react';
import { api, type ApplicationRow, type ClientItem, type OpeningItem } from '../lib/api';
import { CANONICAL_STAGES } from '../shared/ats';

interface PipelineViewProps {
  clients: ClientItem[];
  openings: OpeningItem[];
  onOpenCandidate: (appId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
}

const STAGE_UPDATE_MAP: Record<string, Record<string, string>> = {
  Sourced: { internalScreening: 'NA', sharedWithClient: 'NA', clientStageStatus: 'NA' },
  'Internal Screening': { internalScreening: 'Scheduled', sharedWithClient: 'NA', clientStageStatus: 'NA' },
  'Shared with Client': { internalScreening: 'Screen Select', sharedWithClient: 'Yes', clientStageStatus: 'Shortlisting Pending' },
  'Client Interview': { internalScreening: 'Screen Select', sharedWithClient: 'Yes', clientStageStatus: 'Interview Scheduled' },
  Selected: { internalScreening: 'Screen Select', sharedWithClient: 'Yes', clientStageStatus: 'Final Select' },
  'On Hold': { sharedWithClient: 'Position On Hold' },
  'Rejected / Dropped': { clientStageStatus: 'Backout/Dropped' },
};

const HEADER_ACCENT: Record<string, string> = {
  Joined: 'text-[#15803D]',
  Selected: 'text-[#15803D]',
  'Offer Stage': 'text-[#B45309]',
  'On Hold': 'text-[#B45309]',
  'Rejected / Dropped': 'text-[#B91C1C]',
  'Client Interview': 'text-[#1D4ED8]',
  'Shared with Client': 'text-[#1D4ED8]',
};

export function PipelineView({
  clients,
  openings,
  onOpenCandidate,
  onNotify,
  refreshKey,
  onMutated,
}: PipelineViewProps) {
  const [rows, setRows] = useState<ApplicationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState('All');
  const [openingId, setOpeningId] = useState('All');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getApplications({
        clientId: clientId !== 'All' ? clientId : undefined,
        openingId: openingId !== 'All' ? openingId : undefined,
      })
      .then((res) => {
        if (active) setRows(res.applications);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load pipeline.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientId, openingId, refreshKey]);

  const filteredOpenings =
    clientId === 'All' ? openings : openings.filter((o) => String(o.clientId) === clientId);

  const handleMove = async (row: ApplicationRow, targetStage: string) => {
    const patch = STAGE_UPDATE_MAP[targetStage];
    if (!patch) {
      onNotify('Manage Offer Stage and Joined status inside the Offers & DOJ view.', 'error');
      return;
    }
    try {
      await api.updateApplication(row.id, patch);
      onNotify(`Moved ${row.candidateName} to ${targetStage}.`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Stage move failed.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">Pipeline Board</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Track candidates from sourcing through client interview rounds, selection, and offer.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setOpeningId('All');
            }}
            className="h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155]"
          >
            <option value="All">All Clients</option>
            {clients.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={openingId}
            onChange={(e) => setOpeningId(e.target.value)}
            className="h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155]"
          >
            <option value="All">All Openings</option>
            {filteredOpenings.map((o) => (
              <option key={o.id} value={String(o.id)}>
                {o.clientName} · {o.profileName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="bg-white border border-[#FECACA] rounded-lg p-6 text-sm text-[#B91C1C]">
          {error}
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-80 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="flex gap-3 min-w-max items-start">
            {CANONICAL_STAGES.map((stage) => {
              const items = rows.filter((r) => r.currentStage === stage);
              return (
                <div
                  key={stage}
                  className="w-64 shrink-0 bg-[#F1F5F9]/70 border border-[#E2E8F0] rounded-lg overflow-hidden"
                >
                  <div className="px-3 py-2.5 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold truncate ${HEADER_ACCENT[stage] || 'text-[#0F172A]'}`}
                    >
                      {stage}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#64748B]">
                      {items.length}
                    </span>
                  </div>
                  <div className="p-2 space-y-2 max-h-[65vh] overflow-y-auto">
                    {items.length === 0 ? (
                      <div className="py-6 text-center text-[11px] text-[#94A3B8]">Empty</div>
                    ) : (
                      items.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => onOpenCandidate(item.id)}
                          className="bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-md p-3 space-y-1.5 cursor-pointer transition-colors"
                        >
                          <div className="text-xs font-medium text-[#0F172A] truncate">
                            {item.candidateName}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate">
                            {item.clientName} · {item.profileName}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-[#475569]">
                            {[
                              item.totalExpYears !== null ? `${item.totalExpYears}y` : '—',
                              item.expectedCtc !== null ? `${item.expectedCtc}L` : '—',
                              item.officialNoticeDays !== null ? `${item.officialNoticeDays}d NP` : '—',
                            ].join(' · ')}
                          </div>
                          <div className="pt-1 flex items-center justify-between gap-2 border-t border-[#F1F5F9]">
                            <span className="text-[10px] text-[#64748B] truncate">
                              {item.ownerName}
                            </span>
                            {stage !== 'Joined' && stage !== 'Offer Stage' && (
                              <select
                                value=""
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  if (e.target.value) handleMove(item, e.target.value);
                                }}
                                className="text-[10px] text-[#1D4ED8] bg-transparent border border-[#E2E8F0] rounded px-1 py-0.5 cursor-pointer"
                              >
                                <option value="">Move →</option>
                                {Object.keys(STAGE_UPDATE_MAP)
                                  .filter((s) => s !== stage)
                                  .map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                              </select>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
