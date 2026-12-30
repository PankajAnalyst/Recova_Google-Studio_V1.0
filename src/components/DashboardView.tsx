import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  Calendar,
  Clock,
  Minus,
  TrendingUp,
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
}

type TrendView = 'volume' | 'conversion' | 'ledger';
type InsightTab = 'clients' | 'sources' | 'joiners' | 'team';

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

function DeltaBadge({ value, suffix = '' }: { value: number; suffix?: string }) {
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#047857] tabular-nums">
        <ArrowUpRight className="w-3 h-3" />+{value}
        {suffix}
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#B91C1C] tabular-nums">
        <ArrowDownRight className="w-3 h-3" />
        {value}
        {suffix}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#64748B] tabular-nums">
      <Minus className="w-3 h-3" />0{suffix}
    </span>
  );
}

export function DashboardView({ onNavigate, onOpenCandidate, refreshKey }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trendView, setTrendView] = useState<TrendView>('volume');
  const [insightTab, setInsightTab] = useState<InsightTab>('clients');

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

  if (loading) {
    return (
      <div className="lg:h-full lg:min-h-0 flex flex-col gap-2">
        <div className="h-10 shrink-0 bg-white border border-[#DDE3EA] rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 shrink-0">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[58px] bg-white border border-[#DDE3EA] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-9 shrink-0 bg-white border border-[#DDE3EA] rounded-lg animate-pulse" />
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 lg:grid-rows-2 gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="min-h-[250px] lg:min-h-0 bg-white border border-[#DDE3EA] rounded-lg animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-[#FECACA] rounded-lg p-6 text-sm text-[#B91C1C]">
        {error || 'No dashboard data available.'}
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
      rateLabel: `${data.conversionRates.internalToClientPct}% of clr`,
      pct:
        data.totals.totalCandidates > 0
          ? Math.round((data.productivity.clientSharedCount / data.totals.totalCandidates) * 100)
          : 0,
      bar: 'bg-[#1A73E8]',
    },
    {
      label: 'Offers Generated',
      count: data.productivity.offersCount,
      rateLabel: `${data.conversionRates.clientToOfferPct}% of shr`,
      pct:
        data.totals.totalCandidates > 0
          ? Math.round((data.productivity.offersCount / data.totals.totalCandidates) * 100)
          : 0,
      bar: 'bg-[#B45309]',
    },
    {
      label: 'Total Joined',
      count: data.productivity.joinedAllTime,
      rateLabel: `${data.conversionRates.offerToJoinPct}% of off`,
      pct:
        data.totals.totalCandidates > 0
          ? Math.round((data.productivity.joinedAllTime / data.totals.totalCandidates) * 100)
          : 0,
      bar: 'bg-[#15803D]',
    },
  ];

  const insightTabs: Array<{ id: InsightTab; label: string }> = [
    { id: 'clients', label: 'Clients' },
    { id: 'sources', label: 'Sources' },
    { id: 'joiners', label: 'Joiners' },
    { id: 'team', label: isAllScope ? 'Team' : 'Activity' },
  ];

  const trendTabs: Array<{ id: TrendView; label: string }> = [
    { id: 'volume', label: 'Volume' },
    { id: 'conversion', label: 'Share %' },
    { id: 'ledger', label: 'Ledger' },
  ];

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-2">
      {/* Row 1: Compact Header + Inline Day-1 Velocity Strip */}
      <div className="shrink-0 bg-white border border-[#DDE3EA] rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[15px] font-semibold tracking-tight text-[#0F172A] whitespace-nowrap">
            {isAllScope ? 'Recruitment Overview' : 'My Performance Dashboard'}
          </h1>
          <span className="text-[11px] font-medium text-[#64748B] whitespace-nowrap hidden sm:inline">
            {isAllScope ? 'All Team Scope' : 'Personal Data Only'}
          </span>
          {data.productivity.overdueSlaCount > 0 && (
            <button
              onClick={() => onNavigate('candidates')}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] rounded-md cursor-pointer tabular-nums whitespace-nowrap shrink-0"
            >
              <AlertCircle className="w-3 h-3" />
              <span>{data.productivity.overdueSlaCount} SLA overdue</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] tabular-nums">
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Calendar className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" />
            <span className="text-[#64748B]">Day 1:</span>
            <span className="font-mono font-semibold text-[#0F172A]">
              {formatDateShort(data.memberSince)}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" />
            <span className="text-[#64748B]">Active:</span>
            <span className="font-mono font-semibold text-[#0F172A]">
              {data.activeDaysCount}d ({data.productivity.avgSourcedPerActiveDay}/d)
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <TrendingUp className="w-3.5 h-3.5 text-[#047857] shrink-0" />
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
            <span className="font-mono font-semibold text-[#047857]">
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
      </div>

      {/* Row 2A: 6 Equal Clickable Primary KPIs */}
      <div className="shrink-0 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        {kpis.map((k) => (
          <button
            key={k.label}
            onClick={() => onNavigate(k.target)}
            className="text-left bg-white border border-[#DDE3EA] hover:border-[#1A73E8] rounded-lg px-3 py-2 transition-colors cursor-pointer"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-medium text-[#64748B] truncate">{k.label}</span>
              <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] leading-none">
                {k.value}
              </span>
            </div>
            <div className="text-[10.5px] text-[#64748B] mt-1 truncate">{k.sub}</div>
          </button>
        ))}
      </div>

      {/* Row 2B: Slim Month-on-Month Pulse Strip */}
      <div className="shrink-0 bg-white border border-[#DDE3EA] rounded-lg px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="text-xs font-semibold text-[#0F172A]">MoM Pulse</span>
          <span className="text-[11px] text-[#64748B]">
            {data.currentMonthVsLast.current.label}
            {data.currentMonthVsLast.previous
              ? ` vs ${data.currentMonthVsLast.previous.label}`
              : ''}
          </span>
          {data.currentMonthVsLast.current.momSourcedDeltaPct !== null && (
            <span className="inline-flex items-center gap-1 pl-2 border-l border-[#DDE3EA] text-[11px] text-[#475569]">
              Sourcing:
              <DeltaBadge
                value={data.currentMonthVsLast.current.momSourcedDeltaPct}
                suffix="%"
              />
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {momCards.map((m) => (
            <div key={m.label} className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-[11px] text-[#64748B]">{m.label}</span>
              <span className="text-[13px] font-bold font-mono tabular-nums text-[#0F172A]">
                {m.current}
              </span>
              <DeltaBadge value={m.delta} />
              <span className="text-[10px] text-[#94A3B8] font-mono tabular-nums hidden xl:inline">
                (prev {m.previous})
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Row 3: Strict Symmetrical 2x2 Equal-Height Zero-Scroll Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 lg:grid-rows-2 gap-2.5">
        {/* Q1 (Top-Left): Monthly Performance Trend + Ledger Toggle */}
        <section className="min-h-[260px] lg:min-h-0 min-w-0 bg-white border border-[#DDE3EA] rounded-lg flex flex-col overflow-hidden">
          <div className="shrink-0 h-10 px-3.5 border-b border-[#F0F4F9] bg-[#F8FAFC]/60 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <h2 className="text-[12.5px] font-semibold text-[#0F172A] whitespace-nowrap truncate">
                Monthly Performance Trend
              </h2>
              <span className="text-[10.5px] text-[#64748B] whitespace-nowrap hidden sm:inline">
                {data.monthlyPerformance.length} mo
              </span>
            </div>
            <div className="inline-flex rounded-md border border-[#DDE3EA] bg-[#F6F8FC] p-0.5 shrink-0">
              {trendTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTrendView(t.id)}
                  className={`px-2 py-0.5 text-[10.5px] font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                    trendView === t.id
                      ? 'bg-white text-[#1967D2] border border-[#DDE3EA]'
                      : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {trendView === 'ledger' ? (
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                  <tr className="text-[10.5px] font-semibold text-[#475569]">
                    <th className="px-3 py-1.5">Month</th>
                    <th className="px-2 py-1.5 text-right">Src</th>
                    <th className="px-2 py-1.5 text-right">MoM</th>
                    <th className="px-2 py-1.5 text-right">Int</th>
                    <th className="px-2 py-1.5 text-right">Shr</th>
                    <th className="px-2 py-1.5 text-right">Shr%</th>
                    <th className="px-2 py-1.5 text-right">Iv</th>
                    <th className="px-2 py-1.5 text-right">Off</th>
                    <th className="px-2 py-1.5 text-right">Join</th>
                    <th className="px-3 py-1.5 text-right">Rej</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F9] font-mono tabular-nums">
                  {monthlyReversed.map((m) => (
                    <tr key={m.month} className="hover:bg-[#F6F8FC]">
                      <td className="px-3 py-1.5 font-sans font-medium text-[#0F172A] whitespace-nowrap">
                        {m.label}
                      </td>
                      <td className="px-2 py-1.5 text-right font-semibold text-[#0F172A]">
                        {m.sourced}
                      </td>
                      <td className="px-2 py-1.5 text-right font-sans">
                        {m.momSourcedDeltaPct !== null ? (
                          <DeltaBadge value={m.momSourcedDeltaPct} suffix="%" />
                        ) : (
                          <span className="text-[10px] text-[#94A3B8]">D1</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right text-[#475569]">{m.internalPassed}</td>
                      <td className="px-2 py-1.5 text-right text-[#1967D2] font-medium">
                        {m.clientShared}
                      </td>
                      <td className="px-2 py-1.5 text-right text-[#475569]">{m.momConversionPct}%</td>
                      <td className="px-2 py-1.5 text-right text-[#475569]">{m.interviews}</td>
                      <td className="px-2 py-1.5 text-right text-[#B45309] font-medium">{m.offers}</td>
                      <td className="px-2 py-1.5 text-right text-[#047857] font-semibold">
                        {m.joined}
                      </td>
                      <td className="px-3 py-1.5 text-right text-[#B91C1C]">{m.rejected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex-1 min-h-0 min-w-0 w-full px-2.5 pt-2.5 pb-1.5">
              <ResponsiveContainer width="100%" height="100%">
                {trendView === 'volume' ? (
                  <ComposedChart
                    data={data.monthlyPerformance}
                    margin={{ top: 4, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10.5, fill: '#64748B' }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10.5, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#DDE3EA',
                        borderRadius: '8px',
                        fontSize: '11.5px',
                        color: '#0F172A',
                      }}
                    />
                    <Legend iconSize={9} wrapperStyle={{ fontSize: '10.5px', paddingTop: '2px' }} />
                    <Bar dataKey="sourced" name="Sourced" fill="#334155" radius={[3, 3, 0, 0]} maxBarSize={26} />
                    <Bar
                      dataKey="clientShared"
                      name="Client Shared"
                      fill="#1A73E8"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={26}
                    />
                    <Bar dataKey="offers" name="Offers" fill="#B45309" radius={[3, 3, 0, 0]} maxBarSize={26} />
                    <Line
                      type="monotone"
                      dataKey="joined"
                      name="Joined"
                      stroke="#15803D"
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                ) : (
                  <ComposedChart
                    data={data.monthlyPerformance}
                    margin={{ top: 4, right: 10, left: -14, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10.5, fill: '#64748B' }}
                      axisLine={{ stroke: '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 10.5, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value: unknown, name: unknown) => [
                        name === 'Share Rate %' ? `${String(value)}%` : String(value),
                        String(name),
                      ]}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#DDE3EA',
                        borderRadius: '8px',
                        fontSize: '11.5px',
                        color: '#0F172A',
                      }}
                    />
                    <Legend iconSize={9} wrapperStyle={{ fontSize: '10.5px', paddingTop: '2px' }} />
                    <Bar
                      dataKey="interviews"
                      name="Interviews"
                      fill="#93C5FD"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={32}
                    />
                    <Line
                      type="monotone"
                      dataKey="momConversionPct"
                      name="Share Rate %"
                      stroke="#1A73E8"
                      strokeWidth={2.5}
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Q2 (Top-Right): Lifetime Conversion Funnel */}
        <section className="min-h-[260px] lg:min-h-0 min-w-0 bg-white border border-[#DDE3EA] rounded-lg flex flex-col overflow-hidden">
          <div className="shrink-0 h-10 px-3.5 border-b border-[#F0F4F9] bg-[#F8FAFC]/60 flex items-center justify-between gap-2">
            <h2 className="text-[12.5px] font-semibold text-[#0F172A] whitespace-nowrap truncate">
              Lifetime Conversion Funnel
            </h2>
            <span className="text-[11px] font-mono tabular-nums font-semibold text-[#047857] whitespace-nowrap shrink-0">
              {data.productivity.avgDaysToOffer !== null
                ? `${data.productivity.avgDaysToOffer}d to offer`
                : '—'}
            </span>
          </div>

          <div className="flex-1 min-h-0 px-3.5 py-2.5 flex flex-col gap-2.5">
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5">
              {conversionSteps.map((step) => (
                <div key={step.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#0F172A]">{step.label}</span>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="text-[10.5px] text-[#64748B]">{step.rateLabel}</span>
                      <span className="font-mono font-semibold text-[#0F172A] min-w-[28px] text-right">
                        {step.count}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${step.bar}`}
                      style={{ width: `${step.count > 0 ? Math.max(4, step.pct) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="shrink-0 pt-2 border-t border-[#F0F4F9] grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-[#F6F8FC] border border-[#F0F4F9] py-1.5">
                <div className="text-[10px] text-[#64748B]">Interviews</div>
                <div className="text-[13px] font-bold font-mono tabular-nums text-[#0F172A]">
                  {data.productivity.clientInterviewsConducted}
                </div>
              </div>
              <div className="rounded-md bg-[#F6F8FC] border border-[#F0F4F9] py-1.5">
                <div className="text-[10px] text-[#64748B]">Drop / Reject</div>
                <div className="text-[13px] font-bold font-mono tabular-nums text-[#B91C1C]">
                  {data.productivity.rejectedCount}
                </div>
              </div>
              <div className="rounded-md bg-[#F6F8FC] border border-[#F0F4F9] py-1.5">
                <div className="text-[10px] text-[#64748B]">SLA Overdue</div>
                <div
                  className={`text-[13px] font-bold font-mono tabular-nums ${
                    data.productivity.overdueSlaCount > 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                  }`}
                >
                  {data.productivity.overdueSlaCount}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Q3 (Bottom-Left): Pipeline Distribution */}
        <section className="min-h-[260px] lg:min-h-0 min-w-0 bg-white border border-[#DDE3EA] rounded-lg flex flex-col overflow-hidden">
          <div className="shrink-0 h-10 px-3.5 border-b border-[#F0F4F9] bg-[#F8FAFC]/60 flex items-center justify-between gap-2">
            <h2 className="text-[12.5px] font-semibold text-[#0F172A] whitespace-nowrap truncate">
              Pipeline Distribution
            </h2>
            <button
              onClick={() => onNavigate('pipeline')}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1967D2] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Board</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="flex-1 min-h-0 px-3.5 py-2.5 flex flex-col justify-between gap-1">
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
                  onClick={() => onNavigate('candidates', { stage })}
                  className="w-full grid grid-cols-12 items-center gap-2 text-left group cursor-pointer"
                >
                  <span className="col-span-4 text-[11px] font-medium text-[#475569] group-hover:text-[#0F172A] truncate">
                    {stage}
                  </span>
                  <div className="col-span-7 h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                  <span className="col-span-1 text-right text-[11px] font-mono tabular-nums font-semibold text-[#0F172A]">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Q4 (Bottom-Right): Operational Insights (Clients / Sources / Joiners / Team) */}
        <section className="min-h-[260px] lg:min-h-0 min-w-0 bg-white border border-[#DDE3EA] rounded-lg flex flex-col overflow-hidden">
          <div className="shrink-0 h-10 px-3.5 border-b border-[#F0F4F9] bg-[#F8FAFC]/60 flex items-center justify-between gap-2">
            <h2 className="text-[12.5px] font-semibold text-[#0F172A] whitespace-nowrap truncate">
              {insightTab === 'clients'
                ? isAllScope
                  ? 'Candidates by Client'
                  : 'My Clients'
                : insightTab === 'sources'
                  ? 'Source Effectiveness'
                  : insightTab === 'joiners'
                    ? 'Upcoming Joiners'
                    : isAllScope
                      ? 'Recruiter Summary'
                      : 'Recent Activity'}
            </h2>
            <div className="inline-flex rounded-md border border-[#DDE3EA] bg-[#F6F8FC] p-0.5 shrink-0">
              {insightTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInsightTab(t.id)}
                  className={`px-2 py-0.5 text-[10.5px] font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                    insightTab === t.id
                      ? 'bg-white text-[#1967D2] border border-[#DDE3EA]'
                      : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {insightTab === 'clients' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div
                className={`flex-1 min-h-0 px-3.5 py-2.5 overflow-y-auto flex flex-col ${
                  data.clientBreakdown.length > 0 && data.clientBreakdown.length <= 8
                    ? 'justify-between gap-1.5'
                    : 'gap-2.5'
                }`}
              >
                {data.clientBreakdown.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#64748B]">
                    No candidates added yet.
                  </div>
                ) : (
                  data.clientBreakdown.map((c) => (
                    <div key={c.client} className="grid grid-cols-12 items-center gap-2">
                      <span className="col-span-4 text-[11px] font-medium text-[#0F172A] truncate">
                        {c.client}
                      </span>
                      <div className="col-span-7 h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#334155] rounded-full"
                          style={{
                            width: `${Math.max(5, Math.round((c.count / maxClient) * 100))}%`,
                          }}
                        />
                      </div>
                      <span className="col-span-1 text-right text-[11px] font-mono tabular-nums font-semibold text-[#0F172A]">
                        {c.count}
                      </span>
                    </div>
                  ))
                )}
              </div>
              <div className="shrink-0 px-3.5 py-1.5 border-t border-[#F0F4F9] flex items-center justify-between text-[10.5px] text-[#64748B]">
                <span className="font-mono tabular-nums">
                  {data.clientBreakdown.length} client{data.clientBreakdown.length === 1 ? '' : 's'}
                </span>
                <button
                  onClick={() => onNavigate('candidates')}
                  className="inline-flex items-center gap-1 font-medium text-[#1967D2] hover:underline cursor-pointer"
                >
                  <span>Master Database</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {insightTab === 'sources' && (
            <div className="flex-1 min-h-0 overflow-auto">
              {data.sourceEffectiveness.length === 0 ? (
                <div className="h-full flex items-center justify-center p-4 text-xs text-[#64748B]">
                  No sourcing data yet.
                </div>
              ) : (
                <table className="w-full text-[11px]">
                  <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                    <tr className="text-left text-[10.5px] font-semibold text-[#475569]">
                      <th className="px-3.5 py-1.5">Source</th>
                      <th className="px-2 py-1.5 text-right">Sourced</th>
                      <th className="px-2 py-1.5 text-right">Shared</th>
                      <th className="px-2 py-1.5 text-right">Rate</th>
                      <th className="px-3.5 py-1.5 text-right">Joined</th>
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
                        <td className="px-3.5 py-2 text-right font-semibold text-[#047857]">
                          {s.joined}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {insightTab === 'joiners' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-auto">
                {data.upcomingDojs.length === 0 ? (
                  <div className="h-full flex items-center justify-center p-4 text-xs text-[#64748B]">
                    No upcoming DOJ dates scheduled yet.
                  </div>
                ) : (
                  <table className="w-full text-[11px]">
                    <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                      <tr className="text-left text-[10.5px] font-semibold text-[#475569]">
                        <th className="px-3.5 py-1.5">Candidate</th>
                        <th className="px-2 py-1.5">Client · Role</th>
                        <th className="px-2 py-1.5">Offer</th>
                        <th className="px-3.5 py-1.5 text-right">DOJ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F4F9]">
                      {data.upcomingDojs.map((d) => (
                        <tr
                          key={d.id}
                          onClick={() => onOpenCandidate(d.id)}
                          className="hover:bg-[#F0F6FF]/60 cursor-pointer"
                        >
                          <td className="px-3.5 py-2 font-medium text-[#0F172A] whitespace-nowrap">
                            {d.candidateName}
                          </td>
                          <td className="px-2 py-2 text-[#475569] truncate max-w-[160px]">
                            {d.clientName} · {d.profileName}
                          </td>
                          <td className="px-2 py-2 text-[#475569] whitespace-nowrap">
                            {d.offerStatus || 'Draft'}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                            {formatDateShort(d.expectedDoj)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="shrink-0 px-3.5 py-1.5 border-t border-[#F0F4F9] flex items-center justify-between text-[10.5px] text-[#64748B]">
                <span className="font-mono tabular-nums">
                  {data.upcomingDojs.length} pending
                </span>
                <button
                  onClick={() => onNavigate('offers')}
                  className="inline-flex items-center gap-1 font-medium text-[#1967D2] hover:underline cursor-pointer"
                >
                  <span>Offers & DOJ</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {insightTab === 'team' && (
            <div className="flex-1 min-h-0 overflow-auto">
              {isAllScope ? (
                data.recruiterSummary.length === 0 ? (
                  <div className="h-full flex items-center justify-center p-4 text-xs text-[#64748B]">
                    No recruiter activity recorded yet.
                  </div>
                ) : (
                  <table className="w-full text-[11px]">
                    <thead className="sticky top-0 z-10 bg-[#F0F4F9] border-b border-[#DDE3EA]">
                      <tr className="text-left text-[10.5px] font-semibold text-[#475569]">
                        <th className="px-3.5 py-1.5">Recruiter</th>
                        <th className="px-2 py-1.5 text-right">Sourced</th>
                        <th className="px-2 py-1.5 text-right">Shared</th>
                        <th className="px-2 py-1.5 text-right">Offers</th>
                        <th className="px-3.5 py-1.5 text-right">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F4F9] font-mono tabular-nums">
                      {data.recruiterSummary.map((r) => (
                        <tr key={r.recruiter} className="hover:bg-[#F6F8FC]">
                          <td className="px-3.5 py-2 font-sans font-medium text-[#0F172A]">
                            {r.recruiter}
                          </td>
                          <td className="px-2 py-2 text-right text-[#475569]">{r.total}</td>
                          <td className="px-2 py-2 text-right text-[#475569]">{r.clientShared}</td>
                          <td className="px-2 py-2 text-right text-[#B45309]">{r.offers}</td>
                          <td className="px-3.5 py-2 text-right font-semibold text-[#15803D]">
                            {r.joined}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : data.recentLogs.length === 0 ? (
                <div className="h-full flex items-center justify-center p-4 text-xs text-[#64748B]">
                  Your personal actions will appear here as you source candidates and update
                  interviews.
                </div>
              ) : (
                <div className="divide-y divide-[#F0F4F9]">
                  {data.recentLogs.map((l) => (
                    <div
                      key={l.id}
                      className="px-3.5 py-2 flex items-center justify-between gap-3"
                    >
                      <span className="text-[11px] text-[#334155] truncate">{l.summary}</span>
                      <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] shrink-0">
                        {formatDateShort(l.createdAt.slice(0, 10))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
