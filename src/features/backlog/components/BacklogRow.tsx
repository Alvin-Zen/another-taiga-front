import { memo, useEffect, useRef, useState } from 'react';
import {
  draggable,
  dropTargetForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { Ban, CheckCircle2, Circle, CircleDot } from 'lucide-react';
import { formatPoints } from '../capacity';
import type {
  BacklogDensity,
  BacklogEpic,
  BacklogMember,
  BacklogStatus,
  BacklogStory,
} from '../types';

export interface StoryDragPayload {
  type: 'backlog-story';
  storyId: number;
  storyRef: number;
  sourceMilestoneId: number | null;
  selectedIds: number[];
}

export interface BacklogRowProps {
  story: BacklogStory;
  density: BacklogDensity;
  status: BacklogStatus | undefined;
  epic: BacklogEpic | undefined;
  extraEpicCount: number;
  totalPoints: number;
  assignee: BacklogMember | undefined;
  isSelected: boolean;
  isFocused: boolean;
  selectedIds: Set<number>;
  containerMilestoneId: number | null;
  onToggleSelect: (storyId: number) => void;
  onHoverChange: (storyRef: number | null) => void;
  onFocusStory: (storyRef: number) => void;
  onOpenPeek: (storyRef: number) => void;
  onDropStory: (
    draggedStoryIds: number[],
    targetStoryId: number,
    targetMilestoneId: number | null,
    edge: 'top' | 'bottom'
  ) => void;
}

/**
 * Shared row anatomy (`DESIGN.md §4`):
 * Leading:  [Checkbox] [#ref] [StatusIcon] [Title (flex: 1, min-width: 0, truncate)]
 * Trailing: [Blocked] [Epic pill] [Points] [Avatar]
 */
export const BacklogRow = memo(function BacklogRow({
  story,
  density,
  status,
  epic,
  extraEpicCount,
  totalPoints,
  assignee,
  isSelected,
  isFocused,
  selectedIds,
  containerMilestoneId,
  onToggleSelect,
  onHoverChange,
  onFocusStory,
  onOpenPeek,
  onDropStory,
}: BacklogRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [dropEdge, setDropEdge] = useState<'top' | 'bottom' | null>(null);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;

    const cleanupDrag = draggable({
      element: el,
      getInitialData: (): Record<string, unknown> => {
        const ids = selectedIds.has(story.id)
          ? Array.from(selectedIds)
          : [story.id];
        return {
          type: 'backlog-story',
          storyId: story.id,
          storyRef: story.ref,
          sourceMilestoneId: containerMilestoneId,
          selectedIds: ids,
        } satisfies StoryDragPayload;
      },
    });

    const cleanupDrop = dropTargetForElements({
      element: el,
      canDrop: ({ source }) => source.data.type === 'backlog-story',
      onDrag: ({ location }) => {
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const clientY = location.current.input.clientY;
        setDropEdge(clientY < midY ? 'top' : 'bottom');
      },
      onDragLeave: () => setDropEdge(null),
      onDrop: ({ source, location }) => {
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const edge: 'top' | 'bottom' =
          location.current.input.clientY < midY ? 'top' : 'bottom';
        setDropEdge(null);
        const ids = Array.isArray(source.data.selectedIds)
          ? (source.data.selectedIds as number[])
          : typeof source.data.storyId === 'number'
            ? [source.data.storyId]
            : [];
        if (ids.length > 0 && !ids.includes(story.id)) {
          onDropStory(ids, story.id, containerMilestoneId, edge);
        }
      },
    });

    return () => {
      cleanupDrag();
      cleanupDrop();
    };
  }, [story.id, story.ref, containerMilestoneId, selectedIds, onDropStory]);

  const statusColor = status?.color ?? 'var(--bl-text-muted)';
  const statusName = status?.name ?? 'Unknown';

  return (
    <div
      ref={rowRef}
      role="option"
      aria-selected={isSelected}
      tabIndex={isFocused ? 0 : -1}
      className="backlog-row"
      data-testid={`backlog-row-${story.ref}`}
      data-story-ref={story.ref}
      data-story-id={story.id}
      data-density={density}
      data-selected={isSelected ? 'true' : 'false'}
      data-focused={isFocused ? 'true' : 'false'}
      data-drop-edge={dropEdge ?? undefined}
      onMouseEnter={() => onHoverChange(story.ref)}
      onMouseLeave={() => onHoverChange(null)}
      onFocus={() => onFocusStory(story.ref)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('input[type="checkbox"]')) return;
        onFocusStory(story.ref);
        onOpenPeek(story.ref);
      }}
    >
      <div className="backlog-row-leading">
        <input
          type="checkbox"
          className="backlog-row-checkbox"
          checked={isSelected}
          aria-label={`Select story #${story.ref}`}
          onChange={() => onToggleSelect(story.id)}
        />
        <span className="backlog-row-ref backlog-tabular">#{story.ref}</span>
        <span
          className="backlog-status-icon"
          style={{ color: statusColor }}
          title={statusName}
          aria-label={`Status: ${statusName}`}
        >
          {status?.isClosed ? (
            <CheckCircle2
              size={14}
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
          ) : status && status.order > 0 ? (
            <CircleDot
              size={14}
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
          ) : (
            <Circle
              size={14}
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
          )}
        </span>
        <span className="backlog-row-title" title={story.subject}>
          {story.subject}
        </span>
      </div>

      <div className="backlog-row-trailing">
        {story.isBlocked && (
          <span
            className="backlog-blocked-icon"
            title="Blocked"
            aria-label="Blocked"
          >
            <Ban
              size={14}
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
          </span>
        )}

        {epic && (
          <span className="backlog-epic-pill" title={epic.subject}>
            <span
              className="backlog-epic-dot"
              style={{ backgroundColor: epic.color }}
              aria-hidden="true"
            />
            <span className="backlog-epic-label">{epic.subject}</span>
            {extraEpicCount > 0 && (
              <span className="backlog-tabular">+{extraEpicCount}</span>
            )}
          </span>
        )}

        <span
          className="backlog-points-badge backlog-tabular"
          aria-label={`${formatPoints(totalPoints)} story points`}
        >
          {formatPoints(totalPoints)}
        </span>

        <span
          className="backlog-avatar"
          title={assignee ? assignee.fullName : 'Unassigned'}
          aria-label={assignee ? `Assigned to ${assignee.fullName}` : 'Unassigned'}
        >
          {assignee?.photoUrl ? (
            <img src={assignee.photoUrl} alt="" />
          ) : (
            assignee?.initials ?? '—'
          )}
        </span>
      </div>
    </div>
  );
});
