import { useCallback, useEffect, useState } from 'react';
import { ModuleHeader } from './ModuleHeader';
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
      <ModuleHeader
        title="Commercial Data"
        subtitle="Master client rate cards, benchmarking, and IT deployment margins (Accounts, Commercial & Admin)."
        actions={
          <div className="inline-flex bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-0.5 gap-0.5 shrink-0">
            <button
              onClick={() => setTab('rates')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'rates'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>Rate Cards</span>
            </button>
            <button
              onClick={() => setTab('deployments')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'deployments'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              <span>IT Deployments</span>
            </button>
          </div>
        }
      />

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
