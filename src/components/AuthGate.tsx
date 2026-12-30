import { useState, useEffect } from 'react';
import { signInAsDevPersona, signInWithGoogle } from '../lib/firebase';
import { DEV_PERSONAS } from '../shared/dev-auth';
import {
  ShieldCheck,
  Users,
  GitPullRequest,
  FileSpreadsheet,
  ArrowRight,
  Moon,
  Sun,
  Wrench,
} from 'lucide-react';

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  const handleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled or failed.';
      setError(msg.replace('Firebase: ', ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="w-full border-b border-[#E2E8F0] bg-white">
        <div className="max-w-6xl mx-auto px-8 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">
            Recova HR
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => setIsDark((d) => !d)}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center w-9 h-9 text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={handleSignIn}
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto px-8 py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center w-full">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-sm font-medium text-[#1D4ED8]">
              Recruitment ATS & Workforce Lifecycle
            </p>
            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-[#0F172A] leading-[1.12] [text-wrap:balance]">
              One master workspace from daily sourcing to onboarding and exit.
            </h1>
            <p className="text-base text-[#475569] max-w-xl leading-relaxed">
              Replace disconnected recruiter spreadsheets with a shared PostgreSQL master database.
              Every recruiter tracks their own pipeline while instant phone and email checks expose
              duplicate ownership before anyone double-calls a candidate.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                onClick={handleSignIn}
                disabled={loading}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                <span>{loading ? 'Connecting...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-[#64748B]">
                Protected by Firebase Auth · PostgreSQL persistence
              </span>
            </div>

            {error && (
              <div className="max-w-md border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] px-4 py-3 rounded-lg text-sm">
                {error}
              </div>
            )}

            {import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEV_AUTH === 'true' && (
              <div className="max-w-xl rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B45309]">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Local Dev Test Accounts</span>
                  </div>
                  <span className="rounded border border-[#FDE68A] bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#B45309]">
                    Local Only
                  </span>
                </div>
                <p className="text-[11.5px] text-[#78350F]">
                  Switch between seeded roles instantly on localhost. Completely disabled and stripped in production builds.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DEV_PERSONAS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => signInAsDevPersona(p.key)}
                      className="text-left rounded-lg border border-[#FDE68A] bg-white px-3 py-2 transition-colors hover:border-[#1A73E8] hover:bg-[#E8F0FE]/50 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          {p.shortLabel}
                        </span>
                        <span className="font-mono text-[10px] text-[#64748B] truncate">
                          {p.role}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#475569] leading-snug">
                        {p.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
            <div className="p-6 flex items-start gap-4">
              <Users className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Private Ownership & Duplicate Guard
                </h3>
                <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                  Recruiters see only their own records; admins see the full team. Normalized phone
                  and email lookups instantly reveal who owns an existing candidate.
                </p>
              </div>
            </div>
            <div className="p-6 flex items-start gap-4">
              <GitPullRequest className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Full Screening, Interview & Offer Cycle
                </h3>
                <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                  Move candidates across calling status, internal screening, client submission,
                  L1/L2/Manager rounds, offer acceptance, and DOJ tracking.
                </p>
              </div>
            </div>
            <div className="p-6 flex items-start gap-4">
              <ShieldCheck className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Joined Employees & Exit Management
                </h3>
                <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                  Convert accepted offers into the Joined directory in one click, track notice and
                  F&F exits, and spin up linked replacement requisitions.
                </p>
              </div>
            </div>
            <div className="p-6 flex items-start gap-4">
              <FileSpreadsheet className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  81-Column Master Sheet Importer
                </h3>
                <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                  Upload your existing CSV exports directly. Phones, skills, CTC, and dates are
                  normalized into clean relational tables automatically.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
