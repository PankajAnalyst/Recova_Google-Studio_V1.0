import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowRight, Info, Loader2, ShieldAlert, X } from 'lucide-react';

export type ConfirmTone = 'info' | 'warning' | 'danger';

export interface ConfirmDialogState {
  title: string;
  message: string;
  scopeLabel?: string;
  fromValue?: string;
  toValue?: string;
  consequence?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  onConfirm: () => Promise<void> | void;
}

interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const TONE_STYLES: Record<
  ConfirmTone,
  {
    headerBg: string;
    headerBorder: string;
    iconBg: string;
    iconText: string;
    diffBg: string;
    diffBorder: string;
    confirmBtn: string;
    Icon: typeof Info;
  }
> = {
  info: {
    headerBg: 'bg-[#F0F6FF]',
    headerBorder: 'border-[#DCEAFE]',
    iconBg: 'bg-[#E8F0FE]',
    iconText: 'text-[#1967D2]',
    diffBg: 'bg-[#F0F6FF]',
    diffBorder: 'border-[#DCEAFE]',
    confirmBtn: 'bg-[#1A73E8] hover:bg-[#1557B0] text-white',
    Icon: Info,
  },
  warning: {
    headerBg: 'bg-[#FFFBEB]',
    headerBorder: 'border-[#FDE68A]',
    iconBg: 'bg-[#FEF3C7]',
    iconText: 'text-[#B45309]',
    diffBg: 'bg-[#FFFBEB]',
    diffBorder: 'border-[#FDE68A]',
    confirmBtn: 'bg-[#B45309] hover:bg-[#92400E] text-white',
    Icon: AlertTriangle,
  },
  danger: {
    headerBg: 'bg-[#FEF2F2]',
    headerBorder: 'border-[#FECACA]',
    iconBg: 'bg-[#FEE2E2]',
    iconText: 'text-[#B91C1C]',
    diffBg: 'bg-[#FEF2F2]',
    diffBorder: 'border-[#FECACA]',
    confirmBtn: 'bg-[#B91C1C] hover:bg-[#991B1B] text-white',
    Icon: ShieldAlert,
  },
};

export function ConfirmDialog({ dialog, busy = false, onCancel, onConfirm }: ConfirmDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!dialog) return;
    // Focus Cancel by default on destructive/warning prompts for safety
    const t = window.setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [dialog, busy, onCancel]);

  if (!dialog || typeof document === 'undefined') return null;

  const tone: ConfirmTone = dialog.tone ?? 'info';
  const style = TONE_STYLES[tone];
  const Icon = style.Icon;
  const hasDiff = dialog.fromValue !== undefined || dialog.toValue !== undefined;

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-[#0F172A]/40 backdrop-blur-[1px]"
      onClick={() => {
        if (!busy) onCancel();
      }}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className="w-full max-w-md bg-white border border-[#DDE3EA] rounded-xl shadow-[0_20px_50px_-14px_rgba(15,23,42,0.3)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Soft Tinted Header */}
        <div
          className={`px-4 py-3.5 ${style.headerBg} border-b ${style.headerBorder} flex items-start justify-between gap-3`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg ${style.iconBg} ${style.iconText} flex items-center justify-center shrink-0`}
            >
              <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h3
                id="confirm-dialog-title"
                className="text-sm font-semibold text-[#0F172A] leading-snug"
              >
                {dialog.title}
              </h3>
              {dialog.scopeLabel && (
                <p className="text-[11px] font-medium text-[#475569] mt-0.5 truncate">
                  {dialog.scopeLabel}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation"
            className="p-1 text-[#64748B] hover:text-[#0F172A] rounded-md cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3">
          <p className="text-xs text-[#334155] leading-relaxed">{dialog.message}</p>

          {hasDiff && (
            <div
              className={`rounded-lg border ${style.diffBorder} ${style.diffBg} px-3 py-2.5 flex flex-wrap items-center gap-2 text-xs`}
            >
              <span className="font-mono text-[#475569] bg-white border border-[#DDE3EA] rounded px-2 py-0.5 max-w-[170px] truncate">
                {dialog.fromValue || '—'}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
              <span className="font-mono font-semibold text-[#0F172A] bg-white border border-[#DDE3EA] rounded px-2 py-0.5 max-w-[170px] truncate">
                {dialog.toValue || '—'}
              </span>
            </div>
          )}

          {dialog.consequence && (
            <div className="rounded-lg bg-[#F4F6F8] border border-[#E2E6EC] px-3 py-2 text-[11px] text-[#475569] leading-relaxed">
              {dialog.consequence}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-[#F6F8FC] border-t border-[#DDE3EA] flex items-center justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-3.5 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-lg cursor-pointer disabled:opacity-50 transition-colors"
          >
            {dialog.cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-lg cursor-pointer disabled:opacity-60 transition-colors ${style.confirmBtn}`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{busy ? 'Applying...' : dialog.confirmLabel || 'Confirm Change'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
