import { useEffect, useRef, useState, type RefObject } from 'react';
import { AlertTriangle, CheckCircle2, Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateShort, type DuplicateMatch } from '../shared/ats';

interface DuplicateCheckPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLButtonElement | null>;
}

export function DuplicateCheckPopover({ open, onClose, anchorRef }: DuplicateCheckPopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) {
      setAnchorPos(null);
      return;
    }
    const updatePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 640) {
        setAnchorPos({ top: 12, left: 8 });
        return;
      }
      const el = anchorRef.current;
      if (!el) {
        setAnchorPos({ top: 64, left: Math.max(8, Math.round((vw - Math.min(640, vw - 16)) / 2)) });
        return;
      }
      const rect = el.getBoundingClientRect();
      // If anchor button is detached/hidden (e.g., mobile drawer just closed), center near top
      if (rect.width === 0 && rect.height === 0) {
        setAnchorPos({ top: 64, left: Math.max(8, Math.round((vw - Math.min(640, vw - 16)) / 2)) });
        return;
      }
      const popWidth = Math.min(640, vw - 16);
      const preferredLeft = rect.left;
      const clampedLeft = Math.max(8, Math.min(preferredLeft, vw - popWidth - 8));
      const top = Math.min(rect.bottom + 8, vh - 220);
      setAnchorPos({ top: Math.max(8, top), left: clampedLeft });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    const t = window.setTimeout(() => phoneInputRef.current?.focus(), 30);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.clearTimeout(t);
    };
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  const runCheck = async (e?: React.FormEvent, overridePhone?: string, overrideEmail?: string) => {
    if (e) e.preventDefault();
    const p = overridePhone !== undefined ? overridePhone : phone;
    const em = overrideEmail !== undefined ? overrideEmail : email;
    if (!p.trim() && !em.trim()) {
      setError('Enter a mobile number or email ID to search the master database.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.checkDuplicates(p, em);
      setMatches(res.matches);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check duplicates.');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setPhone('');
    setEmail('');
    setMatches([]);
    setSearched(false);
    setError(null);
    phoneInputRef.current?.focus();
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Duplicate Ownership Check"
      style={
        anchorPos
          ? { top: `${anchorPos.top}px`, left: `${anchorPos.left}px` }
          : { top: '64px', left: '12px' }
      }
      className="fixed z-50 w-[640px] max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-24px)] sm:max-h-[82vh] flex flex-col bg-white border border-[#DDE3EA] rounded-xl shadow-[0_18px_48px_-12px_rgba(15,23,42,0.22)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-[#1A73E8] shrink-0" />
            <h2 className="text-[13.5px] font-semibold text-[#0F172A] truncate">
              Duplicate Ownership Check
            </h2>
          </div>
          <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
            Verify mobile number or email across the master database before calling.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close duplicate check"
          className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#E8F0FE] rounded-lg cursor-pointer shrink-0 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Form */}
      <form onSubmit={(e) => runCheck(e)} className="p-4 space-y-3 border-b border-[#F0F4F9]">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#334155]">
              Primary or Secondary Mobile No
            </span>
            <input
              ref={phoneInputRef}
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9820112233"
              className="w-full h-9 px-3 text-xs font-mono border border-[#DDE3EA] rounded-lg focus:outline-none focus:border-[#1A73E8]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#334155]">Email ID</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. raghav.kulkarni@example.com"
              className="w-full h-9 px-3 text-xs border border-[#DDE3EA] rounded-lg focus:outline-none focus:border-[#1A73E8]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
            <span>Sample:</span>
            <button
              type="button"
              onClick={() => {
                setPhone('9820112233');
                setEmail('');
                void runCheck(undefined, '9820112233', '');
              }}
              className="font-mono text-[#1967D2] hover:underline cursor-pointer"
            >
              9820112233
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setPhone('9845004455');
                setEmail('');
                void runCheck(undefined, '9845004455', '');
              }}
              className="font-mono text-[#1967D2] hover:underline cursor-pointer"
            >
              9845004455
            </button>
            {(phone || email || searched) && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[#475569] hover:text-[#0F172A] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{loading ? 'Checking...' : 'Check Master Database'}</span>
          </button>
        </div>

        {error && (
          <div className="text-[11px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded-lg">
            {error}
          </div>
        )}
      </form>

      {/* Results */}
      <div className="overflow-y-auto flex-1">
        {!searched ? (
          <div className="px-4 py-5 text-[11.5px] text-[#64748B] flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-[#1A73E8] shrink-0" />
            <span>
              Matches show owner recruiter, client, opening, and stage. Other recruiters&apos; contact
              details stay masked.
            </span>
          </div>
        ) : matches.length === 0 ? (
          <div className="px-4 py-5 flex items-start gap-3 bg-[#ECFDF5]/60">
            <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A]">
                No duplicate found — clear to source
              </h3>
              <p className="text-[11px] text-[#475569] mt-0.5">
                Neither the normalized phone number nor email ID exists in the shared master
                database.
              </p>
            </div>
          </div>
        ) : (
          <div>
            <div className="px-4 py-3 bg-[#FEF2F2] border-b border-[#FECACA] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-semibold text-[#B91C1C]">
                  Duplicate detected ({matches.length} matching record
                  {matches.length > 1 ? 's' : ''})
                </h3>
                <p className="text-[11px] text-[#7F1D1D] mt-0.5">
                  Contact details are masked for records owned by other recruiters. Coordinate with
                  the owner before reaching out.
                </p>
              </div>
            </div>

            {/* Mobile card list */}
            <div className="md:hidden divide-y divide-[#F0F4F9]">
              {matches.map((m) => (
                <div key={m.candidateId} className="px-4 py-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">
                        {m.candidateName}
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] truncate">
                        {m.phoneMasked} · {m.emailMasked}
                      </div>
                    </div>
                    <span className="text-[10.5px] font-semibold text-[#B91C1C] capitalize shrink-0">
                      {m.matchedOn}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#334155]">
                    Owner: <span className="font-semibold text-[#0F172A]">{m.ownerName} {m.isOwnRecord ? '(You)' : ''}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#475569]">
                    <span className="truncate">{m.latestClient || '—'} · {m.latestOpening || '—'}</span>
                    <span className="font-mono tabular-nums shrink-0">{formatDateShort(m.sourcedDate)}</span>
                  </div>
                  <div className="text-[11px] font-medium text-[#0F172A]">
                    Stage: {m.latestStage || '—'}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA]">
                  <tr className="text-left text-[11px] font-medium text-[#64748B]">
                    <th className="px-4 py-2">Candidate</th>
                    <th className="px-2.5 py-2">Match</th>
                    <th className="px-2.5 py-2">Owner</th>
                    <th className="px-2.5 py-2">Client · Opening</th>
                    <th className="px-2.5 py-2">Stage</th>
                    <th className="px-4 py-2 text-right">Sourced</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F9]">
                  {matches.map((m) => (
                    <tr key={m.candidateId} className="hover:bg-[#F6F8FC]/60">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#0F172A]">{m.candidateName}</div>
                        <div className="text-[10.5px] font-mono text-[#64748B]">
                          {m.phoneMasked} · {m.emailMasked}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 text-[#B91C1C] font-medium capitalize">
                        {m.matchedOn}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="font-semibold text-[#0F172A]">
                          {m.ownerName} {m.isOwnRecord ? '(You)' : ''}
                        </div>
                        <div className="text-[10.5px] text-[#64748B] truncate max-w-[140px]">
                          {m.ownerEmail}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 text-[#475569] max-w-[150px] truncate" title={`${m.latestClient || '—'} · ${m.latestOpening || '—'}`}>
                        {m.latestClient || '—'} · {m.latestOpening || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 font-medium text-[#0F172A] whitespace-nowrap">
                        {m.latestStage || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#475569] whitespace-nowrap">
                        {formatDateShort(m.sourcedDate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
