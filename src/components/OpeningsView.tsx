import { CustomSelect } from './CustomSelect';
import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { api, type ClientItem, type OpeningItem } from '../lib/api';
import {
  DIFFICULTY_LEVEL_OPTIONS,
  getOpeningStatusTone,
  HIRING_REASON_OPTIONS,
  isActiveOpeningStatus,
  isSafeHttpUrl,
  OPENING_STATUS_OPTIONS,
  PROFILE_CATEGORY_OPTIONS,
  WORKING_MODE_OPTIONS,
  type UserProfile,
} from '../shared/ats';
import { BulkImportControls } from './BulkImportControls';
import {
  ColumnFilterPopover,
  getColorfulChipTone,
  type FilterChipOption,
} from './ColumnFilterPopover';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';
import { EditModeToggle } from './EditModeToggle';

interface OpeningsViewProps {
  user: UserProfile;
  clients: ClientItem[];
  openings: OpeningItem[];
  team: UserProfile[];
  onMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface OpeningFormState {
  id: number | null;
  serialNo: string;
  clientId: string;
  status: string;
  profileName: string;
  profileCategory: string;
  hiringManager: string;
  headcount: string;
  hiringReason: string;
  difficultyLevel: string;
  positionLocation: string;
  workLocation: string;
  jobLocation: string;
  workMode: string;
  experienceBand: string;
  budgetText: string;
  budgetMaxLpa: string;
  requestDate: string;
  closingDate: string;
  statusChangeDate: string;
  requiredSkills: string;
  mustHaveSkills: string;
  softwareVersions: string;
  keywords: string;
  jdLink: string;
  interviewQuestionsLink: string;
  clientDiscussionLink: string;
  mailFormatLink: string;
  sampleResumes: string;
}

function emptyOpeningForm(defaultClientId: string): OpeningFormState {
  return {
    id: null,
    serialNo: '',
    clientId: defaultClientId,
    status: 'Working',
    profileName: '',
    profileCategory: '',
    hiringManager: '',
    headcount: '1',
    hiringReason: 'New Hiring',
    difficultyLevel: 'Moderate',
    positionLocation: '',
    workLocation: '',
    jobLocation: '',
    workMode: 'Hybrid',
    experienceBand: '',
    budgetText: '',
    budgetMaxLpa: '',
    requestDate: '',
    closingDate: '',
    statusChangeDate: '',
    requiredSkills: '',
    mustHaveSkills: '',
    softwareVersions: '',
    keywords: '',
    jdLink: '',
    interviewQuestionsLink: '',
    clientDiscussionLink: '',
    mailFormatLink: '',
    sampleResumes: '',
  };
}

function formFromOpening(o: OpeningItem): OpeningFormState {
  return {
    id: o.id,
    serialNo: o.serialNo !== null ? String(o.serialNo) : '',
    clientId: String(o.clientId),
    status: o.status || 'Working',
    profileName: o.profileName || '',
    profileCategory: o.profileCategory || '',
    hiringManager: o.hiringManager || '',
    headcount: String(o.headcount || 1),
    hiringReason: o.hiringReason || '',
    difficultyLevel: o.difficultyLevel || '',
    positionLocation: o.positionLocation || '',
    workLocation: o.workLocation || '',
    jobLocation: o.jobLocation || '',
    workMode: o.workMode || 'Hybrid',
    experienceBand: o.experienceBand || '',
    budgetText: o.budgetText || '',
    budgetMaxLpa: o.budgetMaxLpa !== null ? String(o.budgetMaxLpa) : '',
    requestDate: o.requestDate || '',
    closingDate: o.closingDate || '',
    statusChangeDate: o.statusChangeDate || '',
    requiredSkills: o.requiredSkills || '',
    mustHaveSkills: o.mustHaveSkills || '',
    softwareVersions: o.softwareVersions || '',
    keywords: o.keywords || '',
    jdLink: o.jdLink || '',
    interviewQuestionsLink: o.interviewQuestionsLink || '',
    clientDiscussionLink: o.clientDiscussionLink || '',
    mailFormatLink: o.mailFormatLink || '',
    sampleResumes: o.sampleResumes || '',
  };
}

function getDifficultyTone(level: string | null | undefined): string {
  const v = (level || '').trim().toLowerCase();
  if (v === 'difficult') return 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';
  if (v === 'moderate') return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
  if (v === 'easy') return 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]';
  return 'bg-[#F1F5F9] text-[#64748B] border-[#DDE3EA]';
}

function renderLinkOrChipList(raw: string | null | undefined, emptyLabel = '—') {
  if (!raw || !raw.trim()) {
    return <span className="text-xs text-[#64748B]">{emptyLabel}</span>;
  }
  const entries = raw
    .split(/[\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (entries.length === 0) {
    return <span className="text-xs text-[#64748B]">{emptyLabel}</span>;
  }

  return (
    <div className="space-y-1.5">
      {entries.map((entry, idx) => {
        if (isSafeHttpUrl(entry)) {
          return (
            <a
              key={`${idx}-${entry}`}
              href={entry}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1967D2] bg-[#E8F0FE] border border-[#BFDBFE] hover:bg-[#D2E3FC] rounded-md max-w-full break-all transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[320px]">{entry}</span>
            </a>
          );
        }
        return (
          <div
            key={`${idx}-${entry}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#334155] bg-[#F0F4F9] border border-[#DDE3EA] rounded-md max-w-full break-words"
          >
            <FileText className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <span>{entry}</span>
          </div>
        );
      })}
    </div>
  );
}

const PAGE_SIZES = [50, 100, 0] as const;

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
  const [clientsExpanded, setClientsExpanded] = useState(false);
  const [teamExpanded, setTeamExpanded] = useState(false);
  const [selectedOpeningId, setSelectedOpeningId] = useState<number | null>(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [clientFilter, setClientFilter] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [difficultyFilter, setDifficultyFilter] = useState<string[]>([]);
  const [reasonFilter, setReasonFilter] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState<number>(50);
  const [page, setPage] = useState<number>(1);

  // Client form
  const [clientName, setClientName] = useState('');
  const [clientLocation, setClientLocation] = useState('');
  const [clientNotes, setClientNotes] = useState('');

  // Opening add/edit form
  const [form, setForm] = useState<OpeningFormState>(() =>
    emptyOpeningForm(clients[0] ? String(clients[0].id) : ''),
  );
  const [saving, setSaving] = useState(false);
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

  const canEditOpenings = Boolean(user.permissions?.openings?.canEdit);
  const canManageRoles = Boolean(
    user.permissions?.admin?.canView && user.permissions?.admin?.canEdit,
  );

  const selectedOpening = useMemo(
    () => (selectedOpeningId !== null ? openings.find((o) => o.id === selectedOpeningId) ?? null : null),
    [openings, selectedOpeningId],
  );

  // KPIs across all openings
  const kpis = useMemo(() => {
    let active = 0;
    let onHold = 0;
    let deployed = 0;
    let replacedClosed = 0;
    let totalHeadcount = 0;
    for (const o of openings) {
      totalHeadcount += o.headcount || 1;
      if (isActiveOpeningStatus(o.status)) active += 1;
      else if (o.status === 'On Hold') onHold += 1;
      else if (o.status === 'Deployed' || o.status === 'Filled') deployed += 1;
      else if (o.status === 'Replaced' || o.status === 'Closed') replacedClosed += 1;
    }
    return {
      total: openings.length,
      totalHeadcount,
      active,
      onHold,
      deployed,
      replacedClosed,
    };
  }, [openings]);

  // Build colorful multi-select filter options with live counts
  const filterOptions = useMemo(() => {
    const countMap = (fn: (o: OpeningItem) => string) => {
      const m = new Map<string, number>();
      for (const o of openings) {
        const key = fn(o);
        m.set(key, (m.get(key) ?? 0) + 1);
      }
      return m;
    };

    const statusCounts = countMap((o) => o.status || 'Working');
    const orderedStatuses = [
      ...OPENING_STATUS_OPTIONS,
      ...Array.from(statusCounts.keys()).filter(
        (k) => !(OPENING_STATUS_OPTIONS as readonly string[]).includes(k),
      ),
    ];
    const statuses: FilterChipOption[] = orderedStatuses
      .filter((s) => (statusCounts.get(s) ?? 0) > 0 || (OPENING_STATUS_OPTIONS as readonly string[]).includes(s))
      .map((s) => ({
        value: s,
        label: s,
        count: statusCounts.get(s) ?? 0,
        toneClass: `${getOpeningStatusTone(s)} border`,
      }));

    const clientCounts = countMap((o) => o.clientName || 'Unknown');
    const clientOpts: FilterChipOption[] = Array.from(clientCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({
        value: name,
        label: name,
        count,
        toneClass: getColorfulChipTone(name),
      }));

    const catCounts = countMap((o) => o.profileCategory?.trim() || 'Unspecified');
    const categories: FilterChipOption[] = Array.from(catCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({
        value: name,
        label: name,
        count,
        toneClass: getColorfulChipTone(name),
      }));

    const diffCounts = countMap((o) => o.difficultyLevel?.trim() || 'Unspecified');
    const difficulties: FilterChipOption[] = Array.from(diffCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({
        value: name,
        label: name,
        count,
        toneClass: `${getDifficultyTone(name)} border`,
      }));

    const reasonCounts = countMap((o) => o.hiringReason?.trim() || 'Unspecified');
    const reasons: FilterChipOption[] = Array.from(reasonCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({
        value: name,
        label: name,
        count,
        toneClass: getColorfulChipTone(name),
      }));

    return { statuses, clientOpts, categories, difficulties, reasons };
  }, [openings]);

  const filteredOpenings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return openings.filter((o) => {
      if (statusFilter.length > 0 && !statusFilter.includes(o.status || 'Working')) return false;
      if (clientFilter.length > 0 && !clientFilter.includes(o.clientName || 'Unknown')) return false;
      if (
        categoryFilter.length > 0 &&
        !categoryFilter.includes(o.profileCategory?.trim() || 'Unspecified')
      ) {
        return false;
      }
      if (
        difficultyFilter.length > 0 &&
        !difficultyFilter.includes(o.difficultyLevel?.trim() || 'Unspecified')
      ) {
        return false;
      }
      if (
        reasonFilter.length > 0 &&
        !reasonFilter.includes(o.hiringReason?.trim() || 'Unspecified')
      ) {
        return false;
      }
      if (q) {
        const hay = [
          o.serialNo !== null ? `#${o.serialNo} ${o.serialNo}` : '',
          o.clientName,
          o.profileName,
          o.profileCategory,
          o.hiringManager,
          o.requiredSkills,
          o.mustHaveSkills,
          o.keywords,
          o.softwareVersions,
          o.positionLocation,
          o.workLocation,
          o.jobLocation,
          o.budgetText,
          o.experienceBand,
          o.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [openings, search, statusFilter, clientFilter, categoryFilter, difficultyFilter, reasonFilter]);

  const activeFilterCount =
    statusFilter.length +
    clientFilter.length +
    categoryFilter.length +
    difficultyFilter.length +
    reasonFilter.length +
    (search.trim() ? 1 : 0);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter([]);
    setClientFilter([]);
    setCategoryFilter([]);
    setDifficultyFilter([]);
    setReasonFilter([]);
    setPage(1);
  };

  const totalPages =
    pageSize === 0 ? 1 : Math.max(1, Math.ceil(filteredOpenings.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedOpenings =
    pageSize === 0
      ? filteredOpenings
      : filteredOpenings.slice((safePage - 1) * pageSize, safePage * pageSize);

  const openAddModal = () => {
    setForm(emptyOpeningForm(clients[0] ? String(clients[0].id) : ''));
    setShowOpeningModal(true);
  };

  const openEditModal = (o: OpeningItem) => {
    setForm(formFromOpening(o));
    setShowOpeningModal(true);
  };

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

  const handleSaveOpening = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClientId = form.clientId || (clients[0] ? String(clients[0].id) : '');
    if (!targetClientId || !form.profileName.trim()) return;
    setSaving(true);
    const payload = {
      serialNo: form.serialNo.trim() ? Number(form.serialNo.trim()) : null,
      clientId: Number(targetClientId),
      status: form.status || 'Working',
      profileName: form.profileName.trim(),
      profileCategory: form.profileCategory.trim() || null,
      hiringManager: form.hiringManager.trim() || null,
      headcount: Math.max(1, Number(form.headcount) || 1),
      hiringReason: form.hiringReason.trim() || null,
      difficultyLevel: form.difficultyLevel.trim() || null,
      positionLocation: form.positionLocation.trim() || null,
      workLocation: form.workLocation.trim() || null,
      jobLocation: form.jobLocation.trim() || form.workLocation.trim() || form.positionLocation.trim() || null,
      workMode: form.workMode || 'Hybrid',
      experienceBand: form.experienceBand.trim() || null,
      budgetText: form.budgetText.trim() || null,
      budgetMaxLpa: form.budgetMaxLpa.trim() ? Number(form.budgetMaxLpa.trim()) : null,
      requestDate: form.requestDate.trim() || null,
      closingDate: form.closingDate.trim() || null,
      statusChangeDate: form.statusChangeDate.trim() || null,
      requiredSkills: form.requiredSkills.trim() || null,
      mustHaveSkills: form.mustHaveSkills.trim() || null,
      softwareVersions: form.softwareVersions.trim() || null,
      keywords: form.keywords.trim() || null,
      jdLink: form.jdLink.trim() || null,
      interviewQuestionsLink: form.interviewQuestionsLink.trim() || null,
      clientDiscussionLink: form.clientDiscussionLink.trim() || null,
      mailFormatLink: form.mailFormatLink.trim() || null,
      sampleResumes: form.sampleResumes.trim() || null,
    };

    try {
      if (form.id !== null) {
        await api.updateOpening(form.id, payload);
        onNotify(`Updated "${payload.profileName}".`);
      } else {
        await api.createOpening(payload);
        onNotify(`Created "${payload.profileName}".`);
      }
      setShowOpeningModal(false);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save opening.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = (opening: OpeningItem, status: string) => {
    if (!status || status === opening.status) return;
    const tone =
      status === 'Closed' || status === 'Replaced'
        ? 'danger'
        : status === 'On Hold'
          ? 'warning'
          : 'info';
    setConfirmDialog({
      title: 'Confirm Opening Status Change',
      scopeLabel: `${opening.clientName} · ${opening.profileName}`,
      message: 'Are you sure you want to change the status of this requisition?',
      fromValue: opening.status,
      toValue: status,
      consequence:
        tone === 'danger'
          ? 'This moves the requisition out of the active hiring pipeline.'
          : 'Active KPI cards and pipeline views will update immediately.',
      tone,
      confirmLabel: 'Update Status',
      onConfirm: async () => {
        try {
          await api.updateOpening(opening.id, { status });
          onNotify(`Opening status updated to ${status}.`);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Status update failed.', 'error');
        }
      },
    });
  };

  const handleToggleRole = (member: UserProfile) => {
    const nextRole = member.role === 'admin' ? 'recruiter' : 'admin';
    setConfirmDialog({
      title: 'Confirm Role Change',
      scopeLabel: `${member.fullName} · ${member.email}`,
      message: `Change access role for ${member.fullName}?`,
      fromValue: member.role,
      toValue: nextRole,
      consequence:
        nextRole === 'admin'
          ? 'Admin users can manage team access, settings, and commercial records.'
          : 'Recruiter role restricts administrative configuration access.',
      tone: 'warning',
      confirmLabel: `Switch to ${nextRole === 'admin' ? 'Admin' : 'Recruiter'}`,
      onConfirm: async () => {
        try {
          await api.updateRole(member.id, nextRole);
          onNotify(`Updated ${member.fullName} to ${nextRole}.`);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to update role.', 'error');
        }
      },
    });
  };

  const updateFormField = <K extends keyof OpeningFormState>(key: K, val: OpeningFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const kpiCards = [
    {
      label: 'Total Requisitions',
      value: kpis.total,
      sub: `${kpis.totalHeadcount} positions`,
      tone: 'border-[#DDE3EA] bg-white text-[#0F172A]',
      onClick: () => resetFilters(),
    },
    {
      label: 'Active Pipeline',
      value: kpis.active,
      sub: 'Working / Will Start / JD / Offered',
      tone: 'border-[#BFDBFE] bg-[#F0F6FF] text-[#1967D2]',
      onClick: () => {
        setStatusFilter(['Working', 'Will Start', 'JD Awaited', 'Offered Yet to Join', 'Open']);
        setPage(1);
      },
    },
    {
      label: 'On Hold',
      value: kpis.onHold,
      sub: 'Paused mandates',
      tone: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
      onClick: () => {
        setStatusFilter(['On Hold']);
        setPage(1);
      },
    },
    {
      label: 'Deployed',
      value: kpis.deployed,
      sub: 'Successfully filled',
      tone: 'border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]',
      onClick: () => {
        setStatusFilter(['Deployed', 'Filled']);
        setPage(1);
      },
    },
    {
      label: 'Replaced / Closed',
      value: kpis.replacedClosed,
      sub: 'Historical closures',
      tone: 'border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]',
      onClick: () => {
        setStatusFilter(['Replaced', 'Closed']);
        setPage(1);
      },
    },
  ];

  const statusDropdownOptions = (current: string): string[] => {
    const base = [...OPENING_STATUS_OPTIONS] as string[];
    if (current && !base.includes(current)) base.push(current);
    return base;
  };

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-2.5">
      {/* Page Header */}
      <div className="shrink-0 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            Job Openings &amp; Requisitions
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Synced with the Openings + JD tracker: skills, must-haves, budgets, links, and hiring statuses across {clients.length} clients.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEditOpenings && (
            <EditModeToggle
              active={editMode}
              onToggle={() => setEditMode((v) => !v)}
              title={
                editMode
                  ? 'Lock inline status dropdowns'
                  : 'Enable inline status dropdown editing in the openings table'
              }
            />
          )}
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
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Opening</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {kpiCards.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={k.onClick}
            className={`text-left rounded-lg border px-3.5 py-2.5 transition-colors hover:border-[#1A73E8] cursor-pointer ${k.tone}`}
          >
            <div className="text-[11px] font-medium text-[#64748B] truncate">{k.label}</div>
            <div className="text-xl font-bold font-mono tabular-nums leading-tight mt-0.5">
              {k.value}
            </div>
            <div className="text-[10.5px] text-[#64748B] truncate mt-0.5">{k.sub}</div>
          </button>
        ))}
      </div>

      {/* Collapsible Clients Strip */}
      <section className="shrink-0 bg-white border border-[#DDE3EA] rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setClientsExpanded((v) => !v)}
          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F6F8FC] cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-[#0F172A]">Active Clients</span>
            <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
              {clients.length} accounts · click to {clientsExpanded ? 'collapse' : 'filter by client'}
            </span>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#64748B] transition-transform shrink-0 ${
              clientsExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
        {clientsExpanded && (
          <div className="border-t border-[#DDE3EA] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px bg-[#DDE3EA]">
            {clients.map((c) => {
              const clientOpenings = openings.filter((o) => o.clientId === c.id);
              const activeCnt = clientOpenings.filter((o) => isActiveOpeningStatus(o.status)).length;
              const isSelected = clientFilter.includes(c.name);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setClientFilter((prev) =>
                      prev.includes(c.name) ? prev.filter((x) => x !== c.name) : [...prev, c.name],
                    );
                    setPage(1);
                  }}
                  className={`text-left p-3 space-y-0.5 cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#E8F0FE]' : 'bg-white hover:bg-[#F6F8FC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[#0F172A] truncate">{c.name}</span>
                    <span className="text-[10.5px] font-mono tabular-nums text-[#1967D2] shrink-0">
                      {activeCnt}/{clientOpenings.length}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[#64748B] truncate">
                    {c.location || `${activeCnt} active openings`}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Openings + JD Table Card */}
      <section className="flex-1 min-h-[280px] lg:min-h-0 bg-white border border-[#DDE3EA] rounded-lg overflow-hidden flex flex-col">
        {/* Search & Filter Toolbar */}
        <div className="shrink-0 px-3.5 py-2.5 bg-[#F6F8FC]/60 border-b border-[#DDE3EA] flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search S.No., profile, client, skills, location..."
              className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-[#DDE3EA] rounded-md focus:outline-none focus:border-[#1A73E8]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569]">
              Status
              <ColumnFilterPopover
                title="Status"
                options={filterOptions.statuses}
                selected={statusFilter}
                onChange={(next) => {
                  setStatusFilter(next);
                  setPage(1);
                }}
              />
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569]">
              Client
              <ColumnFilterPopover
                title="Client"
                options={filterOptions.clientOpts}
                selected={clientFilter}
                onChange={(next) => {
                  setClientFilter(next);
                  setPage(1);
                }}
              />
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569]">
              Category
              <ColumnFilterPopover
                title="Profile Category"
                options={filterOptions.categories}
                selected={categoryFilter}
                onChange={(next) => {
                  setCategoryFilter(next);
                  setPage(1);
                }}
              />
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569]">
              Difficulty
              <ColumnFilterPopover
                title="Difficulty"
                options={filterOptions.difficulties}
                selected={difficultyFilter}
                onChange={(next) => {
                  setDifficultyFilter(next);
                  setPage(1);
                }}
                align="right"
              />
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569]">
              Reason
              <ColumnFilterPopover
                title="Hiring Reason"
                options={filterOptions.reasons}
                selected={reasonFilter}
                onChange={(next) => {
                  setReasonFilter(next);
                  setPage(1);
                }}
                align="right"
              />
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2 text-xs text-[#64748B]">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-medium text-[#1967D2] hover:underline cursor-pointer whitespace-nowrap"
              >
                Clear filters ({activeFilterCount})
              </button>
            )}
            <span className="font-mono tabular-nums text-[11.5px] whitespace-nowrap">
              {filteredOpenings.length} / {openings.length}
            </span>
          </div>
        </div>

        {/* High-Density Openings Table */}
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse min-w-[1160px]">
            <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
              <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                <th className="px-3 py-2.5 w-14">S.No.</th>
                <th className="px-3 py-2.5 w-40">Status</th>
                <th className="px-3 py-2.5">Client · Manager</th>
                <th className="px-3 py-2.5">Profile · Category</th>
                <th className="px-3 py-2.5">Count · Reason</th>
                <th className="px-3 py-2.5">Difficulty</th>
                <th className="px-3 py-2.5">Location (Pos / Work)</th>
                <th className="px-3 py-2.5">Exp · Budget</th>
                <th className="px-3 py-2.5">Request / Closing</th>
                <th className="px-3 py-2.5 text-right">Pipeline</th>
                <th className="px-4 py-2.5 text-right">JD / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E8EF]">
              {pagedOpenings.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-10 text-center text-xs text-[#64748B]">
                    No job openings match the active filters.
                  </td>
                </tr>
              ) : (
                pagedOpenings.map((o) => {
                  const hasJd = Boolean(
                    o.jdLink || o.interviewQuestionsLink || o.mustHaveSkills || o.clientDiscussionLink || o.sampleResumes,
                  );
                  return (
                    <tr
                      key={o.id}
                      onClick={() => setSelectedOpeningId(o.id)}
                      className="hover:bg-[#F0F6FF]/60 transition-colors cursor-pointer"
                    >
                      <td className="px-3 py-2.5 text-xs font-mono tabular-nums text-[#64748B]">
                        {o.serialNo ?? '—'}
                      </td>
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canEditOpenings && editMode ? (
                          <CustomSelect
                            aria-label={`Status for ${o.profileName}`}
                            value={o.status}
                            onChange={(e) => handleStatusChange(o, e.target.value)}
                            className={`h-7 px-2 text-[11.5px] font-medium border rounded-md cursor-pointer focus:outline-none ${getOpeningStatusTone(o.status)}`}
                          >
                            {statusDropdownOptions(o.status).map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </CustomSelect>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-md whitespace-nowrap ${getOpeningStatusTone(o.status)}`}
                          >
                            {o.status}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-xs font-semibold text-[#0F172A]">{o.clientName}</div>
                        <div className="text-[11px] text-[#64748B] truncate max-w-[160px]">
                          {o.hiringManager || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 max-w-[260px]">
                        <div className="text-xs font-medium text-[#0F172A] truncate" title={o.profileName}>
                          {o.profileName}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {o.profileCategory ? (
                            <span className="text-[10.5px] font-medium text-[#475569] bg-[#F1F5F9] px-1.5 py-0.5 rounded truncate max-w-[140px]">
                              {o.profileCategory}
                            </span>
                          ) : null}
                          {o.mustHaveSkills ? (
                            <span className="text-[10.5px] text-[#64748B] truncate max-w-[120px]" title={o.mustHaveSkills}>
                              {o.mustHaveSkills}
                            </span>
                          ) : o.requiredSkills ? (
                            <span className="text-[10.5px] text-[#64748B] truncate max-w-[120px]" title={o.requiredSkills}>
                              {o.requiredSkills}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="text-xs font-mono tabular-nums font-semibold text-[#0F172A]">
                          {o.headcount}
                        </div>
                        <div className="text-[10.5px] text-[#64748B]">
                          {o.hiringReason || (o.replacementForEmployeeId ? 'Replacement' : '—')}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {o.difficultyLevel ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[10.5px] font-medium border rounded-md ${getDifficultyTone(o.difficultyLevel)}`}
                          >
                            {o.difficultyLevel}
                          </span>
                        ) : (
                          <span className="text-xs text-[#64748B]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 max-w-[175px]">
                        <div className="text-xs text-[#334155] truncate" title={o.jobLocation || o.workLocation || o.positionLocation || ''}>
                          {o.workLocation || o.jobLocation || o.positionLocation || '—'}
                        </div>
                        <div className="text-[10.5px] text-[#64748B] truncate">
                          {o.positionLocation && o.positionLocation !== o.workLocation
                            ? `Pos: ${o.positionLocation}`
                            : o.workMode || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 max-w-[155px]">
                        <div className="text-xs text-[#334155] truncate">
                          {o.experienceBand || '—'}
                        </div>
                        <div
                          className="text-[11px] font-mono tabular-nums text-[#0F766E] truncate"
                          title={o.budgetText || ''}
                        >
                          {o.budgetText
                            ? o.budgetText.split('\n')[0]
                            : o.budgetMaxLpa !== null
                              ? `${o.budgetMaxLpa} LPA`
                              : '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-[11px] font-mono tabular-nums text-[#475569]">
                        <div>{o.requestDate || '—'}</div>
                        <div className="text-[#64748B]">{o.closingDate || o.statusChangeDate || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap text-xs font-mono tabular-nums text-[#475569]">
                        {o.candidateCount} / <span className="text-[#15803D]">{o.joinedCount}</span>
                      </td>
                      <td
                        className="px-4 py-2.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOpeningId(o.id)}
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded-md cursor-pointer transition-colors ${
                              hasJd
                                ? 'text-[#1967D2] bg-[#E8F0FE] border-[#BFDBFE] hover:bg-[#D2E3FC]'
                                : 'text-[#475569] bg-white border-[#DDE3EA] hover:bg-[#F0F4F9]'
                            }`}
                          >
                            <FileText className="w-3 h-3" />
                            <span>{hasJd ? 'JD & Info' : 'Details'}</span>
                          </button>
                          {canEditOpenings && (
                            <button
                              type="button"
                              onClick={() => openEditModal(o)}
                              title="Edit opening"
                              aria-label={`Edit ${o.profileName}`}
                              className="p-1 text-[#64748B] hover:text-[#1967D2] hover:bg-[#E8F0FE] rounded-md cursor-pointer transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="shrink-0 px-4 py-2 bg-[#F6F8FC] border-t border-[#DDE3EA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <CustomSelect
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 px-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
            >
              {PAGE_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz === 0 ? 'All' : sz}
                </option>
              ))}
            </CustomSelect>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono tabular-nums text-[11.5px]">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 border border-[#DDE3EA] bg-white rounded-md disabled:opacity-40 hover:bg-[#F0F4F9] cursor-pointer"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 border border-[#DDE3EA] bg-white rounded-md disabled:opacity-40 hover:bg-[#F0F4F9] cursor-pointer"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Admin Team Access (compact collapsible footer bar so table keeps full height) */}
      {canManageRoles && (
        <section className="shrink-0 bg-white border border-[#DDE3EA] rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setTeamExpanded((v) => !v)}
            className="w-full px-4 py-2 flex items-center justify-between gap-3 hover:bg-[#F6F8FC] cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-[#0F172A]">Team Access &amp; Roles</span>
              <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                {team.length} members · click to {teamExpanded ? 'collapse' : 'manage quick roles'}
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#64748B] transition-transform shrink-0 ${
                teamExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
          {teamExpanded && (
            <div className="border-t border-[#DDE3EA] max-h-56 overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                    <th className="px-5 py-2">Member</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Role</th>
                    <th className="px-5 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E8EF]">
                  {team.map((m) => (
                    <tr key={m.id} className="h-10">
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
                            className="text-xs font-medium text-[#1967D2] hover:underline cursor-pointer"
                          >
                            Switch to {m.role === 'admin' ? 'Recruiter' : 'Admin'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Slide-over Opening Details & JD Drawer */}
      {selectedOpening && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/30"
          onClick={() => setSelectedOpeningId(null)}
        >
          <aside
            role="dialog"
            aria-label={`Details for ${selectedOpening.profileName}`}
            className="w-full max-w-xl h-full bg-white border-l border-[#DDE3EA] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedOpening.serialNo !== null && (
                    <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                      S.No. #{selectedOpening.serialNo}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-md ${getOpeningStatusTone(selectedOpening.status)}`}
                  >
                    {selectedOpening.status}
                  </span>
                  {selectedOpening.difficultyLevel && (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-md ${getDifficultyTone(selectedOpening.difficultyLevel)}`}
                    >
                      {selectedOpening.difficultyLevel}
                    </span>
                  )}
                </div>
                <h2 className="text-base font-semibold text-[#0F172A] leading-snug">
                  {selectedOpening.profileName}
                </h2>
                <div className="text-xs text-[#475569]">
                  <span className="font-semibold text-[#0F172A]">{selectedOpening.clientName}</span>
                  {selectedOpening.hiringManager ? ` · ${selectedOpening.hiringManager}` : ''}
                  {selectedOpening.profileCategory ? ` · ${selectedOpening.profileCategory}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {canEditOpenings && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedOpening)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1967D2] bg-[#E8F0FE] border border-[#BFDBFE] hover:bg-[#D2E3FC] rounded-md cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedOpeningId(null)}
                  className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-md cursor-pointer"
                  aria-label="Close drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Summary Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#EEF9FA] border border-[#CFF0F3]">
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Position Count</div>
                  <div className="font-semibold font-mono tabular-nums text-[#0F172A] mt-0.5">
                    {selectedOpening.headcount}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Hiring Reason</div>
                  <div className="font-medium text-[#0F172A] mt-0.5">
                    {selectedOpening.hiringReason || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Pipeline / Joined</div>
                  <div className="font-mono tabular-nums font-medium text-[#0F172A] mt-0.5">
                    {selectedOpening.candidateCount} /{' '}
                    <span className="text-[#15803D]">{selectedOpening.joinedCount}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Position Location</div>
                  <div className="font-medium text-[#0F172A] mt-0.5">
                    {selectedOpening.positionLocation || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Work Location</div>
                  <div className="font-medium text-[#0F172A] mt-0.5">
                    {selectedOpening.workLocation || selectedOpening.jobLocation || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Work Mode</div>
                  <div className="font-medium text-[#0F172A] mt-0.5">
                    {selectedOpening.workMode || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Experience Band</div>
                  <div className="font-medium text-[#0F172A] mt-0.5">
                    {selectedOpening.experienceBand || '—'}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10.5px] text-[#64748B]">Budget</div>
                  <div className="font-mono text-[#0F766E] whitespace-pre-wrap mt-0.5">
                    {selectedOpening.budgetText ||
                      (selectedOpening.budgetMaxLpa !== null
                        ? `${selectedOpening.budgetMaxLpa} LPA`
                        : '—')}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Request Date</div>
                  <div className="font-mono text-[#334155] mt-0.5">
                    {selectedOpening.requestDate || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Closing Date</div>
                  <div className="font-mono text-[#334155] mt-0.5">
                    {selectedOpening.closingDate || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#64748B]">Replace / Hold / Closed</div>
                  <div className="font-mono text-[#334155] mt-0.5">
                    {selectedOpening.statusChangeDate || '—'}
                  </div>
                </div>
              </div>

              {/* Skills */}
              <div className="space-y-3 p-3.5 rounded-xl bg-[#F2F3FF] border border-[#DFE2FE]">
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1.5">
                    Must-Have Skills
                  </h3>
                  {selectedOpening.mustHaveSkills ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedOpening.mustHaveSkills
                        .split(/[,;\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .map((s, i) => (
                          <span
                            key={`${i}-${s}`}
                            className="px-2 py-0.5 text-[11px] font-medium bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] rounded-md"
                          >
                            {s}
                          </span>
                        ))}
                    </div>
                  ) : (
                    <span className="text-[#64748B]">—</span>
                  )}
                </div>

                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1.5">
                    Skill Sets (1–10)
                  </h3>
                  {selectedOpening.requiredSkills ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedOpening.requiredSkills
                        .split(/[,;\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .map((s, i) => (
                          <span
                            key={`${i}-${s}`}
                            className="px-2 py-0.5 text-[11px] font-medium bg-[#E8F0FE] text-[#1967D2] border border-[#BFDBFE] rounded-md"
                          >
                            {s}
                          </span>
                        ))}
                    </div>
                  ) : (
                    <span className="text-[#64748B]">—</span>
                  )}
                </div>

                {(selectedOpening.softwareVersions || selectedOpening.keywords) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1">
                        Software / Versions
                      </h3>
                      <p className="text-[#334155] whitespace-pre-wrap">
                        {selectedOpening.softwareVersions || '—'}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1">
                        Search Keywords
                      </h3>
                      <p className="text-[#334155] whitespace-pre-wrap">
                        {selectedOpening.keywords || '—'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Links & References */}
              <div className="space-y-3 p-3.5 rounded-xl bg-[#F4F6F8] border border-[#E2E6EC]">
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1.5">
                    JD Link / Document
                  </h3>
                  {renderLinkOrChipList(selectedOpening.jdLink)}
                </div>
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1.5">
                    Interview Questions
                  </h3>
                  {renderLinkOrChipList(selectedOpening.interviewQuestionsLink)}
                </div>
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1.5">
                    Client Discussion Link
                  </h3>
                  {renderLinkOrChipList(selectedOpening.clientDiscussionLink)}
                </div>
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1.5">
                    Mail Sharing Format
                  </h3>
                  {renderLinkOrChipList(selectedOpening.mailFormatLink)}
                </div>
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] mb-1.5">
                    Sample Resumes (1–4)
                  </h3>
                  {renderLinkOrChipList(selectedOpening.sampleResumes)}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Client Modal */}
      {showClientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/40 backdrop-blur-[1px]">
          <div className="w-full max-w-md bg-white border border-[#DDE3EA] rounded-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">Add Client</h3>
              <button onClick={() => setShowClientModal(false)} className="text-[#64748B] hover:text-[#0F172A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClient} className="p-5 space-y-3">
              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-3.5 space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Client Name *</label>
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Location</label>
                  <input
                    value={clientLocation}
                    onChange={(e) => setClientLocation(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Account Notes</label>
                  <textarea
                    rows={2}
                    value={clientNotes}
                    onChange={(e) => setClientNotes(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowClientModal(false)}
                  className="px-3 py-1.5 text-xs text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-md cursor-pointer"
                >
                  Save Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Opening Modal */}
      {showOpeningModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0F172A]/35">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-white border border-[#DDE3EA] rounded-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {form.id !== null ? 'Edit Opening & JD Details' : 'Add Opening & JD'}
              </h3>
              <button onClick={() => setShowOpeningModal(false)} className="text-[#64748B] hover:text-[#0F172A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOpening} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-xl bg-[#F0F6FF] border border-[#DCEAFE] p-4">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#1557B0] mb-3">
                1. Role &amp; Requisition Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Client *</label>
                  <CustomSelect
                    required
                    value={form.clientId}
                    onChange={(e) => updateFormField('clientId', e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Status</label>
                  <CustomSelect
                    value={form.status}
                    onChange={(e) => updateFormField('status', e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {statusDropdownOptions(form.status).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">S.No.</label>
                  <input
                    type="number"
                    min="1"
                    value={form.serialNo}
                    onChange={(e) => updateFormField('serialNo', e.target.value)}
                    placeholder="Optional"
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Profile / Role Name *</label>
                  <input
                    required
                    value={form.profileName}
                    onChange={(e) => updateFormField('profileName', e.target.value)}
                    placeholder="e.g. Sr. Data Engineer (Azure)"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Profile Category</label>
                  <CustomSelect
                    value={form.profileCategory}
                    onChange={(e) => updateFormField('profileCategory', e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    <option value="">Select category...</option>
                    {PROFILE_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Hiring Manager</label>
                  <input
                    value={form.hiringManager}
                    onChange={(e) => updateFormField('hiringManager', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Hiring Reason</label>
                  <CustomSelect
                    value={form.hiringReason}
                    onChange={(e) => updateFormField('hiringReason', e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    <option value="">Select...</option>
                    {HIRING_REASON_OPTIONS.map((hr) => (
                      <option key={hr} value={hr}>
                        {hr}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Difficulty Level</label>
                  <CustomSelect
                    value={form.difficultyLevel}
                    onChange={(e) => updateFormField('difficultyLevel', e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    <option value="">Select...</option>
                    {DIFFICULTY_LEVEL_OPTIONS.map((dl) => (
                      <option key={dl} value={dl}>
                        {dl}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Position Count</label>
                  <input
                    type="number"
                    min="1"
                    value={form.headcount}
                    onChange={(e) => updateFormField('headcount', e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Position Location</label>
                  <input
                    value={form.positionLocation}
                    onChange={(e) => updateFormField('positionLocation', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Work Location</label>
                  <input
                    value={form.workLocation}
                    onChange={(e) => updateFormField('workLocation', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Work Mode</label>
                  <CustomSelect
                    value={form.workMode}
                    onChange={(e) => updateFormField('workMode', e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {WORKING_MODE_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Experience Band</label>
                  <input
                    value={form.experienceBand}
                    onChange={(e) => updateFormField('experienceBand', e.target.value)}
                    placeholder="e.g. 5-8 Years"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Max Budget (LPA)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={form.budgetMaxLpa}
                    onChange={(e) => updateFormField('budgetMaxLpa', e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Budget Band / Notes</label>
                  <textarea
                    rows={2}
                    value={form.budgetText}
                    onChange={(e) => updateFormField('budgetText', e.target.value)}
                    placeholder="e.g. (3-5 Yrs) - 12 LPA / (5-8 Yrs) - 18 LPA"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Request Date</label>
                  <input
                    value={form.requestDate}
                    onChange={(e) => updateFormField('requestDate', e.target.value)}
                    placeholder="e.g. 12 Jan 2025"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Closing Date</label>
                  <input
                    value={form.closingDate}
                    onChange={(e) => updateFormField('closingDate', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Replace / Hold / Closed Date</label>
                  <input
                    value={form.statusChangeDate}
                    onChange={(e) => updateFormField('statusChangeDate', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>
              </div>

              <div className="rounded-xl bg-[#F2F3FF] border border-[#DFE2FE] p-4">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#3730A3] mb-3">
                2. Skills, Links &amp; Reference Material
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Must-Have Skills</label>
                  <input
                    value={form.mustHaveSkills}
                    onChange={(e) => updateFormField('mustHaveSkills', e.target.value)}
                    placeholder="Comma separated"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Skill Sets (1–10)</label>
                  <input
                    value={form.requiredSkills}
                    onChange={(e) => updateFormField('requiredSkills', e.target.value)}
                    placeholder="Comma separated"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Software / Versions</label>
                  <input
                    value={form.softwareVersions}
                    onChange={(e) => updateFormField('softwareVersions', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Keywords</label>
                  <input
                    value={form.keywords}
                    onChange={(e) => updateFormField('keywords', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">JD Link / Filename</label>
                  <input
                    value={form.jdLink}
                    onChange={(e) => updateFormField('jdLink', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Client Discussion Link</label>
                  <input
                    value={form.clientDiscussionLink}
                    onChange={(e) => updateFormField('clientDiscussionLink', e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Interview Questions Link(s)</label>
                  <textarea
                    rows={2}
                    value={form.interviewQuestionsLink}
                    onChange={(e) => updateFormField('interviewQuestionsLink', e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Mail Format Link</label>
                  <textarea
                    rows={2}
                    value={form.mailFormatLink}
                    onChange={(e) => updateFormField('mailFormatLink', e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Sample Resumes (one per line)</label>
                  <textarea
                    rows={2}
                    value={form.sampleResumes}
                    onChange={(e) => updateFormField('sampleResumes', e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>
              </div>

              <div className="pt-3 border-t border-[#DDE3EA] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowOpeningModal(false)}
                  className="px-3.5 py-1.5 text-xs text-[#334155] border border-[#DDE3EA] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-md cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : form.id !== null ? 'Save Changes' : 'Create Opening'}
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
