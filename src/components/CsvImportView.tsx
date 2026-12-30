import { useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { parseMasterSourcingCsv, type ParsedMasterRow } from '../lib/csv';
import {
  BULK_MODULE_LIST,
  type BulkModuleKey,
  type BulkModuleSchema,
} from '../shared/bulk-schemas';
import type { PermissionMap } from '../shared/rbac';
import { BulkImportModal } from './BulkImportModal';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Upload,
} from 'lucide-react';

interface CsvImportViewProps {
  onMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  permissions?: PermissionMap;
}

const CATEGORY_META: Record<
  BulkModuleSchema['category'],
  { label: string; dot: string; headerBg: string; headerText: string; badgeBorder: string }
> = {
  Recruitment: {
    label: 'Recruitment Pipeline',
    dot: 'bg-[#1A73E8]',
    headerBg: 'bg-[#E8F0FE]',
    headerText: 'text-[#1967D2]',
    badgeBorder: 'border-[#BFDBFE]',
  },
  'HR Operations': {
    label: 'HR Operations',
    dot: 'bg-[#007B83]',
    headerBg: 'bg-[#E4F7FB]',
    headerText: 'text-[#007B83]',
    badgeBorder: 'border-[#A5F3FC]',
  },
  'Commercial & Accounts': {
    label: 'Commercial & Accounts',
    dot: 'bg-[#4F46E5]',
    headerBg: 'bg-[#EEF0FF]',
    headerText: 'text-[#4F46E5]',
    badgeBorder: 'border-[#C7D2FE]',
  },
};

export function CsvImportView({ onMutated, onNotify, permissions }: CsvImportViewProps) {
  const [hubTab, setHubTab] = useState<'templates' | 'legacy'>('templates');
  const [activeModule, setActiveModule] = useState<BulkModuleKey | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Legacy 81-column Master Sourcing CSV importer state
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

  const permittedModules = useMemo(() => {
    if (!permissions) return BULK_MODULE_LIST;
    return BULK_MODULE_LIST.filter((m) => permissions[m.permissionModule]?.canView);
  }, [permissions]);

  const groupedModules = useMemo(() => {
    const groups: Array<{ category: BulkModuleSchema['category']; items: BulkModuleSchema[] }> = [];
    const order: BulkModuleSchema['category'][] = [
      'Recruitment',
      'HR Operations',
      'Commercial & Accounts',
    ];
    for (const cat of order) {
      const items = permittedModules.filter((m) => m.category === cat);
      if (items.length > 0) groups.push({ category: cat, items });
    }
    return groups;
  }, [permittedModules]);

  const handleDownload = async (moduleKey: BulkModuleKey, format: 'xlsx' | 'csv') => {
    const key = `${moduleKey}:${format}`;
    setDownloadingKey(key);
    try {
      await api.downloadBulkTemplate(moduleKey, format);
      onNotify(`Downloaded ${format.toUpperCase()} template.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to download template.', 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  // Legacy handlers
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
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            Bulk Import Hub
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Download database-mapped Excel (.xlsx with live dropdowns &amp; Field Guide) or CSV templates, fill rows offline, preview &amp; validate, then import safely in bulk.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#DDE3EA] bg-[#F0F4F9] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setHubTab('templates')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              hubTab === 'templates'
                ? 'bg-white text-[#1967D2] shadow-xs ring-1 ring-[#DDE3EA]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Module Templates ({permittedModules.length})
          </button>
          <button
            type="button"
            onClick={() => setHubTab('legacy')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              hubTab === 'legacy'
                ? 'bg-white text-[#1967D2] shadow-xs ring-1 ring-[#DDE3EA]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Legacy 81-Col CSV
          </button>
        </div>
      </div>

      {hubTab === 'templates' ? (
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-5 pb-2">
          {groupedModules.map((group) => {
            const meta = CATEGORY_META[group.category];
            return (
              <section key={group.category} className="space-y-3">
                <div className="flex items-center gap-2 border-b border-[#DDE3EA] pb-2">
                  <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[#334155]">
                    {meta.label}
                  </h2>
                  <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                    {group.items.length} module{group.items.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {group.items.map((mod) => {
                    const canEdit = permissions ? Boolean(permissions[mod.permissionModule]?.canEdit) : true;
                    const busyXlsx = downloadingKey === `${mod.key}:xlsx`;
                    const busyCsv = downloadingKey === `${mod.key}:csv`;
                    return (
                      <div
                        key={mod.key}
                        className="flex flex-col justify-between rounded-xl border border-[#DDE3EA] bg-white p-4 transition-colors hover:border-[#BFDBFE]"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-[#0F172A]">{mod.label}</h3>
                            <span
                              className={`shrink-0 rounded border px-2 py-0.5 text-[10.5px] font-medium tabular-nums ${meta.headerBg} ${meta.headerText} ${meta.badgeBorder}`}
                            >
                              {mod.columns.length} cols
                            </span>
                          </div>
                          <p className="text-xs text-[#475569] leading-relaxed">{mod.description}</p>
                          <div className="text-[11px] text-[#64748B]">
                            Duplicate check:{' '}
                            <span className="font-medium text-[#334155]">{mod.duplicateRuleLabel}</span>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-1.5 pt-3 border-t border-[#F0F4F9]">
                          <button
                            type="button"
                            disabled={busyXlsx}
                            onClick={() => void handleDownload(mod.key, 'xlsx')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE3EA] bg-[#F6F8FC] px-2.5 py-1.5 text-[11.5px] font-medium text-[#334155] hover:bg-[#E8F0FE] hover:border-[#BFDBFE] hover:text-[#1967D2] disabled:opacity-50 cursor-pointer"
                            title="Download Excel (.xlsx) template with dropdowns and Field Guide"
                          >
                            {busyXlsx ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1A73E8]" />
                            ) : (
                              <FileSpreadsheet className="h-3.5 w-3.5 text-[#15803D]" />
                            )}
                            <span>.xlsx</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyCsv}
                            onClick={() => void handleDownload(mod.key, 'csv')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE3EA] bg-[#F6F8FC] px-2.5 py-1.5 text-[11.5px] font-medium text-[#334155] hover:bg-[#E8F0FE] hover:border-[#BFDBFE] hover:text-[#1967D2] disabled:opacity-50 cursor-pointer"
                            title="Download CSV template"
                          >
                            {busyCsv ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1A73E8]" />
                            ) : (
                              <FileText className="h-3.5 w-3.5 text-[#1967D2]" />
                            )}
                            <span>.csv</span>
                          </button>

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setActiveModule(mod.key)}
                              className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 py-1.5 text-[11.5px] font-medium text-white hover:bg-[#1557B0] cursor-pointer"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              <span>Upload</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          <div className="flex items-start gap-2.5 rounded-lg border border-[#BFDBFE] bg-[#E8F0FE]/60 px-4 py-3 text-xs text-[#1967D2]">
            <Download className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Tip:</strong> Start with Excel (.xlsx) templates for dropdown lists, live client/opening lookups, and the companion Field Guide tab. Remember to replace or delete the sample row before uploading. Every upload runs a preview &amp; validation check before writing to the database.
            </span>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col gap-3.5">
          {/* Legacy 81-col Dropzone */}
          <div
            onClick={() => inputRef.current?.click()}
            className="shrink-0 bg-white border border-dashed border-[#CBD5E1] hover:border-[#1A73E8] rounded-xl p-6 text-center cursor-pointer transition-colors"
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
            <div className="w-10 h-10 rounded-full bg-[#E8F0FE] text-[#1A73E8] mx-auto flex items-center justify-center mb-3">
              <Upload className="w-5 h-5" />
            </div>
            <div className="text-sm font-medium text-[#0F172A]">
              {fileName ? fileName : 'Select a legacy 81-column Master Sourcing CSV file'}
            </div>
            <div className="text-xs text-[#64748B] mt-1">
              Supports quoted multi-line headers, 81 columns, and Skill 1..14 normalization
            </div>
          </div>

          {summary && (
            <div className="shrink-0 bg-white border border-[#BBF7D0] rounded-lg p-5 space-y-2">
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

          {rows.length > 0 && (
            <div className="flex-1 min-h-[260px] lg:min-h-0 bg-white border border-[#DDE3EA] rounded-lg overflow-hidden flex flex-col">
              <div className="shrink-0 px-5 py-3.5 border-b border-[#DDE3EA] bg-[#F6F8FC] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-[#475569]">
                  <FileSpreadsheet className="w-4 h-4 text-[#1A73E8]" />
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
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1A73E8] hover:bg-[#1557B0] rounded-md cursor-pointer disabled:opacity-50"
                >
                  {importing ? progressText || 'Importing...' : `Import ${validRows.length} Valid Rows`}
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#F0F4F9] border-b border-[#DDE3EA] sticky top-0 z-10">
                    <tr className="text-[11px] font-medium uppercase tracking-wide text-[#475569]">
                      <th className="px-4 py-2">#</th>
                      <th className="px-3 py-2">Candidate</th>
                      <th className="px-3 py-2">Client · Profile</th>
                      <th className="px-3 py-2">Phone / Email</th>
                      <th className="px-3 py-2 text-right">Skills</th>
                      <th className="px-4 py-2">Status / Cleanup</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE3EA]">
                    {rows.slice(0, 60).map((r) => (
                      <tr key={r.rowNum} className="h-10 hover:bg-[#F6F8FC]">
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
            </div>
          )}
        </div>
      )}

      {activeModule && (
        <BulkImportModal
          moduleKey={activeModule}
          onClose={() => setActiveModule(null)}
          onImported={onMutated}
        />
      )}
    </div>
  );
}
