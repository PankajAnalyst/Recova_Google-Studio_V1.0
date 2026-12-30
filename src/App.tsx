import { useCallback, useEffect, useState } from 'react';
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
import { auth, logOut } from './lib/firebase';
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
import { DuplicateCheckView } from './components/DuplicateCheckView';
import { OpeningsView } from './components/OpeningsView';
import { OffersView } from './components/OffersView';
import { JoinedEmployeesView } from './components/JoinedEmployeesView';
import { ExitsView } from './components/ExitsView';
import { CsvImportView } from './components/CsvImportView';
import { CommercialDataView } from './components/CommercialDataView';
import { AdminPanelView } from './components/AdminPanelView';
import { AddCandidateModal } from './components/AddCandidateModal';
import { CandidateDrawer } from './components/CandidateDrawer';

type ViewId =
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

interface ToastState {
  message: string;
  type: 'success' | 'error';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const [clients, setClients] = useState<ClientItem[]>([]);
  const [openings, setOpenings] = useState<OpeningItem[]>([]);
  const [team, setTeam] = useState<UserProfile[]>([]);

  const [view, setView] = useState<ViewId>('dashboard');
  const [candidateStageFilter, setCandidateStageFilter] = useState<string>('All');
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        setSignedIn(true);
        await loadWorkspaceMeta();
      } else {
        setSignedIn(false);
        setProfile(null);
        setBootError(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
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
      'candidates',
      'pipeline',
      'internal_interviews',
      'client_interviews',
      'commercial',
      'openings',
      'joined',
      'offers',
      'exits',
      'duplicates',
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
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-sm text-[#64748B]">Loading Recova HR...</div>
      </div>
    );
  }

  if (!signedIn) {
    return <AuthGate />;
  }

  if (bootError && !profile) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#FECACA] rounded-lg p-6 space-y-3">
          <h1 className="text-base font-semibold text-[#B91C1C]">Workspace Error</h1>
          <p className="text-sm text-[#475569]">{bootError}</p>
          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={loadWorkspaceMeta}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-md cursor-pointer"
            >
              Retry
            </button>
            <button
              onClick={() => logOut()}
              className="px-4 py-2 text-xs font-medium text-[#334155] border border-[#E2E8F0] rounded-md cursor-pointer"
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
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-sm text-[#64748B]">Preparing workspace...</div>
      </div>
    );
  }

  const perms =
    profile.permissions ?? resolveEffectivePermissions(profile.role, []);
  const roleLabel = ROLE_PRESET_META[normalizeRolePreset(profile.role)].label;

  const allNavItems: Array<{
    id: ViewId;
    label: string;
    icon: typeof LayoutDashboard;
    restricted?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'candidates',
      label: perms.candidates.dataScope === 'all' ? 'Master Database' : 'My Candidates',
      icon: Users,
    },
    { id: 'pipeline', label: 'Pipeline', icon: GitPullRequest },
    { id: 'internal_interviews', label: 'Internal Interviews', icon: ClipboardCheck },
    { id: 'client_interviews', label: 'Client Interviews', icon: Building2 },
    { id: 'duplicates', label: 'Duplicate Check', icon: Search },
    { id: 'openings', label: 'Openings & Team', icon: Briefcase },
    { id: 'offers', label: 'Offers & DOJ', icon: CheckCircle2 },
    { id: 'joined', label: 'Joined Employees', icon: UserCheck },
    { id: 'exits', label: 'Exit Management', icon: UserMinus },
    { id: 'import', label: 'CSV Import', icon: FileSpreadsheet },
    { id: 'commercial', label: 'Commercial Data', icon: DollarSign, restricted: true },
    { id: 'admin', label: 'Admin Panel', icon: Shield, restricted: true },
  ];

  const navItems = allNavItems.filter((item) => perms[item.id as ModuleKey]?.canView);
  const activeLabel = allNavItems.find((n) => n.id === view)?.label || 'Dashboard';

  const sidebarContent = (collapsed: boolean) => (
    <div className="h-full flex flex-col bg-white border-r border-[#E2E8F0]">
      <div className="h-14 px-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
        {!collapsed && (
          <span className="text-base font-bold tracking-tight text-[#0F172A] truncate">
            Recova HR
          </span>
        )}
        <button
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-md cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#E2E8F0] space-y-2.5">
        {!collapsed && (
          <div className="px-1.5 min-w-0">
            <div className="text-xs font-semibold text-[#0F172A] truncate">{profile.fullName}</div>
            <div className="text-[11px] text-[#64748B] truncate">
              {roleLabel} · {profile.email}
            </div>
          </div>
        )}
        <button
          onClick={() => logOut()}
          className="w-full flex items-center justify-center lg:justify-start gap-2 px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
          title="Sign out"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-150 ${
          sidebarCollapsed ? 'w-16' : 'w-[248px]'
        } sticky top-0 h-screen`}
      >
        {sidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-[248px] h-full">{sidebarContent(false)}</div>
          <div
            className="flex-1 bg-[#0F172A]/25"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#475569] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#64748B] truncate">
              <span className="hidden sm:inline font-medium text-[#475569]">Recova HR</span>
              <span className="hidden sm:inline">/</span>
              <span className="font-semibold text-[#0F172A] truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsDark((d) => !d)}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center w-8 h-8 text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md shrink-0 cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            {perms.duplicates.canView && (
              <button
                onClick={() => navigate('duplicates')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Check Duplicate</span>
              </button>
            )}
            {perms.candidates.canEdit && (
              <button
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Candidate</span>
              </button>
            )}
          </div>
        </header>

        <main
          className={`flex-1 w-full mx-auto ${
            view === 'candidates' || view === 'pipeline'
              ? 'max-w-none p-2.5 lg:p-3.5'
              : 'max-w-[1600px] p-4 lg:p-6'
          }`}
        >
          {!perms[view as ModuleKey]?.canView ? (
            <div className="bg-white border border-[#FECACA] rounded-lg p-8 max-w-lg space-y-2">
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
          ) : view === 'duplicates' ? (
            <DuplicateCheckView />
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
            />
          ) : view === 'joined' ? (
            <JoinedEmployeesView
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
              onJumpToExits={() => navigate('exits')}
            />
          ) : view === 'exits' ? (
            <ExitsView
              onNotify={notify}
              refreshKey={refreshKey}
              onMutated={handleMutated}
            />
          ) : view === 'import' ? (
            <CsvImportView onMutated={handleMutated} onNotify={notify} />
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
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-md border text-xs font-medium ${
            toast.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : 'bg-white border-[#E2E8F0] text-[#0F172A]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
