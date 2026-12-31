import { useEffect, useRef, useState } from 'react';
import { dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { useVirtualizer } from '@tanstack/react-virtual';
import { KanbanCard } from './KanbanCard';
import type {
  DropCellData,
  KanbanDensity,
  KanbanMember,
  KanbanStatus,
  KanbanUserStory,
  StoryMoveIntent,
  SwimlaneRowDescriptor,
} from './types';

export interface KanbanCellProps {
  swimlane: SwimlaneRowDescriptor;
  status: KanbanStatus;
  stories: readonly KanbanUserStory[];
  density: KanbanDensity;
  membersById: ReadonlyMap<number, KanbanMember>;
  statuses: readonly KanbanStatus[];
  swimlaneRows: readonly SwimlaneRowDescriptor[];
  activeStoryRef: number | null;
  onPointerHover: (ref: number | null) => void;
  onFocusCard: (ref: number) => void;
  onTogglePeek: (ref: number) => void;
  onMoveIntent: (intent: StoryMoveIntent, announceLabel: string) => void;
  registerCardRef: (ref: number, el: HTMLElement | null) => void;
}

const VIRTUALIZATION_THRESHOLD = 12;

/**
 * Virtualized `Swimlane x Status` cell (`@tanstack/react-virtual` dynamic height)
 * and `@atlaskit/pragmatic-drag-and-drop` drop target.
 */
export function KanbanCell({
  swimlane,
  status,
  stories,
  density,
  membersById,
  statuses,
  swimlaneRows,
  activeStoryRef,
  onPointerHover,
  onFocusCard,
  onTogglePeek,
  onMoveIntent,
  registerCardRef,
}: KanbanCellProps) {
  const cellRef = useRef<HTMLDivElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const estimatedRowHeight = density === 'comfortable' ? 98 : 80;

  const virtualizer = useVirtualizer({
    count: stories.length,
    getScrollElement: () => cellRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan: 6,
    initialRect: { width: 260, height: 480 },
  });

  useEffect(() => {
    const el = cellRef.current;
    if (!el) return;

    const dropData: DropCellData = {
      kind: 'kanban-cell',
      statusId: status.id,
      swimlaneId: swimlane.id,
    };

    return dropTargetForElements({
      element: el,
      canDrop: ({ source }) => source.data.kind === 'kanban-card',
      getData: () => dropData,
      onDragEnter: () => setIsDragOver(true),
      onDragLeave: () => setIsDragOver(false),
      onDrop: () => setIsDragOver(false),
    });
  }, [status.id, swimlane.id]);

  const useVirtual = stories.length > VIRTUALIZATION_THRESHOLD;
  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div
      ref={cellRef}
      role="gridcell"
      aria-label={`${swimlane.name} — ${status.name} (${stories.length})`}
      data-swimlane-id={swimlane.id === null ? 'null' : String(swimlane.id)}
      data-status-id={status.id}
      data-drag-over={isDragOver ? 'true' : 'false'}
      className="kanban-cell"
    >
      {stories.length === 0 ? (
        <div className="kanban-cell-empty">Drop cards here</div>
      ) : useVirtual ? (
        <div
          className="kanban-cell-virtual-list"
          style={{ height: `${virtualizer.getTotalSize()}px` }}
        >
          {virtualItems.map((virtualRow) => {
            const story = stories[virtualRow.index];
            if (!story) return null;
            return (
              <div
                key={story.id}
                ref={virtualizer.measureElement}
                data-index={virtualRow.index}
                className="kanban-cell-virtual-item"
                style={{
                  transform: `translateY(${virtualRow.start}px)`,
                }}
              >
                <KanbanCard
                  story={story}
                  index={virtualRow.index}
                  totalInCell={stories.length}
                  status={status}
                  assignee={
                    story.assignedToId !== null
                      ? membersById.get(story.assignedToId)
                      : undefined
                  }
                  statuses={statuses}
                  swimlaneRows={swimlaneRows}
                  isActive={activeStoryRef === story.ref}
                  onPointerHover={onPointerHover}
                  onFocusCard={onFocusCard}
                  onTogglePeek={onTogglePeek}
                  onMoveIntent={onMoveIntent}
                  registerCardRef={registerCardRef}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-card-gap)' }}>
          {stories.map((story, idx) => (
            <KanbanCard
              key={story.id}
              story={story}
              index={idx}
              totalInCell={stories.length}
              status={status}
              assignee={
                story.assignedToId !== null
                  ? membersById.get(story.assignedToId)
                  : undefined
              }
              statuses={statuses}
              swimlaneRows={swimlaneRows}
              isActive={activeStoryRef === story.ref}
              onPointerHover={onPointerHover}
              onFocusCard={onFocusCard}
              onTogglePeek={onTogglePeek}
              onMoveIntent={onMoveIntent}
              registerCardRef={registerCardRef}
            />
          ))}
        </div>
      )}
    </div>
  );
}
