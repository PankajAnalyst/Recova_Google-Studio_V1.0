import { Check, Pencil } from 'lucide-react';

interface EditModeToggleProps {
  active: boolean;
  onToggle: () => void;
  disabled?: boolean;
  label?: string;
  activeLabel?: string;
  title?: string;
}

export function EditModeToggle({
  active,
  onToggle,
  disabled = false,
  label = 'Edit Mode',
  activeLabel = 'Done Editing',
  title,
}: EditModeToggleProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={active}
      title={
        title ??
        (active
          ? 'Lock table edits and clear row selections'
          : 'Enable inline dropdown edits and bulk selection checkboxes')
      }
      className={`h-8 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium border rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        active
          ? 'bg-[#E8F0FE] border-[#BFDBFE] text-[#1967D2] font-semibold'
          : 'bg-white border-[#DDE3EA] text-[#334155] hover:bg-[#F0F4F9] hover:text-[#1967D2]'
      }`}
    >
      {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Pencil className="w-3.5 h-3.5 shrink-0" />}
      <span>{active ? activeLabel : label}</span>
    </button>
  );
}
