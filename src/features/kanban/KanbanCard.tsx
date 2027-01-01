import { useEffect, useRef, useState } from 'react';
import {
  draggable,
  dropTargetForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Circle,
  MoreHorizontal,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { KanbanIcon } from './KanbanIcon';
import { formatPoints, getMemberInitials } from './kanbanUtils';
import type {
  DragStoryData,
  KanbanCardEdge,
  KanbanMember,
  KanbanStatus,
  KanbanUserStory,
  StoryMoveIntent,
  SwimlaneRowDescriptor,
} from './types';

export interface KanbanCardProps {
  story: KanbanUserStory;
  index: number;
  totalInCell: number;
  status: KanbanStatus;
  assignee: KanbanMember | undefined;
  statuses: readonly KanbanStatus[];
  swimlaneRows: readonly SwimlaneRowDescriptor[];
  dir?: 'ltr' | 'rtl';
  portalContainer?: HTMLElement | null;
  isActive: boolean;
  isTabStop?: boolean;
  onPointerHover: (ref: number | null) => void;
  onFocusCard: (ref: number) => void;
  onTogglePeek: (ref: number) => void;
  onMoveIntent: (intent: StoryMoveIntent, announceLabel: string) => void;
  registerCardRef: (ref: number, el: HTMLElement | null) => void;
}

export function KanbanCard({
  story,
  index,
  totalInCell,
  status,
  assignee,
  statuses,
  swimlaneRows,
  dir,
  portalContainer,
  isActive,
  isTabStop,
  onPointerHover,
  onFocusCard,
  onTogglePeek,
  onMoveIntent,
  registerCardRef,
}: KanbanCardProps) {
  const { t } = useI18n();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [closestEdge, setClosestEdge] = useState<KanbanCardEdge | null>(null);

  useEffect(() => {
    registerCardRef(story.ref, cardRef.current);
    return () => registerCardRef(story.ref, null);
  }, [story.ref, registerCardRef]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const dragData: DragStoryData = {
      kind: 'kanban-card',
      storyId: story.id,
      storyRef: story.ref,
      statusId: story.statusId,
      swimlaneId: story.swimlaneId,
    };

    return combine(
      draggable({
        element: el,
        getInitialData: () => dragData,
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      }),
      dropTargetForElements({
        element: el,
        canDrop: ({ source }) =>
          source.data.kind === 'kanban-card' && source.data.storyId !== story.id,
        getData: ({ input, element }) => {
          const rect = element.getBoundingClientRect();
          const edge: KanbanCardEdge =
            input.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
          return {
            kind: 'kanban-card-target',
            storyId: story.id,
            statusId: story.statusId,
            swimlaneId: story.swimlaneId,
            index,
            edge,
          };
        },
        onDragEnter: ({ self }) => {
          setClosestEdge((self.data.edge as KanbanCardEdge | undefined) ?? 'bottom');
        },
        onDrag: ({ self }) => {
          setClosestEdge((self.data.edge as KanbanCardEdge | undefined) ?? 'bottom');
        },
        onDragLeave: () => setClosestEdge(null),
        onDrop: () => setClosestEdge(null),
      })
    );
  }, [story.id, story.ref, story.statusId, story.swimlaneId, index]);

  const primaryEpic = story.epics[0] ?? null;

  return (
    <div
      ref={cardRef}
      role="article"
      tabIndex={isTabStop ?? isActive ? 0 : -1}
      data-story-ref={story.ref}
      data-story-id={story.id}
      data-active={isActive ? 'true' : 'false'}
      data-dragging={isDragging ? 'true' : 'false'}
      className="kanban-card"
      aria-label={`#${story.ref} ${story.subject}`}
      onMouseEnter={() => onPointerHover(story.ref)}
      onMouseLeave={() => onPointerHover(null)}
      onFocus={() => onFocusCard(story.ref)}
      onClick={(event) => {
        if ((event.target as Element).closest('[data-card-action="true"]')) {
          return;
        }
        onTogglePeek(story.ref);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) {
          event.preventDefault();
          onTogglePeek(story.ref);
        }
      }}
    >
      {closestEdge && (
        <div
          className="kanban-card-drop-indicator"
          data-edge={closestEdge}
          aria-hidden="true"
        />
      )}

      {/* Leading Identifying Zone (DESIGN.md §4): #ref -> StatusIcon -> Title */}
      <div className="kanban-card-leading">
        <span className="kanban-card-ref tabular-nums">#{story.ref}</span>
        <span
          className="kanban-card-status-icon"
          style={{ color: status.color }}
          title={status.name}
        >
          <KanbanIcon
            icon={status.isClosed ? CheckCircle2 : Circle}
            size={16}
            weight={500}
          />
        </span>
        <h3 className="kanban-card-title" title={story.subject}>
          {story.subject}
        </h3>
      </div>

      {/* Trailing Metadata Zone (DESIGN.md §4): Blocked -> Epic Pill -> Points -> Avatar -> Move Menu */}
      <div className="kanban-card-trailing">
        <div className="kanban-card-tags">
          {story.isBlocked && (
            <span
              className="kanban-blocked-icon"
              title={story.blockedNote ?? t('kanban.blocked')}
              aria-label={t('kanban.blocked')}
            >
              <KanbanIcon icon={AlertCircle} size={14} weight={600} />
            </span>
          )}

          {primaryEpic && (
            <span
              className="kanban-epic-pill"
              title={`#${primaryEpic.ref} ${primaryEpic.subject}`}
            >
              <span
                className="kanban-epic-dot"
                style={{ backgroundColor: primaryEpic.color }}
                aria-hidden="true"
              />
              <span className="kanban-epic-text">{primaryEpic.subject}</span>
            </span>
          )}
        </div>

        <div className="kanban-card-meta">
          <span
            className="kanban-points-badge tabular-nums"
            title={t('kanban.storyPoints')}
            aria-label={t('kanban.pointsLabel', { points: formatPoints(story.totalPoints) })}
          >
            {formatPoints(story.totalPoints)}
          </span>

          {assignee && (
            <span
              className="kanban-avatar"
              title={assignee.fullName}
              aria-label={t('kanban.assignedTo', { name: assignee.fullName })}
            >
              {assignee.avatarUrl ? (
                <img src={assignee.avatarUrl} alt={assignee.fullName} />
              ) : (
                <span aria-hidden="true">{getMemberInitials(assignee.fullName)}</span>
              )}
            </span>
          )}

          <div className="kanban-card-actions" data-card-action="true">
            <DropdownMenu.Root dir={dir}>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className="kanban-icon-button"
                  aria-label={t('kanban.moveCard', { ref: story.ref })}
                  data-card-action="true"
                  onClick={(event) => event.stopPropagation()}
                >
                  <KanbanIcon icon={MoreHorizontal} size={15} weight={500} />
                </button>
              </DropdownMenu.Trigger>

              <DropdownMenu.Portal container={portalContainer ?? undefined}>
                <DropdownMenu.Content
                  className="kanban-popover"
                  align="end"
                  sideOffset={4}
                  onClick={(event) => event.stopPropagation()}
                >
                  <DropdownMenu.Label className="kanban-popover-title">
                    {t('kanban.reorder')}
                  </DropdownMenu.Label>

                  <DropdownMenu.Item
                    className="kanban-menu-item"
                    disabled={index <= 0}
                    onSelect={() =>
                      onMoveIntent(
                        {
                          storyId: story.id,
                          fromStatusId: story.statusId,
                          fromSwimlaneId: story.swimlaneId,
                          toStatusId: story.statusId,
                          toSwimlaneId: story.swimlaneId,
                          targetIndex: 0,
                        },
                        `Moved #${story.ref} to top of ${status.name}`
                      )
                    }
                  >
                    <span className="kanban-menu-label">
                      <KanbanIcon icon={ArrowUp} size={14} weight={500} />
                      {t('kanban.moveToTop')}
                    </span>
                  </DropdownMenu.Item>

                  <DropdownMenu.Item
                    className="kanban-menu-item"
                    disabled={index >= totalInCell - 1}
                    onSelect={() =>
                      onMoveIntent(
                        {
                          storyId: story.id,
                          fromStatusId: story.statusId,
                          fromSwimlaneId: story.swimlaneId,
                          toStatusId: story.statusId,
                          toSwimlaneId: story.swimlaneId,
                          targetIndex: Number.MAX_SAFE_INTEGER,
                        },
                        `Moved #${story.ref} to bottom of ${status.name}`
                      )
                    }
                  >
                    <span className="kanban-menu-label">
                      <KanbanIcon icon={ArrowDown} size={14} weight={500} />
                      {t('kanban.moveToBottom')}
                    </span>
                  </DropdownMenu.Item>

                  <DropdownMenu.Separator className="kanban-menu-separator" />
                  <DropdownMenu.Label className="kanban-popover-title">
                    {t('kanban.moveToStatus')}
                  </DropdownMenu.Label>

                  {statuses.map((targetStatus) => (
                    <DropdownMenu.Item
                      key={targetStatus.id}
                      className="kanban-menu-item"
                      disabled={targetStatus.id === story.statusId}
                      onSelect={() =>
                        onMoveIntent(
                          {
                            storyId: story.id,
                            fromStatusId: story.statusId,
                            fromSwimlaneId: story.swimlaneId,
                            toStatusId: targetStatus.id,
                            toSwimlaneId: story.swimlaneId,
                            targetIndex: Number.MAX_SAFE_INTEGER,
                          },
                          `Moved #${story.ref} to ${targetStatus.name}`
                        )
                      }
                    >
                      <span className="kanban-menu-label">
                        <span
                          className="kanban-status-dot"
                          style={{ backgroundColor: targetStatus.color }}
                          aria-hidden="true"
                        />
                        {targetStatus.name}
                      </span>
                      <KanbanIcon icon={ArrowRight} size={13} directional />
                    </DropdownMenu.Item>
                  ))}

                  <DropdownMenu.Separator className="kanban-menu-separator" />
                  <DropdownMenu.Label className="kanban-popover-title">
                    {t('kanban.moveToSwimlane')}
                  </DropdownMenu.Label>

                  {swimlaneRows.map((lane) => (
                    <DropdownMenu.Item
                      key={lane.key}
                      className="kanban-menu-item"
                      disabled={lane.id === story.swimlaneId}
                      onSelect={() =>
                        onMoveIntent(
                          {
                            storyId: story.id,
                            fromStatusId: story.statusId,
                            fromSwimlaneId: story.swimlaneId,
                            toStatusId: story.statusId,
                            toSwimlaneId: lane.id,
                            targetIndex: Number.MAX_SAFE_INTEGER,
                          },
                          `Moved #${story.ref} to swimlane ${lane.name}`
                        )
                      }
                    >
                      <span className="kanban-menu-label">{lane.name}</span>
                      <KanbanIcon icon={ArrowRight} size={13} directional />
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </div>
      </div>
    </div>
  );
}
