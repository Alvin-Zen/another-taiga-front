import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { formatPoints, getComputableRoles } from '../capacity';
import type { QuickPickerType } from '../shortcuts';
import type {
  BacklogMilestone,
  BacklogProject,
  BacklogStory,
  StoryPatch,
} from '../types';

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

const PICKER_TITLES: Record<QuickPickerType, string> = {
  status: 'Change status',
  assignee: 'Assign owner',
  points: 'Set story points',
  milestone: 'Move to sprint',
  epic: 'Toggle epic',
};

/**
 * High-frequency instant-open (0ms enter) quick picker for S/A/P/M/E shortcuts (`DESIGN.md §5–§6`).
 */
export function QuickPicker({
  pickerType,
  story,
  project,
  milestones,
  onApply,
  onClose,
}: QuickPickerProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(() => {
    const roles = getComputableRoles(project.roles);
    return roles[0]?.id ?? null;
  });
  const listRef = useRef<HTMLUListElement>(null);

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
          label: 'Unassigned',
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
          label: 'Backlog (Unscheduled)',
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
            meta: milestone.closed ? 'Closed' : milestone.estimatedFinish,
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
  }, [pickerType, project, milestones, story, onApply, computableRoles, selectedRoleId]);

  useEffect(() => {
    setActiveIndex(0);
  }, [pickerType, selectedRoleId]);

  useEffect(() => {
    const firstBtn = listRef.current?.querySelector<HTMLButtonElement>('button');
    firstBtn?.focus();
  }, [pickerType, selectedRoleId]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (options.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      options[activeIndex]?.onSelect();
      onClose();
    }
  };

  return (
    <>
      <div
        className="backlog-picker-backdrop"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        className="backlog-picker"
        role="dialog"
        aria-modal="true"
        aria-label={`${PICKER_TITLES[pickerType]} for story #${story.ref}`}
        data-testid={`quick-picker-${pickerType}`}
        onKeyDown={handleKeyDown}
      >
        <div className="backlog-picker-header">
          <span>
            {PICKER_TITLES[pickerType]} · <span className="backlog-tabular">#{story.ref}</span>
          </span>
          <button
            type="button"
            className="backlog-search-clear"
            style={{ position: 'static' }}
            aria-label="Close picker"
            onClick={onClose}
          >
            <X size={14} strokeWidth={1.75} absoluteStrokeWidth aria-hidden="true" />
          </button>
        </div>

        {pickerType === 'points' && computableRoles.length > 1 && (
          <div
            role="tablist"
            aria-label="Computable roles"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '4px',
              padding: '6px 12px',
              borderBlockEnd: '1px solid var(--bl-border-hairline)',
            }}
          >
            {computableRoles.map((role) => {
              const active = role.id === selectedRoleId;
              return (
                <button
                  key={role.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`backlog-btn${active ? ' backlog-btn-active' : ''}`}
                  onClick={() => setSelectedRoleId(role.id)}
                >
                  {role.name}
                </button>
              );
            })}
          </div>
        )}

        <ul ref={listRef} className="backlog-picker-list" role="listbox">
          {options.length === 0 ? (
            <li className="backlog-empty-state">No options available.</li>
          ) : (
            options.map((opt, idx) => (
              <li key={opt.id} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={opt.selected}
                  data-active={idx === activeIndex ? 'true' : 'false'}
                  className="backlog-picker-item"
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
      </div>
    </>
  );
}
