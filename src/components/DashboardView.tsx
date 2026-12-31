import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Clock,
  Minus,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, type DashboardData } from '../lib/api';
import { formatDateShort } from '../shared/ats';
import { ModuleHeader } from './ModuleHeader';

interface DashboardViewProps {
  onNavigate: (view: string, filter?: { stage?: string }) => void;
  onOpenCandidate: (appId: number) => void;
  refreshKey: number;
  isDark?: boolean;
}

type TrendMode = 'volume' | 'conversion';

const STAGE_META: Array<{ key: string; label: string; color: string; darkColor: string }> = [
  { key: 'Sourced', label: 'Sourced', color: '#64748B', darkColor: '#94A3B8' },
  { key: 'Internal Screening', label: 'Internal', color: '#0EA5E9', darkColor: '#38BDF8' },
  { key: 'Shared with Client', label: 'Shared', color: '#2563EB', darkColor: '#60A5FA' },
  { key: 'Client Interview', label: 'Interview', color: '#6366F1', darkColor: '#818CF8' },
  { key: 'Selected', label: 'Selected', color: '#14B8A6', darkColor: '#2DD4BF' },
  { key: 'Offer Stage', label: 'Offer', color: '#D97706', darkColor: '#FBBF24' },
  { key: 'Joined', label: 'Joined', color: '#15803D', darkColor: '#34D399' },
  { key: 'On Hold', label: 'On Hold', color: '#94A3B8', darkColor: '#64748B' },
  { key: 'Rejected / Dropped', label: 'Rejected', color: '#DC2626', darkColor: '#F87171' },
];

const CLIENT_SEGMENT_COLORS = [
  '#1A73E8',
  '#0D9488',
  '#4F46E5',
  '#D97706',
  '#64748B',
  '#0284C7',
];

function DeltaChip({ value, suffix = '' }: { value: number; suffix?: string }) {
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10.5px] font-mono font-medium text-[#15803D] tabular-nums">
        <ArrowUpRight className="w-3 h-3" />+{value}
        {suffix}
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10.5px] font-mono font-medium text-[#B91C1C] tabular-nums">
        <ArrowDownRight className="w-3 h-3" />
        {value}
        {suffix}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[10.5px] font-mono font-medium text-[#64748B] tabular-nums">
      <Minus className="w-3 h-3" />0{suffix}
    </span>
  );
}

function ProgressRing({
  value,
  label,
  color,
  trackColor,
  textColor,
}: {
  value: number;
  label: string;
  color: string;
  trackColor: string;
  textColor: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const r = 20;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="flex flex-col items-center justify-center gap-0.5 p-0.5 min-h-0">
      <div className="relative w-[52px] h-[52px] xl:w-[46px] xl:h-[46px] 2xl:w-[52px] 2xl:h-[52px] flex items-center justify-center shrink-0">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 52 52" aria-hidden="true">
          <circle
            cx="26"
            cy="26"
            r={r}
            fill="none"
            stroke={trackColor}
            strokeWidth="4.5"
          />
          <circle
            cx="26"
            cy="26"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
          />
        </svg>
        <span
          className="absolute text-[10.5px] font-bold font-mono tabular-nums"
          style={{ color: textColor }}
        >
          {clamped}%
        </span>
      </div>
      <span className="text-[10px] font-medium text-[#64748B] text-center leading-tight truncate max-w-full">
        {label}
      </span>
    </div>
  );
}

function daysUntil(dateIso: string): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(target.getTime())) return '—';
  const diff = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff < 0) return `${Math.abs(diff)}d ago`;
  return `In ${diff}d`;
}

export function DashboardView({
  onNavigate,
  onOpenCandidate,
  refreshKey,
  isDark = false,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trendMode, setTrendMode] = useState<TrendMode>('volume');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDashboard()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const theme = useMemo(
    () =>
      isDark
        ? {
            grid: '#1E293B',
            axis: '#334155',
            tick: '#94A3B8',
            tooltipBg: '#0F172A',
            tooltipBorder: '#334155',
            tooltipText: '#F1F5F9',
            ringTrack: '#1E293B',
            ringText: '#F1F5F9',
            areaSourced: '#94A3B8',
            areaShared: '#60A5FA',
            lineJoined: '#34D399',
            lineShareRate: '#60A5FA',
            radarGrid: '#283548',
            radarShare: '#60A5FA',
            radarConv: '#34D399',
            radarVol: '#A78BFA',
            donutStroke: '#0F172A',
          }
        : {
            grid: '#E6EBF2',
            axis: '#DDE3EA',
            tick: '#64748B',
            tooltipBg: '#FFFFFF',
            tooltipBorder: '#DDE3EA',
            tooltipText: '#0F172A',
            ringTrack: '#E6EBF2',
            ringText: '#0F172A',
            areaSourced: '#475569',
            areaShared: '#1A73E8',
            lineJoined: '#15803D',
            lineShareRate: '#1A73E8',
            radarGrid: '#E2E8F0',
            radarShare: '#1A73E8',
            radarConv: '#0D9488',
            radarVol: '#4F46E5',
            donutStroke: '#FFFFFF',
          },
    [isDark],
  );

  const tooltipStyle = useMemo(
    () => ({
      backgroundColor: theme.tooltipBg,
      borderColor: theme.tooltipBorder,
      color: theme.tooltipText,
      borderRadius: 8,
      fontSize: 11,
      boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.45)' : '0 8px 24px rgba(15,23,42,0.08)',
    }),
    [theme, isDark],
  );

  if (loading) {
    return (
      <div className="lg:h-full lg:min-h-0 flex flex-col gap-2.5 xl:gap-2 lg:overflow-y-auto xl:overflow-hidden pb-3 xl:pb-0">
        <ModuleHeader
          title="Executive Dashboard"
          subtitle="Loading live recruiting velocity, pipeline health, and hiring funnel…"
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 shrink-0">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[58px] bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="shrink-0 xl:shrink xl:flex-1 xl:min-h-0 flex flex-col xl:grid xl:grid-rows-[minmax(0,1.08fr)_minmax(0,1fr)_minmax(0,0.82fr)] gap-2.5 xl:gap-2">
          <div className="shrink-0 xl:shrink grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-2.5 xl:gap-2 xl:min-h-0">
            <div className="md:col-span-2 xl:col-span-5 h-[260px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
            <div className="md:col-span-1 xl:col-span-4 h-[245px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
            <div className="md:col-span-1 xl:col-span-3 h-[245px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
          </div>
          <div className="shrink-0 xl:shrink grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-2.5 xl:gap-2 xl:min-h-0">
            <div className="md:col-span-1 xl:col-span-4 h-[250px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
            <div className="md:col-span-1 xl:col-span-4 h-[250px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
            <div className="md:col-span-2 xl:col-span-4 h-[215px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
          </div>
          <div className="shrink-0 xl:shrink grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-2.5 xl:gap-2 xl:min-h-0">
            <div className="md:col-span-1 xl:col-span-7 h-[200px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
            <div className="md:col-span-1 xl:col-span-5 h-[200px] xl:h-auto xl:min-h-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-3">
        <ModuleHeader
          title="Executive Dashboard"
          subtitle="Hiring velocity, pipeline health, and conversion insights"
        />
        <div className="bg-white border border-[#FECACA] rounded-xl p-6 space-y-2 max-w-lg">
          <h2 className="text-sm font-semibold text-[#B91C1C]">Dashboard Unavailable</h2>
          <p className="text-xs text-[#475569]">{error || 'No dashboard data available.'}</p>
        </div>
      </div>
    );
  }

  const isAllScope = data.dataScope === 'all';
  const totalCandidatesSafe = Math.max(1, data.totals.totalCandidates);

  const kpis = [
    {
      label: isAllScope ? 'Total Candidates' : 'My Candidates',
      value: data.totals.totalCandidates,
      sub: `${data.productivity.avgSourcedPerWeek.toFixed(1)}/wk avg`,
      target: 'candidates',
      accent: 'bg-[#1A73E8]',
      pct: Math.min(100, data.totals.totalCandidates > 0 ? 100 : 0),
    },
    {
      label: isAllScope ? 'Active Openings' : 'My Active Roles',
      value: data.totals.activeOpenings,
      sub: `${data.clientBreakdown.length} active clients`,
      target: 'openings',
      accent: 'bg-[#0284C7]',
      pct: Math.min(100, Math.round((data.totals.activeOpenings / Math.max(1, data.totals.activeOpenings + 8)) * 100)),
    },
    {
      label: 'Client Cycle',
      value: data.totals.inClientRounds,
      sub: `${data.productivity.clientSharedCount} shared total`,
      target: 'client_interviews',
      accent: 'bg-[#4F46E5]',
      pct: Math.round((data.totals.inClientRounds / totalCandidatesSafe) * 100),
    },
    {
      label: 'Offers & DOJ',
      value: data.totals.pendingOffers,
      sub: `${data.upcomingDojs.length} upcoming DOJs`,
      target: 'offers',
      accent: 'bg-[#D97706]',
      pct: Math.round((data.totals.pendingOffers / totalCandidatesSafe) * 100),
    },
    {
      label: 'Joined Active',
      value: data.totals.joinedCount,
      sub: `${data.totals.servingNoticeCount} serving notice`,
      target: 'joined',
      accent: 'bg-[#15803D]',
      pct: Math.round((data.totals.joinedCount / totalCandidatesSafe) * 100),
    },
    {
      label: 'Completed Exits',
      value: data.totals.exitedCount,
      sub: `${data.conversionRates.overallHireRatePct}% overall hire`,
      target: 'exits',
      accent: 'bg-[#64748B]',
      pct: Math.round((data.totals.exitedCount / Math.max(1, data.totals.joinedCount + data.totals.exitedCount)) * 100),
    },
  ];

  // Donut slices for current pipeline stage counts
  const donutData = STAGE_META.map((s) => ({
    key: s.key,
    name: s.label,
    value: data.stageCounts[s.key] ?? 0,
    color: isDark ? s.darkColor : s.color,
  })).filter((d) => d.value > 0);
  const donutTotal = donutData.reduce((acc, d) => acc + d.value, 0);

  // Tapered lifetime funnel stages
  const funnelSteps = [
    { label: 'Sourced', value: data.totals.totalCandidates, color: '#475569' },
    { label: 'Internal', value: data.productivity.internalClearedCount, color: '#0284C7' },
    { label: 'Shared', value: data.productivity.clientSharedCount, color: '#1A73E8' },
    { label: 'Interviews', value: data.productivity.clientInterviewsConducted, color: '#4F46E5' },
    { label: 'Offers', value: data.productivity.offersCount, color: '#D97706' },
    { label: 'Joined', value: data.productivity.joinedAllTime, color: '#15803D' },
  ];
  const funnelMax = Math.max(1, funnelSteps[0].value);

  // Radar chart data (top 6 sources normalized for crisp multi-axis comparison)
  const topSources = [...data.sourceEffectiveness]
    .sort((a, b) => b.sourced - a.sourced)
    .slice(0, 6);
  const maxSourceVol = Math.max(1, ...topSources.map((s) => s.sourced));
  const radarData = topSources.map((s) => ({
    source: s.source.length > 11 ? `${s.source.slice(0, 10)}…` : s.source,
    fullSource: s.source,
    volumeScore: Math.round((s.sourced / maxSourceVol) * 100),
    shareRate: s.sourced > 0 ? Math.round((s.clientShared / s.sourced) * 100) : 0,
    hireRate: Math.round(s.conversionPct),
    rawSourced: s.sourced,
    rawShared: s.clientShared,
    rawJoined: s.joined,
  }));

  // Clients weighted proportional strip
  const totalClientRows = Math.max(
    1,
    data.clientBreakdown.reduce((sum, c) => sum + c.count, 0),
  );
  const topClients = data.clientBreakdown.slice(0, 5);
  const otherClientsCount = Math.max(
    0,
    data.clientBreakdown.slice(5).reduce((sum, c) => sum + c.count, 0),
  );
  const clientSegments = [
    ...topClients.map((c, idx) => ({
      label: c.client,
      count: c.count,
      pct: Math.round((c.count / totalClientRows) * 100),
      color: CLIENT_SEGMENT_COLORS[idx % CLIENT_SEGMENT_COLORS.length],
    })),
    ...(otherClientsCount > 0
      ? [
          {
            label: 'Others',
            count: otherClientsCount,
            pct: Math.round((otherClientsCount / totalClientRows) * 100),
            color: '#94A3B8',
          },
        ]
      : []),
  ];

  const momDeltas = [
    { label: 'Sourced', value: data.currentMonthVsLast.current.sourced, delta: data.currentMonthVsLast.deltas.sourced },
    { label: 'Shared', value: data.currentMonthVsLast.current.clientShared, delta: data.currentMonthVsLast.deltas.clientShared },
    { label: 'Interviews', value: data.currentMonthVsLast.current.interviews, delta: data.currentMonthVsLast.deltas.interviews },
    { label: 'Offers', value: data.currentMonthVsLast.current.offers, delta: data.currentMonthVsLast.deltas.offers },
    { label: 'Joined', value: data.currentMonthVsLast.current.joined, delta: data.currentMonthVsLast.deltas.joined },
  ];

  const monthlyRecent = [...data.monthlyPerformance].reverse().slice(0, 6);

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-2.5 xl:gap-2 lg:overflow-y-auto xl:overflow-hidden pb-3 xl:pb-0">
      <ModuleHeader
        title="Executive Dashboard"
        subtitle={
          isAllScope
            ? `Live team overview · ${data.tenureDays}d tracked · ${data.activeDaysCount} active days`
            : `Personal view for ${data.profileName} · ${data.activeDaysCount} active days`
        }
        badge={
          data.productivity.overdueSlaCount > 0 ? (
            <button
              type="button"
              onClick={() => onNavigate('candidates')}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded tabular-nums cursor-pointer whitespace-nowrap"
            >
              <AlertCircle className="w-3 h-3" />
              {data.productivity.overdueSlaCount} SLA overdue
            </button>
          ) : undefined
        }
        actions={
          <div className="hidden sm:inline-flex items-center gap-2 text-[11px] text-[#64748B] font-mono tabular-nums">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#F6F8FC] border border-[#DDE3EA]">
              <Clock className="w-3 h-3 text-[#1A73E8]" />
              {data.productivity.avgSourcedPerActiveDay.toFixed(1)}/day
            </span>
            {data.bestMonth && (
              <span className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#F6F8FC] border border-[#DDE3EA]">
                Best: {data.bestMonth.label} ({data.bestMonth.sourced})
              </span>
            )}
          </div>
        }
      />

      {/* Row 1 — Ultra-Compact Clickable KPI Strip */}
      <section className="shrink-0 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onNavigate(k.target)}
            className="group relative text-left bg-white border border-[#DDE3EA] hover:border-[#93C5FD] rounded-xl px-3 pt-2 pb-1.5 overflow-hidden transition-colors cursor-pointer"
          >
            <span className={`absolute inset-x-0 top-0 h-[2px] ${k.accent}`} aria-hidden="true" />
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-medium text-[#64748B] truncate">{k.label}</span>
              <ArrowRight className="w-3 h-3 text-[#94A3B8] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-1.5 mt-0.5">
              <span className="text-[19px] font-bold font-mono tabular-nums text-[#0F172A] leading-none">
                {k.value}
              </span>
              <span className="text-[10px] text-[#64748B] truncate">{k.sub}</span>
            </div>
            <div className="mt-1.5 h-[3px] w-full rounded-full bg-[#F1F5F9] overflow-hidden">
              <div
                className={`h-full rounded-full ${k.accent}`}
                style={{ width: `${Math.max(k.value > 0 ? 6 : 0, Math.min(100, k.pct))}%` }}
              />
            </div>
          </button>
        ))}
      </section>

      {/* Balanced 2-Column Scrollable Grid (768px–1279px) → Zero-Scroll 3-Band Bento (1280px+) */}
      <div className="shrink-0 xl:shrink xl:flex-1 xl:min-h-0 flex flex-col xl:grid xl:grid-rows-[minmax(0,1.08fr)_minmax(0,1fr)_minmax(0,0.82fr)] gap-2.5 xl:gap-2">
        {/* Band 1: Area Trend (full/5) | Donut (1/4) | Conversion Rings (1/3) */}
        <section className="shrink-0 xl:shrink xl:min-h-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-2.5 xl:gap-2">
          {/* Monthly Velocity & Conversion Trend — Area + Line */}
          <div className="md:col-span-2 xl:col-span-5 bg-white border border-[#DDE3EA] rounded-xl p-3 xl:p-2.5 2xl:p-3 flex flex-col min-w-0 min-h-[260px] xl:min-h-0 overflow-hidden">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="min-w-0">
                <h2 className="text-[11.5px] font-semibold text-[#0F172A] leading-tight">Monthly Velocity Trend</h2>
                <p className="text-[10px] text-[#64748B] truncate">
                  {trendMode === 'volume'
                    ? 'Sourced & Client Shared area vs Joined line'
                    : 'Monthly Client-Share conversion rate (%)'}
                </p>
              </div>
              <div className="inline-flex rounded-md border border-[#DDE3EA] bg-[#F6F8FC] p-0.5 shrink-0">
                {(['volume', 'conversion'] as TrendMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTrendMode(mode)}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded cursor-pointer transition-colors ${
                      trendMode === mode
                        ? 'bg-white text-[#1967D2] shadow-xs ring-1 ring-[#DDE3EA]'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {mode === 'volume' ? 'Volume' : 'Rate %'}
                  </button>
                ))}
              </div>
            </div>

            {data.monthlyPerformance.length === 0 ? (
              <div className="flex-1 min-h-0 flex items-center justify-center text-xs text-[#64748B]">
                No monthly activity logged yet.
              </div>
            ) : (
              <div className="h-[195px] xl:h-auto xl:flex-1 xl:min-h-0 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.monthlyPerformance} margin={{ top: 4, right: 6, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradSourced" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={theme.areaSourced} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={theme.areaSourced} stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="gradShared" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={theme.areaShared} stopOpacity={0.34} />
                        <stop offset="95%" stopColor={theme.areaShared} stopOpacity={0.03} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: theme.tick, fontSize: 9.5 }}
                      axisLine={{ stroke: theme.axis }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: theme.tick, fontSize: 9.5 }}
                      axisLine={false}
                      tickLine={false}
                      unit={trendMode === 'conversion' ? '%' : ''}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    {trendMode === 'volume' ? (
                      <>
                        <Area
                          type="monotone"
                          dataKey="sourced"
                          name="Sourced"
                          stroke={theme.areaSourced}
                          strokeWidth={1.8}
                          fill="url(#gradSourced)"
                        />
                        <Area
                          type="monotone"
                          dataKey="clientShared"
                          name="Client Shared"
                          stroke={theme.areaShared}
                          strokeWidth={1.8}
                          fill="url(#gradShared)"
                        />
                        <Line
                          type="monotone"
                          dataKey="joined"
                          name="Joined"
                          stroke={theme.lineJoined}
                          strokeWidth={2}
                          dot={{ r: 2.5, fill: theme.lineJoined }}
                        />
                      </>
                    ) : (
                      <Area
                        type="monotone"
                        dataKey="momConversionPct"
                        name="Share Rate %"
                        stroke={theme.lineShareRate}
                        strokeWidth={2.2}
                        fill="url(#gradShared)"
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Pipeline Stage Mix — Donut Chart w/ All-Visible 2-Col Compact Legend */}
          <div className="md:col-span-1 xl:col-span-4 bg-white border border-[#DDE3EA] rounded-xl p-3 xl:p-2.5 2xl:p-3 flex flex-col min-w-0 min-h-[245px] xl:min-h-0 overflow-hidden">
            <div className="shrink-0 mb-1">
              <h2 className="text-[11.5px] font-semibold text-[#0F172A] leading-tight">Pipeline Stage Mix</h2>
              <p className="text-[10px] text-[#64748B] truncate">Click any stage to filter candidates</p>
            </div>

            {donutData.length === 0 ? (
              <div className="flex-1 min-h-0 flex items-center justify-center text-xs text-[#64748B]">
                No active stage records yet.
              </div>
            ) : (
              <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-[minmax(118px,40%)_1fr] xl:grid-cols-[minmax(106px,38%)_1fr] items-center gap-2">
                <div className="relative h-[165px] sm:h-[175px] xl:h-full xl:min-h-[135px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="54%"
                        outerRadius="84%"
                        paddingAngle={2}
                        stroke={theme.donutStroke}
                        strokeWidth={1.5}
                      >
                        {donutData.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={entry.color}
                            className="cursor-pointer"
                            onClick={() => onNavigate('candidates', { stage: entry.key })}
                          />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] leading-none">
                      {donutTotal}
                    </span>
                    <span className="text-[9px] uppercase tracking-wider text-[#64748B] mt-0.5">
                      Total
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-1.5 gap-y-0.5 overflow-y-auto max-h-full pr-0.5">
                  {donutData.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => onNavigate('candidates', { stage: s.key })}
                      className="w-full flex items-center justify-between gap-1 px-1 py-0.5 rounded hover:bg-[#F6F8FC] text-left cursor-pointer transition-colors min-w-0"
                    >
                      <span className="flex items-center gap-1 min-w-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="text-[10px] text-[#334155] truncate">{s.name}</span>
                      </span>
                      <span className="text-[10px] font-mono tabular-nums font-semibold text-[#0F172A] shrink-0">
                        {s.value}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Conversion Velocity Rings */}
          <div className="md:col-span-1 xl:col-span-3 bg-white border border-[#DDE3EA] rounded-xl p-3 xl:p-2.5 2xl:p-3 flex flex-col justify-between min-w-0 min-h-[245px] xl:min-h-0 overflow-hidden">
            <div className="shrink-0">
              <h2 className="text-[11.5px] font-semibold text-[#0F172A] leading-tight">Conversion Rings</h2>
              <p className="text-[10px] text-[#64748B] truncate">Stage efficiency &amp; cycle speed</p>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-2 items-center gap-1.5 xl:gap-0.5 py-1 xl:py-0.5">
              <ProgressRing
                value={data.conversionRates.sourcedToInternalPct}
                label="Src → Internal"
                color={isDark ? '#38BDF8' : '#0284C7'}
                trackColor={theme.ringTrack}
                textColor={theme.ringText}
              />
              <ProgressRing
                value={data.conversionRates.internalToClientPct}
                label="Int → Client"
                color={isDark ? '#60A5FA' : '#1A73E8'}
                trackColor={theme.ringTrack}
                textColor={theme.ringText}
              />
              <ProgressRing
                value={data.conversionRates.clientToOfferPct}
                label="Cli → Offer"
                color={isDark ? '#FBBF24' : '#D97706'}
                trackColor={theme.ringTrack}
                textColor={theme.ringText}
              />
              <ProgressRing
                value={data.conversionRates.offerToJoinPct}
                label="Offer → Join"
                color={isDark ? '#34D399' : '#15803D'}
                trackColor={theme.ringTrack}
                textColor={theme.ringText}
              />
            </div>

            <div className="shrink-0 grid grid-cols-2 gap-1.5 pt-1.5 border-t border-[#E6EBF2]">
              <div className="text-center">
                <div className="text-[9.5px] text-[#64748B]">Avg to Share</div>
                <div className="text-[11.5px] font-bold font-mono tabular-nums text-[#0F172A] leading-tight">
                  {data.productivity.avgDaysToClientShare !== null
                    ? `${data.productivity.avgDaysToClientShare.toFixed(1)}d`
                    : '—'}
                </div>
              </div>
              <div className="text-center border-l border-[#E6EBF2]">
                <div className="text-[9.5px] text-[#64748B]">Avg to Offer</div>
                <div className="text-[11.5px] font-bold font-mono tabular-nums text-[#0F172A] leading-tight">
                  {data.productivity.avgDaysToOffer !== null
                    ? `${data.productivity.avgDaysToOffer.toFixed(1)}d`
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Band 2: Source Radar (1/4) | Tapered Funnel (1/4) | Client Strip & MoM Pulse (full/4) */}
        <section className="shrink-0 xl:shrink xl:min-h-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-2.5 xl:gap-2">
          {/* Source Effectiveness — Radar Chart */}
          <div className="md:col-span-1 xl:col-span-4 bg-white border border-[#DDE3EA] rounded-xl p-3 xl:p-2.5 2xl:p-3 flex flex-col min-w-0 min-h-[250px] xl:min-h-0 overflow-hidden">
            <div className="shrink-0 flex items-start justify-between gap-2 mb-0.5">
              <div className="min-w-0">
                <h2 className="text-[11.5px] font-semibold text-[#0F172A] leading-tight">Source Radar</h2>
                <p className="text-[10px] text-[#64748B] truncate">Vol vs Share vs Hire Conv. (%)</p>
              </div>
              <div className="flex items-center gap-1.5 text-[9px] font-medium text-[#64748B] shrink-0 pt-0.5">
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: theme.radarVol }} />
                  Vol
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: theme.radarShare }} />
                  Share
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: theme.radarConv }} />
                  Hire
                </span>
              </div>
            </div>

            {radarData.length < 3 ? (
              <div className="flex-1 min-h-0 space-y-1 pt-1 overflow-y-auto">
                {topSources.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                    No sourcing channel data yet.
                  </div>
                ) : (
                  topSources.map((s) => (
                    <div
                      key={s.source}
                      className="flex items-center justify-between text-[11px] py-1 border-b border-[#F1F5F9] last:border-b-0"
                    >
                      <span className="font-medium text-[#0F172A] truncate">{s.source}</span>
                      <span className="font-mono tabular-nums text-[10px] text-[#475569]">
                        {s.sourced} src · {s.joined} join ({s.conversionPct}%)
                      </span>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="h-[190px] xl:h-auto xl:flex-1 xl:min-h-0 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="52%" outerRadius="66%" data={radarData}>
                    <PolarGrid stroke={theme.radarGrid} />
                    <PolarAngleAxis dataKey="source" tick={{ fill: theme.tick, fontSize: 9.5 }} />
                    <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Radar
                      name="Volume Score %"
                      dataKey="volumeScore"
                      stroke={theme.radarVol}
                      fill={theme.radarVol}
                      fillOpacity={0.14}
                    />
                    <Radar
                      name="Client Share %"
                      dataKey="shareRate"
                      stroke={theme.radarShare}
                      fill={theme.radarShare}
                      fillOpacity={0.22}
                    />
                    <Radar
                      name="Hire Rate %"
                      dataKey="hireRate"
                      stroke={theme.radarConv}
                      fill={theme.radarConv}
                      fillOpacity={0.24}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Stepped Tapered Hiring Funnel */}
          <div className="md:col-span-1 xl:col-span-4 bg-white border border-[#DDE3EA] rounded-xl p-3 xl:p-2.5 2xl:p-3 flex flex-col min-w-0 min-h-[250px] xl:min-h-0 overflow-hidden">
            <div className="shrink-0 mb-1.5">
              <h2 className="text-[11.5px] font-semibold text-[#0F172A] leading-tight">Lifetime Hiring Funnel</h2>
              <p className="text-[10px] text-[#64748B] truncate">Centered tapering progression &amp; retention</p>
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 xl:gap-0 py-1 xl:py-0.5">
              {funnelSteps.map((step, i) => {
                const widthPct =
                  step.value === 0
                    ? 18
                    : Math.max(24, Math.min(100, Math.round((step.value / funnelMax) * 100)));
                const prevVal = i > 0 ? funnelSteps[i - 1].value : step.value;
                const retention = i > 0 && prevVal > 0 ? Math.round((step.value / prevVal) * 100) : null;
                return (
                  <div key={step.label} className="grid grid-cols-[58px_1fr_36px] items-center gap-2">
                    <span className="text-[10.5px] font-medium text-[#475569] truncate text-right">
                      {step.label}
                    </span>
                    <div className="flex items-center justify-center">
                      <div
                        className="h-[20px] xl:h-[22px] rounded flex items-center justify-center text-[10.5px] font-mono font-semibold tabular-nums text-white transition-all"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: step.color,
                          opacity: step.value > 0 ? 1 : 0.45,
                        }}
                      >
                        {step.value}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-[#64748B] text-right">
                      {retention !== null ? `${retention}%` : 'base'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Client Weighted Segmented Strip + MoM Pulse Chips */}
          <div className="md:col-span-2 xl:col-span-4 bg-white border border-[#DDE3EA] rounded-xl p-3 xl:p-2.5 2xl:p-3 flex flex-col justify-between gap-2 xl:gap-1.5 min-w-0 min-h-[215px] xl:min-h-0 overflow-hidden">
            <div className="min-h-0 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-[11.5px] font-semibold text-[#0F172A] leading-tight">Client Concentration</h2>
                  <p className="text-[10px] text-[#64748B] truncate">Weighted share across active mandates</p>
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[#64748B] shrink-0">
                  {data.clientBreakdown.length} clients
                </span>
              </div>

              {clientSegments.length === 0 ? (
                <div className="py-3 text-center text-xs text-[#64748B]">No client data yet.</div>
              ) : (
                <>
                  <div className="h-2.5 w-full rounded-full overflow-hidden flex gap-0.5 bg-[#F1F5F9] shrink-0">
                    {clientSegments.map((seg) => (
                      <div
                        key={seg.label}
                        title={`${seg.label}: ${seg.count} (${seg.pct}%)`}
                        style={{ width: `${Math.max(seg.pct, 3)}%`, backgroundColor: seg.color }}
                        className="h-full first:rounded-l-full last:rounded-r-full"
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-2.5 gap-y-1 mt-2 overflow-y-auto">
                    {clientSegments.map((seg) => (
                      <div key={seg.label} className="flex items-center justify-between gap-1 text-[10px] min-w-0">
                        <span className="flex items-center gap-1 min-w-0">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: seg.color }}
                          />
                          <span className="text-[#334155] truncate">{seg.label}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[#64748B] shrink-0">
                          {seg.count} ({seg.pct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="shrink-0 pt-1.5 border-t border-[#E6EBF2]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[9.5px] font-semibold uppercase tracking-wide text-[#64748B]">
                  MoM Pulse ({data.currentMonthVsLast.current.label})
                </span>
                <span className="text-[9.5px] text-[#64748B]">
                  vs {data.currentMonthVsLast.previous?.label || 'prev'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 xl:gap-1">
                {momDeltas.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-md bg-[#F6F8FC] border border-[#E6EBF2] px-1 py-1 text-center"
                  >
                    <div className="text-[9px] text-[#64748B] truncate leading-tight">{m.label}</div>
                    <div className="text-[11.5px] font-bold font-mono tabular-nums text-[#0F172A] leading-tight mt-0.5">
                      {m.value}
                    </div>
                    <div className="flex justify-center">
                      <DeltaChip value={m.delta} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Band 3: Team / Monthly Activity Ledger (1/7) | Upcoming Joiners Timeline (1/5) */}
        <section className="shrink-0 xl:shrink xl:min-h-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-2.5 xl:gap-2">
          {/* Team Summary or Personal Monthly Ledger */}
          <div className="md:col-span-1 xl:col-span-7 bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col min-w-0 min-h-[200px] xl:min-h-0">
            <div className="shrink-0 px-3.5 py-1.5 border-b border-[#E6EBF2] flex items-center justify-between gap-2">
              <h2 className="text-[11.5px] font-semibold text-[#0F172A]">
                {isAllScope ? 'Recruiter Performance Ledger' : 'Recent Monthly Activity'}
              </h2>
              <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                {isAllScope ? `${data.recruiterSummary.length} members` : `${monthlyRecent.length} months`}
              </span>
            </div>

            {isAllScope ? (
              data.recruiterSummary.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-4 text-xs text-[#64748B]">
                  No team metrics yet.
                </div>
              ) : (
                <>
                  <div className="md:hidden divide-y divide-[#E6EBF2] overflow-y-auto flex-1 min-h-0">
                    {data.recruiterSummary.map((r) => (
                      <div key={r.recruiter} className="px-3.5 py-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#0F172A] truncate">{r.recruiter}</span>
                        <span className="text-[10.5px] font-mono tabular-nums text-[#475569] shrink-0">
                          {r.total} src · {r.clientShared} sh · {r.offers} off ·{' '}
                          <strong className="text-[#15803D]">{r.joined} join</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block flex-1 min-h-0 overflow-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-[#F8FAFC] z-10">
                        <tr className="text-[9.5px] font-semibold uppercase tracking-wide text-[#64748B] border-b border-[#E6EBF2]">
                          <th className="px-3.5 py-1.5">Recruiter</th>
                          <th className="px-3 py-1.5 text-right">Sourced</th>
                          <th className="px-3 py-1.5 text-right">Shared</th>
                          <th className="px-3 py-1.5 text-right">Offers</th>
                          <th className="px-3.5 py-1.5 text-right">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6EBF2] text-[11.5px]">
                        {data.recruiterSummary.map((r) => (
                          <tr key={r.recruiter} className="hover:bg-[#F8FAFC]">
                            <td className="px-3.5 py-1.5 font-medium text-[#0F172A]">{r.recruiter}</td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#334155]">{r.total}</td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#1967D2]">{r.clientShared}</td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#B45309]">{r.offers}</td>
                            <td className="px-3.5 py-1.5 text-right font-mono tabular-nums font-semibold text-[#15803D]">{r.joined}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )
            ) : monthlyRecent.length === 0 ? (
              <div className="flex-1 flex items-center justify-center p-4 text-xs text-[#64748B]">
                No monthly records yet.
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[#F8FAFC] z-10">
                    <tr className="text-[9.5px] font-semibold uppercase tracking-wide text-[#64748B] border-b border-[#E6EBF2]">
                      <th className="px-3.5 py-1.5">Month</th>
                      <th className="px-3 py-1.5 text-right">Sourced</th>
                      <th className="px-3 py-1.5 text-right">Shared</th>
                      <th className="px-3 py-1.5 text-right">Offers</th>
                      <th className="px-3.5 py-1.5 text-right">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EBF2] text-[11.5px]">
                    {monthlyRecent.map((m) => (
                      <tr key={m.month} className="hover:bg-[#F8FAFC]">
                        <td className="px-3.5 py-1.5 font-medium text-[#0F172A]">{m.label}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#334155]">{m.sourced}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#1967D2]">{m.clientShared}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#B45309]">{m.offers}</td>
                        <td className="px-3.5 py-1.5 text-right font-mono tabular-nums font-semibold text-[#15803D]">{m.joined}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Upcoming Joiners Vertical Timeline */}
          <div className="md:col-span-1 xl:col-span-5 bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col min-w-0 min-h-[200px] xl:min-h-0">
            <div className="shrink-0 px-3.5 py-1.5 border-b border-[#E6EBF2] flex items-center justify-between gap-2">
              <h2 className="text-[11.5px] font-semibold text-[#0F172A]">Upcoming Joiners Timeline</h2>
              <button
                type="button"
                onClick={() => onNavigate('offers')}
                className="text-[10.5px] font-medium text-[#1967D2] hover:underline cursor-pointer"
              >
                Offers &amp; DOJ →
              </button>
            </div>

            {data.upcomingDojs.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-4 text-center gap-1">
                <Calendar className="w-4 h-4 text-[#94A3B8]" />
                <p className="text-xs text-[#64748B]">No upcoming joiners scheduled yet.</p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-1.5 divide-y divide-[#F1F5F9]">
                {data.upcomingDojs.slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenCandidate(item.id)}
                    className="group w-full flex items-center justify-between gap-2.5 py-1.5 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[#15803D] ring-3 ring-[#ECFDF5] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold text-[#0F172A] group-hover:text-[#1967D2] truncate leading-tight">
                          {item.candidateName}
                        </div>
                        <div className="text-[10px] text-[#64748B] truncate leading-tight">
                          {item.clientName} · {item.profileName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-mono font-semibold tabular-nums text-[#0F172A] leading-tight">
                        {formatDateShort(item.expectedDoj)}
                      </div>
                      <div className="text-[9.5px] font-mono tabular-nums text-[#15803D] leading-tight">
                        {daysUntil(item.expectedDoj)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
