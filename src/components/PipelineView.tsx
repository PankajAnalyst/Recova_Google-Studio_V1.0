import { CustomSelect } from './CustomSelect';
import { ModuleHeader } from './ModuleHeader';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Search,
  X,
} from 'lucide-react';
import { api, type ApplicationRow, type ClientItem, type OpeningItem } from '../lib/api';

interface PipelineViewProps {
  clients: ClientItem[];
  openings: OpeningItem[];
  onOpenCandidate: (appId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
}

const ACTIVE_STAGES = [
  'Sourced',
  'Internal Screening',
  'Shared with Client',
  'Client Interview',
  'Selected',
  'Offer Stage',
] as const;

const TRAY_STAGES = ['On Hold', 'Rejected / Dropped', 'Joined'] as const;

type TrayStage = (typeof TRAY_STAGES)[number];
type DensityMode = 'compact' | 'comfortable';

const STAGE_UPDATE_MAP: Record<string, Record<string, string>> = {
  Sourced: { internalScreening: 'NA', sharedWithClient: 'NA', clientStageStatus: 'NA' },
  'Internal Screening': {
    internalScreening: 'Scheduled',
    sharedWithClient: 'NA',
    clientStageStatus: 'NA',
  },
  'Shared with Client': {
    internalScreening: 'Screen Select',
    sharedWithClient: 'Yes',
    clientStageStatus: 'Shortlisting Pending',
  },
  'Client Interview': {
    internalScreening: 'Screen Select',
    sharedWithClient: 'Yes',
    clientStageStatus: 'Interview Scheduled',
  },
  Selected: {
    internalScreening: 'Screen Select',
    sharedWithClient: 'Yes',
    clientStageStatus: 'Final Select',
  },
  'On Hold': { sharedWithClient: 'Position On Hold' },
  'Rejected / Dropped': { clientStageStatus: 'Backout/Dropped' },
};

const STAGE_SHORT_LABEL: Record<string, string> = {
  Sourced: 'Sourced',
  'Internal Screening': 'Internal Screen',
  'Shared with Client': 'Client Shared',
  'Client Interview': 'Client Interview',
  Selected: 'Selected',
  'Offer Stage': 'Offer Stage',
  'On Hold': 'On Hold',
  'Rejected / Dropped': 'Rejected / Drop',
  Joined: 'Joined',
};

const STAGE_HEADER_COLOR: Record<string, string> = {
  Sourced: 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0]',
  'Internal Screening': 'bg-[#F5F3FF] text-[#6D28D9] border-[#C4B5FD]',
  'Shared with Client': 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD]',
  'Client Interview': 'bg-[#ECFEFF] text-[#0E7490] border-[#67E8F9]',
  Selected: 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]',
  'Offer Stage': 'bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]',
  'On Hold': 'bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]',
  'Rejected / Dropped': 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  Joined: 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]',
};

const SLA_BADGE_CLASS: Record<string, string> = {
  overdue: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  warning: 'bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]',
  ok: 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]',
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
  const [search, setSearch] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  const [density, setDensity] = useState<DensityMode>(() => {
    try {
      return localStorage.getItem('recova-pipeline-density') === 'comfortable'
        ? 'comfortable'
        : 'compact';
    } catch {
      return 'compact';
    }
  });

  const [trayOpen, setTrayOpen] = useState(false);
  const [activeTrayStage, setActiveTrayStage] = useState<TrayStage>('On Hold');

  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('recova-pipeline-density', density);
    } catch {
      // Ignore storage error
    }
  }, [density]);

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

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyOverdue && r.sla?.level !== 'overdue') return false;
      if (!q) return true;
      return (
        r.candidateName.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.profileName.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.primaryPhone.includes(q)
      );
    });
  }, [rows, search, onlyOverdue]);

  const overdueTotal = useMemo(
    () => rows.filter((r) => r.sla?.level === 'overdue').length,
    [rows],
  );

  const stageBuckets = useMemo(() => {
    const map = new Map<string, ApplicationRow[]>();
    [...ACTIVE_STAGES, ...TRAY_STAGES].forEach((st) => map.set(st, []));
    for (const r of visibleRows) {
      const list = map.get(r.currentStage);
      if (list) list.push(r);
      else map.get('Sourced')?.push(r);
    }
    return map;
  }, [visibleRows]);

  const handleMove = async (row: ApplicationRow, targetStage: string) => {
    if (row.currentStage === targetStage) return;
    const patch = STAGE_UPDATE_MAP[targetStage];
    if (!patch) {
      onNotify(
        `Manage "${targetStage}" transitions inside the Offers & DOJ module.`,
        'error',
      );
      return;
    }

    const previousRows = rows;
    setRows((prev) =>
      prev.map((item) =>
        item.id === row.id ? { ...item, currentStage: targetStage } : item,
      ),
    );

    try {
      await api.updateApplication(row.id, patch);
      onNotify(`Moved ${row.candidateName} → ${targetStage}.`);
      onMutated();
    } catch (err) {
      setRows(previousRows);
      onNotify(err instanceof Error ? err.message : 'Stage move failed.', 'error');
    }
  };

  const handleDragStart = (e: React.DragEvent, row: ApplicationRow) => {
    if (row.currentStage === 'Joined' || row.currentStage === 'Offer Stage') {
      e.preventDefault();
      onNotify(
        'Manage Offer Stage and Joined candidates inside Offers & DOJ.',
        'error',
      );
      return;
    }
    setDraggingId(row.id);
    e.dataTransfer.setData('text/plain', String(row.id));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnStage = (e: React.DragEvent, targetStage: string) => {
    e.preventDefault();
    const idStr = e.dataTransfer.getData('text/plain');
    const appId = Number(idStr) || draggingId;
    setDragOverStage(null);
    setDraggingId(null);
    if (!appId) return;
    const targetRow = rows.find((r) => r.id === appId);
    if (!targetRow) return;
    handleMove(targetRow, targetStage);
  };

  const renderCard = (item: ApplicationRow, stage: string) => {
    const isDraggable = stage !== 'Joined' && stage !== 'Offer Stage';
    const isDragging = draggingId === item.id;
    const multiCount = item.candidateSubmissionsCount || 1;
    const isCompact = density === 'compact';

    return (
      <div
        key={item.id}
        draggable={isDraggable}
        onDragStart={(e) => handleDragStart(e, item)}
        onDragEnd={() => {
          setDraggingId(null);
          setDragOverStage(null);
        }}
        onClick={() => onOpenCandidate(item.id)}
        className={`bg-white border rounded-md transition-all cursor-pointer group ${
          isDragging
            ? 'opacity-40 border-[#1D4ED8] ring-1 ring-[#1D4ED8]'
            : item.sla?.level === 'overdue'
              ? 'border-[#FECACA] hover:border-[#F87171]'
              : 'border-[#E2E8F0] hover:border-[#93C5FD]'
        } ${isCompact ? 'p-2 space-y-1' : 'p-2.5 space-y-1.5'}`}
      >
        <div className="flex items-start justify-between gap-1 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            {isDraggable && (
              <GripVertical className="w-3 h-3 text-[#CBD5E1] group-hover:text-[#64748B] shrink-0 cursor-grab" />
            )}
            <span className="text-[11px] font-semibold text-[#0F172A] truncate">
              {item.candidateName}
            </span>
          </div>
          {multiCount > 1 && (
            <span className="px-1 py-0 rounded text-[9px] font-medium bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1] tabular-nums shrink-0">
              {multiCount}×
            </span>
          )}
        </div>

        <div className="text-[10px] text-[#64748B] truncate">
          <span className="font-medium text-[#334155]">{item.clientName}</span> · {item.profileName}
        </div>

        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-mono tabular-nums text-[#475569] truncate">
            {[
              item.totalExpYears !== null ? `${item.totalExpYears}y` : '—',
              item.expectedCtc !== null ? `${item.expectedCtc}L` : '—',
              !isCompact && item.officialNoticeDays !== null
                ? `${item.officialNoticeDays}d NP`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {item.sla && item.sla.level !== 'none' && (
            <span
              className={`inline-flex px-1 py-0 rounded text-[9px] font-semibold border tabular-nums shrink-0 ${
                SLA_BADGE_CLASS[item.sla.level] || SLA_BADGE_CLASS.ok
              }`}
            >
              {item.sla.level === 'overdue'
                ? `${item.sla.daysInStage}d!`
                : item.sla.level === 'warning'
                  ? `${item.sla.daysInStage}d`
                  : `${item.sla.daysInStage}d`}
            </span>
          )}
        </div>

        {!isCompact && (
          <div className="pt-1 flex items-center justify-between gap-1 border-t border-[#F1F5F9]">
            <span className="text-[9px] text-[#64748B] truncate">{item.ownerName}</span>
            {isDraggable && (
              <CustomSelect
                value=""
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  if (e.target.value) handleMove(item, e.target.value);
                }}
                aria-label={`Move ${item.candidateName}`}
                className="text-[9px] text-[#1D4ED8] bg-transparent border border-[#E2E8F0] rounded px-1 py-0.5 cursor-pointer max-w-[82px]"
              >
                <option value="">Move →</option>
                {Object.keys(STAGE_UPDATE_MAP)
                  .filter((s) => s !== stage)
                  .map((s) => (
                    <option key={s} value={s}>
                      {STAGE_SHORT_LABEL[s] || s}
                    </option>
                  ))}
              </CustomSelect>
            )}
          </div>
        )}
      </div>
    );
  };

  const activeTrayItems = stageBuckets.get(activeTrayStage) ?? [];

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0 min-h-[540px]">
      <ModuleHeader
        title="Pipeline Board"
        subtitle={
          <span className="font-mono tabular-nums">
            {visibleRows.length} active records · Drag cards between columns to progress stages
          </span>
        }
        badge={
          overdueTotal > 0 ? (
            <button
              type="button"
              onClick={() => setOnlyOverdue((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded border tabular-nums cursor-pointer whitespace-nowrap ${
                onlyOverdue
                  ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                  : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
              }`}
            >
              <AlertCircle className="w-3 h-3" />
              {overdueTotal} SLA overdue
            </button>
          ) : undefined
        }
        actions={
          <div className="inline-flex rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
            {(['compact', 'comfortable'] as DensityMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDensity(mode)}
                className={`px-2 py-1 text-[10.5px] font-medium rounded capitalize cursor-pointer whitespace-nowrap ${
                  density === mode
                    ? 'bg-white text-[#1D4ED8] border border-[#E2E8F0]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        }
      />

      {/* Slim Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-2 shrink-0">
        <div className="relative w-full sm:w-auto sm:flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Quick search..."
              className="w-full h-8 pl-7 pr-6 text-xs bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <CustomSelect
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setOpeningId('All');
            }}
            className="h-8 px-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155]"
          >
            <option value="All">All Clients</option>
            {clients.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </CustomSelect>

          <CustomSelect
            value={openingId}
            onChange={(e) => setOpeningId(e.target.value)}
            className="h-8 px-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] max-w-[180px]"
          >
            <option value="All">All Openings</option>
            {filteredOpenings.map((o) => (
              <option key={o.id} value={String(o.id)}>
                {o.clientName} · {o.profileName}
              </option>
            ))}
          </CustomSelect>
      </div>

      {/* Zero-Horizontal-Scroll 6-Stage Active Board */}
      {error ? (
        <div className="bg-white border border-[#FECACA] rounded-lg p-6 text-sm text-[#B91C1C]">
          {error}
        </div>
      ) : loading ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2 overflow-y-auto xl:overflow-hidden">
          {ACTIVE_STAGES.map((stage) => {
            const items = stageBuckets.get(stage) ?? [];
            const colOverdue = items.filter((i) => i.sla?.level === 'overdue').length;
            const isOver = dragOverStage === stage;
            return (
              <section
                key={stage}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStage(stage);
                }}
                onDragLeave={() => {
                  if (dragOverStage === stage) setDragOverStage(null);
                }}
                onDrop={(e) => handleDropOnStage(e, stage)}
                className={`min-h-[240px] xl:min-h-0 flex flex-col rounded-lg border overflow-hidden transition-colors ${
                  isOver
                    ? 'bg-[#EFF6FF]/80 border-[#1D4ED8] ring-2 ring-[#93C5FD]'
                    : 'bg-[#F1F5F9]/70 border-[#E2E8F0]'
                }`}
              >
                {/* Stage Header */}
                <div
                  className={`px-2.5 py-2 border-b shrink-0 flex items-center justify-between gap-1 ${
                    STAGE_HEADER_COLOR[stage] || 'bg-white text-[#0F172A] border-[#E2E8F0]'
                  }`}
                >
                  <span className="text-[11px] font-semibold truncate">
                    {STAGE_SHORT_LABEL[stage]}
                  </span>
                  <div className="flex items-center gap-1 shrink-0 font-mono tabular-nums">
                    {colOverdue > 0 && (
                      <span
                        className="px-1 py-0 rounded text-[9px] font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]"
                        title={`${colOverdue} SLA overdue`}
                      >
                        {colOverdue}!
                      </span>
                    )}
                    <span className="text-[11px] font-bold">{items.length}</span>
                  </div>
                </div>

                {/* Independent Vertical Scroll Area */}
                <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1.5">
                  {items.length === 0 ? (
                    <div className="h-24 flex items-center justify-center text-[10px] text-[#94A3B8] border border-dashed border-[#CBD5E1] rounded-md">
                      {isOver ? 'Drop here' : 'Empty stage'}
                    </div>
                  ) : (
                    items.map((item) => renderCard(item, stage))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Collapsible Bottom Tray: On Hold, Rejected / Dropped, Joined (Drop-Target Ready) */}
      <div className="shrink-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-2.5 py-1.5 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {TRAY_STAGES.map((tStage) => {
              const count = (stageBuckets.get(tStage) ?? []).length;
              const isSelected = trayOpen && activeTrayStage === tStage;
              const isOver = dragOverStage === tStage;
              return (
                <button
                  key={tStage}
                  type="button"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverStage(tStage);
                  }}
                  onDragLeave={() => {
                    if (dragOverStage === tStage) setDragOverStage(null);
                  }}
                  onDrop={(e) => handleDropOnStage(e, tStage)}
                  onClick={() => {
                    if (trayOpen && activeTrayStage === tStage) {
                      setTrayOpen(false);
                    } else {
                      setActiveTrayStage(tStage);
                      setTrayOpen(true);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium transition-all cursor-pointer ${
                    STAGE_HEADER_COLOR[tStage]
                  } ${
                    isOver
                      ? 'ring-2 ring-[#1D4ED8] scale-[1.03]'
                      : isSelected
                        ? 'ring-1 ring-[#1D4ED8]'
                        : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  <span>{STAGE_SHORT_LABEL[tStage]}</span>
                  <span className="font-mono tabular-nums font-bold">{count}</span>
                </button>
              );
            })}
            <span className="hidden md:inline text-[10px] text-[#64748B] ml-1">
              Drag cards here to park on Hold or Reject
            </span>
          </div>

          <button
            type="button"
            onClick={() => setTrayOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
          >
            <span>{trayOpen ? 'Collapse Tray' : 'Expand Tray'}</span>
            {trayOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {trayOpen && (
          <div className="p-2.5 border-t border-[#E2E8F0] max-h-48 overflow-y-auto bg-[#F8FAFC]">
            {activeTrayItems.length === 0 ? (
              <div className="py-5 text-center text-xs text-[#94A3B8]">
                No candidates in {activeTrayStage}.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
                {activeTrayItems.map((item) => renderCard(item, activeTrayStage))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
