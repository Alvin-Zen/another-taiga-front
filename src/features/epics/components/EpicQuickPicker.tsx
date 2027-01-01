import { Check } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Icon, Popover, PopoverContent, PopoverTrigger } from '../../../components/ui';
import { useI18n } from '../../../i18n';

export interface QuickPickerItem {
  id: string;
  label: string;
  color?: string;
}

export interface EpicQuickPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  searchPlaceholder: string;
  items: QuickPickerItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  allowClear?: boolean;
  clearLabel?: string;
  trigger: ReactNode;
}

export function EpicQuickPicker({
  open,
  onOpenChange,
  title,
  searchPlaceholder,
  items,
  selectedId,
  onSelect,
  allowClear = false,
  clearLabel,
  trigger,
}: EpicQuickPickerProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');

  const filteredItems = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return items;
    return items.filter((item) => item.label.toLowerCase().includes(trimmed));
  }, [items, query]);

  const handleSelect = (id: string | null) => {
    onSelect(id);
    setQuery('');
    onOpenChange(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery('');
        onOpenChange(next);
      }}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" sideOffset={4} className="p-0">
        <div className="epics-picker-body">
          <div className="text-[11px] font-semibold text-[var(--text-secondary)] px-1">
            {title}
          </div>
          <input
            type="search"
            className="epics-picker-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            autoFocus
          />
          <div className="epics-picker-options" role="listbox" aria-label={title}>
            {allowClear && clearLabel ? (
              <button
                type="button"
                role="option"
                aria-selected={selectedId === null}
                className="epics-picker-option"
                onClick={() => handleSelect(null)}
              >
                <span className="truncate">{clearLabel}</span>
                {selectedId === null ? <Icon icon={Check} size={14} textWeight={600} /> : null}
              </button>
            ) : null}
            {filteredItems.map((item) => {
              const isSelected = selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className="epics-picker-option"
                  onClick={() => handleSelect(item.id)}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {item.color ? (
                      <span
                        className="epics-color-dot"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {isSelected ? <Icon icon={Check} size={14} textWeight={600} /> : null}
                </button>
              );
            })}
          </div>
          {filteredItems.length === 0 ? (
            <div className="px-2 py-2 text-xs text-[var(--text-muted)]">
              {t('epics.picker.noMatches')}
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
