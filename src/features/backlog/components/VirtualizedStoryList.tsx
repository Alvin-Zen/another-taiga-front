import { useEffect, useMemo, useRef, useState } from 'react';
import { dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  buildPointsMap,
  calculateStoryTotalPoints,
  getComputableRoles,
  getRowHeightForDensity,
} from '../capacity';
import type {
  BacklogDensity,
  BacklogProject,
  BacklogStory,
} from '../types';
import { BacklogRow, type StoryMoveDirection } from './BacklogRow';

export interface VirtualizedStoryListProps {
  stories: BacklogStory[];
  project: BacklogProject;
  density: BacklogDensity;
  containerMilestoneId: number | null;
  label: string;
  emptyText: string;
  selectedIds: Set<number>;
  focusedRef: number | null;
  focusRequestToken?: number;
  testId?: string;
  onToggleSelect: (storyId: number) => void;
  onHoverChange: (storyRef: number | null) => void;
  onFocusStory: (storyRef: number) => void;
  onOpenPeek: (storyRef: number) => void;
  onMoveStory: (storyId: number, direction: StoryMoveDirection) => void;
  onDropStory: (
    draggedStoryIds: number[],
    targetStoryId: number | null,
    targetMilestoneId: number | null,
    edge: 'top' | 'bottom'
  ) => void;
}

/**
 * High-density virtualized story list powered by `@tanstack/react-virtual` (`ADR-0001 §4.2`).
 * Maintains smooth 60fps scroll for 1,000+ rows in Compact (32px) or Comfortable (40px) mode.
 */
export function VirtualizedStoryList({
  stories,
  project,
  density,
  containerMilestoneId,
  label,
  emptyText,
  selectedIds,
  focusedRef,
  focusRequestToken = 0,
  testId,
  onToggleSelect,
  onHoverChange,
  onFocusStory,
  onOpenPeek,
  onMoveStory,
  onDropStory,
}: VirtualizedStoryListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastHandledTokenRef = useRef(0);
  const [isContainerDropOver, setIsContainerDropOver] = useState(false);
  const rowHeight = getRowHeightForDensity(density);

  const statusMap = useMemo(
    () => new Map(project.statuses.map((s) => [s.id, s])),
    [project.statuses]
  );
  const epicMap = useMemo(
    () => new Map(project.epics.map((e) => [e.id, e])),
    [project.epics]
  );
  const memberMap = useMemo(
    () => new Map(project.members.map((m) => [m.id, m])),
    [project.members]
  );
  const computableRoles = useMemo(
    () => getComputableRoles(project.roles),
    [project.roles]
  );
  const pointsMap = useMemo(
    () => buildPointsMap(project.points),
    [project.points]
  );

  const virtualizer = useVirtualizer({
    count: stories.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
    initialRect: { width: 640, height: 480 },
  });

  useEffect(() => {
    virtualizer.measure();
  }, [rowHeight, virtualizer]);

  useEffect(() => {
    if (focusedRef === null) return;
    const index = stories.findIndex((s) => s.ref === focusedRef);
    if (index < 0) return;

    virtualizer.scrollToIndex(index, { align: 'auto' });

    if (focusRequestToken > 0 && focusRequestToken !== lastHandledTokenRef.current) {
      lastHandledTokenRef.current = focusRequestToken;
      const focusTarget = () => {
        const el = scrollRef.current?.querySelector<HTMLButtonElement>(
          `[data-story-ref="${focusedRef}"] [data-row-primary="true"]`
        );
        if (el && document.activeElement !== el) {
          el.focus();
          return true;
        }
        return Boolean(el);
      };
      if (!focusTarget()) {
        requestAnimationFrame(() => {
          focusTarget();
        });
      }
    }
  }, [focusedRef, focusRequestToken, stories, virtualizer]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    return dropTargetForElements({
      element: el,
      canDrop: ({ source }) => source.data.type === 'backlog-story',
      onDragEnter: () => setIsContainerDropOver(true),
      onDragLeave: () => setIsContainerDropOver(false),
      onDrop: ({ source, location }) => {
        setIsContainerDropOver(false);
        // Only handle drops directly on empty container background (row drop targets handle themselves)
        if (location.current.dropTargets.length > 1) return;
        const ids = Array.isArray(source.data.selectedIds)
          ? (source.data.selectedIds as number[])
          : typeof source.data.storyId === 'number'
            ? [source.data.storyId]
            : [];
        if (ids.length > 0) {
          onDropStory(ids, null, containerMilestoneId, 'bottom');
        }
      },
    });
  }, [containerMilestoneId, onDropStory]);

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div
      ref={scrollRef}
      className="backlog-virtual-scroll"
      data-testid={testId}
      data-drop-over={isContainerDropOver ? 'true' : 'false'}
      data-density={density}
    >
      {stories.length === 0 ? (
        <div className="backlog-empty-state">{emptyText}</div>
      ) : (
        <ul
          className="backlog-virtual-inner"
          role="list"
          aria-label={label}
          style={{ height: `${virtualizer.getTotalSize()}px` }}
        >
          {virtualItems.map((virtualRow) => {
            const story = stories[virtualRow.index];
            if (!story) return null;
            const firstEpicId = story.epics[0];
            const firstEpic =
              typeof firstEpicId === 'number' ? epicMap.get(firstEpicId) : undefined;
            const extraEpicCount = Math.max(0, story.epics.length - 1);
            const totalPoints = calculateStoryTotalPoints(
              story,
              computableRoles,
              pointsMap
            );

            return (
              <li
                key={story.id}
                className="backlog-virtual-item"
                style={{
                  position: 'absolute',
                  insetBlockStart: 0,
                  insetInlineStart: 0,
                  width: '100%',
                  height: `${virtualRow.size}px`,
                  transform: `translateY(${virtualRow.start}px)`,
                }}
              >
                <BacklogRow
                  story={story}
                  density={density}
                  status={statusMap.get(story.status)}
                  epic={firstEpic}
                  extraEpicCount={extraEpicCount}
                  totalPoints={totalPoints}
                  assignee={
                    story.assignedTo !== null
                      ? memberMap.get(story.assignedTo)
                      : undefined
                  }
                  isSelected={selectedIds.has(story.id)}
                  isFocused={focusedRef === story.ref}
                  indexInBucket={virtualRow.index}
                  bucketLength={stories.length}
                  selectedIds={selectedIds}
                  containerMilestoneId={containerMilestoneId}
                  onToggleSelect={onToggleSelect}
                  onHoverChange={onHoverChange}
                  onFocusStory={onFocusStory}
                  onOpenPeek={onOpenPeek}
                  onMoveStory={onMoveStory}
                  onDropStory={onDropStory}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
