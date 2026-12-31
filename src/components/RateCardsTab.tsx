import { CustomSelect } from './CustomSelect';
import { useMemo, useState } from 'react';
import { api, type RateCardItem } from '../lib/api';
import {
  EXP_SLABS,
  computeRateCardMetrics,
  formatInr,
  formatLpa,
  getExpSlabTone,
} from '../shared/rbac';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { BulkImportControls } from './BulkImportControls';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';

interface RateCardsTabProps {
  rateCards: RateCardItem[];
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  onMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function RateCardsTab({
  rateCards,
  canEdit,
  canDelete,
  canExport,
  onMutated,
  onNotify,
}: RateCardsTabProps) {
  const [clientFilter, setClientFilter] = useState('All');
  const [skillFilter, setSkillFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Side-by-side comparison state
  const clientOptions = useMemo(
    () => Array.from(new Set(rateCards.map((r) => r.clientName))).sort(),
    [rateCards],
  );
  const skillOptions = useMemo(
    () => Array.from(new Set(rateCards.map((r) => r.skillSet))).sort(),
    [rateCards],
  );

  const [cmpClientA, setCmpClientA] = useState<string>('BCG');
  const [cmpSkillA, setCmpSkillA] = useState<string>('');
  const [cmpClientB, setCmpClientB] = useState<string>('CNH');
  const [cmpSkillB, setCmpSkillB] = useState<string>('');

  const [hoveredSlab, setHoveredSlab] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RateCardItem | null>(null);
  const [formClient, setFormClient] = useState('CNH');
  const [formSkill, setFormSkill] = useState('');
  const [formSlab, setFormSlab] = useState<string>('5-8');
  const [formRate, setFormRate] = useState('12000');
  const [formDays, setFormDays] = useState('264');
  const [formBudget, setFormBudget] = useState('14.5');
  const [formNotes, setFormNotes] = useState('');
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

  const effectiveClientA = clientOptions.includes(cmpClientA) ? cmpClientA : clientOptions[0] || '';
  const effectiveClientB = clientOptions.includes(cmpClientB)
    ? cmpClientB
    : clientOptions[1] || clientOptions[0] || '';

  const skillsForA = useMemo(
    () => Array.from(new Set(rateCards.filter((r) => r.clientName === effectiveClientA).map((r) => r.skillSet))),
    [rateCards, effectiveClientA],
  );
  const skillsForB = useMemo(
    () => Array.from(new Set(rateCards.filter((r) => r.clientName === effectiveClientB).map((r) => r.skillSet))),
    [rateCards, effectiveClientB],
  );

  const effectiveSkillA = skillsForA.includes(cmpSkillA) ? cmpSkillA : skillsForA[0] || '';
  const effectiveSkillB = skillsForB.includes(cmpSkillB) ? cmpSkillB : skillsForB[0] || '';

  const compareRowsA = useMemo(() => {
    const map = new Map<string, RateCardItem>();
    rateCards
      .filter((r) => r.clientName === effectiveClientA && r.skillSet === effectiveSkillA)
      .forEach((r) => map.set(r.expSlab, r));
    return map;
  }, [rateCards, effectiveClientA, effectiveSkillA]);

  const compareRowsB = useMemo(() => {
    const map = new Map<string, RateCardItem>();
    rateCards
      .filter((r) => r.clientName === effectiveClientB && r.skillSet === effectiveSkillB)
      .forEach((r) => map.set(r.expSlab, r));
    return map;
  }, [rateCards, effectiveClientB, effectiveSkillB]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rateCards.filter((r) => {
      if (clientFilter !== 'All' && r.clientName !== clientFilter) return false;
      if (skillFilter !== 'All' && r.skillSet !== skillFilter) return false;
      if (q) {
        const hay = `${r.clientName} ${r.skillSet} ${r.expSlab} ${r.dailyRateInr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rateCards, clientFilter, skillFilter, search]);

  const chartMax = useMemo(() => {
    let max = 10;
    for (const slab of EXP_SLABS) {
      const a = compareRowsA.get(slab)?.billAnnualLpa ?? 0;
      const b = compareRowsB.get(slab)?.billAnnualLpa ?? 0;
      if (a > max) max = a;
      if (b > max) max = b;
    }
    return Math.ceil(max / 10) * 10 || 50;
  }, [compareRowsA, compareRowsB]);

  const openAdd = () => {
    setEditing(null);
    setFormClient(clientFilter !== 'All' ? clientFilter : clientOptions[0] || 'CNH');
    setFormSkill('');
    setFormSlab('5-8');
    setFormRate('12000');
    setFormDays('264');
    setFormBudget('14.5');
    setFormNotes('');
    setModalOpen(true);
  };

  const openEdit = (item: RateCardItem) => {
    setEditing(item);
    setFormClient(item.clientName);
    setFormSkill(item.skillSet);
    setFormSlab(item.expSlab);
    setFormRate(String(item.dailyRateInr));
    setFormDays(String(item.billableDaysPerYear || 264));
    setFormBudget(String(item.budgetLpa));
    setFormNotes(item.notes || '');
    setModalOpen(true);
  };

  const liveCalc = computeRateCardMetrics(
    Number(formRate) || 0,
    Number(formDays) || 264,
    Number(formBudget) || 0,
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        clientName: formClient.trim(),
        skillSet: formSkill.trim(),
        expSlab: formSlab,
        dailyRateInr: Number(formRate),
        billableDaysPerYear: Number(formDays) || 264,
        budgetLpa: Number(formBudget),
        notes: formNotes.trim() || null,
      };
      if (editing) {
        await api.updateRateCard(editing.id, payload);
        onNotify(`Updated rate card for ${payload.clientName} (${payload.expSlab}).`);
      } else {
        await api.createRateCard(payload);
        onNotify(`Added rate card for ${payload.clientName} (${payload.expSlab}).`);
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save rate card.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (item: RateCardItem) => {
    setConfirmDialog({
      title: 'Delete Rate Card?',
      scopeLabel: `${item.clientName} · ${item.skillSet}`,
      message: `Permanently remove the ${item.expSlab} Years rate card (₹${formatInr(item.dailyRateInr)}/day)?`,
      fromValue: `${item.expSlab} · ₹${formatInr(item.dailyRateInr)}`,
      toValue: 'Deleted',
      consequence: 'Existing deployments linked to this rate card will retain their saved values.',
      tone: 'danger',
      confirmLabel: 'Delete Rate Card',
      onConfirm: async () => {
        try {
          await api.deleteRateCard(item.id);
          onNotify('Rate card deleted.');
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const handleExport = async () => {
    try {
      await api.downloadRateCardsCsv();
      onNotify('Rate Cards CSV downloaded.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
      {/* Left: Master Rate Cards Table */}
      <section className="xl:col-span-8 min-h-[300px] xl:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
        <div className="p-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center gap-2.5 shrink-0">
          <CustomSelect
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="h-8 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155]"
          >
            <option value="All">All Clients</option>
            {clientOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </CustomSelect>

          <CustomSelect
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="h-8 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] max-w-[200px]"
          >
            <option value="All">All Skills</option>
            {skillOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </CustomSelect>

          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search skill, client, or slab..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <BulkImportControls
              moduleKey="rate_cards"
              canEdit={canEdit}
              onImported={onMutated}
              onExportCsv={canExport ? handleExport : undefined}
              compact
            />
            {canEdit && (
              <button
                onClick={openAdd}
                className="h-8 px-3 inline-flex items-center gap-1 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA] sticky top-0 z-10">
              <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                <th className="px-3 py-2.5 text-right w-10">#</th>
                <th className="px-3 py-2.5">Client</th>
                <th className="px-3 py-2.5">Skill Sets</th>
                <th className="px-3 py-2.5 text-center">Exp Slab</th>
                <th className="px-3 py-2.5 text-right">Daily Rate (₹)</th>
                <th className="px-3 py-2.5 text-right">Budget (L)</th>
                <th className="px-3 py-2.5 text-right">Bill Yr (L)</th>
                <th className="px-3 py-2.5 text-right">Margin (L)</th>
                <th className="px-3 py-2.5 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-xs text-[#64748B]">
                    No rate cards match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const selected = r.id === selectedId;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => {
                        setSelectedId(r.id);
                        if (canEdit) openEdit(r);
                      }}
                      className={`h-10 transition-colors cursor-pointer ${
                        selected ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#94A3B8]">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 text-xs font-semibold text-[#0F172A] whitespace-nowrap">
                        {r.clientName}
                      </td>
                      <td className="px-3 py-2 text-xs text-[#334155] max-w-[260px] truncate">
                        {r.skillSet}
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center min-w-[44px] px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-semibold ${getExpSlabTone(
                            r.expSlab,
                          )}`}
                        >
                          {r.expSlab}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-end min-w-[68px] px-2.5 py-0.5 rounded-md text-xs font-mono tabular-nums font-semibold ${getExpSlabTone(
                            r.expSlab,
                          )}`}
                        >
                          {formatInr(r.dailyRateInr)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#334155] whitespace-nowrap">
                        {formatLpa(r.budgetLpa)}
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums font-medium text-[#B45309] whitespace-nowrap">
                        {formatLpa(r.billAnnualLpa)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right text-xs font-mono tabular-nums font-semibold whitespace-nowrap ${
                          r.marginLpa >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatLpa(r.marginLpa)}
                      </td>
                      <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#475569] whitespace-nowrap">
                        {r.marginPct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#64748B] shrink-0">
          <span className="font-mono tabular-nums">{filtered.length} rate slabs shown</span>
          <span>Bill (Yr) = Daily Rate × 264 billable days ÷ 1,00,000</span>
        </div>
      </section>

      {/* Right: Side-by-Side Comparison + Rate Benchmark Bar Chart */}
      <div className="xl:col-span-4 xl:min-h-0 xl:overflow-y-auto space-y-4 pr-0.5">
        {/* Comparison Card A */}
        <ComparisonCard
          title="Benchmark A"
          accent="#1D4ED8"
          client={effectiveClientA}
          skill={effectiveSkillA}
          clients={clientOptions}
          skills={skillsForA}
          rowsMap={compareRowsA}
          onClientChange={(c) => {
            setCmpClientA(c);
            setCmpSkillA('');
          }}
          onSkillChange={setCmpSkillA}
        />

        {/* Comparison Card B */}
        <ComparisonCard
          title="Benchmark B"
          accent="#6D28D9"
          client={effectiveClientB}
          skill={effectiveSkillB}
          clients={clientOptions}
          skills={skillsForB}
          rowsMap={compareRowsB}
          onClientChange={(c) => {
            setCmpClientB(c);
            setCmpSkillB('');
          }}
          onSkillChange={setCmpSkillB}
        />

        {/* Grouped SVG Rate Benchmark Chart */}
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#0F172A]">
              Rate Benchmark: {effectiveClientA || 'A'} vs {effectiveClientB || 'B'}
            </h3>
            <span className="text-[11px] font-mono text-[#64748B]">₹ Lakhs / Yr</span>
          </div>

          <div className="relative">
            <svg viewBox="0 0 360 190" className="w-full h-auto overflow-visible">
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const y = 152 - frac * 124;
                const val = Math.round(chartMax * frac);
                return (
                  <g key={frac}>
                    <line
                      x1="34"
                      x2="352"
                      y1={y}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={frac === 0 ? undefined : '2 2'}
                    />
                    <text
                      x="28"
                      y={y + 3}
                      textAnchor="end"
                      fontSize="9"
                      fill="#64748B"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {EXP_SLABS.map((slab, idx) => {
                const aVal = compareRowsA.get(slab)?.billAnnualLpa ?? 0;
                const bVal = compareRowsB.get(slab)?.billAnnualLpa ?? 0;
                const groupX = 48 + idx * 62;
                const barW = 20;
                const aH = Math.max(0, (aVal / chartMax) * 124);
                const bH = Math.max(0, (bVal / chartMax) * 124);
                const isHover = hoveredSlab === slab;

                return (
                  <g
                    key={slab}
                    onMouseEnter={() => setHoveredSlab(slab)}
                    onMouseLeave={() => setHoveredSlab(null)}
                    className="cursor-pointer"
                  >
                    {isHover && (
                      <rect
                        x={groupX - 4}
                        y={20}
                        width={barW * 2 + 12}
                        height={132}
                        rx="4"
                        fill="#F1F5F9"
                      />
                    )}
                    <rect
                      x={groupX}
                      y={152 - aH}
                      width={barW}
                      height={aH}
                      rx="3"
                      fill="#1D4ED8"
                    />
                    <rect
                      x={groupX + barW + 4}
                      y={152 - bH}
                      width={barW}
                      height={bH}
                      rx="3"
                      fill="#6D28D9"
                    />
                    {aVal > 0 && (
                      <text
                        x={groupX + barW / 2}
                        y={148 - aH}
                        textAnchor="middle"
                        fontSize="8"
                        fill="#1D4ED8"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {aVal.toFixed(1)}
                      </text>
                    )}
                    {bVal > 0 && (
                      <text
                        x={groupX + barW + 4 + barW / 2}
                        y={148 - bH}
                        textAnchor="middle"
                        fontSize="8"
                        fill="#6D28D9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {bVal.toFixed(1)}
                      </text>
                    )}
                    <text
                      x={groupX + barW + 2}
                      y={169}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#334155"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {slab}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#475569] pt-1 border-t border-[#F1F5F9]">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]" />
                {effectiveClientA || 'Client A'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#6D28D9]" />
                {effectiveClientB || 'Client B'}
              </span>
            </div>
            {hoveredSlab && (
              <span className="font-mono tabular-nums text-[#0F172A]">
                Δ{' '}
                {(
                  (compareRowsB.get(hoveredSlab)?.billAnnualLpa ?? 0) -
                  (compareRowsA.get(hoveredSlab)?.billAnnualLpa ?? 0)
                ).toFixed(2)}
                L
              </span>
            )}
          </div>
        </section>
      </div>

      {/* Add/Edit Rate Card Modal with Auto-Margin Calculator */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F172A]/40 backdrop-blur-[1px]">
          <div className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-white border border-[#DDE3EA] rounded-xl shadow-2xl overflow-hidden">
            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {editing ? 'Edit Rate Card & Margin' : 'Add Rate Card'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-[#64748B] hover:text-[#0F172A] shrink-0 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              <div className="rounded-xl bg-[#F0F6FF] border border-[#DCEAFE] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Client *</label>
                  <input
                    required
                    value={formClient}
                    onChange={(e) => setFormClient(e.target.value)}
                    placeholder="e.g. CNH, BCG"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Exp Slab *</label>
                  <CustomSelect
                    value={formSlab}
                    onChange={(e) => setFormSlab(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {EXP_SLABS.map((s) => (
                      <option key={s} value={s}>
                        {s} Years
                      </option>
                    ))}
                  </CustomSelect>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Skill Set *</label>
                  <input
                    required
                    value={formSkill}
                    onChange={(e) => setFormSkill(e.target.value)}
                    placeholder="e.g. .Net Core, Angular, SQL Server"
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>

              {/* Calculator Inputs */}
              <div className="rounded-xl bg-[#F2F3FF] border border-[#DFE2FE] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Daily Rate (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={formRate}
                    onChange={(e) => setFormRate(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Billable Days/Yr
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="366"
                    value={formDays}
                    onChange={(e) => setFormDays(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Budget (LPA) *
                  </label>
                  <input
                    required
                    type="number"
                    step="0.1"
                    min="0"
                    value={formBudget}
                    onChange={(e) => setFormBudget(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                </div>
              </div>

              {/* Live Auto-Calculated Margin Preview */}
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3.5 grid grid-cols-4 gap-3 text-center">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#92400E]">Monthly Bill</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#0F172A] mt-0.5">
                    ₹{formatInr(liveCalc.monthlyBillingInr)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#92400E]">Bill (Yr)</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#B45309] mt-0.5">
                    {formatLpa(liveCalc.billAnnualLpa)} L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#92400E]">Margin (Yr)</div>
                  <div
                    className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${
                      liveCalc.marginLpa >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatLpa(liveCalc.marginLpa)} L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#92400E]">Margin %</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#0F172A] mt-0.5">
                    {liveCalc.marginPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-3">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">Notes</label>
                <input
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Optional commercial notes"
                  className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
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
                    {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Rate Card'}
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

function ComparisonCard({
  title,
  accent,
  client,
  skill,
  clients,
  skills,
  rowsMap,
  onClientChange,
  onSkillChange,
}: {
  title: string;
  accent: string;
  client: string;
  skill: string;
  clients: string[];
  skills: string[];
  rowsMap: Map<string, RateCardItem>;
  onClientChange: (c: string) => void;
  onSkillChange: (s: string) => void;
}) {
  return (
    <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
      <div className="p-3 border-b border-[#E2E8F0] flex items-center gap-2">
        <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: accent }} />
        <CustomSelect
          aria-label={`${title} client`}
          value={client}
          onChange={(e) => onClientChange(e.target.value)}
          className="h-8 px-2 text-xs font-semibold bg-white border border-[#E2E8F0] rounded text-[#0F172A] shrink-0"
        >
          {clients.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </CustomSelect>
        <CustomSelect
          aria-label={`${title} skill`}
          value={skill}
          onChange={(e) => onSkillChange(e.target.value)}
          className="flex-1 min-w-0 h-8 px-2 text-xs bg-white border border-[#E2E8F0] rounded text-[#334155]"
        >
          {skills.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </CustomSelect>
      </div>
      <table className="w-full text-left border-collapse">
        <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
          <tr className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
            <th className="px-3 py-1.5">Slab</th>
            <th className="px-2 py-1.5 text-right">Daily</th>
            <th className="px-2 py-1.5 text-right">Budget</th>
            <th className="px-2 py-1.5 text-right">Bill Yr</th>
            <th className="px-3 py-1.5 text-right">Margin</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F1F5F9]">
          {EXP_SLABS.map((slab) => {
            const row = rowsMap.get(slab);
            return (
              <tr key={slab} className="h-9">
                <td className="px-3 py-1">
                  <span
                    className={`inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-semibold ${getExpSlabTone(
                      slab,
                    )}`}
                  >
                    {slab}
                  </span>
                </td>
                <td className="px-2 py-1 text-right">
                  {row ? (
                    <span
                      className={`inline-flex items-center justify-end min-w-[56px] px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold ${getExpSlabTone(
                        slab,
                      )}`}
                    >
                      {formatInr(row.dailyRateInr)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#94A3B8]">—</span>
                  )}
                </td>
                <td className="px-2 py-1 text-right text-[11px] font-mono tabular-nums text-[#334155]">
                  {row ? formatLpa(row.budgetLpa) : '—'}
                </td>
                <td className="px-2 py-1 text-right text-[11px] font-mono tabular-nums font-medium text-[#B45309]">
                  {row ? formatLpa(row.billAnnualLpa) : '—'}
                </td>
                <td
                  className={`px-3 py-1 text-right text-[11px] font-mono tabular-nums font-semibold ${
                    !row ? 'text-[#94A3B8]' : row.marginLpa >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {row ? formatLpa(row.marginLpa) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
