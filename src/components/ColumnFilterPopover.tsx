import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Filter, Search, X } from 'lucide-react';

export interface FilterChipOption {
  value: string;
  label: string;
  count: number;
  toneClass: string;
}

const PALETTE_ROTATION = [
  'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD]',
  'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]',
  'bg-[#F5F3FF] text-[#6D28D9] border-[#C4B5FD]',
  'bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]',
  'bg-[#ECFEFF] text-[#0E7490] border-[#67E8F9]',
  'bg-[#EEF2FF] text-[#4338CA] border-[#A5B4FC]',
  'bg-[#F0FDFA] text-[#0F766E] border-[#5EEAD4]',
  'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]',
  'bg-[#FDF2F8] text-[#BE185D] border-[#F9A8D4]',
];

export function getColorfulChipTone(value: string): string {
  const v = value.trim().toLowerCase();
  if (!v || v === '—' || v === 'na' || v === 'none') {
    return 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]';
  }
  if (
    v.includes('joined') ||
    v.includes('selected') ||
    v.includes('select') ||
    v === 'assigned' ||
    v === 'healthy' ||
    v === 'ok'
  ) {
    return 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]';
  }
  if (
    v.includes('reject') ||
    v.includes('backout') ||
    v.includes('dropped') ||
    v.includes('overdue') ||
    v.includes('no show')
  ) {
    return 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';
  }
  if (
    v.includes('hold') ||
    v.includes('pending') ||
    v.includes('offer') ||
    v.includes('warning') ||
    v.includes('due soon')
  ) {
    return 'bg-[#FFFBEB] text-[#B45309] border-[#FCD34D]';
  }
  if (
    v.includes('interview') ||
    v.includes('shared') ||
    v.includes('scheduled') ||
    v.includes('client')
  ) {
    return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD]';
  }
  if (v === 'unassigned') {
    return 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]';
  }
  let hash = 0;
  for (let i = 0; i < v.length; i += 1) {
    hash = (hash * 31 + v.charCodeAt(i)) >>> 0;
  }
  return PALETTE_ROTATION[hash % PALETTE_ROTATION.length];
}

interface ColumnFilterPopoverProps {
  title: string;
  options: FilterChipOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  align?: 'left' | 'right';
}

export function ColumnFilterPopover({
  title,
  options,
  selected,
  onChange,
  align = 'left',
}: ColumnFilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const reposition = () => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const panelWidth = 288;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = align === 'right' ? rect.right - panelWidth : rect.left;
    if (left + panelWidth > vw - 12) left = vw - panelWidth - 12;
    if (left < 12) left = 12;
    let top = rect.bottom + 6;
    if (top + 300 > vh && rect.top > 310) {
      top = Math.max(12, rect.top - 290);
    }
    setCoords({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    reposition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        panelRef.current &&
        !panelRef.current.contains(target) &&
        btnRef.current &&
        !btnRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScrollOrResize = () => reposition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, align]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  const toggleValue = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter((s) => s !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const activeCount = selected.length;

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={`Filter ${title}`}
        aria-label={`Filter ${title}`}
        className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
          activeCount > 0
            ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD]'
            : 'bg-transparent text-[#94A3B8] border-transparent hover:border-[#CBD5E1] hover:text-[#334155] hover:bg-white'
        }`}
      >
        <Filter className="w-3 h-3" />
        {activeCount > 0 && <span className="font-mono tabular-nums">{activeCount}</span>}
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[90] w-72 bg-white border border-[#CBD5E1] rounded-lg shadow-xl overflow-hidden normal-case tracking-normal font-normal"
          >
            <div className="px-3 py-2 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0F172A] truncate">
                Filter: {title}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onChange(filteredOptions.map((o) => o.value))}
                  className="text-[10px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  All
                </button>
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="text-[10px] font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-0.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {options.length > 5 && (
              <div className="p-2 border-b border-[#F1F5F9]">
                <div className="relative">
                  <Search className="w-3 h-3 text-[#94A3B8] absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${title.toLowerCase()}...`}
                    className="w-full h-7 pl-6 pr-2 text-[11px] bg-[#F8FAFC] border border-[#E2E8F0] rounded focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
            )}

            <div className="p-2.5 max-h-60 overflow-y-auto">
              {filteredOptions.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-[#64748B]">
                  No matching values
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {filteredOptions.map((opt) => {
                    const isChecked = selected.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleValue(opt.value)}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-medium transition-all cursor-pointer ${
                          opt.toneClass
                        } ${
                          isChecked
                            ? 'ring-2 ring-[#1D4ED8] ring-offset-1'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        <span
                          className={`w-3 h-3 rounded-[2px] border flex items-center justify-center shrink-0 ${
                            isChecked
                              ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                              : 'border-current/40 bg-white/70'
                          }`}
                        >
                          {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                        <span className="truncate max-w-[160px]">{opt.label}</span>
                        <span className="font-mono tabular-nums text-[10px] opacity-75">
                          {opt.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
