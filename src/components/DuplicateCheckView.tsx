import { useState } from 'react';
import { api } from '../lib/api';
import { formatDateShort, type DuplicateMatch } from '../shared/ats';
import { Search, AlertTriangle, CheckCircle2 } from 'lucide-react';

export function DuplicateCheckView() {
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
          Duplicate Ownership Check
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          Search across the entire master database by mobile number or email ID before calling a
          candidate. If a duplicate exists, you will see the owner recruiter, client, opening, and
          current stage.
        </p>
      </div>

      <form
        onSubmit={(e) => runCheck(e)}
        className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#334155]">Primary or Secondary Mobile No</span>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9820112233"
              className="w-full h-10 px-3 text-sm font-mono border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#334155]">Email ID</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. raghav.kulkarni@example.com"
              className="w-full h-10 px-3 text-sm border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex items-center gap-3 text-xs text-[#64748B]">
            <span>Try sample lookup:</span>
            <button
              type="button"
              onClick={() => {
                setPhone('9820112233');
                setEmail('');
                runCheck(undefined, '9820112233', '');
              }}
              className="font-mono text-[#1D4ED8] hover:underline cursor-pointer"
            >
              9820112233
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setPhone('9845004455');
                setEmail('');
                runCheck(undefined, '9845004455', '');
              }}
              className="font-mono text-[#1D4ED8] hover:underline cursor-pointer"
            >
              9845004455
            </button>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'Checking...' : 'Check Master Database'}</span>
          </button>
        </div>

        {error && (
          <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded-lg">
            {error}
          </div>
        )}
      </form>

      {searched && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          {matches.length === 0 ? (
            <div className="p-8 flex items-center gap-4">
              <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  No duplicate found — clear to source
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Neither the normalized phone number nor email ID exists in the shared master
                  database.
                </p>
              </div>
            </div>
          ) : (
            <div>
              <div className="px-6 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-[#B91C1C]">
                    Duplicate detected ({matches.length} matching record
                    {matches.length > 1 ? 's' : ''})
                  </h3>
                  <p className="text-xs text-[#7F1D1D] mt-0.5">
                    Contact details are masked for records owned by other recruiters. Coordinate
                    with the owner recruiter before reaching out.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                    <tr className="text-left text-xs font-medium text-[#64748B]">
                      <th className="px-6 py-3">Candidate</th>
                      <th className="px-4 py-3">Matched On</th>
                      <th className="px-4 py-3">Owner Recruiter</th>
                      <th className="px-4 py-3">Client · Opening</th>
                      <th className="px-4 py-3">Current Stage</th>
                      <th className="px-6 py-3 text-right">Sourced On</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {matches.map((m) => (
                      <tr key={m.candidateId} className="h-12">
                        <td className="px-6 py-3">
                          <div className="text-xs font-semibold text-[#0F172A]">
                            {m.candidateName}
                          </div>
                          <div className="text-xs font-mono text-[#64748B]">
                            {m.phoneMasked} · {m.emailMasked}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#B91C1C] font-medium capitalize">
                          {m.matchedOn}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-semibold text-[#0F172A]">
                            {m.ownerName} {m.isOwnRecord ? '(You)' : ''}
                          </div>
                          <div className="text-xs text-[#64748B]">{m.ownerEmail}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#475569]">
                          {m.latestClient || '—'} · {m.latestOpening || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#0F172A]">
                          {m.latestStage || '—'}
                        </td>
                        <td className="px-6 py-3 text-right text-xs font-mono tabular-nums text-[#475569]">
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
      )}
    </div>
  );
}
