import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Pencil,
  UserPlus,
} from 'lucide-react';
import { Avatar, Icon } from '../../../components/ui';
import { useI18n } from '../../../i18n';
import type { Epic, EpicMember, EpicProgress, EpicStatusOption, EpicStory } from '../types';
import { EpicProgressBar } from './EpicProgressBar';
import { EpicQuickPicker } from './EpicQuickPicker';
import { EpicRelatedStoriesPanel } from './EpicRelatedStoriesPanel';

export interface EpicRowProps {
  epic: Epic;
  status: EpicStatusOption | undefined;
  statuses: EpicStatusOption[];
  assignee: EpicMember | undefined;
  members: EpicMember[];
  progress: EpicProgress;
  linkedStories: EpicStory[];
  availableToLink: EpicStory[];
  isActive: boolean;
  isExpanded: boolean;
  openPicker: 'status' | 'assignee' | null;
  onFocusRow: () => void;
  onToggleExpand: () => void;
  onOpenPeek: () => void;
  onEdit: () => void;
  onOpenPickerChange: (picker: 'status' | 'assignee' | null) => void;
  onQuickStatusChange: (statusId: number) => void;
  onQuickAssigneeChange: (memberId: number | null) => void;
  onLinkStory: (epicId: number, storyId: number) => Promise<void>;
  onUnlinkStory: (epicId: number, storyId: number) => Promise<void>;
  onInspectStory?: (storyRef: number) => void;
}

export function EpicRow({
  epic,
  status,
  statuses,
  assignee,
  members,
  progress,
  linkedStories,
  availableToLink,
  isActive,
  isExpanded,
  openPicker,
  onFocusRow,
  onToggleExpand,
  onOpenPeek,
  onEdit,
  onOpenPickerChange,
  onQuickStatusChange,
  onQuickAssigneeChange,
  onLinkStory,
  onUnlinkStory,
  onInspectStory,
}: EpicRowProps) {
  const { t, formatNumber } = useI18n();
  const epicLabel = `#${epic.ref} ${epic.subject}`;

  return (
    <div
      className="epics-row-wrapper"
      role="rowgroup"
      data-epic-ref={epic.ref}
      data-epic-id={epic.id}
      onMouseEnter={onFocusRow}
    >
      <div
        className="epics-row epics-grid-cols"
        role="row"
        tabIndex={0}
        data-active={isActive ? 'true' : 'false'}
        onFocus={onFocusRow}
      >
        {/* Leading Identifying Zone: Color dot -> #ref -> Status Icon -> Full Flexible Title */}
        <div className="epics-leading-zone" role="cell">
          <button
            type="button"
            className="epics-expand-btn"
            aria-label={
              isExpanded
                ? t('epics.row.collapseStories', { epic: epicLabel })
                : t('epics.row.expandStories', { epic: epicLabel })
            }
            aria-expanded={isExpanded}
            onClick={onToggleExpand}
          >
            <Icon
              icon={isExpanded ? ChevronDown : ChevronRight}
              size={14}
              textWeight={500}
              directional={!isExpanded}
            />
          </button>

          <span
            className="epics-color-dot"
            style={{ backgroundColor: epic.color }}
            aria-hidden="true"
          />

          <span className="epics-ref tabular-nums">#{formatNumber(epic.ref)}</span>

          <EpicQuickPicker
            open={openPicker === 'status'}
            onOpenChange={(next) => onOpenPickerChange(next ? 'status' : null)}
            title={t('epics.picker.statusTitle')}
            searchPlaceholder={t('epics.picker.searchStatus')}
            selectedId={String(epic.status)}
            items={statuses.map((item) => ({
              id: String(item.id),
              label: item.name,
              color: item.color,
            }))}
            onSelect={(id) => {
              if (id !== null) onQuickStatusChange(Number(id));
            }}
            trigger={
              <button
                type="button"
                className="epics-status-trigger"
                aria-label={t('epics.row.changeStatus', { epic: epicLabel })}
                title={status?.name ?? ''}
                style={{ color: status?.color }}
              >
                <Icon
                  icon={status?.isClosed ? CheckCircle2 : Circle}
                  size={16}
                  textWeight={500}
                />
              </button>
            }
          />

          <button
            type="button"
            className="epics-subject-btn"
            aria-label={t('epics.row.openPeek', { epic: epicLabel })}
            title={epic.subject}
            onClick={() => {
              if (!isExpanded) {
                onToggleExpand();
              } else {
                onOpenPeek();
              }
            }}
          >
            <span className="epics-subject-text" data-testid={`epic-title-${epic.ref}`}>
              {epic.subject}
            </span>
          </button>

          {epic.isBlocked || progress.blocked > 0 ? (
            <span className="epics-blocked-badge">
              <Icon icon={AlertCircle} size={12} textWeight={600} />
              <span>{t('epics.row.blockedBadge')}</span>
            </span>
          ) : null}
        </div>

        {/* Trailing Metadata Zone: Segmented Progress Bar + Count */}
        <EpicProgressBar progress={progress} />

        {/* Trailing Actions: Assignee Picker + Edit Trigger */}
        <div className="epics-trailing-actions" role="cell">
          <EpicQuickPicker
            open={openPicker === 'assignee'}
            onOpenChange={(next) => onOpenPickerChange(next ? 'assignee' : null)}
            title={t('epics.picker.assigneeTitle')}
            searchPlaceholder={t('epics.picker.searchMember')}
            allowClear
            clearLabel={t('common.unassigned')}
            selectedId={epic.assignedTo === null ? null : String(epic.assignedTo)}
            items={members.map((member) => ({
              id: String(member.id),
              label: member.fullName,
            }))}
            onSelect={(id) => onQuickAssigneeChange(id === null ? null : Number(id))}
            trigger={
              <button
                type="button"
                className="epics-assignee-trigger"
                aria-label={t('epics.row.changeAssignee', { epic: epicLabel })}
                title={assignee?.fullName ?? t('common.unassigned')}
              >
                {assignee ? (
                  <Avatar name={assignee.fullName} src={assignee.photoUrl} />
                ) : (
                  <Icon icon={UserPlus} size={14} textWeight={400} />
                )}
              </button>
            }
          />

          <button
            type="button"
            className="epics-icon-action"
            aria-label={t('epics.row.editEpic', { epic: epicLabel })}
            onClick={onEdit}
          >
            <Icon icon={Pencil} size={14} textWeight={400} />
          </button>
        </div>
      </div>

      {isExpanded ? (
        <EpicRelatedStoriesPanel
          epicId={epic.id}
          linkedStories={linkedStories}
          availableToLink={availableToLink}
          onLinkStory={onLinkStory}
          onUnlinkStory={onUnlinkStory}
          onInspectStory={onInspectStory}
        />
      ) : null}
    </div>
  );
}
