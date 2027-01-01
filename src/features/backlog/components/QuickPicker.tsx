import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, X } from 'lucide-react';
import { useI18n } from '../../../i18n';
import { formatPoints, getComputableRoles } from '../capacity';
import type { QuickPickerType } from '../shortcuts';
import type {
  BacklogMilestone,
  BacklogProject,
  BacklogStory,
  StoryPatch,
} from '../types';
import '../backlog.css';

interface PickerOption {
  id: string;
  label: string;
  meta?: string;
  color?: string;
  selected: boolean;
  onSelect: () => void;
}

export interface QuickPickerProps {
  pickerType: QuickPickerType;
  story: BacklogStory;
  project: BacklogProject;
  milestones: BacklogMilestone[];
  onApply: (patch: StoryPatch, announcement: string) => void;
  onClose: () => void;
}

const PICKER_TITLE_KEYS: Record<
  QuickPickerType,
  | 'backlog.picker.status'
  | 'backlog.picker.assignee'
  | 'backlog.picker.points'
  | 'backlog.picker.milestone'
  | 'backlog.picker.epic'
> = {
  status: 'backlog.picker.status',
  assignee: 'backlog.picker.assignee',
  points: 'backlog.picker.points',
  milestone: 'backlog.picker.milestone',
  epic: 'backlog.picker.epic',
};

/**
 * High-frequency instant-open (0ms enter) quick picker for S/A/P/M/E shortcuts (`DESIGN.md §5–§6`).
 * Uses Radix Dialog for proper modal focus trapping, Escape/outside-click dismissal, and focus isolation.
 */
export function QuickPicker({
  pickerType,
  story,
  project,
  milestones,
  onApply,
  onClose,
}: QuickPickerProps) {
  const { t } = useI18n();
  const pickerTitle = t(PICKER_TITLE_KEYS[pickerType]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(() => {
    const roles = getComputableRoles(project.roles);
    return roles[0]?.id ?? null;
  });
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const roleTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const computableRoles = useMemo(() => getComputableRoles(project.roles), [project.roles]);

  const options = useMemo<PickerOption[]>(() => {
    if (pickerType === 'status') {
      return project.statuses
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((status) => ({
          id: `status-${status.id}`,
          label: status.name,
          color: status.color,
          selected: story.status === status.id,
          onSelect: () =>
            onApply(
              { status: status.id },
              `Updated #${story.ref} status to ${status.name}`
            ),
        }));
    }

    if (pickerType === 'assignee') {
      return [
        {
          id: 'assignee-none',
          label: t('common.unassigned'),
          selected: story.assignedTo === null,
          onSelect: () => onApply({ assignedTo: null }, `Unassigned #${story.ref}`),
        },
        ...project.members.map((member) => ({
          id: `assignee-${member.id}`,
          label: member.fullName,
          meta: `@${member.username}`,
          selected: story.assignedTo === member.id,
          onSelect: () =>
            onApply(
              { assignedTo: member.id },
              `Assigned #${story.ref} to ${member.fullName}`
            ),
        })),
      ];
    }

    if (pickerType === 'milestone') {
      return [
        {
          id: 'milestone-backlog',
          label: t('backlog.unscheduled'),
          selected: story.milestone === null,
          onSelect: () =>
            onApply({ milestone: null }, `Moved #${story.ref} to Backlog`),
        },
        ...milestones
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((milestone) => ({
            id: `milestone-${milestone.id}`,
            label: milestone.name,
            meta: milestone.closed ? t('backlog.closed') : milestone.estimatedFinish,
            selected: story.milestone === milestone.id,
            onSelect: () =>
              onApply(
                { milestone: milestone.id },
                `Moved #${story.ref} to ${milestone.name}`
              ),
          })),
      ];
    }

    if (pickerType === 'epic') {
      return project.epics.map((epic) => {
        const isLinked = story.epics.includes(epic.id);
        return {
          id: `epic-${epic.id}`,
          label: epic.subject,
          meta: `#${epic.ref}`,
          color: epic.color,
          selected: isLinked,
          onSelect: () => {
            const nextEpics = isLinked
              ? story.epics.filter((id) => id !== epic.id)
              : [...story.epics, epic.id];
            onApply(
              { epics: nextEpics },
              isLinked
                ? `Removed epic ${epic.subject} from #${story.ref}`
                : `Linked epic ${epic.subject} to #${story.ref}`
            );
          },
        };
      });
    }

    // Points picker for the selected computable role
    const targetRole =
      computableRoles.find((r) => r.id === selectedRoleId) ?? computableRoles[0];
    if (!targetRole) return [];
    const roleKey = String(targetRole.id);
    const currentPointId = story.points[roleKey];

    return project.points
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((point) => ({
        id: `point-${targetRole.id}-${point.id}`,
        label: point.value === null ? point.name : `${formatPoints(point.value)} pts`,
        meta: targetRole.name,
        selected: currentPointId === point.id,
        onSelect: () =>
          onApply(
            {
              points: {
                ...story.points,
                [roleKey]: point.id,
              },
            },
            `Set #${story.ref} ${targetRole.name} points to ${
              point.value === null ? point.name : formatPoints(point.value)
            }`
          ),
      }));
  }, [pickerType, project, milestones, story, onApply, computableRoles, selectedRoleId, t]);

  useEffect(() => {
    setActiveIndex(0);
    optionRefs.current = optionRefs.current.slice(0, options.length);
  }, [pickerType, selectedRoleId, options.length]);

  const handleRoleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    if (computableRoles.length < 2) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const nextIndex = (currentIndex + delta + computableRoles.length) % computableRoles.length;
      const nextRole = computableRoles[nextIndex];
      if (nextRole) {
        setSelectedRoleId(nextRole.id);
        roleTabRefs.current[nextIndex]?.focus();
      }
    }
  };

  const handleListKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    if (options.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = (activeIndex + 1) % options.length;
      setActiveIndex(nextIndex);
      optionRefs.current[nextIndex]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex = (activeIndex - 1 + options.length) % options.length;
      setActiveIndex(prevIndex);
      optionRefs.current[prevIndex]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
      optionRefs.current[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      const lastIndex = options.length - 1;
      setActiveIndex(lastIndex);
      optionRefs.current[lastIndex]?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      options[activeIndex]?.onSelect();
      onClose();
    }
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="backlog-picker-backdrop" />
        <Dialog.Content
          className="backlog-picker"
          aria-describedby={undefined}
          aria-label={`${pickerTitle} · #${story.ref}`}
          data-testid={`quick-picker-${pickerType}`}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            optionRefs.current[0]?.focus();
          }}
        >
          <div className="backlog-picker-header">
            <Dialog.Title asChild>
              <span>
                {pickerTitle} · <span className="backlog-tabular">#{story.ref}</span>
              </span>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="backlog-search-clear"
                style={{ position: 'static' }}
                aria-label={t('backlog.picker.closePicker')}
              >
                <X size={14} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {pickerType === 'points' && computableRoles.length > 1 && (
            <div
              role="tablist"
              aria-label={t('backlog.picker.computableRoles')}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '4px',
                padding: '6px 12px',
                borderBlockEnd: '1px solid var(--bl-border-hairline)',
              }}
            >
              {computableRoles.map((role, idx) => {
                const active = role.id === selectedRoleId;
                return (
                  <button
                    key={role.id}
                    ref={(el) => {
                      roleTabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`backlog-btn${active ? ' backlog-btn-active' : ''}`}
                    onKeyDown={(e) => handleRoleTabKeyDown(e, idx)}
                    onClick={() => setSelectedRoleId(role.id)}
                  >
                    {role.name}
                  </button>
                );
              })}
            </div>
          )}

          <ul
            className="backlog-picker-list"
            role="listbox"
            aria-label={pickerTitle}
            onKeyDown={handleListKeyDown}
          >
            {options.length === 0 ? (
              <li className="backlog-empty-state">{t('backlog.picker.noOptions')}</li>
            ) : (
              options.map((opt, idx) => (
                <li key={opt.id} role="none">
                  <button
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={opt.selected}
                    tabIndex={idx === activeIndex ? 0 : -1}
                    data-active={idx === activeIndex ? 'true' : 'false'}
                    className="backlog-picker-item"
                    onFocus={() => setActiveIndex(idx)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      opt.onSelect();
                      onClose();
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        minWidth: 0,
                      }}
                    >
                      {opt.color && (
                        <span
                          className="backlog-epic-dot"
                          style={{ backgroundColor: opt.color }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="backlog-epic-label">{opt.label}</span>
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        flexShrink: 0,
                        color: 'var(--bl-text-muted)',
                        fontSize: '0.75rem',
                      }}
                    >
                      {opt.meta && <span className="backlog-tabular">{opt.meta}</span>}
                      {opt.selected && (
                        <Check
                          size={14}
                          strokeWidth={2}
                          absoluteStrokeWidth
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
