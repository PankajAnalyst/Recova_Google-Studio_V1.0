import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface TopHeaderSlots {
  titleEl: HTMLElement | null;
  actionsEl: HTMLElement | null;
}

const TopHeaderContext = createContext<TopHeaderSlots>({
  titleEl: null,
  actionsEl: null,
});

export function TopHeaderProvider({
  titleEl,
  actionsEl,
  children,
}: TopHeaderSlots & { children: ReactNode }) {
  return (
    <TopHeaderContext.Provider value={{ titleEl, actionsEl }}>
      {children}
    </TopHeaderContext.Provider>
  );
}

interface ModuleHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}

/**
 * Portals a module's heading, subtle subtitle, and action controls straight
 * into the app shell's single unified top header row beside the theme toggle.
 */
export function ModuleHeader({ title, subtitle, badge, actions }: ModuleHeaderProps) {
  const { titleEl, actionsEl } = useContext(TopHeaderContext);

  const titleContent = (
    <div className="min-w-0 flex flex-col justify-center">
      <div className="flex items-center gap-2 min-w-0">
        <h1 className="text-[14.5px] sm:text-[15px] font-semibold tracking-tight text-[#0F172A] truncate leading-tight">
          {title}
        </h1>
        {badge && <div className="shrink-0 flex items-center gap-1.5">{badge}</div>}
      </div>
      {subtitle && (
        <p className="hidden sm:block text-[11px] text-[#64748B] truncate leading-snug mt-0.5">
          {subtitle}
        </p>
      )}
    </div>
  );

  // Graceful fallback if rendered outside App shell
  if (!titleEl && !actionsEl) {
    return (
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-1">
        {titleContent}
        {actions && <div className="flex flex-wrap items-center gap-1.5 shrink-0">{actions}</div>}
      </div>
    );
  }

  return (
    <>
      {titleEl && createPortal(titleContent, titleEl)}
      {actionsEl && actions && createPortal(actions, actionsEl)}
    </>
  );
}
