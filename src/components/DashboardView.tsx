import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Calendar,
  Clock,
  GitBranch,
  LayoutGrid,
  Minus,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, type DashboardData } from '../lib/api';
import { formatDateShort } from '../shared/ats';

interface DashboardViewProps {
  onNavigate: (view: string, filter?: { stage?: string }) => void;
  onOpenCandidate: (appId: number) => void;
  refreshKey: number;
  isDark?: boolean;
}

type DashboardTab = 'overview' | 'pipeline' | 'analytics' | 'people';
type ChartMode = 'volume' | 'conversion';

const FUNNEL_ORDER = [
  'Sourced',
  'Internal Screening',
  'Shared with Client',
  'Client Interview',
  'Selected',
  'Offer Stage',
  'Joined',
  'On Hold',
  'Rejected / Dropped',
];

const DASHBOARD_TAB_STORAGE_KEY = 'recova-dashboard-tab';

function getInitialTab(): DashboardTab {
  try {
    const saved = localStorage.getItem(DASHBOARD_TAB_STORAGE_KEY);
    if (saved === 'overview' || saved === 'pipeline' || saved === 'analytics' || saved === 'people') {
      return saved;
    }
  } catch {
    // Ignore storage issues
  }
  return 'overview';
}

function DeltaBadge({ value, suffix = '' }: { value: number; suffix?: string }) {
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#15803D] tabular-nums">
        <ArrowUpRight className="w-3 h-3" />+{value}
        {suffix}
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#B91C1C] tabular-nums">
        <ArrowDownRight className="w-3 h-3" />
        {value}
        {suffix}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#64748B] tabular-nums">
      <Minus className="w-3 h-3" />0{suffix}
    </span>
  );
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
  const [activeTab, setActiveTab] = useState<DashboardTab>(getInitialTab);
  const [chartMode, setChartMode] = useState<ChartMode>('volume');

  const selectTab = (tab: DashboardTab) => {
    setActiveTab(tab);
    try {
      localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, tab);
    } catch {
      // Ignore storage issues
    }
  };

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

  const chartColors = isDark
    ? {
        grid: '#1F2937',
        axis: '#334155',
        tick: '#94A3B8',
        tooltipBg: '#111827',
        tooltipBorder: '#2A364B',
        tooltipText: '#F1F5F9',
        barSourced: '#64748B',
        barShared: '#3B82F6',
        barOffers: '#F59E0B',
        barInterviews: '#3B82F6',
        lineJoined: '#34D399',
        lineShare: '#60A5FA',
      }
    : {
        grid: '#E2E8F0',
        axis: '#DDE3EA',
        tick: '#64748B',
        tooltipBg: '#FFFFFF',
        tooltipBorder: '#DDE3EA',
        tooltipText: '#0F172A',
        barSourced: '#334155',
        barShared: '#1A73E8',
        barOffers: '#B45309',
        barInterviews: '#93C5FD',
        lineJoined: '#15803D',
        lineShare: '#1A73E8',
      };

  if (loading) {
    return (
      <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
        <div className="h-12 shrink-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
        <div className="h-10 shrink-0 bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 shrink-0">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[74px] bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="flex-1 min-h-[260px] bg-white border border-[#DDE3EA] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-[#FECACA] rounded-xl p-6 space-y-2 max-w-lg">
        <h2 className="text-sm font-semibold text-[#B91C1C]">Dashboard Unavailable</h2>
        <p className="text-xs text-[#475569]">{error || 'No dashboard data available.'}</p>
      </div>
    );
  }

  const isAllScope = data.dataScope === 'all';
  const maxFunnel = Math.max(1, ...FUNNEL_ORDER.map((s) => data.stageCounts[s] ?? 0));
  const maxClient = Math.max(1, ...data.clientBreakdown.map((c) => c.count));
  const monthlyReversed = [...data.monthlyPerformance].reverse();

  const kpis = [
    {
      label: isAllScope ? 'Master Candidates' : 'My Candidates',
      value: data.totals.totalCandidates,
      sub: isAllScope ? 'All tracked rows' : 'Owned by you',
      target: 'candidates',
    },
    {
      label: isAllScope ? 'Active Openings' : 'My Active Roles',
      value: data.totals.activeOpenings,
      sub: isAllScope ? 'Active mandates' : 'Roles worked',
      target: 'openings',
    },
    {
      label: isAllScope ? 'In Client Cycle' : 'My Client Cycle',
      value: data.totals.inClientRounds,
      sub: 'Shared & interviewing',
      target: 'client_interviews',
    },
    {
      label: isAllScope ? 'Offers & DOJ' : 'My Offers & DOJ',
      value: data.totals.pendingOffers,
      sub: 'Pending joiners',
      target: 'offers',
    },
    {
      label: isAllScope ? 'Joined Active' : 'My Joined Active',
      value: data.totals.joinedCount,
      sub: `${data.totals.servingNoticeCount} serving notice`,
      target: 'joined',
    },
    {
      label: isAllScope ? 'Completed Exits' : 'My Exits',
      value: data.totals.exitedCount,
      sub: 'Lifecycle closed',
      target: 'exits',
    },
  ];

  const momCards = [
    {
      label: 'Sourced',
      current: data.currentMonthVsLast.current.sourced,
      previous: data.currentMonthVsLast.previous?.sourced ?? 0,
      delta: data.currentMonthVsLast.deltas.sourced,
    },
    {
      label: 'Client Shared',
      current: data.currentMonthVsLast.current.clientShared,
      previous: data.currentMonthVsLast.previous?.clientShared ?? 0,
      delta: data.currentMonthVsLast.deltas.clientShared,
    },
    {
      label: 'Interviews',
      current: data.currentMonthVsLast.current.interviews,
      previous: data.currentMonthVsLast.previous?.interviews ?? 0,
      delta: data.currentMonthVsLast.deltas.interviews,
    },
    {
      label: 'Offers',
      current: data.currentMonthVsLast.current.offers,
      previous: data.currentMonthVsLast.previous?.offers ?? 0,
      delta: data.currentMonthVsLast.deltas.offers,
    },
    {
      label: 'Joined',
      current: data.currentMonthVsLast.current.joined,
      previous: data.currentMonthVsLast.previous?.joined ?? 0,
      delta: data.currentMonthVsLast.deltas.joined,
    },
  ];

  const conversionSteps = [
    {
      label: 'Sourced',
      count: data.totals.totalCandidates,
      rateLabel: '100%',
      pct: data.totals.totalCandidates > 0 ? 100 : 0,
      bar: 'bg-[#334155]',
    },
    {
      label: 'Internal Cleared',
      count: data.productivity.internalClearedCount,
      rateLabel: `${data.conversionRates.sourcedToInternalPct}%`,
      pct: data.conversionRates.sourcedToInternalPct,
      bar: 'bg-[#1A73E8]',
    },
    {
      label: 'Client Shared',
      count: data.productivity.clientSharedCount,
      rateLabel: `${data.conversionRates.internalToClientPct}% of cleared`,
      pct:
        data.totals.totalCandidates > 0
          ? Math.round((data.productivity.clientSharedCount / data.totals.totalCandidates) * 100)
          : 0,
      bar: 'bg-[#1A73E8]',
    },
    {
      label: 'Offers Generated',
      count: data.productivity.offersCount,
      rateLabel: `${data.conversionRates.clientToOfferPct}% of shared`,
      pct:
        data.totals.totalCandidates > 0
          ? Math.round((data.productivity.offersCount / data.totals.totalCandidates) * 100)
          : 0,
      bar: 'bg-[#B45309]',
    },
    {
      label: 'Total Joined',
      count: data.productivity.joinedAllTime,
      rateLabel: `${data.conversionRates.offerToJoinPct}% of offers`,
      pct:
        data.totals.totalCandidates > 0
          ? Math.round((data.productivity.joinedAllTime / data.totals.totalCandidates) * 100)
          : 0,
      bar: 'bg-[#15803D]',
    },
  ];

  const subTabs: Array<{ id: DashboardTab; label: string; icon: typeof LayoutGrid; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'pipeline', label: 'Pipeline', icon: GitBranch },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    {
      id: 'people',
      label: 'People',
      icon: Users,
      badge: data.upcomingDojs.length > 0 ? data.upcomingDojs.length : undefined,
    },
  ];

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
      {/* Slim Header + Day-1 Velocity Strip */}
      <header className="shrink-0 bg-white border border-[#DDE3EA] rounded-xl px-3.5 py-2.5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <h1 className="text-[15px] font-semibold tracking-tight text-[#0F172A] whitespace-nowrap">
            {isAllScope ? 'Recruitment Overview' : 'My Performance Dashboard'}
          </h1>
          <span className="text-[11px] font-medium text-[#64748B] whitespace-nowrap">
            {isAllScope ? 'All Team Scope' : 'Personal Data Only'}
          </span>
          {data.productivity.overdueSlaCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('candidates')}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] rounded-md cursor-pointer tabular-nums whitespace-nowrap shrink-0"
            >
              <AlertCircle className="w-3 h-3" />
              <span>{data.productivity.overdueSlaCount} SLA overdue</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] tabular-nums">
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <Calendar className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" />
            <span className="text-[#64748B]">Day 1:</span>
            <span className="font-mono font-semibold text-[#0F172A]">
              {formatDateShort(data.memberSince)}
            </span>
          </div>
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" />
            <span className="text-[#64748B]">Active:</span>
            <span className="font-mono font-semibold text-[#0F172A]">
              {data.activeDaysCount}d ({data.productivity.avgSourcedPerActiveDay}/d)
            </span>
          </div>
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <TrendingUp className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
            <span className="text-[#64748B]">Pace:</span>
            <span className="font-mono font-semibold text-[#0F172A]">
              {data.productivity.avgSourcedPerWeek}/wk
            </span>
          </div>
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="text-[#64748B]">Share Speed:</span>
            <span className="font-mono font-semibold text-[#0F172A]">
              {data.productivity.avgDaysToClientShare !== null
                ? `${data.productivity.avgDaysToClientShare}d`
                : '—'}
            </span>
          </div>
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="text-[#64748B]">Hire Rate:</span>
            <span className="font-mono font-semibold text-[#15803D]">
              {data.conversionRates.overallHireRatePct}%
            </span>
          </div>
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <Award className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
            <span className="text-[#64748B]">Best:</span>
            <span className="font-mono font-semibold text-[#0F172A]">
              {data.bestMonth ? `${data.bestMonth.label} (${data.bestMonth.joined}j)` : '—'}
            </span>
          </div>
        </div>
      </header>

      {/* Dedicated Sub-Tab Window Bar */}
      <nav
        aria-label="Dashboard sections"
        className="shrink-0 flex items-center gap-1.5 overflow-x-auto pb-0.5 bg-white border border-[#DDE3EA] rounded-xl p-1.5"
      >
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(tab.id)}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#E8F0FE] text-[#1967D2] border border-[#BFDBFE] font-semibold'
                  : 'text-[#475569] border border-transparent hover:bg-[#F0F4F9] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className="text-[10.5px] font-mono tabular-nums text-[#64748B]">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Sub-Tab Window */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
        {/* ================= WINDOW 1: OVERVIEW ================= */}
        {activeTab === 'overview' && (
          <div className="space-y-3">
            {/* 6 Primary KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
              {kpis.map((k) => (
                <button
                  key={k.label}
                  type="button"
                  onClick={() => onNavigate(k.target)}
                  className="text-left bg-white border border-[#DDE3EA] hover:border-[#1A73E8] rounded-xl px-3.5 py-3 transition-colors cursor-pointer flex flex-col justify-between gap-1.5"
                >
                  <div className="text-[11px] font-medium text-[#64748B] truncate">{k.label}</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] leading-none">
                    {k.value}
                  </div>
                  <div className="text-[11px] text-[#64748B] truncate">{k.sub}</div>
                </button>
              ))}
            </div>

            {/* MoM Pulse Window */}
            <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold text-[#1557B0]">Month-on-Month Pulse</h2>
                  <span className="text-[11px] text-[#475569]">
                    {data.currentMonthVsLast.current.label}
                    {data.currentMonthVsLast.previous
                      ? ` vs ${data.currentMonthVsLast.previous.label}`
                      : ''}
                  </span>
                </div>
                {data.currentMonthVsLast.current.momSourcedDeltaPct !== null && (
                  <div className="inline-flex items-center gap-1 text-[11px] text-[#475569]">
                    <span>Sourcing trend:</span>
                    <DeltaBadge
                      value={data.currentMonthVsLast.current.momSourcedDeltaPct}
                      suffix="%"
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#F0F4F9]">
                {momCards.map((m) => (
                  <div key={m.label} className="px-4 py-3 space-y-1">
                    <div className="text-[11px] font-medium text-[#64748B]">{m.label}</div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                        {m.current}
                      </span>
                      <DeltaBadge value={m.delta} />
                    </div>
                    <div className="text-[10.5px] font-mono tabular-nums text-[#94A3B8]">
                      Prev month: {m.previous}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Operational Snapshot: 2 Clean Side-by-Side Windows */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
              {/* Upcoming Joiners Quick View */}
              <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#EEF9FA] border-b border-[#CFF0F3] flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-[#0F5F66]">Upcoming Joiners</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('offers')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F5F66] hover:underline cursor-pointer"
                  >
                    <span>Offers &amp; DOJ</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
                {data.upcomingDojs.length === 0 ? (
                  <div className="flex-1 px-4 py-8 text-center text-xs text-[#64748B]">
                    No upcoming DOJ dates scheduled yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#F0F4F9]">
                    {data.upcomingDojs.slice(0, 5).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onOpenCandidate(d.id)}
                        className="w-full px-4 py-2.5 text-left hover:bg-[#F0F6FF]/60 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#0F172A] truncate">
                            {d.candidateName}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate">
                            {d.clientName} · {d.profileName}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono tabular-nums font-medium text-[#0F172A]">
                            {formatDateShort(d.expectedDoj)}
                          </div>
                          <div className="text-[10.5px] text-[#64748B]">
                            {d.offerStatus || 'Draft'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Priority & Activity Snapshot */}
              <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#F4F6F8] border-b border-[#E2E6EC] flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-[#334155]">Priority &amp; Velocity Summary</h2>
                  <button
                    type="button"
                    onClick={() => selectTab('pipeline')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1967D2] hover:underline cursor-pointer"
                  >
                    <span>Open Pipeline</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
                <div className="p-4 grid grid-cols-2 gap-3 flex-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('candidates')}
                    className="text-left rounded-lg border border-[#E2E6EC] bg-[#F4F6F8]/80 hover:border-[#1A73E8] p-3 cursor-pointer"
                  >
                    <div className="text-[11px] text-[#64748B]">SLA Overdue</div>
                    <div
                      className={`mt-1 text-xl font-bold font-mono tabular-nums ${
                        data.productivity.overdueSlaCount > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {data.productivity.overdueSlaCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('client_interviews')}
                    className="text-left rounded-lg border border-[#E2E6EC] bg-[#F4F6F8]/80 hover:border-[#1A73E8] p-3 cursor-pointer"
                  >
                    <div className="text-[11px] text-[#64748B]">Interviews Conducted</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                      {data.productivity.clientInterviewsConducted}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('analytics')}
                    className="text-left rounded-lg border border-[#E2E6EC] bg-[#F4F6F8]/80 hover:border-[#1A73E8] p-3 cursor-pointer"
                  >
                    <div className="text-[11px] text-[#64748B]">Avg Days to Offer</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                      {data.productivity.avgDaysToOffer !== null
                        ? `${data.productivity.avgDaysToOffer}d`
                        : '—'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('people')}
                    className="text-left rounded-lg border border-[#E2E6EC] bg-[#F4F6F8]/80 hover:border-[#1A73E8] p-3 cursor-pointer"
                  >
                    <div className="text-[11px] text-[#64748B]">Active Clients</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                      {data.clientBreakdown.length}
                    </div>
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ================= WINDOW 2: PIPELINE ================= */}
        {activeTab === 'pipeline' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-stretch">
            {/* Pipeline Distribution */}
            <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Pipeline Distribution</h2>
                  <p className="text-[11px] text-[#475569]">Click any stage to filter candidates</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('pipeline')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1557B0] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Pipeline Board</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-4 space-y-3 flex-1">
                {FUNNEL_ORDER.map((stage) => {
                  const count = data.stageCounts[stage] ?? 0;
                  const pct = Math.round((count / maxFunnel) * 100);
                  const barColor =
                    stage === 'Joined' || stage === 'Selected'
                      ? 'bg-[#15803D]'
                      : stage === 'Rejected / Dropped'
                        ? 'bg-[#B91C1C]'
                        : stage === 'On Hold' || stage === 'Offer Stage'
                          ? 'bg-[#B45309]'
                          : 'bg-[#1A73E8]';
                  return (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => onNavigate('candidates', { stage })}
                      className="w-full space-y-1.5 text-left group cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#334155] group-hover:text-[#0F172A] truncate">
                          {stage}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                          {count}
                        </span>
                      </div>
                      <div className="h-2.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                          style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Lifetime Conversion Funnel */}
            <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-[#EEF9FA] border-b border-[#CFF0F3] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Lifetime Conversion Funnel</h2>
                  <p className="text-[11px] text-[#475569]">Stage-to-stage progression rates</p>
                </div>
                <span className="text-xs font-mono tabular-nums font-semibold text-[#15803D] whitespace-nowrap">
                  {data.conversionRates.overallHireRatePct}% hire rate
                </span>
              </div>
              <div className="p-4 flex flex-col gap-4 flex-1 justify-between">
                <div className="space-y-3.5">
                  {conversionSteps.map((step) => (
                    <div key={step.label} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#0F172A]">{step.label}</span>
                        <div className="flex items-center gap-2.5 tabular-nums">
                          <span className="text-[11px] text-[#64748B]">{step.rateLabel}</span>
                          <span className="font-mono font-semibold text-[#0F172A] min-w-[30px] text-right">
                            {step.count}
                          </span>
                        </div>
                      </div>
                      <div className="h-3 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${step.bar}`}
                          style={{ width: `${step.count > 0 ? Math.max(4, step.pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[#F0F4F9]">
                  <div className="rounded-lg bg-[#F4F6F8] border border-[#E2E6EC] p-2.5 text-center">
                    <div className="text-[10.5px] text-[#64748B]">Avg to Share</div>
                    <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                      {data.productivity.avgDaysToClientShare !== null
                        ? `${data.productivity.avgDaysToClientShare}d`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F4F6F8] border border-[#E2E6EC] p-2.5 text-center">
                    <div className="text-[10.5px] text-[#64748B]">Avg to Offer</div>
                    <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                      {data.productivity.avgDaysToOffer !== null
                        ? `${data.productivity.avgDaysToOffer}d`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F4F6F8] border border-[#E2E6EC] p-2.5 text-center">
                    <div className="text-[10.5px] text-[#64748B]">Interviews</div>
                    <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                      {data.productivity.clientInterviewsConducted}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F4F6F8] border border-[#E2E6EC] p-2.5 text-center">
                    <div className="text-[10.5px] text-[#64748B]">Drop / Reject</div>
                    <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#B91C1C]">
                      {data.productivity.rejectedCount}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ================= WINDOW 3: ANALYTICS ================= */}
        {activeTab === 'analytics' && (
          <div className="space-y-3">
            {/* Full-Width Interactive Chart */}
            <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Monthly Performance Trend</h2>
                  <p className="text-[11px] text-[#475569]">
                    {data.monthlyPerformance.length} tracked month{data.monthlyPerformance.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-[#DDE3EA] bg-white p-0.5 shrink-0">
                  {([
                    { id: 'volume', label: 'Volume' },
                    { id: 'conversion', label: 'Share Rate %' },
                  ] as const).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setChartMode(mode.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                        chartMode === mode.id
                          ? 'bg-[#E8F0FE] text-[#1967D2]'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[260px] sm:h-[300px] w-full px-2 sm:px-4 pt-3 pb-2">
                <ResponsiveContainer width="100%" height="100%">
                  {chartMode === 'volume' ? (
                    <ComposedChart
                      data={data.monthlyPerformance}
                      margin={{ top: 6, right: 12, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: chartColors.tick }}
                        axisLine={{ stroke: chartColors.axis }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: chartColors.tick }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: chartColors.tooltipBg,
                          borderColor: chartColors.tooltipBorder,
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: chartColors.tooltipText,
                        }}
                        itemStyle={{ color: chartColors.tooltipText }}
                        labelStyle={{ color: chartColors.tooltipText, fontWeight: 600 }}
                      />
                      <Legend iconSize={10} wrapperStyle={{ fontSize: '11px', color: chartColors.tick }} />
                      <Bar dataKey="sourced" name="Sourced" fill={chartColors.barSourced} radius={[3, 3, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="clientShared" name="Client Shared" fill={chartColors.barShared} radius={[3, 3, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="offers" name="Offers" fill={chartColors.barOffers} radius={[3, 3, 0, 0]} maxBarSize={28} />
                      <Line type="monotone" dataKey="joined" name="Joined" stroke={chartColors.lineJoined} strokeWidth={2.5} dot={{ r: 3 }} />
                    </ComposedChart>
                  ) : (
                    <ComposedChart
                      data={data.monthlyPerformance}
                      margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: chartColors.tick }}
                        axisLine={{ stroke: chartColors.axis }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 11, fill: chartColors.tick }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => [
                          name === 'Share Rate %' ? `${String(value)}%` : String(value),
                          String(name),
                        ]}
                        contentStyle={{
                          backgroundColor: chartColors.tooltipBg,
                          borderColor: chartColors.tooltipBorder,
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: chartColors.tooltipText,
                        }}
                        itemStyle={{ color: chartColors.tooltipText }}
                        labelStyle={{ color: chartColors.tooltipText, fontWeight: 600 }}
                      />
                      <Legend iconSize={10} wrapperStyle={{ fontSize: '11px', color: chartColors.tick }} />
                      <Bar dataKey="interviews" name="Interviews" fill={chartColors.barInterviews} radius={[3, 3, 0, 0]} maxBarSize={32} />
                      <Line type="monotone" dataKey="momConversionPct" name="Share Rate %" stroke={chartColors.lineShare} strokeWidth={2.5} dot={{ r: 3 }} />
                    </ComposedChart>
                  )}
                </ResponsiveContainer>
              </div>
            </section>

            {/* Ledger + Source Effectiveness */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
              {/* Month-on-Month Ledger */}
              <section className="xl:col-span-7 bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#F4F6F8] border-b border-[#E2E6EC]">
                  <h2 className="text-xs font-semibold text-[#334155]">Month-on-Month Ledger</h2>
                </div>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-[#F0F4F9]">
                  {monthlyReversed.map((m) => (
                    <div key={m.month} className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A]">{m.label}</span>
                        {m.momSourcedDeltaPct !== null ? (
                          <DeltaBadge value={m.momSourcedDeltaPct} suffix="%" />
                        ) : (
                          <span className="text-[10.5px] font-mono text-[#94A3B8]">Day 1</span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                        <div>
                          <div className="font-sans text-[10px] text-[#64748B]">Sourced</div>
                          <div className="font-semibold text-[#0F172A]">{m.sourced}</div>
                        </div>
                        <div>
                          <div className="font-sans text-[10px] text-[#64748B]">Shared</div>
                          <div className="font-semibold text-[#1967D2]">{m.clientShared}</div>
                        </div>
                        <div>
                          <div className="font-sans text-[10px] text-[#64748B]">Offers</div>
                          <div className="font-semibold text-[#B45309]">{m.offers}</div>
                        </div>
                        <div>
                          <div className="font-sans text-[10px] text-[#64748B]">Joined</div>
                          <div className="font-semibold text-[#15803D]">{m.joined}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11.5px]">
                    <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA]">
                      <tr className="text-[10.5px] font-semibold text-[#475569]">
                        <th className="px-3.5 py-2">Month</th>
                        <th className="px-2 py-2 text-right">Src</th>
                        <th className="px-2 py-2 text-right">MoM</th>
                        <th className="px-2 py-2 text-right">Int</th>
                        <th className="px-2 py-2 text-right">Shr</th>
                        <th className="px-2 py-2 text-right">Shr%</th>
                        <th className="px-2 py-2 text-right">Iv</th>
                        <th className="px-2 py-2 text-right">Off</th>
                        <th className="px-2 py-2 text-right">Join</th>
                        <th className="px-3.5 py-2 text-right">Rej</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F4F9] font-mono tabular-nums">
                      {monthlyReversed.map((m) => (
                        <tr key={m.month} className="hover:bg-[#F6F8FC]">
                          <td className="px-3.5 py-2 font-sans font-medium text-[#0F172A] whitespace-nowrap">
                            {m.label}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold text-[#0F172A]">{m.sourced}</td>
                          <td className="px-2 py-2 text-right font-sans">
                            {m.momSourcedDeltaPct !== null ? (
                              <DeltaBadge value={m.momSourcedDeltaPct} suffix="%" />
                            ) : (
                              <span className="text-[10px] text-[#94A3B8]">D1</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right text-[#475569]">{m.internalPassed}</td>
                          <td className="px-2 py-2 text-right text-[#1967D2] font-medium">{m.clientShared}</td>
                          <td className="px-2 py-2 text-right text-[#475569]">{m.momConversionPct}%</td>
                          <td className="px-2 py-2 text-right text-[#475569]">{m.interviews}</td>
                          <td className="px-2 py-2 text-right text-[#B45309] font-medium">{m.offers}</td>
                          <td className="px-2 py-2 text-right text-[#15803D] font-semibold">{m.joined}</td>
                          <td className="px-3.5 py-2 text-right text-[#B91C1C]">{m.rejected}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Source Effectiveness */}
              <section className="xl:col-span-5 bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#F2F3FF] border-b border-[#DFE2FE]">
                  <h2 className="text-xs font-semibold text-[#3730A3]">Source Effectiveness</h2>
                </div>
                {data.sourceEffectiveness.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#64748B]">No sourcing data yet.</div>
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="md:hidden divide-y divide-[#F0F4F9]">
                      {data.sourceEffectiveness.map((s) => (
                        <div key={s.source} className="p-3.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[#0F172A] truncate">{s.source}</div>
                            <div className="text-[11px] font-mono tabular-nums text-[#64748B]">
                              {s.sourced} sourced · {s.clientShared} shared · {s.conversionPct}%
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums">
                            <div className="text-xs font-semibold text-[#15803D]">{s.joined}</div>
                            <div className="text-[10px] font-sans text-[#64748B]">joined</div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {/* Desktop table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-[11.5px]">
                        <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA]">
                          <tr className="text-left text-[10.5px] font-semibold text-[#475569]">
                            <th className="px-3.5 py-2">Source</th>
                            <th className="px-2 py-2 text-right">Sourced</th>
                            <th className="px-2 py-2 text-right">Shared</th>
                            <th className="px-2 py-2 text-right">Rate</th>
                            <th className="px-3.5 py-2 text-right">Joined</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0F4F9] font-mono tabular-nums">
                          {data.sourceEffectiveness.map((s) => (
                            <tr key={s.source} className="hover:bg-[#F6F8FC]">
                              <td className="px-3.5 py-2 font-sans font-medium text-[#0F172A] truncate max-w-[160px]">
                                {s.source}
                              </td>
                              <td className="px-2 py-2 text-right text-[#475569]">{s.sourced}</td>
                              <td className="px-2 py-2 text-right text-[#1967D2]">{s.clientShared}</td>
                              <td className="px-2 py-2 text-right text-[#475569]">{s.conversionPct}%</td>
                              <td className="px-3.5 py-2 text-right font-semibold text-[#15803D]">
                                {s.joined}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ================= WINDOW 4: PEOPLE ================= */}
        {activeTab === 'people' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-stretch">
              {/* Candidates by Client */}
              <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    {isAllScope ? 'Candidates by Client' : 'My Clients'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('candidates')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1557B0] hover:underline cursor-pointer"
                  >
                    <span>Master Database</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-4 space-y-2.5 flex-1">
                  {data.clientBreakdown.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#64748B]">
                      No candidates added yet.
                    </div>
                  ) : (
                    data.clientBreakdown.map((c) => (
                      <div key={c.client} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#0F172A] truncate">{c.client}</span>
                          <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                            {c.count}
                          </span>
                        </div>
                        <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#334155] rounded-full"
                            style={{
                              width: `${Math.max(5, Math.round((c.count / maxClient) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Recruiter Summary / Personal Activity */}
              <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 bg-[#F2F3FF] border-b border-[#DFE2FE]">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    {isAllScope ? 'Recruiter Summary' : 'Recent Activity'}
                  </h2>
                </div>
                {isAllScope ? (
                  data.recruiterSummary.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#64748B]">
                      No recruiter activity recorded yet.
                    </div>
                  ) : (
                    <>
                      {/* Mobile cards */}
                      <div className="md:hidden divide-y divide-[#F0F4F9]">
                        {data.recruiterSummary.map((r) => (
                          <div key={r.recruiter} className="p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#0F172A]">
                                {r.recruiter}
                              </span>
                              <span className="text-xs font-mono tabular-nums font-semibold text-[#15803D]">
                                {r.joined} joined
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-[#475569]">
                              <span>{r.total} sourced</span>
                              <span>·</span>
                              <span>{r.clientShared} shared</span>
                              <span>·</span>
                              <span className="text-[#B45309]">{r.offers} offers</span>
                            </div>
                          </div>
                        ))}
                      </div>
                      {/* Desktop table */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA]">
                            <tr className="text-left text-[10.5px] font-semibold text-[#475569]">
                              <th className="px-4 py-2">Recruiter</th>
                              <th className="px-2 py-2 text-right">Sourced</th>
                              <th className="px-2 py-2 text-right">Shared</th>
                              <th className="px-2 py-2 text-right">Offers</th>
                              <th className="px-4 py-2 text-right">Joined</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F0F4F9] font-mono tabular-nums">
                            {data.recruiterSummary.map((r) => (
                              <tr key={r.recruiter} className="hover:bg-[#F6F8FC]">
                                <td className="px-4 py-2.5 font-sans font-medium text-[#0F172A]">
                                  {r.recruiter}
                                </td>
                                <td className="px-2 py-2.5 text-right text-[#475569]">{r.total}</td>
                                <td className="px-2 py-2.5 text-right text-[#475569]">
                                  {r.clientShared}
                                </td>
                                <td className="px-2 py-2.5 text-right text-[#B45309]">{r.offers}</td>
                                <td className="px-4 py-2.5 text-right font-semibold text-[#15803D]">
                                  {r.joined}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )
                ) : data.recentLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#64748B]">
                    Your personal actions will appear here as you source candidates and update interviews.
                  </div>
                ) : (
                  <div className="divide-y divide-[#F0F4F9]">
                    {data.recentLogs.map((l) => (
                      <div
                        key={l.id}
                        className="px-4 py-2.5 flex items-start justify-between gap-3"
                      >
                        <span className="text-xs text-[#334155]">{l.summary}</span>
                        <span className="text-[11px] font-mono tabular-nums text-[#64748B] shrink-0">
                          {formatDateShort(l.createdAt.slice(0, 10))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Upcoming Joiners Full Window */}
            <section className="bg-white border border-[#DDE3EA] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#EEF9FA] border-b border-[#CFF0F3] flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#0F172A]">Upcoming Joiners Schedule</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('offers')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5F66] hover:underline cursor-pointer"
                >
                  <span>Manage Offers &amp; DOJ</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {data.upcomingDojs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  No upcoming DOJ dates scheduled yet.
                </div>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="md:hidden divide-y divide-[#F0F4F9]">
                    {data.upcomingDojs.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onOpenCandidate(d.id)}
                        className="w-full p-3.5 text-left hover:bg-[#F0F6FF]/60 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            {d.candidateName}
                          </div>
                          <div className="text-[11px] text-[#475569] truncate">
                            {d.clientName} · {d.profileName}
                          </div>
                          <div className="text-[10.5px] text-[#64748B] mt-0.5">
                            Offer: {d.offerStatus || 'Draft'}
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[#0F172A] shrink-0">
                          {formatDateShort(d.expectedDoj)}
                        </span>
                      </button>
                    ))}
                  </div>
                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA]">
                        <tr className="text-left text-[10.5px] font-semibold text-[#475569]">
                          <th className="px-4 py-2">Candidate</th>
                          <th className="px-3 py-2">Client · Role</th>
                          <th className="px-3 py-2">Offer Status</th>
                          <th className="px-4 py-2 text-right">Expected DOJ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F4F9]">
                        {data.upcomingDojs.map((d) => (
                          <tr
                            key={d.id}
                            onClick={() => onOpenCandidate(d.id)}
                            className="hover:bg-[#F0F6FF]/60 cursor-pointer"
                          >
                            <td className="px-4 py-2.5 font-medium text-[#0F172A] whitespace-nowrap">
                              {d.candidateName}
                            </td>
                            <td className="px-3 py-2.5 text-[#475569]">
                              {d.clientName} · {d.profileName}
                            </td>
                            <td className="px-3 py-2.5 text-[#475569] whitespace-nowrap">
                              {d.offerStatus || 'Draft'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                              {formatDateShort(d.expectedDoj)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
