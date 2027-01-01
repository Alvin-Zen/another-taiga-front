import { ArrowLeft, Maximize2, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Button,
  Icon,
  OccConflictDialog,
  type OccConflictField,
} from '../../../components/ui';
import { useI18n } from '../../../i18n';
import { MarkdownEditor, MarkdownProse } from '../../story-detail';
import {
  isIssueOccConflictError,
  type IssueComment,
  type IssueItem,
  type IssueOccConflictError,
  type IssuePatch,
  type IssuesProject,
} from '../types';
import '../issues.css';

export interface IssueDetailPanelProps {
  issue: IssueItem;
  project: IssuesProject;
  comments: IssueComment[];
  mode: 'peek' | 'page';
  onPatch: (issueId: number, patch: IssuePatch) => Promise<IssueItem>;
  onPostComment: (issueId: number, version: number, comment: string) => Promise<void>;
  onDelete?: (issueId: number) => Promise<void>;
  onBack?: () => void;
  onPromoteToFullPage?: () => void;
}

export function IssueDetailPanel({
  issue,
  project,
  comments,
  mode,
  onPatch,
  onPostComment,
  onDelete,
  onBack,
  onPromoteToFullPage,
}: IssueDetailPanelProps) {
  const { t } = useI18n();
  const [subject, setSubject] = useState(issue.subject);
  const [description, setDescription] = useState(issue.description);
  const [commentDraft, setCommentDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<IssueOccConflictError | null>(null);

  useEffect(() => {
    setSubject(issue.subject);
    setDescription(issue.description);
    setNotice(null);
    setError(null);
    setConfirmingDelete(false);
  }, [issue.id, issue.subject, issue.description, issue.version]);

  const isDirty = subject !== issue.subject || description !== issue.description;

  const conflictFields = useMemo<OccConflictField[]>(() => {
    if (!conflict) return [];
    const fields: OccConflictField[] = [];
    if (
      conflict.localPatch.subject !== undefined &&
      conflict.localPatch.subject !== conflict.serverIssue.subject
    ) {
      fields.push({
        key: 'subject',
        label: t('issues.form.subjectLabel'),
        localValue: conflict.localPatch.subject,
        serverValue: conflict.serverIssue.subject,
      });
    }
    if (
      conflict.localPatch.description !== undefined &&
      conflict.localPatch.description !== conflict.serverIssue.description
    ) {
      fields.push({
        key: 'description',
        label: t('issues.detail.descriptionLabel'),
        localValue: conflict.localPatch.description,
        serverValue: conflict.serverIssue.description,
      });
    }
    return fields;
  }, [conflict, t]);

  async function applyPatch(patch: Omit<IssuePatch, 'version'>, showSaved = true) {
    setError(null);
    setNotice(null);
    setIsSaving(true);
    try {
      await onPatch(issue.id, { version: issue.version, ...patch });
      if (showSaved) setNotice(t('issues.detail.savedNotice'));
    } catch (err) {
      if (isIssueOccConflictError(err)) {
        setConflict(err);
      } else {
        setError(err instanceof Error && err.message ? err.message : t('issues.detail.saveError'));
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSaveContent() {
    if (!isDirty) return;
    await applyPatch({ subject: subject.trim() || issue.subject, description });
  }

  async function handlePostComment(event: FormEvent) {
    event.preventDefault();
    const trimmed = commentDraft.trim();
    if (!trimmed) return;
    setError(null);
    setIsPostingComment(true);
    try {
      await onPostComment(issue.id, issue.version, trimmed);
      setCommentDraft('');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('issues.detail.saveError'));
    } finally {
      setIsPostingComment(false);
    }
  }

  async function handleResolveConflict(resolved: Record<string, unknown>) {
    if (!conflict) return;
    setConflict(null);
    await onPatch(issue.id, {
      version: conflict.serverIssue.version,
      subject:
        typeof resolved.subject === 'string'
          ? resolved.subject
          : conflict.serverIssue.subject,
      description:
        typeof resolved.description === 'string'
          ? resolved.description
          : conflict.serverIssue.description,
    });
    setNotice(t('issues.detail.savedNotice'));
  }

  return (
    <section
      className="issue-detail"
      data-mode={mode}
      aria-label={t('issues.detail.heading', { ref: issue.ref })}
    >
      <header className="issue-detail-header">
        <div className="issue-detail-meta-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {mode === 'page' && onBack && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onBack}
                leadingIcon={<Icon icon={ArrowLeft} size={13} textWeight={500} directional />}
              >
                <span>{t('issues.detail.backToIssues')}</span>
              </Button>
            )}
            <span className="issue-detail-ref">
              {t('issues.detail.heading', { ref: issue.ref })}
            </span>
          </div>

          {mode === 'peek' && onPromoteToFullPage && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onPromoteToFullPage}
              leadingIcon={<Icon icon={Maximize2} size={13} textWeight={500} />}
            >
              <span>{t('issues.detail.openFullPage')}</span>
            </Button>
          )}
        </div>

        <input
          type="text"
          className="issue-detail-subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          aria-label={t('issues.form.subjectLabel')}
        />
      </header>

      <div className="issue-detail-props" aria-label={t('issues.detail.detailsHeading')}>
        <div className="issue-form-field">
          <label className="issue-form-label" htmlFor={`issue-status-${issue.id}`}>
            {t('issues.detail.statusLabel')}
          </label>
          <select
            id={`issue-status-${issue.id}`}
            className="issue-form-select"
            value={issue.statusId ?? ''}
            onChange={(e) =>
              void applyPatch({ status: e.target.value ? Number(e.target.value) : null }, false)
            }
          >
            {project.statuses.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        </div>

        <div className="issue-form-field">
          <label className="issue-form-label" htmlFor={`issue-type-${issue.id}`}>
            {t('issues.detail.typeLabel')}
          </label>
          <select
            id={`issue-type-${issue.id}`}
            className="issue-form-select"
            value={issue.typeId ?? ''}
            onChange={(e) =>
              void applyPatch({ type: e.target.value ? Number(e.target.value) : null }, false)
            }
          >
            {project.types.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        </div>

        <div className="issue-form-field">
          <label className="issue-form-label" htmlFor={`issue-priority-${issue.id}`}>
            {t('issues.detail.priorityLabel')}
          </label>
          <select
            id={`issue-priority-${issue.id}`}
            className="issue-form-select"
            value={issue.priorityId ?? ''}
            onChange={(e) =>
              void applyPatch({ priority: e.target.value ? Number(e.target.value) : null }, false)
            }
          >
            {project.priorities.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        </div>

        <div className="issue-form-field">
          <label className="issue-form-label" htmlFor={`issue-severity-${issue.id}`}>
            {t('issues.detail.severityLabel')}
          </label>
          <select
            id={`issue-severity-${issue.id}`}
            className="issue-form-select"
            value={issue.severityId ?? ''}
            onChange={(e) =>
              void applyPatch({ severity: e.target.value ? Number(e.target.value) : null }, false)
            }
          >
            {project.severities.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        </div>

        <div className="issue-form-field">
          <label className="issue-form-label" htmlFor={`issue-assignee-${issue.id}`}>
            {t('issues.detail.assigneeLabel')}
          </label>
          <select
            id={`issue-assignee-${issue.id}`}
            className="issue-form-select"
            value={issue.assignedToId ?? ''}
            onChange={(e) =>
              void applyPatch(
                { assignedTo: e.target.value ? Number(e.target.value) : null },
                false
              )
            }
          >
            <option value="">{t('common.unassigned')}</option>
            {project.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="issue-form-field">
          <label className="issue-form-label" htmlFor={`issue-milestone-${issue.id}`}>
            {t('issues.detail.milestoneLabel')}
          </label>
          <select
            id={`issue-milestone-${issue.id}`}
            className="issue-form-select"
            value={issue.milestoneId ?? ''}
            onChange={(e) =>
              void applyPatch(
                { milestone: e.target.value ? Number(e.target.value) : null },
                false
              )
            }
          >
            <option value="">{t('issues.detail.noMilestone')}</option>
            {project.milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="issue-detail-section">
        <h2 className="issue-detail-section-title">{t('issues.detail.descriptionLabel')}</h2>
        <MarkdownEditor
          key={`${issue.id}-${issue.description.trim().length > 0 ? 'preview' : 'edit'}`}
          value={description}
          onChange={setDescription}
          defaultViewMode={issue.description.trim().length > 0 ? 'preview' : 'edit'}
          placeholder={t('issues.form.descriptionPlaceholder')}
          ariaLabel={t('issues.detail.descriptionLabel')}
        />
      </div>

      <div className="issue-detail-actions">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button
            type="button"
            variant="primary"
            disabled={!isDirty || isSaving}
            onClick={() => void handleSaveContent()}
          >
            <span>{isSaving ? t('issues.detail.saving') : t('issues.detail.saveChanges')}</span>
          </Button>
          {notice && <p className="issue-detail-notice">{notice}</p>}
          {error && (
            <p className="issue-form-error" role="alert">
              {error}
            </p>
          )}
        </div>

        {onDelete &&
          (confirmingDelete ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Button
                type="button"
                size="sm"
                variant="danger"
                onClick={() => void onDelete(issue.id)}
              >
                <span>{t('issues.detail.confirmDelete')}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setConfirmingDelete(false)}
              >
                <span>{t('issues.detail.cancelDelete')}</span>
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setConfirmingDelete(true)}
              leadingIcon={<Icon icon={Trash2} size={13} textWeight={500} />}
            >
              <span>{t('issues.detail.deleteIssue')}</span>
            </Button>
          ))}
      </div>

      <div className="issue-detail-section">
        <h2 className="issue-detail-section-title">
          {t('issues.detail.commentsHeading', { count: comments.length })}
        </h2>

        {comments.length === 0 ? (
          <p className="issues-empty-desc">{t('issues.detail.emptyComments')}</p>
        ) : (
          <ul className="issue-comments-list">
            {comments.map((entry) => (
              <li key={entry.id} className="issue-comment-card">
                <div className="issue-comment-meta">
                  <span className="issue-comment-author">{entry.authorName}</span>
                  <span>{entry.createdAt ? entry.createdAt.slice(0, 16).replace('T', ' ') : ''}</span>
                </div>
                <MarkdownProse content={entry.comment} />
              </li>
            ))}
          </ul>
        )}

        <form className="issue-comment-composer" onSubmit={(e) => void handlePostComment(e)}>
          <textarea
            className="issue-form-textarea"
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            placeholder={t('issues.detail.commentPlaceholder')}
            aria-label={t('issues.detail.commentPlaceholder')}
          />
          <div>
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={!commentDraft.trim() || isPostingComment}
            >
              <span>
                {isPostingComment
                  ? t('issues.detail.postingComment')
                  : t('issues.detail.postComment')}
              </span>
            </Button>
          </div>
        </form>
      </div>

      <OccConflictDialog
        open={Boolean(conflict)}
        onOpenChange={(open) => {
          if (!open) setConflict(null);
        }}
        resourceLabel={`${t('issues.detail.conflictResource')} #${issue.ref}`}
        localVersion={conflict?.localVersion}
        serverVersion={conflict?.serverIssue.version}
        conflicts={conflictFields}
        onResolve={(resolved) => void handleResolveConflict(resolved)}
      />
    </section>
  );
}
