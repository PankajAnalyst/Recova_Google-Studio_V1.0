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
      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#047857] tabular-nums">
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

export function DashboardView({ onNavigate, onOpenCandidate, refreshKey }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartMode, setChartMode] = useState<'volume' | 'conversion'>('volume');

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
      <div className="space-y-5">
        <div className="h-24 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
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
      sub: isAllScope ? 'Open client mandates' : 'Open roles you worked',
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
      label: 'Sourced (Day 1 → Now)',
      count: data.totals.totalCandidates,
      rateLabel: 'Base 100%',
      pct: data.totals.totalCandidates > 0 ? 100 : 0,
      bar: 'bg-[#334155]',
    },
    {
      label: 'Internal Cleared',
      count: data.productivity.internalClearedCount,
      rateLabel: `${data.conversionRates.sourcedToInternalPct}% of sourced`,
      pct: data.conversionRates.sourcedToInternalPct,
      bar: 'bg-[#1D4ED8]',
    },
    {
      label: 'Shared with Client',
      count: data.productivity.clientSharedCount,
      rateLabel: `${data.conversionRates.internalToClientPct}% of cleared`,
      pct:
        data.totals.totalCandidates > 0
          ? Math.round((data.productivity.clientSharedCount / data.totals.totalCandidates) * 100)
          : 0,
      bar: 'bg-[#1D4ED8]',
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

  const monthlyReversed = [...data.monthlyPerformance].reverse();

  return (
    <div className="space-y-5">
      {/* Header + Day-1 Productivity Summary */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
              {isAllScope ? 'Recruitment Overview' : 'My Performance Dashboard'}
            </h1>
            <span
              className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${
                isAllScope
                  ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD]'
                  : 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]'
              }`}
            >
              {isAllScope ? 'All Team Scope' : 'Personal Data Only'}
            </span>
          </div>
          <p className="text-sm text-[#64748B] mt-0.5">
            {isAllScope
              ? 'Organization-wide sourcing, conversion velocity, month-on-month trends, and recruiter leaderboard.'
              : `${data.profileName} · Showing only candidates, interviews, offers, placements, and activity owned by you.`}
          </p>
        </div>

        {data.productivity.overdueSlaCount > 0 && (
          <button
            onClick={() => onNavigate('candidates')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] rounded-md cursor-pointer tabular-nums"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>
              {data.productivity.overdueSlaCount}{' '}
              {isAllScope ? 'team SLA overdue' : 'of your candidates SLA overdue'}
            </span>
          </button>
        )}
      </div>

      {/* Day-1 Journey & Productivity Strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0]">
        <div className="pt-2 md:pt-0 first:pt-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
            <Calendar className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>Day 1 Started</span>
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
            {formatDateShort(data.memberSince)}
          </div>
          <div className="text-[11px] text-[#64748B] tabular-nums">
            {data.tenureDays} day{data.tenureDays === 1 ? '' : 's'} tracked
          </div>
        </div>

        <div className="pt-2 md:pt-0 md:pl-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
            <Clock className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>Active Days</span>
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
            {data.activeDaysCount} days
          </div>
          <div className="text-[11px] text-[#64748B] tabular-nums">
            {data.productivity.avgSourcedPerActiveDay}/day avg output
          </div>
        </div>

        <div className="pt-2 md:pt-0 md:pl-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
            <TrendingUp className="w-3.5 h-3.5 text-[#047857]" />
            <span>Weekly Pace</span>
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
            {data.productivity.avgSourcedPerWeek} / wk
          </div>
          <div className="text-[11px] text-[#64748B] tabular-nums">
            Sourced since Day 1
          </div>
        </div>

        <div className="pt-2 md:pt-0 md:pl-4">
          <div className="text-[11px] font-medium text-[#64748B]">Client Share Speed</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
            {data.productivity.avgDaysToClientShare !== null
              ? `${data.productivity.avgDaysToClientShare} days`
              : '—'}
          </div>
          <div className="text-[11px] text-[#64748B] tabular-nums">
            Avg sourced → shared
          </div>
        </div>

        <div className="pt-2 md:pt-0 md:pl-4">
          <div className="text-[11px] font-medium text-[#64748B]">Overall Hire Rate</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-[#047857] mt-1">
            {data.conversionRates.overallHireRatePct}%
          </div>
          <div className="text-[11px] text-[#64748B] tabular-nums">
            {data.productivity.joinedAllTime} joined / {data.totals.totalCandidates}
          </div>
        </div>

        <div className="pt-2 md:pt-0 md:pl-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
            <Award className="w-3.5 h-3.5 text-[#B45309]" />
            <span>Best Month</span>
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
            {data.bestMonth ? data.bestMonth.label : '—'}
          </div>
          <div className="text-[11px] text-[#64748B] tabular-nums">
            {data.bestMonth
              ? `${data.bestMonth.sourced} sourced · ${data.bestMonth.joined} joined`
              : 'No data yet'}
          </div>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((k) => (
          <button
            key={k.label}
            onClick={() => onNavigate(k.target)}
            className="text-left bg-white border border-[#E2E8F0] hover:border-[#93C5FD] rounded-lg p-4 transition-colors cursor-pointer"
          >
            <div className="text-xs font-medium text-[#64748B] truncate">{k.label}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1.5">
              {k.value}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1 truncate">{k.sub}</div>
          </button>
        ))}
      </div>

      {/* This Month vs Last Month Pulse */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Month-on-Month Pulse ({data.currentMonthVsLast.current.label}
              {data.currentMonthVsLast.previous
                ? ` vs ${data.currentMonthVsLast.previous.label}`
                : ''}
              )
            </h2>
            <p className="text-[11px] text-[#64748B]">
              {isAllScope
                ? 'Team output change compared against the previous calendar month.'
                : 'Your personal productivity compared directly against your previous month.'}
            </p>
          </div>
          {data.currentMonthVsLast.current.momSourcedDeltaPct !== null && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#334155] tabular-nums">
              Sourcing MoM:{' '}
              <DeltaBadge
                value={data.currentMonthVsLast.current.momSourcedDeltaPct}
                suffix="%"
              />
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {momCards.map((m) => (
            <div
              key={m.label}
              className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#64748B]">{m.label}</span>
                <DeltaBadge value={m.delta} />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                {m.current}
              </div>
              <div className="text-[10px] text-[#64748B] tabular-nums">
                Last month: {m.previous}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Monthly Performance Chart + Lifetime Conversion Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Monthly Performance Trend (Day 1 → Present)
              </h2>
              <p className="text-[11px] text-[#64748B]">
                {data.monthlyPerformance.length} month
                {data.monthlyPerformance.length === 1 ? '' : 's'} of{' '}
                {isAllScope ? 'team' : 'personal'} recruitment output.
              </p>
            </div>
            <div className="inline-flex rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                onClick={() => setChartMode('volume')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  chartMode === 'volume'
                    ? 'bg-white text-[#1D4ED8] border border-[#E2E8F0]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Volume
              </button>
              <button
                type="button"
                onClick={() => setChartMode('conversion')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  chartMode === 'conversion'
                    ? 'bg-white text-[#1D4ED8] border border-[#E2E8F0]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Share Rate %
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'volume' ? (
                <ComposedChart
                  data={data.monthlyPerformance}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#0F172A',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="sourced" name="Sourced" fill="#334155" radius={[3, 3, 0, 0]} />
                  <Bar
                    dataKey="clientShared"
                    name="Client Shared"
                    fill="#1D4ED8"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar dataKey="offers" name="Offers" fill="#B45309" radius={[3, 3, 0, 0]} />
                  <Line
                    type="monotone"
                    dataKey="joined"
                    name="Joined"
                    stroke="#15803D"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </ComposedChart>
              ) : (
                <ComposedChart
                  data={data.monthlyPerformance}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#64748B' }}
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
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#0F172A',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="interviews"
                    name="Interviews"
                    fill="#93C5FD"
                    radius={[3, 3, 0, 0]}
                  />
                  <Line
                    type="monotone"
                    dataKey="momConversionPct"
                    name="Share Rate %"
                    stroke="#1D4ED8"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Lifetime Conversion Funnel
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Cumulative efficiency from Day 1 ({formatDateShort(data.memberSince)}).
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-[#047857]">
              {data.productivity.avgDaysToOffer !== null
                ? `${data.productivity.avgDaysToOffer}d to offer`
                : '—'}
            </span>
          </div>

          <div className="space-y-3.5 pt-1">
            {conversionSteps.map((step) => (
              <div key={step.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F172A]">{step.label}</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-[11px] text-[#64748B]">{step.rateLabel}</span>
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

          <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-3 gap-2 text-center">
            <div className="rounded bg-[#F8FAFC] p-2">
              <div className="text-[10px] text-[#64748B]">Interviews</div>
              <div className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                {data.productivity.clientInterviewsConducted}
              </div>
            </div>
            <div className="rounded bg-[#F8FAFC] p-2">
              <div className="text-[10px] text-[#64748B]">Drop / Reject</div>
              <div className="text-sm font-bold font-mono tabular-nums text-[#B91C1C]">
                {data.productivity.rejectedCount}
              </div>
            </div>
            <div className="rounded bg-[#F8FAFC] p-2">
              <div className="text-[10px] text-[#64748B]">SLA Overdue</div>
              <div
                className={`text-sm font-bold font-mono tabular-nums ${
                  data.productivity.overdueSlaCount > 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                }`}
              >
                {data.productivity.overdueSlaCount}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Month-on-Month Performance Ledger Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Month-on-Month Performance Ledger
            </h2>
            <p className="text-[11px] text-[#64748B]">
              Full monthly breakdown from {formatDateShort(data.memberSince)} through today (newest first).
            </p>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
            {monthlyReversed.length} month{monthlyReversed.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
              <tr className="text-[11px] font-medium text-[#64748B]">
                <th className="px-5 py-2.5">Month</th>
                <th className="px-3 py-2.5 text-right">Sourced</th>
                <th className="px-3 py-2.5 text-right">MoM Δ</th>
                <th className="px-3 py-2.5 text-right">Internal Pass</th>
                <th className="px-3 py-2.5 text-right">Client Shared</th>
                <th className="px-3 py-2.5 text-right">Share %</th>
                <th className="px-3 py-2.5 text-right">Interviews</th>
                <th className="px-3 py-2.5 text-right">Offers</th>
                <th className="px-3 py-2.5 text-right">Joined</th>
                <th className="px-5 py-2.5 text-right">Rejected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
              {monthlyReversed.map((m) => (
                <tr key={m.month} className="h-10 hover:bg-[#F8FAFC]">
                  <td className="px-5 py-2 font-sans font-medium text-[#0F172A] whitespace-nowrap">
                    {m.label}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-[#0F172A]">{m.sourced}</td>
                  <td className="px-3 py-2 text-right font-sans">
                    {m.momSourcedDeltaPct !== null ? (
                      <DeltaBadge value={m.momSourcedDeltaPct} suffix="%" />
                    ) : (
                      <span className="text-[11px] text-[#94A3B8]">Day 1</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right text-[#475569]">{m.internalPassed}</td>
                  <td className="px-3 py-2 text-right text-[#1D4ED8] font-medium">
                    {m.clientShared}
                  </td>
                  <td className="px-3 py-2 text-right text-[#475569]">{m.momConversionPct}%</td>
                  <td className="px-3 py-2 text-right text-[#475569]">{m.interviews}</td>
                  <td className="px-3 py-2 text-right text-[#B45309] font-medium">{m.offers}</td>
                  <td className="px-3 py-2 text-right text-[#047857] font-semibold">{m.joined}</td>
                  <td className="px-5 py-2 text-right text-[#B91C1C]">{m.rejected}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pipeline Distribution + Clients + Source Effectiveness */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Pipeline Distribution</h2>
            <button
              onClick={() => onNavigate('pipeline')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              <span>Pipeline Board</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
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
                      : 'bg-[#1D4ED8]';
              return (
                <button
                  key={stage}
                  onClick={() => onNavigate('candidates', { stage })}
                  className="w-full grid grid-cols-12 items-center gap-2 text-left group cursor-pointer"
                >
                  <span className="col-span-5 text-xs text-[#475569] group-hover:text-[#0F172A] truncate">
                    {stage}
                  </span>
                  <div className="col-span-6 h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                  <span className="col-span-1 text-right text-xs font-mono tabular-nums text-[#0F172A]">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAllScope ? 'By Client' : 'My Clients'}
            </h2>
            <button
              onClick={() => onNavigate('candidates')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          {data.clientBreakdown.length === 0 ? (
            <p className="text-xs text-[#64748B]">No candidates added yet.</p>
          ) : (
            <div className="space-y-3">
              {data.clientBreakdown.map((c) => (
                <div key={c.client} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#0F172A] truncate">{c.client}</span>
                    <span className="font-mono tabular-nums text-[#475569]">{c.count}</span>
                  </div>
                  <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#334155] rounded-full"
                      style={{ width: `${Math.max(6, Math.round((c.count / maxClient) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-semibold text-[#0F172A]">Source Effectiveness</h2>
          </div>
          {data.sourceEffectiveness.length === 0 ? (
            <div className="p-5 text-xs text-[#64748B]">No sourcing data yet.</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-left text-[11px] font-medium text-[#64748B]">
                  <th className="px-4 py-2">Source</th>
                  <th className="px-2 py-2 text-right">Sourced</th>
                  <th className="px-2 py-2 text-right">Shared</th>
                  <th className="px-2 py-2 text-right">Rate</th>
                  <th className="px-4 py-2 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                {data.sourceEffectiveness.map((s) => (
                  <tr key={s.source} className="h-9">
                    <td className="px-4 py-1.5 font-sans font-medium text-[#0F172A] truncate max-w-[110px]">
                      {s.source}
                    </td>
                    <td className="px-2 py-1.5 text-right text-[#475569]">{s.sourced}</td>
                    <td className="px-2 py-1.5 text-right text-[#1D4ED8]">{s.clientShared}</td>
                    <td className="px-2 py-1.5 text-right text-[#475569]">{s.conversionPct}%</td>
                    <td className="px-4 py-1.5 text-right font-semibold text-[#047857]">
                      {s.joined}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {/* Bottom Row: Upcoming Joiners + Team Summary (Admin only) / My Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAllScope ? 'Upcoming Joiners (Offer Stage)' : 'My Upcoming Joiners'}
            </h2>
            <button
              onClick={() => onNavigate('offers')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              View Offers
            </button>
          </div>
          {data.upcomingDojs.length === 0 ? (
            <div className="p-5 text-xs text-[#64748B]">No upcoming DOJ dates scheduled yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-left text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-2.5">Candidate</th>
                  <th className="px-3 py-2.5">Client · Role</th>
                  <th className="px-3 py-2.5">Offer</th>
                  <th className="px-5 py-2.5 text-right">Expected DOJ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.upcomingDojs.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => onOpenCandidate(d.id)}
                    className="h-11 hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <td className="px-5 py-2 text-xs font-medium text-[#0F172A]">
                      {d.candidateName}
                    </td>
                    <td className="px-3 py-2 text-xs text-[#475569] truncate max-w-[190px]">
                      {d.clientName} · {d.profileName}
                    </td>
                    <td className="px-3 py-2 text-xs text-[#475569]">
                      {d.offerStatus || 'Draft'}
                    </td>
                    <td className="px-5 py-2 text-right text-xs font-mono tabular-nums text-[#0F172A]">
                      {formatDateShort(d.expectedDoj)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAllScope ? 'Recruiter Performance Summary' : 'My Recent Activity'}
            </h2>
          </div>
          {isAllScope ? (
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-left text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-2.5">Recruiter</th>
                  <th className="px-3 py-2.5 text-right">Sourced</th>
                  <th className="px-3 py-2.5 text-right">Shared</th>
                  <th className="px-3 py-2.5 text-right">Offers</th>
                  <th className="px-5 py-2.5 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.recruiterSummary.map((r) => (
                  <tr key={r.recruiter} className="h-10">
                    <td className="px-5 py-2 text-xs font-medium text-[#0F172A]">{r.recruiter}</td>
                    <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#475569]">
                      {r.total}
                    </td>
                    <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#475569]">
                      {r.clientShared}
                    </td>
                    <td className="px-3 py-2 text-right text-xs font-mono tabular-nums text-[#B45309]">
                      {r.offers}
                    </td>
                    <td className="px-5 py-2 text-right text-xs font-mono tabular-nums font-medium text-[#15803D]">
                      {r.joined}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : data.recentLogs.length === 0 ? (
            <div className="p-5 text-xs text-[#64748B]">
              Your personal actions will appear here as you source candidates and update interviews.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.recentLogs.slice(0, 7).map((l) => (
                <div key={l.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <span className="text-xs text-[#334155] truncate">{l.summary}</span>
                  <span className="text-xs font-mono tabular-nums text-[#64748B] shrink-0">
                    {formatDateShort(l.createdAt.slice(0, 10))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
