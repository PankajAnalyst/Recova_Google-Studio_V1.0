import { useEffect, useState } from 'react';
import { api, type DashboardData } from '../lib/api';
import { formatDateShort } from '../shared/ats';
import { ArrowRight } from 'lucide-react';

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

export function DashboardView({ onNavigate, onOpenCandidate, refreshKey }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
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

  const maxFunnel = Math.max(1, ...FUNNEL_ORDER.map((s) => data.stageCounts[s] ?? 0));
  const maxClient = Math.max(1, ...data.clientBreakdown.map((c) => c.count));

  const kpis = [
    {
      label: data.role === 'admin' ? 'Master Candidates' : 'My Candidates',
      value: data.totals.totalCandidates,
      sub: 'Total tracked rows',
      target: 'candidates',
    },
    {
      label: 'Active Openings',
      value: data.totals.activeOpenings,
      sub: 'Open client mandates',
      target: 'openings',
    },
    {
      label: 'In Client Cycle',
      value: data.totals.inClientRounds,
      sub: 'Shared & interviewing',
      target: 'pipeline',
    },
    {
      label: 'Offers & DOJ',
      value: data.totals.pendingOffers,
      sub: 'Pending joiners',
      target: 'offers',
    },
    {
      label: 'Joined Active',
      value: data.totals.joinedCount,
      sub: `${data.totals.servingNoticeCount} serving notice`,
      target: 'joined',
    },
    {
      label: 'Completed Exits',
      value: data.totals.exitedCount,
      sub: 'Lifecycle closed',
      target: 'exits',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            Recruitment Overview
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {data.role === 'admin'
              ? 'Full team visibility across sourcing, client interviews, offers, joined staff, and exits.'
              : 'Showing candidates and placements owned by you. Use Duplicate Check to verify team ownership.'}
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((k) => (
          <button
            key={k.label}
            onClick={() => onNavigate(k.target)}
            className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg p-4 transition-colors cursor-pointer"
          >
            <div className="text-xs font-medium text-[#64748B] truncate">{k.label}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-2">
              {k.value}
            </div>
            <div className="text-xs text-[#64748B] mt-1 truncate">{k.sub}</div>
          </button>
        ))}
      </div>

      {/* Stage Funnel + Client Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-sm font-semibold text-[#0F172A]">Pipeline Distribution</h2>
            <button
              onClick={() => onNavigate('pipeline')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              <span>Open Pipeline Board</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-3">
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
                  className="w-full grid grid-cols-12 items-center gap-3 text-left group cursor-pointer"
                >
                  <span className="col-span-4 text-xs text-[#475569] group-hover:text-[#0F172A] truncate">
                    {stage}
                  </span>
                  <div className="col-span-7 h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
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

        <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-sm font-semibold text-[#0F172A]">Candidates by Client</h2>
            <button
              onClick={() => onNavigate('openings')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Manage Openings
            </button>
          </div>
          {data.clientBreakdown.length === 0 ? (
            <p className="text-xs text-[#64748B]">No candidates added yet.</p>
          ) : (
            <div className="space-y-3.5">
              {data.clientBreakdown.map((c) => (
                <div key={c.client} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#0F172A]">{c.client}</span>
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
      </div>

      {/* Bottom Row: Upcoming DOJs + Recruiter Summary / Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A]">Upcoming Joiners (Offer Stage)</h2>
            <button
              onClick={() => onNavigate('offers')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              View Offers
            </button>
          </div>
          {data.upcomingDojs.length === 0 ? (
            <div className="p-6 text-xs text-[#64748B]">No upcoming DOJ dates scheduled yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-left text-xs font-medium text-[#64748B]">
                  <th className="px-6 py-2.5">Candidate</th>
                  <th className="px-4 py-2.5">Client · Role</th>
                  <th className="px-4 py-2.5">Offer</th>
                  <th className="px-6 py-2.5 text-right">Expected DOJ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.upcomingDojs.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => onOpenCandidate(d.id)}
                    className="h-11 hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <td className="px-6 py-2 text-xs font-medium text-[#0F172A]">
                      {d.candidateName}
                    </td>
                    <td className="px-4 py-2 text-xs text-[#475569] truncate max-w-[200px]">
                      {d.clientName} · {d.profileName}
                    </td>
                    <td className="px-4 py-2 text-xs text-[#475569]">
                      {d.offerStatus || 'Draft'}
                    </td>
                    <td className="px-6 py-2 text-right text-xs font-mono tabular-nums text-[#0F172A]">
                      {formatDateShort(d.expectedDoj)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {data.role === 'admin' ? 'Recruiter Performance Summary' : 'Recent Activity'}
            </h2>
          </div>
          {data.role === 'admin' ? (
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-left text-xs font-medium text-[#64748B]">
                  <th className="px-6 py-2.5">Recruiter</th>
                  <th className="px-4 py-2.5 text-right">Sourced</th>
                  <th className="px-4 py-2.5 text-right">Shared</th>
                  <th className="px-4 py-2.5 text-right">Offers</th>
                  <th className="px-6 py-2.5 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.recruiterSummary.map((r) => (
                  <tr key={r.recruiter} className="h-10">
                    <td className="px-6 py-2 text-xs font-medium text-[#0F172A]">{r.recruiter}</td>
                    <td className="px-4 py-2 text-right text-xs font-mono tabular-nums text-[#475569]">
                      {r.total}
                    </td>
                    <td className="px-4 py-2 text-right text-xs font-mono tabular-nums text-[#475569]">
                      {r.clientShared}
                    </td>
                    <td className="px-4 py-2 text-right text-xs font-mono tabular-nums text-[#B45309]">
                      {r.offers}
                    </td>
                    <td className="px-6 py-2 text-right text-xs font-mono tabular-nums font-medium text-[#15803D]">
                      {r.joined}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.recentLogs.slice(0, 6).map((l) => (
                <div key={l.id} className="px-6 py-3 flex items-center justify-between gap-4">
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
