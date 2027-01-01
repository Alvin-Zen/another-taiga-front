import {
  CheckSquare,
  ExternalLink,
  MessageSquare,
  Plus,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, Button, Icon, OccConflictDialog } from '../../components/ui';
import { useI18n } from '../../i18n';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownProse } from './MarkdownProse';
import {
  OccConflictError,
  buildOccConflictFields,
  buildStoryPatch,
  mergeResolvedPatch,
} from './occ';
import './story-detail.css';
import type { StoryDetail, StoryDetailPanelProps, StoryPatch } from './types';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function parseOptionalId(value: string): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function StoryDetailPanel({
  projectId,
  mode,
  story,
  metadata,
  adapter,
  maxUploadFileSize = null,
  onStoryUpdated,
  onClose,
  onOpenFullPage,
  onNotify,
  className,
}: StoryDetailPanelProps) {
  const { t } = useI18n();
  const [baseSnapshot, setBaseSnapshot] = useState<StoryDetail>(story);
  const [draft, setDraft] = useState<StoryDetail>(story);
  const [newTag, setNewTag] = useState('');
  const [newTaskSubject, setNewTaskSubject] = useState('');
  const [newComment, setNewComment] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [banner, setBanner] = useState<{
    tone: 'info' | 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [conflictError, setConflictError] = useState<OccConflictError | null>(null);
  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);

  const pendingPatch = useMemo(
    () => buildStoryPatch(baseSnapshot, draft),
    [baseSnapshot, draft]
  );
  const isDirty = Object.keys(pendingPatch).length > 0;

  // Sync state when switching stories (e.g. Peek Dock J/K navigation or route change)
  // or when a newer server version arrives while there are no unsaved local edits.
  if (story.id !== baseSnapshot.id) {
    setBaseSnapshot(story);
    setDraft(story);
    setNewTag('');
    setNewTaskSubject('');
    setNewComment('');
    setBanner(null);
    setConflictError(null);
  } else if (story.version > baseSnapshot.version && !isDirty) {
    setBaseSnapshot(story);
    setDraft(story);
  }

  // Fallback auto-resize for browsers without CSS `field-sizing: content` (Firefox/Safari).
  useEffect(() => {
    const el = titleInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
      const borderDelta = el.offsetHeight - el.clientHeight;
      el.style.height = `${el.scrollHeight + borderDelta}px`;
    }
  }, [draft.subject, draft.id, mode]);

  const activeRef = draft.ref;

  const computableRoles = useMemo(
    () => metadata.roles.filter((role) => role.computable),
    [metadata.roles]
  );

  const pointOptions = useMemo(() => {
    let seenQuestion = false;
    return metadata.points.filter((point) => {
      if (point.name.trim() === '?') {
        if (seenQuestion) return false;
        seenQuestion = true;
      }
      return true;
    });
  }, [metadata.points]);

  const unsetPointOption = useMemo(
    () => pointOptions.find((point) => point.name.trim() === '?') ?? null,
    [pointOptions]
  );

  const totalPoints = useMemo(() => {
    const pointValues = new Map<number, number | null>(
      metadata.points.map((point) => [point.id, point.value])
    );
    let sum = 0;
    let hasValue = false;
    for (const role of computableRoles) {
      const pointId = draft.points[String(role.id)];
      if (pointId === null || pointId === undefined) continue;
      const numeric = pointValues.get(pointId);
      if (typeof numeric === 'number') {
        sum += numeric;
        hasValue = true;
      }
    }
    return hasValue ? sum : null;
  }, [computableRoles, draft.points, metadata.points]);

  const notify = (message: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    setBanner({ tone, message });
    onNotify?.(message, tone);
  };

  const applyServerStory = (nextStory: StoryDetail) => {
    setBaseSnapshot(nextStory);
    setDraft(nextStory);
    onStoryUpdated?.(nextStory);
  };

  const handleSave = async () => {
    if (!isDirty) {
      notify('No changes to save.', 'info');
      return;
    }

    setIsSaving(true);
    setBanner(null);

    try {
      const result = await adapter.patchStory(baseSnapshot, baseSnapshot, pendingPatch);
      applyServerStory(result.story);
      if (result.rebasedFields.length > 0) {
        notify(
          `Saved changes after syncing latest updates to ${result.rebasedFields.join(', ')}.`,
          'info'
        );
      } else {
        notify(`Saved US-#${result.story.ref}.`, 'success');
      }
    } catch (error) {
      if (error instanceof OccConflictError) {
        setConflictError(error);
        return;
      }
      const reason = error instanceof Error ? error.message : 'Request failed';
      notify(`Unable to save changes (${reason}). Check your connection and try again.`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    // Exact byte-for-byte restore of the base snapshot, including untouched description.
    setDraft(baseSnapshot);
    setNewTag('');
    setBanner(null);
  };

  const handleResolveConflict = async (resolved: Record<string, unknown>) => {
    if (!conflictError) return;
    const { latestServer, localPatch } = conflictError;
    const nextPatch: StoryPatch = mergeResolvedPatch(localPatch, latestServer, resolved);

    if (Object.keys(nextPatch).length === 0) {
      applyServerStory(latestServer);
      setConflictError(null);
      notify('Applied server version.', 'info');
      return;
    }

    setIsSaving(true);
    try {
      const result = await adapter.patchStory(latestServer, latestServer, nextPatch);
      applyServerStory(result.story);
      setConflictError(null);
      notify(`Conflict resolved and saved (v${result.story.version}).`, 'success');
    } catch (error) {
      if (error instanceof OccConflictError) {
        setConflictError(error);
        return;
      }
      const reason = error instanceof Error ? error.message : 'Request failed';
      notify(`Unable to apply conflict resolution (${reason}). Try again.`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddTag = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = newTag.trim();
    if (!cleaned) return;
    if (!draft.tags.includes(cleaned)) {
      setDraft((prev) => ({ ...prev, tags: [...prev.tags, cleaned] }));
    }
    setNewTag('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setDraft((prev) => ({
      ...prev,
      tags: prev.tags.filter((tag) => tag !== tagToRemove),
    }));
  };

  const handleCreateTask = async (event: React.FormEvent) => {
    event.preventDefault();
    const subject = newTaskSubject.trim();
    if (!subject) return;

    setIsAddingTask(true);
    try {
      const created = await adapter.createTask(projectId, draft.id, subject);
      setDraft((prev) => ({ ...prev, tasks: [...prev.tasks, created] }));
      setBaseSnapshot((prev) => ({ ...prev, tasks: [...prev.tasks, created] }));
      setNewTaskSubject('');
      notify(`Added task #${created.ref}.`, 'success');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Request failed';
      notify(`Unable to add task (${reason}). Check your connection and try again.`, 'error');
    } finally {
      setIsAddingTask(false);
    }
  };

  const handleToggleTask = async (taskId: number, nextClosed: boolean) => {
    const task = draft.tasks.find((item) => item.id === taskId);
    if (!task) return;
    try {
      const updated = await adapter.toggleTask(task, nextClosed);
      setDraft((prev) => ({
        ...prev,
        tasks: prev.tasks.map((item) => (item.id === taskId ? updated : item)),
      }));
      setBaseSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((item) => (item.id === taskId ? updated : item)),
      }));
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Request failed';
      notify(`Unable to update task #${task.ref} (${reason}). Try again.`, 'error');
    }
  };

  const handlePostComment = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = newComment.trim();
    if (!body) return;

    setIsPostingComment(true);
    try {
      const result = await adapter.addComment(baseSnapshot, body);
      const nextBase: StoryDetail = {
        ...baseSnapshot,
        version: result.version,
        comments: [...baseSnapshot.comments, result.comment],
      };
      setBaseSnapshot(nextBase);
      setDraft((prev) => ({
        ...prev,
        version: result.version,
        comments: [...prev.comments, result.comment],
      }));
      onStoryUpdated?.(nextBase);
      setNewComment('');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Request failed';
      notify(`Unable to post comment (${reason}). Check your connection and try again.`, 'error');
    } finally {
      setIsPostingComment(false);
    }
  };

  const assignedMember = metadata.members.find((m) => m.id === draft.assignedTo) ?? null;

  return (
    <article
      className={className ? `sd-panel ${className}` : 'sd-panel'}
      data-mode={mode}
      data-project-id={projectId}
      data-story-ref={activeRef}
      aria-label={`User Story #${activeRef}`}
    >
      <header className="sd-panel-header">
        <div className="sd-panel-identity">
          <span className="sd-ref-badge">US-#{activeRef}</span>
          <span className="sd-version-pill">v{baseSnapshot.version}</span>
          {totalPoints !== null ? (
            <span className="sd-version-pill tabular-nums">{totalPoints} pts</span>
          ) : null}
        </div>

        <div className="sd-header-actions">
          <Button
            size="sm"
            variant="ghost"
            disabled={!isDirty || isSaving}
            onClick={handleCancel}
          >
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!isDirty || isSaving}
            onClick={() => void handleSave()}
          >
            {isSaving ? t('storyDetail.saving') : t('common.save')}
          </Button>
          {mode === 'dock' && onOpenFullPage ? (
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('storyDetail.openFullPage')}
              onClick={onOpenFullPage}
            >
              <Icon icon={ExternalLink} size={14} textWeight={500} />
            </Button>
          ) : null}
          {onClose ? (
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('storyDetail.closeDetail')}
              onClick={onClose}
            >
              <Icon icon={X} size={15} textWeight={500} />
            </Button>
          ) : null}
        </div>
      </header>

      <div className="sd-scroll-body scroll-contain">
        {banner ? (
          <div
            role={banner.tone === 'error' ? 'alert' : 'status'}
            data-tone={banner.tone}
            className="sd-banner"
            style={{ marginBlockEnd: '16px' }}
          >
            <span>{banner.message}</span>
            <button
              type="button"
              className="sd-tag-remove"
              aria-label={t('storyDetail.dismissMessage')}
              onClick={() => setBanner(null)}
            >
              <Icon icon={X} size={14} textWeight={500} />
            </button>
          </div>
        ) : null}

        <div className="sd-layout">
          <div className="sd-main-col">
            <div className="sd-field">
              <label htmlFor={`sd-subject-${activeRef}`} className="sd-sr-only">
                Story title
              </label>
              <textarea
                ref={titleInputRef}
                id={`sd-subject-${activeRef}`}
                className="sd-title-input"
                rows={mode === 'dock' ? 2 : 1}
                value={draft.subject}
                placeholder={t('storyDetail.titlePlaceholder')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.currentTarget.blur();
                  }
                }}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    subject: event.target.value.replace(/\r?\n/g, ' '),
                  }))
                }
              />
            </div>

            <section className="sd-section" aria-label={t('storyDetail.description')}>
              <div className="sd-section-header">
                <h2 className="sd-section-title">{t('storyDetail.description')}</h2>
              </div>
              <MarkdownEditor
                key={draft.id}
                value={draft.description}
                defaultViewMode={draft.description.trim().length > 0 ? 'preview' : 'edit'}
                onChange={(nextDescription) =>
                  setDraft((prev) => ({ ...prev, description: nextDescription }))
                }
                onUploadAttachment={(file) =>
                  adapter.uploadAttachment(projectId, draft.id, file)
                }
                maxUploadFileSize={maxUploadFileSize}
                references={metadata.references}
                members={metadata.members}
              />
            </section>

            <section className="sd-section" aria-label={t('storyDetail.tasksHeading', { count: draft.tasks.length })}>
              <div className="sd-section-header">
                <h2 className="sd-section-title tabular-nums">
                  {t('storyDetail.tasksHeading', { count: draft.tasks.length })}
                </h2>
              </div>

              {draft.tasks.length > 0 ? (
                <ul className="sd-task-list">
                  {draft.tasks.map((task) => (
                    <li key={task.id} className="sd-task-row">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={task.isClosed}
                        data-checked={task.isClosed ? 'true' : 'false'}
                        className="sd-task-toggle"
                        aria-label={
                          task.isClosed
                            ? `Reopen task #${task.ref}`
                            : `Complete task #${task.ref}`
                        }
                        onClick={() => void handleToggleTask(task.id, !task.isClosed)}
                      >
                        <Icon
                          icon={task.isClosed ? CheckSquare : Square}
                          size={15}
                          textWeight={500}
                        />
                      </button>
                      <span className="sd-task-ref">#{task.ref}</span>
                      <span
                        className="sd-task-subject"
                        data-closed={task.isClosed ? 'true' : 'false'}
                      >
                        {task.subject}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sd-empty-copy">
                  {t('storyDetail.emptyTasks')}
                </p>
              )}

              <form className="sd-inline-form" onSubmit={(e) => void handleCreateTask(e)}>
                <label htmlFor={`sd-new-task-${activeRef}`} className="sd-sr-only">
                  {t('storyDetail.newTaskLabel')}
                </label>
                <input
                  id={`sd-new-task-${activeRef}`}
                  type="text"
                  className="sd-input"
                  value={newTaskSubject}
                  placeholder={t('storyDetail.newTaskPlaceholder')}
                  onChange={(event) => setNewTaskSubject(event.target.value)}
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  disabled={isAddingTask || newTaskSubject.trim().length === 0}
                  leadingIcon={<Icon icon={Plus} size={13} textWeight={500} />}
                >
                  {t('storyDetail.addTask')}
                </Button>
              </form>
            </section>

            <section className="sd-section" aria-label={t('storyDetail.commentsHeading', { count: draft.comments.length })}>
              <div className="sd-section-header">
                <h2 className="sd-section-title tabular-nums">
                  {t('storyDetail.commentsHeading', { count: draft.comments.length })}
                </h2>
              </div>

              {draft.comments.length > 0 ? (
                <ul className="sd-comment-list">
                  {draft.comments.map((comment) => (
                    <li key={comment.id} className="sd-comment-item">
                      <div className="sd-comment-meta">
                        <Avatar
                          name={comment.author.fullName}
                          src={comment.author.avatarUrl}
                          size={20}
                        />
                        <span className="sd-comment-author">{comment.author.fullName}</span>
                        <span className="tabular-nums">
                          {formatTimestamp(comment.createdAt)}
                        </span>
                      </div>
                      <MarkdownProse
                        content={comment.body}
                        className="sd-prose-compact sd-comment-body"
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sd-empty-copy">
                  {t('storyDetail.emptyComments')}
                </p>
              )}

              <form className="sd-section" onSubmit={(e) => void handlePostComment(e)}>
                <label htmlFor={`sd-new-comment-${activeRef}`} className="sd-sr-only">
                  {t('storyDetail.newCommentLabel')}
                </label>
                <textarea
                  id={`sd-new-comment-${activeRef}`}
                  className="sd-textarea"
                  value={newComment}
                  placeholder={t('storyDetail.newCommentPlaceholder')}
                  onChange={(event) => setNewComment(event.target.value)}
                />
                <div>
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    disabled={isPostingComment || newComment.trim().length === 0}
                    leadingIcon={<Icon icon={MessageSquare} size={13} textWeight={500} />}
                  >
                    {t('storyDetail.postComment')}
                  </Button>
                </div>
              </form>
            </section>
          </div>

          <aside className="sd-meta-col" aria-label={t('storyDetail.storyDetails')}>
            <div className="sd-field">
              <label htmlFor={`sd-status-${activeRef}`} className="sd-field-label">
                {t('storyDetail.status')}
              </label>
              <select
                id={`sd-status-${activeRef}`}
                className="sd-select"
                value={String(draft.statusId)}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    statusId: Number.parseInt(event.target.value, 10),
                  }))
                }
              >
                {metadata.statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sd-field">
              <label htmlFor={`sd-assignee-${activeRef}`} className="sd-field-label">
                {t('storyDetail.assignee')}
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {assignedMember ? (
                  <Avatar
                    name={assignedMember.fullName}
                    src={assignedMember.avatarUrl}
                    size={22}
                  />
                ) : null}
                <select
                  id={`sd-assignee-${activeRef}`}
                  className="sd-select"
                  value={draft.assignedTo === null ? '' : String(draft.assignedTo)}
                  onChange={(event) =>
                    setDraft((prev) => ({
                      ...prev,
                      assignedTo: parseOptionalId(event.target.value),
                    }))
                  }
                >
                  <option value="">{t('common.unassigned')}</option>
                  {metadata.members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sd-field">
              <label htmlFor={`sd-sprint-${activeRef}`} className="sd-field-label">
                {t('storyDetail.sprint')}
              </label>
              <select
                id={`sd-sprint-${activeRef}`}
                className="sd-select"
                value={draft.milestoneId === null ? '' : String(draft.milestoneId)}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    milestoneId: parseOptionalId(event.target.value),
                  }))
                }
              >
                <option value="">{t('backlog.poolTitle')}</option>
                {metadata.sprints.map((sprint) => (
                  <option key={sprint.id} value={sprint.id}>
                    {sprint.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sd-field">
              <label htmlFor={`sd-swimlane-${activeRef}`} className="sd-field-label">
                {t('storyDetail.swimlane')}
              </label>
              <select
                id={`sd-swimlane-${activeRef}`}
                className="sd-select"
                value={draft.swimlaneId === null ? '' : String(draft.swimlaneId)}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    swimlaneId: parseOptionalId(event.target.value),
                  }))
                }
              >
                <option value="">{t('storyDetail.unassignedSwimlane')}</option>
                {metadata.swimlanes.map((lane) => (
                  <option key={lane.id} value={lane.id}>
                    {lane.name}
                  </option>
                ))}
              </select>
            </div>

            {computableRoles.length > 0 ? (
              <div className="sd-section">
                <span className="sd-field-label">{t('storyDetail.pointsByRole')}</span>
                <div className="sd-points-grid">
                  {computableRoles.map((role) => (
                    <div key={role.id} className="sd-field">
                      <label
                        htmlFor={`sd-point-${activeRef}-${role.id}`}
                        className="sd-field-label"
                      >
                        {role.name}
                      </label>
                      <select
                        id={`sd-point-${activeRef}-${role.id}`}
                        className="sd-select tabular-nums"
                        value={
                          draft.points[String(role.id)] === null ||
                          draft.points[String(role.id)] === undefined
                            ? unsetPointOption
                              ? String(unsetPointOption.id)
                              : ''
                            : String(draft.points[String(role.id)])
                        }
                        onChange={(event) => {
                          const nextPointId = parseOptionalId(event.target.value);
                          setDraft((prev) => ({
                            ...prev,
                            points: {
                              ...prev.points,
                              [String(role.id)]: nextPointId,
                            },
                          }));
                        }}
                      >
                        {!unsetPointOption ? <option value="">?</option> : null}
                        {pointOptions.map((point) => (
                          <option key={point.id} value={point.id}>
                            {point.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="sd-section">
              <span className="sd-field-label">{t('storyDetail.tags')}</span>
              {draft.tags.length > 0 ? (
                <div className="sd-tags-list">
                  {draft.tags.map((tag) => (
                    <span key={tag} className="sd-tag-chip">
                      <span>{tag}</span>
                      <button
                        type="button"
                        className="sd-tag-remove"
                        aria-label={t('storyDetail.removeTag', { tag })}
                        onClick={() => handleRemoveTag(tag)}
                      >
                        <Icon icon={X} size={12} textWeight={500} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <form className="sd-tag-form" onSubmit={handleAddTag}>
                <label htmlFor={`sd-new-tag-${activeRef}`} className="sd-sr-only">
                  {t('storyDetail.newTagLabel')}
                </label>
                <input
                  id={`sd-new-tag-${activeRef}`}
                  type="text"
                  className="sd-input"
                  value={newTag}
                  placeholder={t('storyDetail.newTagPlaceholder')}
                  onChange={(event) => setNewTag(event.target.value)}
                />
                <Button type="submit" size="sm" variant="secondary">
                  {t('storyDetail.add')}
                </Button>
              </form>
            </div>

            <div className="sd-section">
              <label className="sd-blocked-toggle">
                <input
                  type="checkbox"
                  checked={draft.isBlocked}
                  onChange={(event) =>
                    setDraft((prev) => ({
                      ...prev,
                      isBlocked: event.target.checked,
                    }))
                  }
                />
                <span>{t('storyDetail.markBlocked')}</span>
              </label>
              {draft.isBlocked ? (
                <div className="sd-field">
                  <label htmlFor={`sd-blocked-note-${activeRef}`} className="sd-field-label">
                    {t('storyDetail.blockedReason')}
                  </label>
                  <textarea
                    id={`sd-blocked-note-${activeRef}`}
                    className="sd-textarea"
                    value={draft.blockedNote}
                    placeholder={t('storyDetail.blockedReasonPlaceholder')}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        blockedNote: event.target.value,
                      }))
                    }
                  />
                </div>
              ) : null}
            </div>
          </aside>
        </div>
      </div>

      <OccConflictDialog
        open={conflictError !== null}
        onOpenChange={(open) => {
          if (!open) setConflictError(null);
        }}
        resourceLabel={conflictError?.resourceLabel ?? `US-#${activeRef}`}
        localVersion={conflictError?.baseSnapshot.version}
        serverVersion={conflictError?.latestServer.version}
        conflicts={
          conflictError
            ? buildOccConflictFields(
                conflictError.overlappingKeys,
                conflictError.localPatch,
                conflictError.latestServer
              )
            : []
        }
        onResolve={(resolved) => void handleResolveConflict(resolved)}
      />
    </article>
  );
}
