import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import { BULK_MODULE_SCHEMAS, type BulkModuleKey } from '../shared/bulk-schemas';
import { BulkImportModal } from './BulkImportModal';

type SubmenuKey = 'template' | 'upload' | null;

interface BulkImportControlsProps {
  moduleKey: BulkModuleKey;
  canEdit: boolean;
  onImported: () => void;
  onExportCsv?: () => Promise<void> | void;
  exportLabel?: string;
  compact?: boolean;
}

interface MenuCoords {
  top: number;
  left: number;
  openUp: boolean;
  flyoutSide: 'left' | 'right';
  isMobileInline: boolean;
}

const MENU_WIDTH = 248;
const FLYOUT_WIDTH = 248;
const VIEWPORT_MARGIN = 10;

export const BulkImportControls: React.FC<BulkImportControlsProps> = ({
  moduleKey,
  canEdit,
  onImported,
  onExportCsv,
  exportLabel = 'Export CSV',
  compact = false,
}) => {
  const schema = BULK_MODULE_SCHEMAS[moduleKey];
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeFlyoutTimerRef = useRef<number | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuKey>(null);
  const [coords, setCoords] = useState<MenuCoords>({
    top: 0,
    left: 0,
    openUp: false,
    flyoutSide: 'left',
    isMobileInline: false,
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [preferredFormat, setPreferredFormat] = useState<'xlsx' | 'csv' | undefined>(undefined);
  const [downloading, setDownloading] = useState<'xlsx' | 'csv' | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toastErr, setToastErr] = useState<string | null>(null);

  const showError = (msg: string) => {
    setToastErr(msg);
    window.setTimeout(() => setToastErr(null), 4500);
  };

  const clearFlyoutTimer = () => {
    if (closeFlyoutTimerRef.current !== null) {
      window.clearTimeout(closeFlyoutTimerRef.current);
      closeFlyoutTimerRef.current = null;
    }
  };

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobileInline = vw < 640;

    // Align menu right edge flush with trigger right edge, clamped inside viewport
    let left = rect.right - MENU_WIDTH;
    if (left < VIEWPORT_MARGIN) {
      left = Math.min(rect.left, vw - MENU_WIDTH - VIEWPORT_MARGIN);
    }
    if (left < VIEWPORT_MARGIN) left = VIEWPORT_MARGIN;

    // Flip upward if insufficient space below
    const estimatedHeight = 190 + (canEdit ? 52 : 0) + (onExportCsv ? 52 : 0);
    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const top = openUp ? rect.top - 6 : rect.bottom + 6;

    // Open nested flyout to the left when there isn't room on the right
    const roomRight = vw - (left + MENU_WIDTH) - VIEWPORT_MARGIN;
    const roomLeft = left - VIEWPORT_MARGIN;
    const flyoutSide: 'left' | 'right' =
      roomRight >= FLYOUT_WIDTH ? 'right' : roomLeft >= FLYOUT_WIDTH ? 'left' : 'right';

    setCoords({ top, left, openUp, flyoutSide, isMobileInline });
  }, [canEdit, onExportCsv]);

  useLayoutEffect(() => {
    if (!menuOpen) return;
    computeCoords();
  }, [menuOpen, computeCoords]);

  useEffect(() => {
    if (!menuOpen) return;

    const handleDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setMenuOpen(false);
      setActiveSubmenu(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (activeSubmenu) {
          setActiveSubmenu(null);
        } else {
          setMenuOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    const handleReposition = () => computeCoords();

    document.addEventListener('mousedown', handleDocMouseDown);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      clearFlyoutTimer();
      document.removeEventListener('mousedown', handleDocMouseDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [menuOpen, activeSubmenu, computeCoords]);

  const scheduleFlyoutClose = () => {
    if (coords.isMobileInline) return;
    clearFlyoutTimer();
    closeFlyoutTimerRef.current = window.setTimeout(() => {
      setActiveSubmenu(null);
    }, 150);
  };

  const openSubmenuHover = (key: SubmenuKey) => {
    if (coords.isMobileInline) return;
    clearFlyoutTimer();
    setActiveSubmenu(key);
  };

  const toggleSubmenuClick = (key: Exclude<SubmenuKey, null>) => {
    clearFlyoutTimer();
    setActiveSubmenu((prev) => (prev === key ? null : key));
  };

  const closeMenu = () => {
    clearFlyoutTimer();
    setMenuOpen(false);
    setActiveSubmenu(null);
  };

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    closeMenu();
    setToastErr(null);
    setDownloading(format);
    try {
      await api.downloadBulkTemplate(moduleKey, format);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to download template.');
    } finally {
      setDownloading(null);
    }
  };

  const handleOpenUpload = (format: 'xlsx' | 'csv') => {
    closeMenu();
    setPreferredFormat(format);
    setModalOpen(true);
  };

  const handleExport = async () => {
    if (!onExportCsv) return;
    closeMenu();
    setToastErr(null);
    setExporting(true);
    try {
      await onExportCsv();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const isBusy = downloading !== null || exporting;
  const triggerClass = compact
    ? 'h-8 px-2.5 text-xs'
    : 'h-8 px-3 text-[12.5px]';

  const flyoutPositionClass =
    coords.flyoutSide === 'left'
      ? 'right-full mr-1.5'
      : 'left-full ml-1.5';

  const templateSubOptions = (
    <>
      <button
        type="button"
        role="menuitem"
        onClick={() => void handleDownloadTemplate('xlsx')}
        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#E8F0FE]/60 cursor-pointer"
      >
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#ECFDF5] border border-[#BBF7D0] text-[#15803D]">
          <FileSpreadsheet className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-[#0F172A]">Excel (.xlsx)</div>
          <div className="text-[10.5px] leading-snug text-[#64748B]">
            With dropdowns &amp; Field Guide
          </div>
        </div>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => void handleDownloadTemplate('csv')}
        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#E8F0FE]/60 cursor-pointer"
      >
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1967D2]">
          <FileText className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-[#0F172A]">CSV (.csv)</div>
          <div className="text-[10.5px] leading-snug text-[#64748B]">
            UTF-8 headers + sample row
          </div>
        </div>
      </button>
    </>
  );

  const uploadSubOptions = (
    <>
      <button
        type="button"
        role="menuitem"
        onClick={() => handleOpenUpload('xlsx')}
        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#E8F0FE]/60 cursor-pointer"
      >
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#ECFDF5] border border-[#BBF7D0] text-[#15803D]">
          <FileSpreadsheet className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-[#0F172A]">Upload Excel (.xlsx)</div>
          <div className="text-[10.5px] leading-snug text-[#64748B]">
            Validate &amp; preview before saving
          </div>
        </div>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => handleOpenUpload('csv')}
        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#E8F0FE]/60 cursor-pointer"
      >
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1967D2]">
          <FileText className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-[#0F172A]">Upload CSV (.csv)</div>
          <div className="text-[10.5px] leading-snug text-[#64748B]">
            Import UTF-8 mapped rows
          </div>
        </div>
      </button>
    </>
  );

  return (
    <>
      <div className="relative inline-flex shrink-0">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            setMenuOpen((prev) => {
              if (prev) setActiveSubmenu(null);
              return !prev;
            });
          }}
          disabled={isBusy}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={
            exporting
              ? 'Exporting CSV...'
              : downloading
                ? `Downloading ${downloading.toUpperCase()} template...`
                : 'Templates, bulk upload, and CSV export'
          }
          className={`inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${triggerClass} ${
            menuOpen
              ? 'border-[#93C5FD] bg-[#E8F0FE] text-[#1967D2]'
              : 'border-[#DDE3EA] bg-white text-[#334155] hover:bg-[#F0F4F9] hover:text-[#1967D2]'
          }`}
        >
          {isBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1A73E8]" />
          ) : (
            <Database className="h-3.5 w-3.5 text-[#1A73E8]" />
          )}
          <span>
            {exporting ? 'Exporting...' : downloading ? 'Downloading...' : 'Data'}
          </span>
          <ChevronDown
            className={`ml-0.5 h-3.5 w-3.5 text-[#64748B] transition-transform duration-150 ${
              menuOpen ? 'rotate-180 text-[#1967D2]' : ''
            }`}
          />
        </button>

        {toastErr && (
          <div className="absolute right-0 top-full z-40 mt-1.5 w-64 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] text-[#B91C1C] shadow-md">
            {toastErr}
          </div>
        )}
      </div>

      {menuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`${schema.label} data actions`}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: MENU_WIDTH,
              transform: coords.openUp ? 'translateY(-100%)' : undefined,
            }}
            className="z-[120] rounded-xl border border-[#DDE3EA] bg-white shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)]"
            onMouseLeave={scheduleFlyoutClose}
          >
            {/* Soft Tinted Header */}
            <div className="rounded-t-xl border-b border-[#DCEAFE] bg-[#F0F6FF] px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#1557B0]">
                Data Tools
              </div>
              <div className="truncate text-[11px] text-[#475569]">{schema.label}</div>
            </div>

            <div className="p-1.5 space-y-0.5">
              {/* 1. Template (nested flyout) */}
              <div
                className="relative"
                onMouseEnter={() => openSubmenuHover('template')}
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={activeSubmenu === 'template'}
                  onClick={() => toggleSubmenuClick('template')}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    activeSubmenu === 'template'
                      ? 'bg-[#E8F0FE]/60 text-[#1967D2]'
                      : 'text-[#0F172A] hover:bg-[#F0F4F9]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#CFF0F3] bg-[#EEF9FA] text-[#0F5F66]">
                      <Download className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium leading-tight">Template</div>
                      <div className="truncate text-[10.5px] text-[#64748B]">
                        Blank mapped sheet
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform ${
                      coords.isMobileInline && activeSubmenu === 'template' ? 'rotate-90' : ''
                    }`}
                  />
                </button>

                {activeSubmenu === 'template' &&
                  (coords.isMobileInline ? (
                    <div className="mt-1 ml-3 space-y-0.5 rounded-lg border border-[#CFF0F3] bg-[#EEF9FA]/60 p-1">
                      {templateSubOptions}
                    </div>
                  ) : (
                    <div
                      role="menu"
                      aria-label="Template formats"
                      onMouseEnter={() => openSubmenuHover('template')}
                      style={{ width: FLYOUT_WIDTH }}
                      className={`absolute top-0 z-[125] rounded-xl border border-[#DDE3EA] bg-white p-1.5 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] ${flyoutPositionClass}`}
                    >
                      <div className="mb-1 border-b border-[#CFF0F3] bg-[#EEF9FA] px-2.5 py-1.5 rounded-t-lg text-[10px] font-semibold uppercase tracking-wider text-[#0F5F66]">
                        Download Template
                      </div>
                      <div className="space-y-0.5">{templateSubOptions}</div>
                    </div>
                  ))}
              </div>

              {/* 2. Bulk Upload (nested flyout, hidden if user lacks edit access) */}
              {canEdit && (
                <div
                  className="relative"
                  onMouseEnter={() => openSubmenuHover('upload')}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={activeSubmenu === 'upload'}
                    onClick={() => toggleSubmenuClick('upload')}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      activeSubmenu === 'upload'
                        ? 'bg-[#E8F0FE]/60 text-[#1967D2]'
                        : 'text-[#0F172A] hover:bg-[#F0F4F9]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#DCEAFE] bg-[#F0F6FF] text-[#1557B0]">
                        <Upload className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium leading-tight">Bulk Upload</div>
                        <div className="truncate text-[10.5px] text-[#64748B]">
                          Import &amp; validate rows
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform ${
                        coords.isMobileInline && activeSubmenu === 'upload' ? 'rotate-90' : ''
                      }`}
                    />
                  </button>

                  {activeSubmenu === 'upload' &&
                    (coords.isMobileInline ? (
                      <div className="mt-1 ml-3 space-y-0.5 rounded-lg border border-[#DCEAFE] bg-[#F0F6FF]/60 p-1">
                        {uploadSubOptions}
                      </div>
                    ) : (
                      <div
                        role="menu"
                        aria-label="Bulk upload formats"
                        onMouseEnter={() => openSubmenuHover('upload')}
                        style={{ width: FLYOUT_WIDTH }}
                        className={`absolute top-0 z-[125] rounded-xl border border-[#DDE3EA] bg-white p-1.5 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] ${flyoutPositionClass}`}
                      >
                        <div className="mb-1 border-b border-[#DCEAFE] bg-[#F0F6FF] px-2.5 py-1.5 rounded-t-lg text-[10px] font-semibold uppercase tracking-wider text-[#1557B0]">
                          Upload File
                        </div>
                        <div className="space-y-0.5">{uploadSubOptions}</div>
                      </div>
                    ))}
                </div>
              )}

              {/* 3. Export CSV (hidden on modules without export handler or permission) */}
              {onExportCsv && (
                <>
                  <div className="my-1 border-t border-[#E2E6EC]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExport()}
                    onMouseEnter={() => openSubmenuHover(null)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[#0F172A] transition-colors hover:bg-[#E8F0FE]/60 hover:text-[#1967D2] cursor-pointer"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#DFE2FE] bg-[#F2F3FF] text-[#3730A3]">
                      <FileDown className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium leading-tight">{exportLabel}</div>
                      <div className="truncate text-[10.5px] text-[#64748B]">
                        Download current records
                      </div>
                    </div>
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}

      {modalOpen && (
        <BulkImportModal
          moduleKey={moduleKey}
          preferredFormat={preferredFormat}
          onClose={() => {
            setModalOpen(false);
            setPreferredFormat(undefined);
          }}
          onImported={onImported}
        />
      )}
    </>
  );
};
