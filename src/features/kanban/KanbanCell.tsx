import { useEffect, useRef, useState } from 'react';
import { dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useI18n } from '../../i18n';
import { KanbanCard } from './KanbanCard';
import { getCellKey } from './kanbanUtils';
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
  density?: KanbanDensity;
  dir?: 'ltr' | 'rtl';
  portalContainer?: HTMLElement | null;
  membersById: ReadonlyMap<number, KanbanMember>;
  statuses: readonly KanbanStatus[];
  swimlaneRows: readonly SwimlaneRowDescriptor[];
  activeStoryRef: number | null;
  tabStopStoryRef: number | null;
  onPointerHover: (ref: number | null) => void;
  onFocusCard: (ref: number) => void;
  onTogglePeek: (ref: number) => void;
  onMoveIntent: (intent: StoryMoveIntent, announceLabel: string) => void;
  registerCardRef: (ref: number, el: HTMLElement | null) => void;
  registerCellScroller?: (cellKey: string, scroller: ((storyRef: number) => void) | null) => void;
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
  dir,
  portalContainer,
  membersById,
  statuses,
  swimlaneRows,
  activeStoryRef,
  tabStopStoryRef,
  onPointerHover,
  onFocusCard,
  onTogglePeek,
  onMoveIntent,
  registerCardRef,
  registerCellScroller,
}: KanbanCellProps) {
  const { t } = useI18n();
  const cellRef = useRef<HTMLDivElement | null>(null);
  const storiesRef = useRef(stories);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    storiesRef.current = stories;
  }, [stories]);

  const effectiveDensity: KanbanDensity = density ?? 'compact';
  const estimatedRowHeight = effectiveDensity === 'comfortable' ? 98 : 80;

  const virtualizer = useVirtualizer({
    count: stories.length,
    getScrollElement: () => cellRef.current,
    getItemKey: (index) => stories[index]?.id ?? index,
    estimateSize: () => estimatedRowHeight,
    overscan: 10,
    initialRect: { width: 260, height: 680 },
  });

  useEffect(() => {
    virtualizer.measure();
  }, [density, virtualizer]);

  useEffect(() => {
    if (!registerCellScroller) return;
    const cellKey = getCellKey(swimlane.id, status.id);
    registerCellScroller(cellKey, (storyRef: number) => {
      const idx = storiesRef.current.findIndex((s) => s.ref === storyRef);
      if (idx >= 0) {
        virtualizer.scrollToIndex(idx, { align: 'auto' });
      }
    });
    return () => registerCellScroller(cellKey, null);
  }, [registerCellScroller, swimlane.id, status.id, virtualizer]);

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
        <div className="kanban-cell-empty">{t('kanban.dropCardsHere')}</div>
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
                  dir={dir}
                  portalContainer={portalContainer}
                  isActive={activeStoryRef === story.ref}
                  isTabStop={tabStopStoryRef === story.ref}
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
              dir={dir}
              portalContainer={portalContainer}
              isActive={activeStoryRef === story.ref}
              isTabStop={tabStopStoryRef === story.ref}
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
