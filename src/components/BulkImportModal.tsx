import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  BULK_MODULE_SCHEMAS,
  type BulkCommitResponse,
  type BulkModuleKey,
  type BulkParseResponse,
  type BulkPreviewRow,
} from '../shared/bulk-schemas';
import { csvEscape } from '../shared/ats';

interface BulkImportModalProps {
  moduleKey: BulkModuleKey;
  preferredFormat?: 'xlsx' | 'csv';
  onClose: () => void;
  onImported: () => void;
}

type FilterTab = 'all' | 'valid' | 'duplicate' | 'error';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  moduleKey,
  preferredFormat,
  onClose,
  onImported,
}) => {
  const schema = BULK_MODULE_SCHEMAS[moduleKey];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'upload' | 'preview' | 'committing' | 'done'>('upload');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [downloadingFmt, setDownloadingFmt] = useState<'xlsx' | 'csv' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<BulkParseResponse | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [result, setResult] = useState<BulkCommitResponse | null>(null);

  // Pick compact display columns (required first, up to 7 columns)
  const visibleCols = useMemo(() => {
    const req = schema.columns.filter((c) => c.required);
    const opt = schema.columns.filter((c) => !c.required);
    return [...req, ...opt].slice(0, 7);
  }, [schema]);

  const filteredRows = useMemo<BulkPreviewRow[]>(() => {
    if (!preview) return [];
    if (filterTab === 'all') return preview.rows;
    return preview.rows.filter((r) => r.status === filterTab);
  }, [preview, filterTab]);

  const importableRows = useMemo(() => {
    if (!preview) return [];
    return preview.rows.filter((r) => {
      if (r.status === 'valid') return true;
      if (r.status === 'duplicate' && duplicateMode === 'update' && r.canUpdate !== false) return true;
      return false;
    });
  }, [preview, duplicateMode]);

  const handleTemplateDownload = async (format: 'xlsx' | 'csv') => {
    setErrorMsg(null);
    setDownloadingFmt(format);
    try {
      await api.downloadBulkTemplate(moduleKey, format);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to download template.');
    } finally {
      setDownloadingFmt(null);
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setErrorMsg('Please upload an Excel (.xlsx) or CSV (.csv) file generated from our template.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('File exceeds the 5 MB upload limit. Please split into smaller batches.');
      return;
    }
    setParsing(true);
    try {
      const fileBase64 = await readFileAsBase64(file);
      const parsed = await api.parseBulkUpload(moduleKey, {
        fileName: file.name,
        fileBase64,
      });
      setPreview(parsed);
      setFilterTab(parsed.errorCount > 0 ? 'error' : 'all');
      setStep('preview');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse uploaded file.');
    } finally {
      setParsing(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setErrorMsg(null);
    setStep('committing');
    try {
      const rowsToSend = preview.rows
        .filter((r) => r.status !== 'error')
        .map((r) => ({ rowIndex: r.rowIndex, data: r.data }));
      const res = await api.commitBulkUpload(moduleKey, {
        mode: duplicateMode,
        rows: rowsToSend,
      });
      setResult(res);
      setStep('done');
      if (res.created > 0 || res.updated > 0) {
        onImported();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk import failed.');
      setStep('preview');
    }
  };

  const downloadIssuesCsv = () => {
    const lines: string[] = [];
    if (step === 'done' && result && result.failures.length > 0) {
      lines.push(['Row Number', 'Record', 'Reason'].map(csvEscape).join(','));
      for (const f of result.failures) {
        lines.push([f.rowIndex, f.label, f.reason].map(csvEscape).join(','));
      }
    } else if (preview) {
      const header = ['Row Number', 'Status', 'Issues', ...schema.columns.map((c) => c.label)];
      lines.push(header.map(csvEscape).join(','));
      for (const r of preview.rows) {
        if (r.status === 'valid' && r.warnings.length === 0) continue;
        const notes = [
          ...r.errors,
          ...(r.duplicateLabel ? [`Duplicate: ${r.duplicateLabel}`] : []),
          ...r.warnings,
        ].join(' | ');
        lines.push(
          [
            r.rowIndex,
            r.status.toUpperCase(),
            notes,
            ...schema.columns.map((c) => r.data[c.key] ?? ''),
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    }
    if (lines.length <= 1) return;
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${schema.key}_import_issues_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-3 sm:p-5 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && step !== 'committing') onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#DDE3EA] bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#DCEAFE] bg-[#F0F6FF] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[#1557B0]" />
              <h2 className="text-[15px] font-semibold text-[#0F172A]">
                Bulk Upload — {schema.label}
              </h2>
            </div>
            <p className="mt-1 text-[12px] text-[#475569]">
              {schema.description}
            </p>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              Duplicate key: <span className="font-medium text-[#334155]">{schema.duplicateRuleLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={step === 'committing'}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#E8F0FE] hover:text-[#1967D2] disabled:opacity-40"
            aria-label="Close bulk upload modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {errorMsg && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: UPLOAD */}
          {step === 'upload' && (
            <div className="space-y-4">
              {/* Step strip */}
              <div className="flex flex-col gap-3 rounded-xl border border-[#CFF0F3] bg-[#EEF9FA] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#0F5F66]">
                    1. Download the mapped template first
                  </div>
                  <div className="text-[11.5px] text-[#475569]">
                    Excel (.xlsx) includes dropdown lists for valid statuses, live clients/openings, and a Field Guide tab.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTemplateDownload('xlsx')}
                    disabled={downloadingFmt !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1A73E8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1967D2] hover:bg-[#E8F0FE] disabled:opacity-50"
                  >
                    {downloadingFmt === 'xlsx' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                    )}
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTemplateDownload('csv')}
                    disabled={downloadingFmt !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE3EA] bg-white px-3 py-1.5 text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
                  >
                    {downloadingFmt === 'csv' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    CSV (.csv)
                  </button>
                </div>
              </div>

              {/* Drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  void handleFileSelected(file);
                }}
                onClick={() => !parsing && fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
                  dragging
                    ? 'border-[#1A73E8] bg-[#E8F0FE]/60'
                    : 'border-[#CBD5E1] bg-[#F6F8FC] hover:border-[#1A73E8] hover:bg-[#E8F0FE]/30'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(e) => {
                    void handleFileSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {parsing ? (
                  <>
                    <Loader2 className="h-9 w-9 animate-spin text-[#1A73E8]" />
                    <p className="mt-3 text-[13.5px] font-medium text-[#0F172A]">
                      Validating columns, formats, and duplicates…
                    </p>
                    <p className="mt-1 text-[12px] text-[#64748B]">No data is saved yet.</p>
                  </>
                ) : (
                  <>
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E8F0FE] text-[#1A73E8]">
                      <Upload className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-[13.5px] font-semibold text-[#0F172A]">
                      {preferredFormat === 'xlsx'
                        ? '2. Drop your completed Excel (.xlsx) file here'
                        : preferredFormat === 'csv'
                          ? '2. Drop your completed CSV (.csv) file here'
                          : '2. Drop your completed .xlsx or .csv file here'}
                    </p>
                    <p className="mt-1 text-[12px] text-[#64748B]">
                      or click to browse · Accepts .xlsx &amp; .csv · Max 5 MB · Up to 500 rows
                    </p>
                  </>
                )}
              </div>

              {/* Schema preview */}
              <div className="rounded-xl border border-[#E2E6EC] bg-[#F4F6F8] p-3.5">
                <div className="mb-2 flex items-center justify-between border-b border-[#E2E6EC] pb-1.5">
                  <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[#334155]">
                    Expected Columns ({schema.columns.length})
                  </span>
                  <span className="text-[11px] text-[#64748B]">
                    <span className="font-semibold text-[#B91C1C]">*</span> Required field
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {schema.columns.map((c) => (
                    <span
                      key={c.key}
                      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] ${
                        c.required
                          ? 'border-[#BFDBFE] bg-[#E8F0FE] font-medium text-[#1967D2]'
                          : 'border-[#DDE3EA] bg-[#F6F8FC] text-[#475569]'
                      }`}
                    >
                      {c.label}
                      {c.required && <span className="ml-0.5 text-[#B91C1C]">*</span>}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: PREVIEW & VALIDATE */}
          {(step === 'preview' || step === 'committing') && preview && (
            <div className="space-y-3.5">
              {/* Summary strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="rounded-lg border border-[#DDE3EA] bg-[#F6F8FC] px-3 py-2">
                  <div className="text-[11px] text-[#64748B]">Total Rows</div>
                  <div className="text-[18px] font-semibold text-[#0F172A] tabular-nums">
                    {preview.totalRows}
                  </div>
                </div>
                <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-3 py-2">
                  <div className="text-[11px] text-[#15803D]">Valid New</div>
                  <div className="text-[18px] font-semibold text-[#15803D] tabular-nums">
                    {preview.validCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2">
                  <div className="text-[11px] text-[#B45309]">Duplicates</div>
                  <div className="text-[18px] font-semibold text-[#B45309] tabular-nums">
                    {preview.duplicateCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2">
                  <div className="text-[11px] text-[#B91C1C]">Errors</div>
                  <div className="text-[18px] font-semibold text-[#B91C1C] tabular-nums">
                    {preview.errorCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[#BFDBFE] bg-[#E8F0FE] px-3 py-2">
                  <div className="text-[11px] text-[#1967D2]">Warnings</div>
                  <div className="text-[18px] font-semibold text-[#1967D2] tabular-nums">
                    {preview.warningCount}
                  </div>
                </div>
              </div>

              {/* Controls bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#DDE3EA] bg-[#F0F4F9] px-3 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  {([
                    { id: 'all', label: `All (${preview.totalRows})` },
                    { id: 'valid', label: `Valid (${preview.validCount})` },
                    { id: 'duplicate', label: `Duplicates (${preview.duplicateCount})` },
                    { id: 'error', label: `Errors (${preview.errorCount})` },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setFilterTab(t.id)}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        filterTab === t.id
                          ? 'bg-white text-[#1967D2] shadow-xs ring-1 ring-[#DDE3EA]'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11.5px] font-medium text-[#475569]">On duplicates:</span>
                  <div className="inline-flex rounded-lg border border-[#DDE3EA] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setDuplicateMode('skip')}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        duplicateMode === 'skip'
                          ? 'bg-[#E8F0FE] text-[#1967D2]'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      Skip Duplicates
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateMode('update')}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        duplicateMode === 'update'
                          ? 'bg-[#E8F0FE] text-[#1967D2]'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      Update Existing
                    </button>
                  </div>
                </div>
              </div>

              {/* File info & issue export */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#64748B]">
                <span>
                  File: <strong className="text-[#334155]">{preview.fileName}</strong> ·{' '}
                  {preview.headersDetected} mapped columns detected
                </span>
                {(preview.errorCount > 0 || preview.duplicateCount > 0 || preview.warningCount > 0) && (
                  <button
                    type="button"
                    onClick={downloadIssuesCsv}
                    className="inline-flex items-center gap-1 font-medium text-[#1967D2] hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download issues / duplicates CSV
                  </button>
                )}
              </div>

              {/* Preview Table */}
              <div className="max-h-[42vh] overflow-auto rounded-lg border border-[#DDE3EA]">
                <table className="w-full min-w-[780px] border-collapse text-left text-[12px]">
                  <thead className="sticky top-0 z-10 bg-[#F0F4F9] text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                    <tr>
                      <th className="border-b border-[#DDE3EA] px-2.5 py-2 w-12">Row</th>
                      <th className="border-b border-[#DDE3EA] px-2.5 py-2 w-28">Status</th>
                      {visibleCols.map((c) => (
                        <th key={c.key} className="border-b border-[#DDE3EA] px-2.5 py-2 whitespace-nowrap">
                          {c.label}
                        </th>
                      ))}
                      <th className="border-b border-[#DDE3EA] px-2.5 py-2 min-w-[210px]">
                        Validation / Duplicate Details
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={visibleCols.length + 3}
                          className="px-4 py-8 text-center text-[#64748B]"
                        >
                          No rows match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((row) => (
                        <tr
                          key={row.rowIndex}
                          className={
                            row.status === 'error'
                              ? 'bg-[#FEF2F2]/60'
                              : row.status === 'duplicate'
                              ? 'bg-[#FFFBEB]/50'
                              : 'bg-white'
                          }
                        >
                          <td className="px-2.5 py-1.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                            {row.rowIndex}
                          </td>
                          <td className="px-2.5 py-1.5">
                            {row.status === 'valid' && (
                              <span className="inline-flex items-center gap-1 rounded border border-[#BBF7D0] bg-[#ECFDF5] px-1.5 py-0.5 text-[10.5px] font-medium text-[#15803D]">
                                <CheckCircle2 className="h-3 w-3" /> Valid
                              </span>
                            )}
                            {row.status === 'duplicate' && (
                              <span className="inline-flex items-center gap-1 rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#B45309]">
                                <AlertTriangle className="h-3 w-3" /> Duplicate
                              </span>
                            )}
                            {row.status === 'error' && (
                              <span className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 text-[10.5px] font-medium text-[#B91C1C]">
                                <AlertCircle className="h-3 w-3" /> Error
                              </span>
                            )}
                          </td>
                          {visibleCols.map((c) => (
                            <td
                              key={c.key}
                              className="max-w-[160px] truncate px-2.5 py-1.5 text-[#0F172A]"
                              title={row.data[c.key] || ''}
                            >
                              {row.data[c.key] || <span className="text-[#94A3B8]">—</span>}
                            </td>
                          ))}
                          <td className="px-2.5 py-1.5 text-[11px] leading-snug">
                            {row.errors.map((e, i) => (
                              <div key={`e-${i}`} className="text-[#B91C1C]">
                                • {e}
                              </div>
                            ))}
                            {row.duplicateLabel && (
                              <div className="text-[#B45309]">
                                • {row.duplicateLabel}
                                {row.canUpdate === false ? ' (duplicate inside file)' : ''}
                              </div>
                            )}
                            {row.warnings.map((w, i) => (
                              <div key={`w-${i}`} className="text-[#1967D2]">
                                • {w}
                              </div>
                            ))}
                            {row.errors.length === 0 &&
                              !row.duplicateLabel &&
                              row.warnings.length === 0 && (
                                <span className="text-[#64748B]">Ready to import</span>
                              )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 3: DONE */}
          {step === 'done' && result && (
            <div className="space-y-4 py-4">
              <div className="flex flex-col items-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] text-[#15803D]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h3 className="mt-3 text-[16px] font-semibold text-[#0F172A]">
                  Bulk Import Complete
                </h3>
                <p className="mt-1 text-[12.5px] text-[#475569]">
                  {schema.label} has been updated and logged to the activity history.
                </p>
              </div>

              <div className="mx-auto grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-3 py-3 text-center">
                  <div className="text-[11px] font-medium text-[#15803D]">Created</div>
                  <div className="text-[22px] font-semibold text-[#15803D] tabular-nums">
                    {result.created}
                  </div>
                </div>
                <div className="rounded-lg border border-[#BFDBFE] bg-[#E8F0FE] px-3 py-3 text-center">
                  <div className="text-[11px] font-medium text-[#1967D2]">Updated</div>
                  <div className="text-[22px] font-semibold text-[#1967D2] tabular-nums">
                    {result.updated}
                  </div>
                </div>
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-3 text-center">
                  <div className="text-[11px] font-medium text-[#B45309]">Skipped</div>
                  <div className="text-[22px] font-semibold text-[#B45309] tabular-nums">
                    {result.skipped}
                  </div>
                </div>
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-3 text-center">
                  <div className="text-[11px] font-medium text-[#B91C1C]">Failed</div>
                  <div className="text-[22px] font-semibold text-[#B91C1C] tabular-nums">
                    {result.failed}
                  </div>
                </div>
              </div>

              {result.failures.length > 0 && (
                <div className="mx-auto max-w-3xl rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#B91C1C]">
                      Rows that could not be saved ({result.failures.length})
                    </span>
                    <button
                      type="button"
                      onClick={downloadIssuesCsv}
                      className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-white px-2.5 py-1 text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      <Download className="h-3 w-3" />
                      Download CSV
                    </button>
                  </div>
                  <ul className="max-h-36 space-y-1 overflow-y-auto text-[11.5px] text-[#7F1D1D]">
                    {result.failures.map((f, idx) => (
                      <li key={idx}>
                        Row {f.rowIndex} ({f.label}): {f.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DDE3EA] bg-[#F6F8FC] px-5 py-3">
          {step === 'upload' && (
            <>
              <span className="text-[11.5px] text-[#64748B]">
                Every row is validated before anything is written to the database.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#DDE3EA] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
              >
                Cancel
              </button>
            </>
          )}

          {(step === 'preview' || step === 'committing') && preview && (
            <>
              <button
                type="button"
                disabled={step === 'committing'}
                onClick={() => {
                  setPreview(null);
                  setErrorMsg(null);
                  setStep('upload');
                }}
                className="rounded-lg border border-[#DDE3EA] bg-white px-3 py-1.5 text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                Upload different file
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={step === 'committing'}
                  onClick={onClose}
                  className="rounded-lg border border-[#DDE3EA] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={step === 'committing' || importableRows.length === 0}
                  onClick={handleCommit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A73E8] px-4 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#1557B0] disabled:opacity-50"
                >
                  {step === 'committing' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {step === 'committing'
                    ? 'Importing…'
                    : `Import ${importableRows.length} Row${importableRows.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </>
          )}

          {step === 'done' && (
            <>
              <span className="text-[11.5px] text-[#64748B]">
                You can close this window to view the updated records.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#1A73E8] px-4 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#1557B0]"
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
