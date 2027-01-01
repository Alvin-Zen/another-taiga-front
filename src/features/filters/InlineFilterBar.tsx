import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { Button, Icon } from '../../components/ui';
import { t, type SupportedLocale } from '../../i18n';
import type { UserStoryFiltersData } from './filtersDataApi';
import { countActiveFilters, type WorkspaceSearch } from './searchSchema';
import './filters.css';

export interface FilterCapsuleOption {
  value: string;
  label: string;
  count: number;
  color?: string | null;
}

interface FilterCapsuleProps {
  label: string;
  options: readonly FilterCapsuleOption[];
  selectedValue?: string;
  onSelect: (nextValue: string | undefined) => void;
  emptyText: string;
  allLabel: string;
}

function FilterCapsule({
  label,
  options,
  selectedValue,
  onSelect,
  emptyText,
  allLabel,
}: FilterCapsuleProps) {
  const [open, setOpen] = useState(false);
  const selectedOption = selectedValue
    ? options.find((opt) => opt.value === selectedValue)
    : undefined;
  const totalCount = options.reduce((sum, opt) => sum + opt.count, 0);
  const displayCount = selectedOption ? selectedOption.count : totalCount;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="filters-capsule-btn"
          data-active={selectedValue ? 'true' : 'false'}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={selectedOption ? `${label}: ${selectedOption.label}` : label}
        >
          <span>{selectedOption ? selectedOption.label : label}</span>
          <span className="filters-capsule-count tabular-nums">{displayCount}</span>
          <Icon icon={ChevronDown} size={12} textWeight={500} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="filters-popover-content scroll-contain"
          align="start"
          sideOffset={6}
        >
          {options.length === 0 ? (
            <div className="filters-empty">{emptyText}</div>
          ) : (
            <div className="filters-option-list" role="listbox" aria-label={label}>
              <button
                type="button"
                role="option"
                className="filters-option-btn"
                aria-selected={!selectedValue}
                onClick={() => {
                  onSelect(undefined);
                  setOpen(false);
                }}
              >
                <span className="filters-option-leading">
                  <span className="filters-option-label">{allLabel}</span>
                </span>
                <span className="filters-option-meta tabular-nums">
                  {totalCount}
                  {!selectedValue && <Icon icon={Check} size={12} textWeight={600} />}
                </span>
              </button>

              {options.map((opt) => {
                const isSelected = selectedValue === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    className="filters-option-btn"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelect(isSelected ? undefined : opt.value);
                      setOpen(false);
                    }}
                  >
                    <span className="filters-option-leading">
                      {opt.color && (
                        <span
                          className="filters-option-dot"
                          style={{ backgroundColor: opt.color }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="filters-option-label">{opt.label}</span>
                    </span>
                    <span className="filters-option-meta tabular-nums">
                      {opt.count}
                      {isSelected && <Icon icon={Check} size={12} textWeight={600} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export interface InlineFilterBarProps {
  locale: SupportedLocale;
  search: WorkspaceSearch;
  filtersData?: UserStoryFiltersData;
  onChangeSearch: (patch: Partial<WorkspaceSearch>) => void;
  onClearAll?: () => void;
}

/**
 * Single-row 44px topbar inline filter capsules synced bidirectionally with
 * Zod-validated URL search params (`DESIGN.md §2.3, §5`).
 * - Dropdown popovers open in `0ms` and exit in `150ms ease-out`.
 * - Counts use `tabular-nums`.
 */
export function InlineFilterBar({
  locale,
  search,
  filtersData,
  onChangeSearch,
  onClearAll,
}: InlineFilterBarProps) {
  const isZh = locale === 'zh';
  const activeCount = countActiveFilters(search);

  const statusOptions: FilterCapsuleOption[] = (filtersData?.statuses ?? []).map((s) => ({
    value: String(s.id),
    label: s.name,
    count: s.count,
    color: s.color,
  }));

  const assigneeOptions: FilterCapsuleOption[] = (filtersData?.assigned_to ?? []).map((m) => ({
    value: m.id === null ? 'null' : String(m.id),
    label: m.id === null ? (isZh ? '未指派' : 'Unassigned') : m.full_name,
    count: m.count,
  }));

  const epicOptions: FilterCapsuleOption[] = (filtersData?.epics ?? []).map((e) => ({
    value: e.id === null ? 'null' : String(e.id),
    label: e.name,
    count: e.count,
    color: e.color,
  }));

  const swimlaneOptions: FilterCapsuleOption[] = (filtersData?.swimlanes ?? []).map((sw) => ({
    value: sw.id === null ? 'null' : String(sw.id),
    label: sw.name,
    count: sw.count,
  }));

  const milestoneOptions: FilterCapsuleOption[] = (filtersData?.milestones ?? []).map((ms) => ({
    value: ms.id === null ? 'null' : String(ms.id),
    label: ms.name,
    count: ms.count,
  }));

  const emptyText = isZh ? '暂无选项' : 'No options';
  const allLabel = isZh ? '全部' : 'All';

  const handleClear = () => {
    if (onClearAll) {
      onClearAll();
      return;
    }
    onChangeSearch({
      q: undefined,
      status: undefined,
      assignee: undefined,
      epic: undefined,
      swimlane: undefined,
      milestone: undefined,
    });
  };

  return (
    <div className="filters-bar" role="search" aria-label={t(locale, 'filterPlaceholder')}>
      <div className="filters-search-box">
        <Icon icon={Search} size={13} textWeight={500} />
        <input
          type="search"
          className="filters-search-input"
          aria-label={t(locale, 'filterPlaceholder')}
          placeholder={t(locale, 'filterPlaceholder')}
          value={search.q ?? ''}
          onChange={(e) => onChangeSearch({ q: e.target.value || undefined })}
        />
        {search.q && (
          <button
            type="button"
            className="filters-search-clear"
            onClick={() => onChangeSearch({ q: undefined })}
            aria-label={isZh ? '清空搜索' : 'Clear search'}
            title={isZh ? '清空搜索' : 'Clear search'}
          >
            <Icon icon={X} size={12} textWeight={500} />
          </button>
        )}
      </div>

      {(statusOptions.length > 0 ||
        assigneeOptions.length > 0 ||
        epicOptions.length > 0 ||
        swimlaneOptions.length > 0 ||
        milestoneOptions.length > 0) && (
        <div className="filters-capsules">
          {statusOptions.length > 0 && (
            <FilterCapsule
              label={isZh ? '状态' : 'Status'}
              options={statusOptions}
              selectedValue={search.status}
              onSelect={(status) => onChangeSearch({ status })}
              emptyText={emptyText}
              allLabel={allLabel}
            />
          )}

          {assigneeOptions.length > 0 && (
            <FilterCapsule
              label={isZh ? '指派' : 'Assignee'}
              options={assigneeOptions}
              selectedValue={search.assignee}
              onSelect={(assignee) => onChangeSearch({ assignee })}
              emptyText={emptyText}
              allLabel={allLabel}
            />
          )}

          {epicOptions.length > 0 && (
            <FilterCapsule
              label={isZh ? '史诗' : 'Epic'}
              options={epicOptions}
              selectedValue={search.epic}
              onSelect={(epic) => onChangeSearch({ epic })}
              emptyText={emptyText}
              allLabel={allLabel}
            />
          )}

          {swimlaneOptions.length > 0 && (
            <FilterCapsule
              label={isZh ? '泳道' : 'Swimlane'}
              options={swimlaneOptions}
              selectedValue={search.swimlane}
              onSelect={(swimlane) => onChangeSearch({ swimlane })}
              emptyText={emptyText}
              allLabel={allLabel}
            />
          )}

          {milestoneOptions.length > 0 && (
            <FilterCapsule
              label={isZh ? '冲刺' : 'Sprint'}
              options={milestoneOptions}
              selectedValue={search.milestone}
              onSelect={(milestone) => onChangeSearch({ milestone })}
              emptyText={emptyText}
              allLabel={allLabel}
            />
          )}
        </div>
      )}

      {activeCount > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="filters-clear-btn"
          onClick={handleClear}
          leadingIcon={<Icon icon={X} size={12} textWeight={500} />}
          aria-label={`${t(locale, 'clearFilters')} (${activeCount})`}
        >
          <span className="tabular-nums">
            {t(locale, 'clearFilters')} ({activeCount})
          </span>
        </Button>
      )}
    </div>
  );
}

export default InlineFilterBar;
