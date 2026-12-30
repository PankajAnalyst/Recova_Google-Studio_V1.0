export type RolePreset = 'admin' | 'commercial' | 'recruiting_lead' | 'recruiter' | 'viewer';

export type ModuleKey =
  | 'dashboard'
  | 'candidates'
  | 'pipeline'
  | 'internal_interviews'
  | 'client_interviews'
  | 'duplicates'
  | 'openings'
  | 'offers'
  | 'joined'
  | 'exits'
  | 'import'
  | 'commercial'
  | 'admin';

export type DataScope = 'own' | 'all';
export type PermissionAction = 'view' | 'edit' | 'delete' | 'export';

export interface ModulePermission {
  canView: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  dataScope: DataScope;
}

export interface EffectiveModulePermission extends ModulePermission {
  isOverride: boolean;
}

export type PermissionMap = Record<ModuleKey, EffectiveModulePermission>;

export interface ModuleMeta {
  key: ModuleKey;
  label: string;
  description: string;
  group: 'Core ATS' | 'Workforce' | 'Restricted';
  supportsDataScope: boolean;
  supportsExport: boolean;
  supportsDelete: boolean;
}

export const MODULE_LIST: ModuleMeta[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    description: 'Overview metrics, funnel distribution, and upcoming joiners',
    group: 'Core ATS',
    supportsDataScope: true,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'candidates',
    label: 'Candidates',
    description: 'Master sourcing register, CTC, skills, and interview details',
    group: 'Core ATS',
    supportsDataScope: true,
    supportsExport: true,
    supportsDelete: true,
  },
  {
    key: 'pipeline',
    label: 'Pipeline',
    description: 'Stage-by-stage Kanban board and quick movement controls',
    group: 'Core ATS',
    supportsDataScope: true,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'internal_interviews',
    label: 'Internal Interview Tracker',
    description: 'Shortlisted candidates, internal slots, ratings, and Share with Client handoff',
    group: 'Core ATS',
    supportsDataScope: true,
    supportsExport: true,
    supportsDelete: false,
  },
  {
    key: 'client_interviews',
    label: 'Client Interview Tracker',
    description: 'Client-shortlisted slots, L1/L2/L3/Manager/HR rounds, outcomes, and Offer handoff',
    group: 'Core ATS',
    supportsDataScope: true,
    supportsExport: true,
    supportsDelete: false,
  },
  {
    key: 'duplicates',
    label: 'Duplicate Check',
    description: 'Cross-team mobile/email lookup exposing owner recruiter',
    group: 'Core ATS',
    supportsDataScope: false,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'openings',
    label: 'Openings & Clients',
    description: 'Client accounts, job requisitions, and replacement mandates',
    group: 'Core ATS',
    supportsDataScope: false,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'offers',
    label: 'Offers & DOJ',
    description: 'Offer release, acceptance, BGV, and joining conversion',
    group: 'Workforce',
    supportsDataScope: true,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'joined',
    label: 'Joined Employees',
    description: 'Onboarded workforce roster, tenure, and exit initiation',
    group: 'Workforce',
    supportsDataScope: true,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'exits',
    label: 'Exit Management',
    description: 'Resignations, LWD, asset returns, F&F status, and replacements',
    group: 'Workforce',
    supportsDataScope: true,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'import',
    label: 'CSV Import',
    description: 'Bulk import 81-column master sourcing CSV spreadsheets',
    group: 'Core ATS',
    supportsDataScope: false,
    supportsExport: false,
    supportsDelete: false,
  },
  {
    key: 'commercial',
    label: 'Commercial Data',
    description: 'Rate Cards MDB, client benchmarks, margins, and IT Deployments',
    group: 'Restricted',
    supportsDataScope: false,
    supportsExport: true,
    supportsDelete: true,
  },
  {
    key: 'admin',
    label: 'Admin Panel',
    description: 'Manage users, role presets, module permissions, and audit logs',
    group: 'Restricted',
    supportsDataScope: false,
    supportsExport: false,
    supportsDelete: true,
  },
];

export const MODULE_KEYS: ModuleKey[] = MODULE_LIST.map((m) => m.key);

const ALL_TRUE_ALL: ModulePermission = {
  canView: true,
  canEdit: true,
  canDelete: true,
  canExport: true,
  dataScope: 'all',
};

const NONE_PERM: ModulePermission = {
  canView: false,
  canEdit: false,
  canDelete: false,
  canExport: false,
  dataScope: 'own',
};

export const ROLE_PRESET_META: Record<
  RolePreset,
  { label: string; description: string; defaults: Record<ModuleKey, ModulePermission> }
> = {
  admin: {
    label: 'Admin',
    description: 'Unrestricted access to all ATS, Commercial Data, and Admin Panel controls.',
    defaults: {
      dashboard: { ...ALL_TRUE_ALL },
      candidates: { ...ALL_TRUE_ALL },
      pipeline: { ...ALL_TRUE_ALL },
      internal_interviews: { ...ALL_TRUE_ALL },
      client_interviews: { ...ALL_TRUE_ALL },
      duplicates: { ...ALL_TRUE_ALL },
      openings: { ...ALL_TRUE_ALL },
      offers: { ...ALL_TRUE_ALL },
      joined: { ...ALL_TRUE_ALL },
      exits: { ...ALL_TRUE_ALL },
      import: { ...ALL_TRUE_ALL },
      commercial: { ...ALL_TRUE_ALL },
      admin: { ...ALL_TRUE_ALL },
    },
  },
  commercial: {
    label: 'Commercial / Accounts',
    description: 'Full access to Commercial Data (Rate Cards & IT Deployments) plus read-only Joined/Openings.',
    defaults: {
      dashboard: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'all' },
      candidates: { ...NONE_PERM },
      pipeline: { ...NONE_PERM },
      internal_interviews: { ...NONE_PERM },
      client_interviews: { ...NONE_PERM },
      duplicates: { ...NONE_PERM },
      openings: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'all' },
      offers: { ...NONE_PERM },
      joined: { canView: true, canEdit: false, canDelete: false, canExport: true, dataScope: 'all' },
      exits: { ...NONE_PERM },
      import: { ...NONE_PERM },
      commercial: { ...ALL_TRUE_ALL },
      admin: { ...NONE_PERM },
    },
  },
  recruiting_lead: {
    label: 'Recruiting Lead',
    description: 'Team-wide visibility and edits across ATS & Workforce modules. No Commercial Data or Admin.',
    defaults: {
      dashboard: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'all' },
      candidates: { canView: true, canEdit: true, canDelete: false, canExport: true, dataScope: 'all' },
      pipeline: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'all' },
      internal_interviews: { canView: true, canEdit: true, canDelete: false, canExport: true, dataScope: 'all' },
      client_interviews: { canView: true, canEdit: true, canDelete: false, canExport: true, dataScope: 'all' },
      duplicates: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'all' },
      openings: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'all' },
      offers: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'all' },
      joined: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'all' },
      exits: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'all' },
      import: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'all' },
      commercial: { ...NONE_PERM },
      admin: { ...NONE_PERM },
    },
  },
  recruiter: {
    label: 'Recruiter',
    description: 'Owns and manages only their own candidates, offers, and placements plus global duplicate checks.',
    defaults: {
      dashboard: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'own' },
      candidates: { canView: true, canEdit: true, canDelete: true, canExport: true, dataScope: 'own' },
      pipeline: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'own' },
      internal_interviews: { canView: true, canEdit: true, canDelete: false, canExport: true, dataScope: 'own' },
      client_interviews: { canView: true, canEdit: true, canDelete: false, canExport: true, dataScope: 'own' },
      duplicates: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'all' },
      openings: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'all' },
      offers: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'own' },
      joined: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'own' },
      exits: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'own' },
      import: { canView: true, canEdit: true, canDelete: false, canExport: false, dataScope: 'own' },
      commercial: { ...NONE_PERM },
      admin: { ...NONE_PERM },
    },
  },
  viewer: {
    label: 'Viewer (Read-Only)',
    description: 'Read-only access to assigned recruiting dashboard, candidates, pipeline, and openings.',
    defaults: {
      dashboard: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'own' },
      candidates: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'own' },
      pipeline: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'own' },
      internal_interviews: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'own' },
      client_interviews: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'own' },
      duplicates: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'all' },
      openings: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'all' },
      offers: { ...NONE_PERM },
      joined: { canView: true, canEdit: false, canDelete: false, canExport: false, dataScope: 'own' },
      exits: { ...NONE_PERM },
      import: { ...NONE_PERM },
      commercial: { ...NONE_PERM },
      admin: { ...NONE_PERM },
    },
  },
};

export const ROLE_PRESET_KEYS: RolePreset[] = [
  'admin',
  'commercial',
  'recruiting_lead',
  'recruiter',
  'viewer',
];

export function normalizeRolePreset(role: string | null | undefined): RolePreset {
  if (
    role === 'admin' ||
    role === 'commercial' ||
    role === 'recruiting_lead' ||
    role === 'recruiter' ||
    role === 'viewer'
  ) {
    return role;
  }
  return 'recruiter';
}

export interface PermissionOverrideRow {
  moduleKey: string;
  canView: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  dataScope: string;
}

export function resolveEffectivePermissions(
  roleRaw: string | null | undefined,
  overrides: PermissionOverrideRow[] = [],
): PermissionMap {
  const preset = normalizeRolePreset(roleRaw);
  const base = ROLE_PRESET_META[preset].defaults;
  const ovMap = new Map(overrides.map((o) => [o.moduleKey, o]));

  const result = {} as PermissionMap;
  for (const key of MODULE_KEYS) {
    const ov = ovMap.get(key);
    if (ov) {
      result[key] = {
        canView: Boolean(ov.canView),
        canEdit: Boolean(ov.canEdit),
        canDelete: Boolean(ov.canDelete),
        canExport: Boolean(ov.canExport),
        dataScope: ov.dataScope === 'all' ? 'all' : 'own',
        isOverride: true,
      };
    } else {
      result[key] = {
        ...base[key],
        isOverride: false,
      };
    }
  }
  return result;
}

// Commercial Data constants & deterministic financial calculators
export const EXP_SLABS = ['0-2', '2-5', '5-8', '8-12', '12+'] as const;
export type ExpSlab = (typeof EXP_SLABS)[number];

export function getExpSlabTone(slab: string): string {
  switch (slab) {
    case '0-2':
      return 'bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]';
    case '2-5':
      return 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#93C5FD]';
    case '5-8':
      return 'bg-[#FFFBEB] text-[#B45309] border border-[#FCD34D]';
    case '8-12':
      return 'bg-[#FFF7ED] text-[#C2410C] border border-[#FDBA74]';
    case '12+':
      return 'bg-[#F5F3FF] text-[#6D28D9] border border-[#C4B5FD]';
    default:
      return 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]';
  }
}

export const DEPLOYMENT_STATUSES = ['Active', 'Ending Soon', 'Hold', 'Closed'] as const;
export type DeploymentStatus = (typeof DEPLOYMENT_STATUSES)[number];

export const PAYMENT_TERMS_OPTIONS = ['Net 15', 'Net 30', 'Net 45', 'Net 60'] as const;

export function computeRateCardMetrics(
  dailyRateInr: number,
  billableDaysPerYear: number,
  budgetLpa: number,
) {
  const rate = Number.isFinite(dailyRateInr) ? Math.max(0, dailyRateInr) : 0;
  const days = Number.isFinite(billableDaysPerYear) && billableDaysPerYear > 0 ? billableDaysPerYear : 264;
  const budget = Number.isFinite(budgetLpa) ? Math.max(0, budgetLpa) : 0;
  const billAnnualLpa = Number(((rate * days) / 100000).toFixed(2));
  const monthlyBillingInr = Math.round((rate * days) / 12);
  const marginLpa = Number((billAnnualLpa - budget).toFixed(2));
  const marginPct = billAnnualLpa > 0 ? Number(((marginLpa / billAnnualLpa) * 100).toFixed(1)) : 0;
  return { billAnnualLpa, monthlyBillingInr, marginLpa, marginPct };
}

export function computeDeploymentMetrics(
  dailyRateInr: number,
  billableDaysPerMonth: number,
  costCtcLpa: number,
) {
  const rate = Number.isFinite(dailyRateInr) ? Math.max(0, dailyRateInr) : 0;
  const days = Number.isFinite(billableDaysPerMonth) && billableDaysPerMonth > 0 ? billableDaysPerMonth : 22;
  const cost = Number.isFinite(costCtcLpa) ? Math.max(0, costCtcLpa) : 0;
  const monthlyBillingInr = Math.round(rate * days);
  const monthlyBillingLpa = Number((monthlyBillingInr / 100000).toFixed(2));
  const annualBillingLpa = Number(((monthlyBillingInr * 12) / 100000).toFixed(2));
  const grossMarginLpa = Number((annualBillingLpa - cost).toFixed(2));
  const monthlyMarginInr = Math.round((grossMarginLpa * 100000) / 12);
  const marginPct = annualBillingLpa > 0 ? Number(((grossMarginLpa / annualBillingLpa) * 100).toFixed(1)) : 0;
  return {
    monthlyBillingInr,
    monthlyBillingLpa,
    annualBillingLpa,
    grossMarginLpa,
    monthlyMarginInr,
    marginPct,
  };
}

export function formatInr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(value));
}

export function formatLpa(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(2);
}
