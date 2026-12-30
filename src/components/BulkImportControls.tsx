import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import type { BulkModuleKey } from '../shared/bulk-schemas';
import { BulkImportModal } from './BulkImportModal';

interface BulkImportControlsProps {
  moduleKey: BulkModuleKey;
  canEdit: boolean;
  onImported: () => void;
  compact?: boolean;
}

export const BulkImportControls: React.FC<BulkImportControlsProps> = ({
  moduleKey,
  canEdit,
  onImported,
  compact = false,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [downloading, setDownloading] = useState<'xlsx' | 'csv' | null>(null);
  const [toastErr, setToastErr] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const handleDownload = async (format: 'xlsx' | 'csv') => {
    setMenuOpen(false);
    setToastErr(null);
    setDownloading(format);
    try {
      await api.downloadBulkTemplate(moduleKey, format);
    } catch (err) {
      setToastErr(err instanceof Error ? err.message : 'Unable to download template.');
      setTimeout(() => setToastErr(null), 4000);
    } finally {
      setDownloading(null);
    }
  };

  const btnPad = compact ? 'px-2.5 py-1.5 text-[12px]' : 'px-3 py-1.5 text-[12.5px]';

  return (
    <>
      <div className="relative inline-flex items-center gap-1.5">
        {/* Template Dropdown */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            disabled={downloading !== null}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-[#DDE3EA] bg-white font-medium text-[#334155] transition-colors hover:bg-[#F0F4F9] hover:text-[#1967D2] disabled:opacity-50 ${btnPad}`}
            title="Download schema-mapped template"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1A73E8]" />
            ) : (
              <Download className="h-3.5 w-3.5 text-[#1A73E8]" />
            )}
            <span>Template</span>
            <ChevronDown className="h-3 w-3 text-[#64748B]" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-60 overflow-hidden rounded-lg border border-[#DDE3EA] bg-white py-1 shadow-lg">
              <button
                type="button"
                onClick={() => void handleDownload('xlsx')}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-[#E8F0FE]/60"
              >
                <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                <div>
                  <div className="text-[12.5px] font-medium text-[#0F172A]">Excel (.xlsx)</div>
                  <div className="text-[11px] text-[#64748B]">
                    With dropdowns &amp; Field Guide
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void handleDownload('csv')}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-[#E8F0FE]/60"
              >
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#1967D2]" />
                <div>
                  <div className="text-[12.5px] font-medium text-[#0F172A]">CSV (.csv)</div>
                  <div className="text-[11px] text-[#64748B]">
                    UTF-8 mapped headers + sample row
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Bulk Upload Button (shown only when user has edit access) */}
        {canEdit && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#E8F0FE] font-medium text-[#1967D2] transition-colors hover:bg-[#D2E3FC] ${btnPad}`}
            title="Upload completed Excel (.xlsx) or CSV (.csv) file"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Bulk Upload</span>
          </button>
        )}

        {toastErr && (
          <div className="absolute right-0 top-full z-40 mt-1.5 w-64 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] text-[#B91C1C] shadow-md">
            {toastErr}
          </div>
        )}
      </div>

      {modalOpen && (
        <BulkImportModal
          moduleKey={moduleKey}
          onClose={() => setModalOpen(false)}
          onImported={onImported}
        />
      )}
    </>
  );
};
