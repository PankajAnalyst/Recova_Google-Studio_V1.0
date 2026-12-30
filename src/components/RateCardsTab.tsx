import { useMemo, useRef, useState } from 'react';
import { api, type RateCardItem } from '../lib/api';
import { parseCsvMatrix } from '../lib/csv';
import {
  EXP_SLABS,
  computeRateCardMetrics,
  formatInr,
  formatLpa,
  getExpSlabTone,
} from '../shared/rbac';
import { Download, Plus, Search, Trash2, Upload, X } from 'lucide-react';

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
  const fileRef = useRef<HTMLInputElement>(null);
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

  const handleDelete = async (item: RateCardItem) => {
    if (!window.confirm(`Delete rate card for ${item.clientName} · ${item.expSlab}?`)) return;
    try {
      await api.deleteRateCard(item.id);
      onNotify('Rate card deleted.');
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleImportCsv = async (file: File) => {
    try {
      const text = await file.text();
      const matrix = parseCsvMatrix(text);
      if (matrix.length < 2) {
        onNotify('CSV file has no data rows.', 'error');
        return;
      }
      const headers = matrix[0].map((h) => h.trim().toLowerCase());
      const findCol = (...names: string[]) =>
        headers.findIndex((h) => names.some((n) => h.includes(n)));

      const cIdx = findCol('client');
      const sIdx = findCol('skill');
      const eIdx = findCol('slab', 'exp');
      const rIdx = findCol('daily', 'rate');
      const dIdx = findCol('billable', 'days');
      const bIdx = findCol('budget');
      const nIdx = findCol('note');

      const parsed = matrix.slice(1).map((row) => ({
        clientName: cIdx >= 0 ? row[cIdx] : '',
        skillSet: sIdx >= 0 ? row[sIdx] : '',
        expSlab: eIdx >= 0 ? row[eIdx] : '',
        dailyRateInr: rIdx >= 0 ? row[rIdx] : '',
        billableDaysPerYear: dIdx >= 0 ? row[dIdx] : 264,
        budgetLpa: bIdx >= 0 ? row[bIdx] : '',
        notes: nIdx >= 0 ? row[nIdx] : '',
      }));

      const res = await api.importRateCards(parsed);
      onNotify(`Imported ${res.imported} rate cards (${res.skipped} skipped).`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rate card CSV import failed.', 'error');
    }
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
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Master Rate Cards Table */}
      <section className="xl:col-span-8 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="p-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center gap-2.5">
          <select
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
          </select>

          <select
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
          </select>

          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search skill, client, or slab..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canEdit && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportCsv(f);
                    e.target.value = '';
                  }}
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  title="Import Rate Cards CSV"
                  className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Import</span>
                </button>
              </>
            )}
            {canExport && (
              <button
                onClick={handleExport}
                title="Export Rate Cards CSV"
                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            )}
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

        <div className="overflow-x-auto max-h-[640px]">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] sticky top-0 z-10">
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
        <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#64748B]">
          <span className="font-mono tabular-nums">{filtered.length} rate slabs shown</span>
          <span>Bill (Yr) = Daily Rate × 264 billable days ÷ 1,00,000</span>
        </div>
      </section>

      {/* Right: Side-by-Side Comparison + Rate Benchmark Bar Chart */}
      <div className="xl:col-span-4 space-y-4">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/30">
          <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                {editing ? 'Edit Rate Card & Margin' : 'Add Rate Card'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-[#64748B] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Client *</label>
                  <input
                    required
                    value={formClient}
                    onChange={(e) => setFormClient(e.target.value)}
                    placeholder="e.g. CNH, BCG"
                    className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Exp Slab *</label>
                  <select
                    value={formSlab}
                    onChange={(e) => setFormSlab(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-[#E2E8F0] rounded-md"
                  >
                    {EXP_SLABS.map((s) => (
                      <option key={s} value={s}>
                        {s} Years
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">Skill Set *</label>
                  <input
                    required
                    value={formSkill}
                    onChange={(e) => setFormSkill(e.target.value)}
                    placeholder="e.g. .Net Core, Angular, SQL Server"
                    className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                  />
                </div>
              </div>

              {/* Calculator Inputs */}
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#E2E8F0]">
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Daily Rate (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={formRate}
                    onChange={(e) => setFormRate(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Billable Days/Yr
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="366"
                    value={formDays}
                    onChange={(e) => setFormDays(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Budget (LPA) *
                  </label>
                  <input
                    required
                    type="number"
                    step="0.1"
                    min="0"
                    value={formBudget}
                    onChange={(e) => setFormBudget(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                  />
                </div>
              </div>

              {/* Live Auto-Calculated Margin Preview */}
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-3.5 grid grid-cols-4 gap-3 text-center">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#64748B]">Monthly Bill</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#0F172A] mt-0.5">
                    ₹{formatInr(liveCalc.monthlyBillingInr)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#64748B]">Bill (Yr)</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#B45309] mt-0.5">
                    {formatLpa(liveCalc.billAnnualLpa)} L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#64748B]">Margin (Yr)</div>
                  <div
                    className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${
                      liveCalc.marginLpa >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatLpa(liveCalc.marginLpa)} L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-[#64748B]">Margin %</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#0F172A] mt-0.5">
                    {liveCalc.marginPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">Notes</label>
                <input
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Optional commercial notes"
                  className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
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
                    className="px-3 py-1.5 text-xs text-[#334155] border border-[#E2E8F0] rounded-md cursor-pointer"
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
        <select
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
        </select>
        <select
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
        </select>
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
