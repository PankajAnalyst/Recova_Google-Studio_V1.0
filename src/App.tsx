import { CustomSelect } from './components/CustomSelect';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  FileSpreadsheet,
  GitPullRequest,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Shield,
  Sun,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  IS_LOCAL_DEV_AUTH,
  auth,
  getActiveDevPersona,
  logOut,
  onDevAuthChange,
  signInAsDevPersona,
} from './lib/firebase';
import { DEV_PERSONAS, type DevPersonaKey } from './shared/dev-auth';
import { api, type ClientItem, type OpeningItem } from './lib/api';
import type { UserProfile } from './shared/ats';
import {
  ROLE_PRESET_META,
  normalizeRolePreset,
  resolveEffectivePermissions,
  type ModuleKey,
} from './shared/rbac';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { CandidatesView } from './components/CandidatesView';
import { PipelineView } from './components/PipelineView';
import { InternalInterviewTrackerView } from './components/InternalInterviewTrackerView';
import { ClientInterviewTrackerView } from './components/ClientInterviewTrackerView';
import { DuplicateCheckPopover } from './components/DuplicateCheckPopover';
import { OpeningsView } from './components/OpeningsView';
import { OffersView } from './components/OffersView';
import { JoinedEmployeesView } from './components/JoinedEmployeesView';
import { ExitsView } from './components/ExitsView';
import { CsvImportView } from './components/CsvImportView';
import { CommercialDataView } from './components/CommercialDataView';
import { AdminPanelView } from './components/AdminPanelView';
import { AddCandidateModal } from './components/AddCandidateModal';
import { CandidateDrawer } from './components/CandidateDrawer';
import { TopHeaderProvider } from './components/ModuleHeader';

type ViewId =
  | 'dashboard'
  | 'candidates'
  | 'pipeline'
  | 'internal_interviews'
  | 'client_interviews'
  | 'openings'
  | 'offers'
  | 'joined'
  | 'exits'
  | 'import'
  | 'commercial'
  | 'admin';

type NavCategoryKey = 'overview' | 'recruitment' | 'hrops' | 'commercial' | 'admin';

interface NavGroupConfig {
  key: NavCategoryKey;
  label: string;
  headerBgClass: string;
  headerTextClass: string;
  dotClass: string;
  accentBarClass: string;
  activeBgClass: string;
  activeTextClass: string;
  activeIconClass: string;
  hoverIconClass: string;
  kickerClass: string;
  items: Array<{
    id: ViewId;
    label: string;
    icon: typeof LayoutDashboard;
  }>;
}

interface ToastState {
  message: string;
  type: 'success' | 'error';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [devPersona, setDevPersona] = useState<DevPersonaKey | null>(() => getActiveDevPersona());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const [clients, setClients] = useState<ClientItem[]>([]);
  const [openings, setOpenings] = useState<OpeningItem[]>([]);
  const [team, setTeam] = useState<UserProfile[]>([]);

  const [view, setView] = useState<ViewId>('dashboard');
  const [candidateStageFilter, setCandidateStageFilter] = useState<string>('All');
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [dupPopoverOpen, setDupPopoverOpen] = useState(false);
  const dupButtonRef = useRef<HTMLButtonElement | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [headerTitleEl, setHeaderTitleEl] = useState<HTMLElement | null>(null);
  const [headerActionsEl, setHeaderActionsEl] = useState<HTMLElement | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('recova-theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('recova-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Lock background scroll & close mobile drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [mobileMenuOpen]);

  const loadWorkspaceMeta = useCallback(async () => {
    try {
      const meRes = await api.getMe();
      setProfile(meRes.user);
      const effectivePerms =
        meRes.user.permissions ?? resolveEffectivePermissions(meRes.user.role, []);
      const [clientsRes, openingsRes, teamRes] = await Promise.all([
        api.getClients().catch(() => ({ clients: [] as ClientItem[] })),
        effectivePerms.openings?.canView
          ? api.getOpenings().catch(() => ({ openings: [] as OpeningItem[] }))
          : Promise.resolve({ openings: [] as OpeningItem[] }),
        api.getTeam().catch(() => ({ team: [] as UserProfile[], isAdmin: false })),
      ]);
      setClients(clientsRes.clients);
      setOpenings(openingsRes.openings);
      setTeam(teamRes.team);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to load workspace.');
    }
  }, []);

  useEffect(() => {
    const syncAuth = async () => {
      const currentDev = getActiveDevPersona();
      if (IS_LOCAL_DEV_AUTH && currentDev) {
        setDevPersona(currentDev);
        setSelectedAppId(null);
        setAddModalOpen(false);
        setProfile(null);
        setSignedIn(true);
        setRefreshKey((k) => k + 1);
        await loadWorkspaceMeta();
        setAuthReady(true);
        return;
      }
      setDevPersona(null);
      if (auth.currentUser) {
        setSignedIn(true);
        await loadWorkspaceMeta();
      } else {
        setSignedIn(false);
        setProfile(null);
        setBootError(null);
      }
      setAuthReady(true);
    };

    const unsubFb = onAuthStateChanged(auth, () => {
      void syncAuth();
    });
    const unsubDev = onDevAuthChange(() => {
      void syncAuth();
    });
    return () => {
      unsubFb();
      unsubDev();
    };
  }, [loadWorkspaceMeta]);

  const handleMutated = useCallback(() => {
    setRefreshKey((k) => k + 1);
    loadWorkspaceMeta();
  }, [loadWorkspaceMeta]);

  const navigate = useCallback((nextView: string, filter?: { stage?: string }) => {
    setView(nextView as ViewId);
    if (filter?.stage) {
      setCandidateStageFilter(filter.stage);
    } else if (nextView === 'candidates') {
      setCandidateStageFilter('All');
    }
    setMobileMenuOpen(false);
  }, []);

  // Automatically redirect if the active module is not permitted for the signed-in user
  useEffect(() => {
    if (!profile) return;
    const effective =
      profile.permissions ?? resolveEffectivePermissions(profile.role, []);
    if (effective[view as ModuleKey]?.canView) return;
    const fallbackOrder: ViewId[] = [
      'dashboard',
      'openings',
      'candidates',
      'pipeline',
      'internal_interviews',
      'client_interviews',
      'offers',
      'joined',
      'exits',
      'commercial',
      'import',
      'admin',
    ];
    const firstAllowed = fallbackOrder.find((id) => effective[id as ModuleKey]?.canView);
    if (firstAllowed && firstAllowed !== view) {
      setView(firstAllowed);
    }
  }, [profile, view]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] flex items-center justify-center">
        <div className="text-sm text-[#64748B]">Loading Recova HR...</div>
      </div>
    );
  }

  if (!signedIn) {
    return <AuthGate />;
  }

  if (bootError && !profile) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#FECACA] rounded-xl p-6 space-y-3">
          <h1 className="text-base font-semibold text-[#B91C1C]">Workspace Error</h1>
          <p className="text-sm text-[#475569]">{bootError}</p>
          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={loadWorkspaceMeta}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-lg cursor-pointer"
            >
              Retry
            </button>
            <button
              onClick={() => logOut()}
              className="px-4 py-2 text-xs font-medium text-[#334155] border border-[#DDE3EA] rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] flex items-center justify-center">
        <div className="text-sm text-[#64748B]">Preparing workspace...</div>
      </div>
    );
  }

  const perms =
    profile.permissions ?? resolveEffectivePermissions(profile.role, []);
  const roleLabel = ROLE_PRESET_META[normalizeRolePreset(profile.role)].label;

  // Categorized navigation groups in logical business sequence
  const navGroups: NavGroupConfig[] = [
    {
      key: 'overview',
      label: 'Overview',
      headerBgClass: 'bg-[#F1F5F9]/85',
      headerTextClass: 'text-[#475569]',
      dotClass: 'bg-[#1A73E8] dark:bg-[#60A5FA]',
      accentBarClass: 'bg-[#1A73E8] dark:bg-[#60A5FA]',
      activeBgClass: 'bg-[#EFF6FF]',
      activeTextClass: 'text-[#1557B0]',
      activeIconClass: 'text-[#1A73E8]',
      hoverIconClass: 'group-hover:text-[#1A73E8]',
      kickerClass: 'bg-[#E8F0FE] text-[#1967D2] border-[#BFDBFE]',
      items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
    },
    {
      key: 'recruitment',
      label: 'Recruitment',
      headerBgClass: 'bg-[#F0F6FF]',
      headerTextClass: 'text-[#1967D2]',
      dotClass: 'bg-[#1A73E8] dark:bg-[#60A5FA]',
      accentBarClass: 'bg-[#1A73E8] dark:bg-[#60A5FA]',
      activeBgClass: 'bg-[#EFF6FF]',
      activeTextClass: 'text-[#1557B0]',
      activeIconClass: 'text-[#1A73E8]',
      hoverIconClass: 'group-hover:text-[#1A73E8]',
      kickerClass: 'bg-[#E8F0FE] text-[#1967D2] border-[#BFDBFE]',
      items: [
        { id: 'openings', label: 'Openings & Clients', icon: Briefcase },
        {
          id: 'candidates',
          label: perms.candidates.dataScope === 'all' ? 'Master Database' : 'My Candidates',
          icon: Users,
        },
        { id: 'pipeline', label: 'Pipeline', icon: GitPullRequest },
        { id: 'internal_interviews', label: 'Internal Interviews', icon: ClipboardCheck },
        { id: 'client_interviews', label: 'Client Interviews', icon: Building2 },
        { id: 'offers', label: 'Offers & DOJ', icon: CheckCircle2 },
      ],
    },
    {
      key: 'hrops',
      label: 'HR Operations',
      headerBgClass: 'bg-[#EEF9FA]',
      headerTextClass: 'text-[#007B83]',
      dotClass: 'bg-[#007B83] dark:bg-[#2DD4BF]',
      accentBarClass: 'bg-[#007B83] dark:bg-[#2DD4BF]',
      activeBgClass: 'bg-[#ECFDFB]',
      activeTextClass: 'text-[#0F5F66]',
      activeIconClass: 'text-[#007B83]',
      hoverIconClass: 'group-hover:text-[#007B83]',
      kickerClass: 'bg-[#E4F7FB] text-[#007B83] border-[#A5F3FC]',
      items: [
        { id: 'joined', label: 'Joined Employees', icon: UserCheck },
        { id: 'exits', label: 'Exit Management', icon: UserMinus },
      ],
    },
    {
      key: 'commercial',
      label: 'Commercial & Accounts',
      headerBgClass: 'bg-[#F2F3FF]',
      headerTextClass: 'text-[#4F46E5]',
      dotClass: 'bg-[#4F46E5] dark:bg-[#818CF8]',
      accentBarClass: 'bg-[#4F46E5] dark:bg-[#818CF8]',
      activeBgClass: 'bg-[#EEF2FF]',
      activeTextClass: 'text-[#3730A3]',
      activeIconClass: 'text-[#4F46E5]',
      hoverIconClass: 'group-hover:text-[#4F46E5]',
      kickerClass: 'bg-[#EEF0FF] text-[#4F46E5] border-[#C7D2FE]',
      items: [{ id: 'commercial', label: 'Commercial Data', icon: DollarSign }],
    },
    {
      key: 'admin',
      label: 'Administration',
      headerBgClass: 'bg-[#F4F6F8]',
      headerTextClass: 'text-[#475569]',
      dotClass: 'bg-[#64748B] dark:bg-[#94A3B8]',
      accentBarClass: 'bg-[#334155] dark:bg-[#94A3B8]',
      activeBgClass: 'bg-[#F1F5F9]',
      activeTextClass: 'text-[#0F172A]',
      activeIconClass: 'text-[#334155]',
      hoverIconClass: 'group-hover:text-[#0F172A]',
      kickerClass: 'bg-[#F0F4F9] text-[#334155] border-[#DDE3EA]',
      items: [
        { id: 'import', label: 'Bulk Import Hub', icon: FileSpreadsheet },
        { id: 'admin', label: 'Admin Panel', icon: Shield },
      ],
    },
  ];

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => perms[item.id as ModuleKey]?.canView),
    }))
    .filter((group) => group.items.length > 0);

  const activeGroup =
    navGroups.find((g) => g.items.some((i) => i.id === view)) || navGroups[0];
  const activeLabel =
    activeGroup.items.find((n) => n.id === view)?.label || 'Dashboard';

  const sidebarContent = (collapsed: boolean) => (
    <div className="h-full flex flex-col bg-white border-r border-[#DDE3EA]">
      {/* Brand header */}
      <div className="h-14 px-3.5 border-b border-[#DDE3EA] flex items-center justify-between gap-2 bg-[#F6F8FC]/60">
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#1A73E8] text-white flex items-center justify-center text-xs font-bold shrink-0">
              R
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold tracking-tight text-[#0F172A] truncate leading-tight">
                Recova HR
              </div>
              <div className="text-[10px] font-medium text-[#64748B] truncate leading-tight">
                Talent &amp; Ops Suite
              </div>
            </div>
          </div>
        )}
        <button
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 text-[#64748B] hover:text-[#1967D2] hover:bg-[#E8F0FE] rounded-lg cursor-pointer transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Actions above Overview: Duplicate? & +Candidate */}
      {(perms.duplicates.canView || perms.candidates.canEdit) && (
        <div
          className={`px-2 pt-2.5 pb-1 shrink-0 ${
            collapsed
              ? 'flex flex-col gap-1.5'
              : perms.duplicates.canView && perms.candidates.canEdit
                ? 'grid grid-cols-2 gap-1.5'
                : 'flex'
          }`}
        >
          {perms.duplicates.canView && (
            <button
              ref={dupButtonRef}
              type="button"
              onClick={(e) => {
                dupButtonRef.current = e.currentTarget;
                if (mobileMenuOpen) setMobileMenuOpen(false);
                setDupPopoverOpen((o) => !o);
              }}
              aria-expanded={dupPopoverOpen}
              aria-haspopup="dialog"
              title="Duplicate?"
              className={`inline-flex items-center justify-center gap-1 ${
                collapsed ? 'w-full h-8 px-0' : 'w-full h-8 px-2'
              } text-[11.5px] font-medium border rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                dupPopoverOpen
                  ? 'bg-[#E8F0FE] border-[#BFDBFE] text-[#1967D2]'
                  : 'text-[#334155] bg-white border-[#DDE3EA] hover:bg-[#F0F4F9] hover:text-[#1967D2]'
              }`}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              {!collapsed && <span>Duplicate?</span>}
            </button>
          )}
          {perms.candidates.canEdit && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setAddModalOpen(true);
              }}
              title="+Candidate"
              className={`inline-flex items-center justify-center ${
                collapsed ? 'w-full h-8 px-0' : 'w-full h-8 px-2'
              } text-[11.5px] font-semibold text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors`}
            >
              {collapsed ? <Plus className="w-4 h-4 shrink-0" /> : <span>+Candidate</span>}
            </button>
          )}
        </div>
      )}

      {/* Flat Categorized Navigation — hairline dividers, shaded headers & crisp left active indicator bar */}
      <nav className="flex-1 overflow-y-auto py-1.5 px-0">
        {visibleGroups.map((group, idx) => (
          <div
            key={group.key}
            className={`${idx > 0 ? 'mt-1.5 border-t border-[#E6EBF2]' : ''}`}
          >
            {!collapsed && (
              <div
                className={`relative flex items-center gap-2 pl-4 pr-3 py-1.5 mb-0.5 whitespace-nowrap border-b border-[#E6EBF2]/80 ${group.headerBgClass}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-0 bottom-0 w-[3px] ${group.accentBarClass}`}
                />
                <span
                  className={`font-mono text-[9px] font-bold tabular-nums tracking-[0.06em] opacity-75 shrink-0 ${group.headerTextClass}`}
                >
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-px shrink-0 opacity-25 ${group.dotClass}`}
                />
                <span
                  className={`text-[9px] font-bold uppercase tracking-[0.14em] whitespace-nowrap ${group.headerTextClass}`}
                >
                  {group.label}
                </span>
              </div>
            )}

            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    title={collapsed ? `${group.label} · ${item.label}` : undefined}
                    className={`relative group w-full flex items-center ${
                      collapsed ? 'justify-center px-0' : 'pl-4 pr-3'
                    } gap-2.5 py-[7px] text-[12.5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? `${group.activeBgClass} ${group.activeTextClass} font-semibold`
                        : 'text-[#334155] font-medium hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-0 top-1 bottom-1 w-[3px] rounded-r-full ${group.accentBarClass}`}
                      />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        active ? group.activeIconClass : `text-[#64748B] ${group.hoverIconClass}`
                      }`}
                    />
                    {!collapsed && <span className="whitespace-nowrap">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Profile */}
      <div className="p-3 border-t border-[#DDE3EA] bg-[#F6F8FC]/60 space-y-2">
        {!collapsed && (
          <div className="px-1.5 min-w-0">
            <div
              className="text-xs font-semibold text-[#0F172A] truncate"
              title={`${profile.fullName} (${roleLabel})`}
            >
              {profile.fullName}{' '}
              <span className="font-normal text-[#64748B]">({roleLabel})</span>
            </div>
            <div className="text-[11px] text-[#64748B] truncate" title={profile.email}>
              {profile.email}
            </div>
          </div>
        )}
        <button
          onClick={() => logOut()}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center' : 'justify-start'
          } gap-2 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer`}
          title="Sign out"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#F6F8FC] flex text-[#0F172A]">
      {/* Desktop Sidebar — auto-fits snugly to longest label when expanded */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-150 ${
          sidebarCollapsed ? 'w-16' : 'w-fit min-w-[206px] max-w-[254px]'
        } sticky top-0 h-screen`}
      >
        {sidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-fit min-w-[214px] max-w-[264px] h-full">{sidebarContent(false)}</div>
          <div
            className="flex-1 bg-[#0F172A]/25"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content — full-bleed viewport-locked desktop shell */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col lg:h-screen lg:overflow-hidden">
        <header className="min-h-[56px] shrink-0 bg-white border-b border-[#DDE3EA] px-3 sm:px-4 lg:px-5 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-3 gap-y-2 sticky top-0 z-30">
          {/* Left: Hamburger + Active Module Title & Subtitle Portal */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 text-[#475569] hover:bg-[#F0F4F9] rounded-lg cursor-pointer shrink-0"
            >
              <Menu className="w-4.5 h-4.5" />
            </button>
            <div ref={setHeaderTitleEl} className="min-w-0 flex-1" />
          </div>

          {/* Right: Module Actions Portal + Divider + Dev Role Switcher + Theme Toggle */}
          <div className="flex flex-wrap lg:flex-nowrap items-center justify-end gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto">
            <div
              ref={setHeaderActionsEl}
              className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 empty:hidden"
            />
            <span className="hidden sm:block h-5 w-px bg-[#E2E8F0] shrink-0" aria-hidden="true" />
            {import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEV_AUTH === 'true' && devPersona && (
              <label
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1 text-[11px] font-semibold text-[#B45309]"
                title="Local-only role switcher (disabled in production builds)"
              >
                <span className="font-mono uppercase tracking-wide hidden sm:inline">DEV</span>
                <CustomSelect
                  aria-label="Switch local dev role"
                  value={devPersona}
                  onChange={(e) => signInAsDevPersona(e.target.value as DevPersonaKey)}
                  className="bg-transparent text-xs font-semibold text-[#92400E] focus:outline-none cursor-pointer"
                >
                  {DEV_PERSONAS.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.shortLabel}
                    </option>
                  ))}
                </CustomSelect>
              </label>
            )}
            <button
              onClick={() => setIsDark((d) => !d)}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] hover:text-[#1967D2] rounded-lg shrink-0 cursor-pointer transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <Moon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
            </button>
          </div>
        </header>

        {perms.duplicates.canView && (
          <DuplicateCheckPopover
            open={dupPopoverOpen}
            onClose={() => setDupPopoverOpen(false)}
            anchorRef={dupButtonRef}
          />
        )}

        <main className="flex-1 min-h-0 w-full max-w-none p-2.5 lg:p-3.5 overflow-y-auto lg:overflow-hidden flex flex-col">
          <TopHeaderProvider titleEl={headerTitleEl} actionsEl={headerActionsEl}>
          {!perms[view as ModuleKey]?.canView ? (
            <div className="bg-white border border-[#FECACA] rounded-xl p-8 max-w-lg space-y-2">
              <h2 className="text-base font-semibold text-[#B91C1C]">Access Restricted</h2>
              <p className="text-sm text-[#475569]">
                You do not have permission to view <strong>{activeLabel}</strong>. Ask an administrator in the Admin Panel to update your module access.
              </p>
            </div>
          ) : view === 'dashboard' ? (
            <DashboardView
              onNavigate={navigate}
              onOpenCandidate={setSelectedAppId}
              refreshKey={refreshKey}
              isDark={isDark}
            />
          ) : view === 'candidates' ? (
            <CandidatesView
              user={profile}
              clients={clients}
              openings={openings}
              team={team}
              initialStage={candidateStageFilter}
              onOpenCandidate={setSelectedAppId}
              onOpenAddModal={() => setAddModalOpen(true)}
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
            />
          ) : view === 'pipeline' ? (
            <PipelineView
              clients={clients}
              openings={openings}
              onOpenCandidate={setSelectedAppId}
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
            />
          ) : view === 'internal_interviews' ? (
            <InternalInterviewTrackerView
              clients={clients}
              permission={perms.internal_interviews}
              onOpenCandidate={setSelectedAppId}
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
              onJumpToClientTracker={() => navigate('client_interviews')}
            />
          ) : view === 'client_interviews' ? (
            <ClientInterviewTrackerView
              clients={clients}
              permission={perms.client_interviews}
              onOpenCandidate={setSelectedAppId}
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
              onJumpToOffers={() => navigate('offers')}
            />
          ) : view === 'openings' ? (
            <OpeningsView
              user={profile}
              clients={clients}
              openings={openings}
              team={team}
              onMutated={handleMutated}
              onNotify={notify}
            />
          ) : view === 'offers' ? (
            <OffersView
              onOpenCandidate={setSelectedAppId}
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
              canEdit={perms.offers.canEdit}
            />
          ) : view === 'joined' ? (
            <JoinedEmployeesView
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
              onJumpToExits={() => navigate('exits')}
              canEdit={perms.joined.canEdit}
            />
          ) : view === 'exits' ? (
            <ExitsView
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
              canEdit={perms.exits.canEdit}
            />
          ) : view === 'import' ? (
            <CsvImportView
              onMutated={handleMutated}
              onNotify={notify}
              permissions={perms}
            />
          ) : view === 'commercial' ? (
            <CommercialDataView
              permission={perms.commercial}
              canViewJoined={perms.joined.canView}
              onNotify={notify}
            />
          ) : (
            <AdminPanelView
              currentUser={profile}
              onNotify={notify}
              onPermissionsChanged={handleMutated}
            />
          )}
          </TopHeaderProvider>
        </main>
      </div>

      {/* Modals & Drawer */}
      <AddCandidateModal
        open={addModalOpen}
        isAdmin={perms.candidates.dataScope === 'all'}
        clients={clients}
        openings={openings}
        onClose={() => setAddModalOpen(false)}
        onCreated={handleMutated}
        onNotify={notify}
      />

      <CandidateDrawer
        applicationId={selectedAppId}
        onClose={() => setSelectedAppId(null)}
        onMutated={handleMutated}
        onNotify={notify}
        onJumpToOffers={() => navigate('offers')}
      />

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 sm:max-w-sm z-[150] px-4 py-2.5 rounded-lg border text-xs font-medium shadow-md ${
            toast.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : 'bg-white border-[#DDE3EA] text-[#0F172A]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
