import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

function getNodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(getNodeText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return getNodeText(node.props.children);
  }
  return '';
}

function parseSelectChildren(children: React.ReactNode, group?: string): ParsedOption[] {
  const result: ParsedOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<Record<string, unknown>>(child)) return;
    if (child.type === React.Fragment) {
      result.push(...parseSelectChildren(child.props.children as React.ReactNode, group));
      return;
    }
    if (child.type === 'optgroup') {
      const label = typeof child.props.label === 'string' ? child.props.label : '';
      result.push(...parseSelectChildren(child.props.children as React.ReactNode, label));
      return;
    }
    if (child.type === 'option') {
      const label = getNodeText(child.props.children as React.ReactNode);
      const rawVal = child.props.value;
      const value = rawVal !== undefined && rawVal !== null ? String(rawVal) : label;
      result.push({
        value,
        label: label || value,
        disabled: Boolean(child.props.disabled),
        group,
      });
    }
  });
  return result;
}

export interface CustomSelectProps {
  value?: string | number | readonly string[];
  defaultValue?: string | number;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  title?: string;
  'aria-label'?: string;
  className?: string;
  children?: React.ReactNode;
  placeholder?: string;
}

interface MenuCoords {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function CustomSelect({
  value,
  defaultValue,
  onChange,
  onClick,
  disabled = false,
  required = false,
  name,
  id,
  title,
  'aria-label': ariaLabel,
  className = '',
  children,
  placeholder,
}: CustomSelectProps) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const typeaheadRef = useRef<{ query: string; timer: number | null }>({
    query: '',
    timer: null,
  });

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : '',
  );
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const options = useMemo(() => parseSelectChildren(children), [children]);

  const currentValue = isControlled
    ? Array.isArray(value)
      ? String(value[0] ?? '')
      : String(value ?? '')
    : internalValue;

  const selectedIndex = useMemo(
    () => options.findIndex((o) => o.value === currentValue),
    [options, currentValue],
  );

  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;
  const displayLabel = selectedOption?.label ?? placeholder ?? options[0]?.label ?? '';

  const isCompact =
    /\b(h-6|h-7|px-1|px-1\.5|py-0|py-0\.5|text-\[9px\]|text-\[10px\])\b/.test(className);

  const updateCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 4;
    const margin = 8;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    // Match trigger width cleanly; allow slightly wider menu only for tiny triggers
    const desiredWidth = Math.min(
      Math.max(rect.width, rect.width < 110 ? 156 : rect.width),
      viewportW - margin * 2,
    );
    const left = Math.max(margin, Math.min(rect.left, viewportW - desiredWidth - margin));

    const spaceBelow = viewportH - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const naturalHeight = Math.min(280, options.length * 32 + 12);

    // Strictly open below unless insufficient space below AND more room above
    const openAbove = spaceBelow < Math.min(naturalHeight, 180) && spaceAbove > spaceBelow;

    if (openAbove) {
      setCoords({
        left,
        width: desiredWidth,
        bottom: viewportH - rect.top + gap,
        maxHeight: Math.max(110, Math.min(280, spaceAbove)),
        placement: 'top',
      });
    } else {
      setCoords({
        left,
        width: desiredWidth,
        top: rect.bottom + gap,
        maxHeight: Math.max(110, Math.min(280, spaceBelow)),
        placement: 'bottom',
      });
    }
  }, [options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updateCoords();
  }, [open, updateCoords]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleScroll = (e: Event) => {
      // Allow scrolling inside the dropdown menu itself
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      // Keep aligned during scroll or close cleanly if trigger scrolled off-screen
      const el = triggerRef.current;
      if (!el) {
        setOpen(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      updateCoords();
    };

    const handleResize = () => updateCoords();

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, selectedIndex, updateCoords]);

  // Keep active option visible in the scrollable menu
  useEffect(() => {
    if (!open || activeIndex < 0 || !menuRef.current) return;
    const item = menuRef.current.querySelector<HTMLElement>(`[data-opt-index="${activeIndex}"]`);
    if (item) {
      item.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  const commitValue = (nextVal: string) => {
    if (!isControlled) setInternalValue(nextVal);
    if (onChange) {
      const syntheticEvent = {
        target: { value: nextVal, name: name ?? '' },
        currentTarget: { value: nextVal, name: name ?? '' },
      } as unknown as React.ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((prev) => {
        if (options.length === 0) return -1;
        let idx = prev;
        for (let step = 0; step < options.length; step++) {
          idx = (idx + dir + options.length) % options.length;
          if (!options[idx].disabled) return idx;
        }
        return prev;
      });
      return;
    }

    if (e.key === 'Home' && open) {
      e.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) setActiveIndex(first);
      return;
    }

    if (e.key === 'End' && open) {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i].disabled) {
          setActiveIndex(i);
          break;
        }
      }
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      if (open) {
        e.preventDefault();
        const opt = options[activeIndex];
        if (opt && !opt.disabled) commitValue(opt.value);
      } else if (e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    // Type-ahead jump
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const store = typeaheadRef.current;
      store.query = (store.query + e.key).toLowerCase();
      if (store.timer !== null) window.clearTimeout(store.timer);
      store.timer = window.setTimeout(() => {
        store.query = '';
        store.timer = null;
      }, 600);
      const matchIdx = options.findIndex(
        (o) => !o.disabled && o.label.toLowerCase().startsWith(store.query),
      );
      if (matchIdx >= 0) {
        if (open) {
          setActiveIndex(matchIdx);
        } else {
          commitValue(options[matchIdx].value);
        }
      }
    }
  };

  // Strip native select padding-right override confusion cleanly while preserving caller layout classes
  const triggerClass = `inline-flex items-center justify-between gap-2 text-left min-w-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 transition-colors focus:outline-none ${
    open ? 'border-[#1A73E8] ring-2 ring-[#1A73E8]/15' : ''
  } ${className}`;

  const renderedMenu =
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            data-placement={coords.placement}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              maxHeight: `${coords.maxHeight}px`,
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="z-[120] overflow-y-auto bg-white border border-[#DDE3EA] rounded-lg shadow-[0_12px_32px_-8px_rgba(15,23,42,0.22)] py-1 select-none"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-[#64748B]">No options</div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                const isActive = idx === activeIndex;
                const showGroup = opt.group && (idx === 0 || options[idx - 1].group !== opt.group);
                return (
                  <React.Fragment key={`${opt.group ?? ''}-${opt.value}-${idx}`}>
                    {showGroup && (
                      <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                        {opt.group}
                      </div>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-opt-index={idx}
                      disabled={opt.disabled}
                      onMouseEnter={() => {
                        if (!opt.disabled) setActiveIndex(idx);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!opt.disabled) commitValue(opt.value);
                      }}
                      className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-[#E8F0FE] text-[#1967D2] font-medium'
                          : isActive
                            ? 'bg-[#F0F4F9] text-[#0F172A]'
                            : 'text-[#334155] hover:bg-[#F0F4F9]'
                      }`}
                    >
                      <span className="truncate flex-1 min-w-0">{opt.label}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 shrink-0 text-[#1A73E8]" />
                      )}
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        name={name}
        title={title ?? displayLabel}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={(e) => {
          onClick?.(e);
          if (disabled) return;
          if (!open) {
            updateCoords();
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={triggerClass}
      >
        <span className="truncate flex-1 min-w-0">{displayLabel}</span>
        <ChevronDown
          className={`shrink-0 text-[#64748B] transition-transform duration-150 ${
            isCompact ? 'w-3 h-3' : 'w-3.5 h-3.5'
          } ${open ? 'rotate-180 text-[#1A73E8]' : ''}`}
        />
      </button>
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={currentValue}
          onChange={() => {}}
          className="sr-only pointer-events-none"
        />
      )}
      {renderedMenu}
    </>
  );
}
