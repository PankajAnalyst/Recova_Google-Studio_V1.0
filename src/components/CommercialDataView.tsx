import { useCallback, useEffect, useState } from 'react';
import {
  api,
  type DeploymentItem,
  type DeploymentSummary,
  type EmployeeItem,
  type RateCardItem,
} from '../lib/api';
import type { EffectiveModulePermission } from '../shared/rbac';
import { DollarSign, Server } from 'lucide-react';
import { RateCardsTab } from './RateCardsTab';
import { DeploymentsTab } from './DeploymentsTab';

interface CommercialDataViewProps {
  permission: EffectiveModulePermission;
  canViewJoined: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function CommercialDataView({
  permission,
  canViewJoined,
  onNotify,
}: CommercialDataViewProps) {
  const [tab, setTab] = useState<'rates' | 'deployments'>('rates');
  const [rateCards, setRateCards] = useState<RateCardItem[]>([]);
  const [deployments, setDeployments] = useState<DeploymentItem[]>([]);
  const [summary, setSummary] = useState<DeploymentSummary>({
    activeCount: 0,
    endingSoonCount: 0,
    totalMonthlyBillingLpa: 0,
    totalAnnualMarginLpa: 0,
    avgMarginPct: 0,
  });
  const [joinedEmployees, setJoinedEmployees] = useState<EmployeeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rcRes, depRes, empRes] = await Promise.all([
        api.getRateCards(),
        api.getDeployments(),
        canViewJoined ? api.getEmployees('All').catch(() => ({ employees: [] })) : Promise.resolve({ employees: [] }),
      ]);
      setRateCards(rcRes.rateCards);
      setDeployments(depRes.deployments);
      setSummary(depRes.summary);
      setJoinedEmployees(empRes.employees);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Commercial Data.');
    } finally {
      setLoading(false);
    }
  }, [canViewJoined]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">Commercial Data</h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Restricted to Accounts, Commercial, and Admin teams. Master client rate cards, benchmarking, and IT deployment margins.
          </p>
        </div>

        {/* Clean segmented module switcher matching sample structure */}
        <div className="inline-flex bg-white border border-[#E2E8F0] rounded-lg p-1 gap-1 shrink-0">
          <button
            onClick={() => setTab('rates')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'rates'
                ? 'bg-[#1D4ED8] text-white'
                : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>Rate Cards MDB</span>
          </button>
          <button
            onClick={() => setTab('deployments')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'deployments'
                ? 'bg-[#1D4ED8] text-white'
                : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>IT Deployments</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="bg-white border border-[#FECACA] rounded-lg p-6 text-sm text-[#B91C1C] shrink-0">
          {error}
        </div>
      ) : loading ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 min-h-80 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          <div className="xl:col-span-4 min-h-80 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
        </div>
      ) : tab === 'rates' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <RateCardsTab
            rateCards={rateCards}
            canEdit={permission.canEdit}
            canDelete={permission.canDelete}
            canExport={permission.canExport}
            onMutated={loadAll}
            onNotify={onNotify}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          <DeploymentsTab
            deployments={deployments}
            summary={summary}
            rateCards={rateCards}
            joinedEmployees={joinedEmployees}
            canEdit={permission.canEdit}
            canDelete={permission.canDelete}
            onMutated={loadAll}
            onNotify={onNotify}
          />
        </div>
      )}
    </div>
  );
}
