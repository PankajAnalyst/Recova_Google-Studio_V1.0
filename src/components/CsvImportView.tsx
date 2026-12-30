import { useRef, useState } from 'react';
import { api } from '../lib/api';
import { parseMasterSourcingCsv, type ParsedMasterRow } from '../lib/csv';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';

interface CsvImportViewProps {
  onMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function CsvImportView({ onMutated, onNotify }: CsvImportViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [detectedCols, setDetectedCols] = useState<number>(0);
  const [rows, setRows] = useState<ParsedMasterRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [summary, setSummary] = useState<{
    imported: number;
    skippedDuplicates: number;
    skippedInvalid: number;
    duplicateNames: string[];
  } | null>(null);

  const handleFile = async (file: File) => {
    setSummary(null);
    const text = await file.text();
    const parsed = parseMasterSourcingCsv(text);
    setFileName(file.name);
    setDetectedCols(parsed.detectedColumns);
    setRows(parsed.rows);
    onNotify(`Parsed ${parsed.rows.length} rows (${parsed.detectedColumns} columns detected).`);
  };

  const validRows = rows.filter((r) => r.isValid && !r.isIntraFileDuplicate);
  const intraDupCount = rows.filter((r) => r.isIntraFileDuplicate).length;
  const invalidCount = rows.filter((r) => !r.isValid).length;
  const warningCount = rows.filter((r) => r.warnings.length > 0).length;

  const handleImport = async () => {
    if (validRows.length === 0) return;
    setImporting(true);
    let totalImported = 0;
    let totalDup = 0;
    let totalInv = 0;
    const allDupNames: string[] = [];

    const CHUNK = 150;
    try {
      for (let i = 0; i < validRows.length; i += CHUNK) {
        const batch = validRows.slice(i, i + CHUNK);
        setProgressText(
          `Importing ${Math.min(i + batch.length, validRows.length)} of ${validRows.length} rows...`,
        );
        const res = await api.importCsvRows(
          batch.map((r) => ({
            client: r.client,
            profileName: r.profileName,
            managerName: r.managerName,
            skillCombination: r.skillCombination,
            resumeSource: r.resumeSource,
            sourcedDate: r.sourcedDate,
            calledDate: r.calledDate,
            step1Status: r.step1Status,
            step2Detailed: r.step2Detailed,
            internalScreening: r.internalScreening,
            sharedWithClient: r.sharedWithClient,
            clientStageStatus: r.clientStageStatus,
            sharedWithClientDate: r.sharedWithClientDate,
            jobLocation: r.jobLocation,
            gender: r.gender,
            candidateName: r.candidateName,
            primaryPhone: r.primaryPhone,
            secondaryPhone: r.secondaryPhone,
            email: r.email,
            totalExpYears: r.totalExpYears,
            totalCtc: r.totalCtc,
            fixedCtc: r.fixedCtc,
            variableCtc: r.variableCtc,
            expectedCtc: r.expectedCtc,
            officialNoticeDays: r.officialNoticeDays,
            canJoinIn: r.canJoinIn,
            npBuybackDays: r.npBuybackDays,
            lastWorkingDay: r.lastWorkingDay,
            reasonForChange: r.reasonForChange,
            workingStatus: r.workingStatus,
            workingMode: r.workingMode,
            currentLocation: r.currentLocation,
            hometown: r.hometown,
            holdingOfferRemarks: r.holdingOfferRemarks,
            remarks: r.remarks,
            commSkillsRating: r.commSkillsRating,
            dojLastCompany: r.dojLastCompany,
            mailAckStatus: r.mailAckStatus,
            dob: r.dob,
            maxEducation: r.maxEducation,
            major: r.major,
            comments: r.comments,
            skills: r.skills,
          })),
        );
        totalImported += res.imported;
        totalDup += res.skippedDuplicates;
        totalInv += res.skippedInvalid;
        allDupNames.push(...res.duplicateNames);
      }

      setSummary({
        imported: totalImported,
        skippedDuplicates: totalDup,
        skippedInvalid: totalInv,
        duplicateNames: Array.from(new Set(allDupNames)).slice(0, 25),
      });
      onNotify(`Imported ${totalImported} candidates (${totalDup} duplicates skipped).`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setImporting(false);
      setProgressText('');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
          Master Sourcing CSV Importer
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          Upload your 81-column <span className="font-mono">New_ALL Master Sourcing</span> CSV. The importer normalizes Skill 1–14 / Exp 1–14 pairs, strips invalid dates, corrects typos, and skips cross-recruiter duplicates.
        </p>
      </div>

      {/* Upload Dropzone */}
      <div
        onClick={() => inputRef.current?.click()}
        className="bg-white border border-dashed border-[#CBD5E1] hover:border-[#1D4ED8] rounded-lg p-8 text-center cursor-pointer transition-colors"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <div className="w-10 h-10 rounded-md bg-[#EFF6FF] text-[#1D4ED8] mx-auto flex items-center justify-center mb-3">
          <Upload className="w-5 h-5" />
        </div>
        <div className="text-sm font-medium text-[#0F172A]">
          {fileName ? fileName : 'Select a master sourcing CSV file'}
        </div>
        <div className="text-xs text-[#64748B] mt-1">
          Supports quoted multi-line headers, 81 columns, and Skill 1..14 normalization
        </div>
      </div>

      {/* Import Result Summary */}
      {summary && (
        <div className="bg-white border border-[#BBF7D0] rounded-lg p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#15803D]">
            <CheckCircle2 className="w-4 h-4" />
            <span>Import Complete</span>
          </div>
          <div className="text-xs text-[#334155] font-mono tabular-nums flex flex-wrap gap-x-4 gap-y-1">
            <span>Imported: {summary.imported}</span>
            <span>·</span>
            <span>DB Duplicates Skipped: {summary.skippedDuplicates}</span>
            <span>·</span>
            <span>Invalid Skipped: {summary.skippedInvalid}</span>
          </div>
          {summary.duplicateNames.length > 0 && (
            <div className="text-xs text-[#64748B] pt-1">
              Skipped existing records: {summary.duplicateNames.join(', ')}
            </div>
          )}
        </div>
      )}

      {/* Preview Table */}
      {rows.length > 0 && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-[#475569]">
              <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8]" />
              <span className="font-mono tabular-nums font-medium text-[#0F172A]">
                {detectedCols} cols · {rows.length} rows
              </span>
              <span>·</span>
              <span className="text-[#15803D]">{validRows.length} ready</span>
              <span>·</span>
              <span className="text-[#B45309]">{intraDupCount} in-file dup</span>
              <span>·</span>
              <span className="text-[#B91C1C]">{invalidCount} invalid</span>
              {warningCount > 0 && (
                <>
                  <span>·</span>
                  <span>{warningCount} cleaned</span>
                </>
              )}
            </div>
            <button
              onClick={handleImport}
              disabled={importing || validRows.length === 0}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
            >
              {importing ? progressText || 'Importing...' : `Import ${validRows.length} Valid Rows`}
            </button>
          </div>
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] sticky top-0">
                <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                  <th className="px-4 py-2">#</th>
                  <th className="px-3 py-2">Candidate</th>
                  <th className="px-3 py-2">Client · Profile</th>
                  <th className="px-3 py-2">Phone / Email</th>
                  <th className="px-3 py-2 text-right">Skills</th>
                  <th className="px-4 py-2">Status / Cleanup</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {rows.slice(0, 60).map((r) => (
                  <tr key={r.rowNum} className="h-10 hover:bg-[#F8FAFC]">
                    <td className="px-4 py-1.5 text-xs font-mono tabular-nums text-[#64748B]">
                      {r.rowNum}
                    </td>
                    <td className="px-3 py-1.5 text-xs font-medium text-[#0F172A]">
                      {r.candidateName}
                    </td>
                    <td className="px-3 py-1.5 text-xs text-[#475569] truncate max-w-[200px]">
                      {r.client} · {r.profileName}
                    </td>
                    <td className="px-3 py-1.5 text-xs font-mono tabular-nums text-[#475569]">
                      {r.primaryPhone || '—'} · {r.email || '—'}
                    </td>
                    <td className="px-3 py-1.5 text-right text-xs font-mono tabular-nums text-[#475569]">
                      {r.skills.length}
                    </td>
                    <td className="px-4 py-1.5 text-xs">
                      {!r.isValid ? (
                        <span className="text-[#B91C1C]">Missing name or contact</span>
                      ) : r.isIntraFileDuplicate ? (
                        <span className="inline-flex items-center gap-1 text-[#B45309]">
                          <AlertTriangle className="w-3 h-3" /> In-file duplicate
                        </span>
                      ) : r.warnings.length > 0 ? (
                        <span className="text-[#475569]">{r.warnings.join(', ')}</span>
                      ) : (
                        <span className="text-[#15803D]">Ready</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 60 && (
            <div className="px-5 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] text-xs text-[#64748B]">
              Previewing first 60 of {rows.length} parsed rows.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
