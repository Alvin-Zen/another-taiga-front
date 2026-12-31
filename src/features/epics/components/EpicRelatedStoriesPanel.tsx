import { Link2, Unlink } from 'lucide-react';
import { useState } from 'react';
import { Button, Icon } from '../../../components/ui';
import { useI18n } from '../../../i18n';
import type { EpicStory } from '../types';

export interface EpicRelatedStoriesPanelProps {
  epicId: number;
  linkedStories: EpicStory[];
  availableToLink: EpicStory[];
  onLinkStory: (epicId: number, storyId: number) => Promise<void>;
  onUnlinkStory: (epicId: number, storyId: number) => Promise<void>;
  onInspectStory?: (storyRef: number) => void;
}

export function EpicRelatedStoriesPanel({
  epicId,
  linkedStories,
  availableToLink,
  onLinkStory,
  onUnlinkStory,
  onInspectStory,
}: EpicRelatedStoriesPanelProps) {
  const { t, formatNumber } = useI18n();
  const [selectedStoryId, setSelectedStoryId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleLink = async () => {
    const parsedId = Number(selectedStoryId);
    if (!Number.isFinite(parsedId) || parsedId <= 0) return;
    setActionError(null);
    setBusy(true);
    try {
      await onLinkStory(epicId, parsedId);
      setSelectedStoryId('');
    } catch {
      setActionError(t('epics.form.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async (storyId: number) => {
    setActionError(null);
    setBusy(true);
    try {
      await onUnlinkStory(epicId, storyId);
    } catch {
      setActionError(t('epics.form.saveError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="row">
      <div
        role="cell"
        aria-colspan={3}
        className="epics-related-panel"
        data-testid={`epic-related-panel-${epicId}`}
      >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="epics-related-heading">
          {t('epics.related.heading')}
          <span className="ms-2 tabular-nums text-[var(--text-muted)]">
            {formatNumber(linkedStories.length)}
          </span>
        </h3>
      </div>

      {linkedStories.length === 0 ? (
        <div className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
          <strong className="font-semibold text-[var(--text-primary)]">
            {t('epics.related.emptyHeading')}
          </strong>
          <span>{t('epics.related.emptyHint')}</span>
        </div>
      ) : (
        <ul className="epics-related-list">
          {linkedStories.map((story) => (
            <li key={story.id} className="epics-related-item" data-story-id={story.id}>
              <div className="epics-related-item-leading">
                <span
                  className="epics-color-dot"
                  style={{ backgroundColor: story.statusColor }}
                  title={story.statusName}
                  aria-hidden="true"
                />
                <span className="epics-ref tabular-nums">#{formatNumber(story.ref)}</span>
                <button
                  type="button"
                  className="epics-subject-btn"
                  aria-label={t('epics.related.openStoryPeek', { ref: story.ref })}
                  onClick={() => onInspectStory?.(story.ref)}
                  title={story.subject}
                >
                  <span className="epics-subject-text">{story.subject}</span>
                </button>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-[var(--text-secondary)] whitespace-nowrap">
                  {story.statusName}
                </span>
                <button
                  type="button"
                  className="epics-icon-action"
                  disabled={busy}
                  aria-label={t('epics.related.unlinkStory', { ref: story.ref })}
                  onClick={() => void handleUnlink(story.id)}
                >
                  <Icon icon={Unlink} size={14} textWeight={400} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="epics-related-link-bar">
        {availableToLink.length === 0 ? (
          <span className="text-xs text-[var(--text-muted)]">{t('epics.related.allLinked')}</span>
        ) : (
          <>
            <select
              className="epics-select-control"
              aria-label={t('epics.related.linkStory')}
              value={selectedStoryId}
              onChange={(event) => setSelectedStoryId(event.target.value)}
            >
              <option value="">{t('epics.related.linkPlaceholder')}</option>
              {availableToLink.map((story) => (
                <option key={story.id} value={String(story.id)}>
                  #{story.ref} {story.subject}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="secondary"
              disabled={!selectedStoryId || busy}
              leadingIcon={<Icon icon={Link2} size={14} textWeight={500} />}
              onClick={() => void handleLink()}
            >
              {t('epics.related.linkButton')}
            </Button>
          </>
        )}
      </div>
      {actionError ? (
        <p className="epics-field-error" role="alert">
          {actionError}
        </p>
      ) : null}
      </div>
    </div>
  );
}
