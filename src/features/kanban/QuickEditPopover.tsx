import { useEffect, useMemo, useRef } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check } from 'lucide-react';
import { useI18n } from '../../i18n';
import { KanbanIcon } from './KanbanIcon';
import { formatPoints, getMemberInitials } from './kanbanUtils';
import type {
  KanbanEpic,
  KanbanMember,
  KanbanMilestone,
  KanbanPointOption,
  KanbanStatus,
  KanbanUserStory,
  QuickPickerKind,
  StoryQuickPatch,
} from './types';

export interface QuickEditPopoverProps {
  open: boolean;
  kind: QuickPickerKind | null;
  story: KanbanUserStory | null;
  anchorEl: HTMLElement | null;
  dir?: 'ltr' | 'rtl';
  portalContainer?: HTMLElement | null;
  statuses: readonly KanbanStatus[];
  members: readonly KanbanMember[];
  pointOptions: readonly KanbanPointOption[];
  milestones: readonly KanbanMilestone[];
  epics: readonly KanbanEpic[];
  onApplyPatch: (story: KanbanUserStory, patch: StoryQuickPatch, announcement: string) => void;
  onClose: (restoreFocus?: boolean) => void;
}

const PICKER_TITLE_KEYS: Record<
  QuickPickerKind,
  | 'kanban.picker.status'
  | 'kanban.picker.assignee'
  | 'kanban.picker.points'
  | 'kanban.picker.milestone'
  | 'kanban.picker.epic'
> = {
  status: 'kanban.picker.status',
  assignee: 'kanban.picker.assignee',
  points: 'kanban.picker.points',
  milestone: 'kanban.picker.milestone',
  epic: 'kanban.picker.epic',
};

/**
 * High-frequency anchored quick-edit picker (`S/A/P/M/E`).
 * Opens instantaneously (`0ms` enter) and exits in `150ms ease-out`
 * anchored to the active card's transform origin (DESIGN.md §5).
 */
export function QuickEditPopover({
  open,
  kind,
  story,
  anchorEl,
  dir,
  portalContainer,
  statuses,
  members,
  pointOptions,
  milestones,
  epics,
  onApplyPatch,
  onClose,
}: QuickEditPopoverProps) {
  const { t } = useI18n();
  const firstButtonRef = useRef<HTMLButtonElement | null>(null);

  const hasContent = Boolean(kind && story && anchorEl);
  const isOpen = open && hasContent;

  const virtualAnchor = useMemo(
    () => (anchorEl ? { current: anchorEl } : undefined),
    [anchorEl]
  );

  useEffect(() => {
    if (isOpen) {
      // Focus the first option synchronously so keyboard users can immediately navigate/select
      firstButtonRef.current?.focus();
    }
  }, [isOpen, kind, story?.id]);

  const selectAndClose = (patch: StoryQuickPatch, announcement: string) => {
    if (!story) return;
    onApplyPatch(story, patch, announcement);
    onClose(true);
  };

  return (
    <Popover.Root
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && open) onClose(true);
      }}
    >
      {virtualAnchor && <Popover.Anchor virtualRef={virtualAnchor} />}
      {hasContent && kind && story && (
        <Popover.Portal container={portalContainer ?? undefined}>
          <Popover.Content
            className="kanban-popover"
            dir={dir}
            side="bottom"
            align="start"
            sideOffset={6}
            data-testid={`quick-picker-${kind}`}
            aria-label={`${t(PICKER_TITLE_KEYS[kind])} · #${story.ref}`}
            onEscapeKeyDown={(event) => {
              event.preventDefault();
              onClose(true);
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
            }}
          >
          <div className="kanban-popover-title">
            {t(PICKER_TITLE_KEYS[kind])} · #{story.ref}
          </div>

          {kind === 'status' &&
            statuses.map((status, idx) => (
              <button
                key={status.id}
                ref={idx === 0 ? firstButtonRef : undefined}
                type="button"
                className="kanban-menu-item"
                onClick={() =>
                  selectAndClose(
                    { statusId: status.id },
                    `Updated #${story.ref} status to ${status.name}`
                  )
                }
              >
                <span className="kanban-menu-label">
                  <span
                    className="kanban-status-dot"
                    style={{ backgroundColor: status.color }}
                    aria-hidden="true"
                  />
                  {status.name}
                </span>
                {story.statusId === status.id && <KanbanIcon icon={Check} size={14} weight={600} />}
              </button>
            ))}

          {kind === 'assignee' && (
            <>
              <button
                ref={firstButtonRef}
                type="button"
                className="kanban-menu-item"
                onClick={() =>
                  selectAndClose(
                    { assignedToId: null },
                    `Unassigned #${story.ref}`
                  )
                }
              >
                <span className="kanban-menu-label">{t('common.unassigned')}</span>
                {story.assignedToId === null && <KanbanIcon icon={Check} size={14} weight={600} />}
              </button>
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className="kanban-menu-item"
                  onClick={() =>
                    selectAndClose(
                      { assignedToId: member.id },
                      `Assigned #${story.ref} to ${member.fullName}`
                    )
                  }
                >
                  <span className="kanban-menu-label">
                    <span className="kanban-avatar" aria-hidden="true">
                      {getMemberInitials(member.fullName)}
                    </span>
                    {member.fullName}
                  </span>
                  {story.assignedToId === member.id && (
                    <KanbanIcon icon={Check} size={14} weight={600} />
                  )}
                </button>
              ))}
            </>
          )}

          {kind === 'points' &&
            pointOptions.map((option, idx) => (
              <button
                key={option.id}
                ref={idx === 0 ? firstButtonRef : undefined}
                type="button"
                className="kanban-menu-item"
                onClick={() =>
                  selectAndClose(
                    { totalPoints: option.value },
                    `Set #${story.ref} points to ${formatPoints(option.value)}`
                  )
                }
              >
                <span className="kanban-menu-label tabular-nums">{option.name}</span>
                {story.totalPoints === option.value && (
                  <KanbanIcon icon={Check} size={14} weight={600} />
                )}
              </button>
            ))}

          {kind === 'milestone' && (
            <>
              <button
                ref={firstButtonRef}
                type="button"
                className="kanban-menu-item"
                onClick={() =>
                  selectAndClose(
                    { milestoneId: null },
                    `Moved #${story.ref} back to backlog`
                  )
                }
              >
                <span className="kanban-menu-label">{t('kanban.picker.noSprint')}</span>
                {story.milestoneId === null && <KanbanIcon icon={Check} size={14} weight={600} />}
              </button>
              {milestones.map((milestone) => (
                <button
                  key={milestone.id}
                  type="button"
                  className="kanban-menu-item"
                  onClick={() =>
                    selectAndClose(
                      { milestoneId: milestone.id },
                      `Moved #${story.ref} to sprint ${milestone.name}`
                    )
                  }
                >
                  <span className="kanban-menu-label">{milestone.name}</span>
                  {story.milestoneId === milestone.id && (
                    <KanbanIcon icon={Check} size={14} weight={600} />
                  )}
                </button>
              ))}
            </>
          )}

          {kind === 'epic' && (
            <>
              <button
                ref={firstButtonRef}
                type="button"
                className="kanban-menu-item"
                onClick={() =>
                  selectAndClose(
                    { epicId: null },
                    `Unlinked epic from #${story.ref}`
                  )
                }
              >
                <span className="kanban-menu-label">{t('kanban.noEpic')}</span>
                {story.epics.length === 0 && <KanbanIcon icon={Check} size={14} weight={600} />}
              </button>
              {epics.map((epic) => {
                const isLinked = story.epics.some((e) => e.id === epic.id);
                return (
                  <button
                    key={epic.id}
                    type="button"
                    className="kanban-menu-item"
                    onClick={() =>
                      selectAndClose(
                        { epicId: epic.id },
                        `Linked #${story.ref} to epic ${epic.subject}`
                      )
                    }
                  >
                    <span className="kanban-menu-label">
                      <span
                        className="kanban-epic-dot"
                        style={{ backgroundColor: epic.color }}
                        aria-hidden="true"
                      />
                      #{epic.ref} {epic.subject}
                    </span>
                    {isLinked && <KanbanIcon icon={Check} size={14} weight={600} />}
                  </button>
                );
              })}
            </>
          )}
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}
