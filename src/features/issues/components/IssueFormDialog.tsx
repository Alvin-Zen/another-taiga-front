import { useEffect, useState, type FormEvent } from 'react';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui';
import { useI18n } from '../../../i18n';
import type { IssueCreateInput, IssuesProject } from '../types';

export interface IssueFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: IssuesProject;
  onCreate: (input: IssueCreateInput) => Promise<void>;
}

export function IssueFormDialog({ open, onOpenChange, project, onCreate }: IssueFormDialogProps) {
  const { t } = useI18n();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [statusId, setStatusId] = useState<string>(
    project.defaultStatusId !== null ? String(project.defaultStatusId) : ''
  );
  const [typeId, setTypeId] = useState<string>(
    project.defaultTypeId !== null ? String(project.defaultTypeId) : ''
  );
  const [priorityId, setPriorityId] = useState<string>(
    project.defaultPriorityId !== null ? String(project.defaultPriorityId) : ''
  );
  const [severityId, setSeverityId] = useState<string>(
    project.defaultSeverityId !== null ? String(project.defaultSeverityId) : ''
  );
  const [assignedToId, setAssignedToId] = useState<string>('');
  const [milestoneId, setMilestoneId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubject('');
    setDescription('');
    setStatusId(project.defaultStatusId !== null ? String(project.defaultStatusId) : '');
    setTypeId(project.defaultTypeId !== null ? String(project.defaultTypeId) : '');
    setPriorityId(project.defaultPriorityId !== null ? String(project.defaultPriorityId) : '');
    setSeverityId(project.defaultSeverityId !== null ? String(project.defaultSeverityId) : '');
    setAssignedToId('');
    setMilestoneId('');
    setError(null);
    setIsSubmitting(false);
  }, [
    open,
    project.defaultStatusId,
    project.defaultTypeId,
    project.defaultPriorityId,
    project.defaultSeverityId,
  ]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = subject.trim();
    if (!trimmed) {
      setError(t('issues.form.subjectRequired'));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await onCreate({
        project: project.id,
        subject: trimmed,
        description,
        status: statusId ? Number(statusId) : null,
        type: typeId ? Number(typeId) : null,
        priority: priorityId ? Number(priorityId) : null,
        severity: severityId ? Number(severityId) : null,
        assignedTo: assignedToId ? Number(assignedToId) : null,
        milestone: milestoneId ? Number(milestoneId) : null,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('issues.form.saveError'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <DialogHeader>
            <DialogTitle>{t('issues.form.title')}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="issue-form-field">
              <label className="issue-form-label" htmlFor="issue-create-subject">
                {t('issues.form.subjectLabel')}
              </label>
              <input
                id="issue-create-subject"
                type="text"
                className="issue-form-input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t('issues.form.subjectPlaceholder')}
                autoFocus
              />
            </div>

            <div className="issue-form-field">
              <label className="issue-form-label" htmlFor="issue-create-description">
                {t('issues.form.descriptionLabel')}
              </label>
              <textarea
                id="issue-create-description"
                className="issue-form-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('issues.form.descriptionPlaceholder')}
              />
            </div>

            <div className="issue-form-grid">
              <div className="issue-form-field">
                <label className="issue-form-label" htmlFor="issue-create-status">
                  {t('issues.form.statusLabel')}
                </label>
                <select
                  id="issue-create-status"
                  className="issue-form-select"
                  value={statusId}
                  onChange={(e) => setStatusId(e.target.value)}
                >
                  {project.statuses.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="issue-form-field">
                <label className="issue-form-label" htmlFor="issue-create-type">
                  {t('issues.form.typeLabel')}
                </label>
                <select
                  id="issue-create-type"
                  className="issue-form-select"
                  value={typeId}
                  onChange={(e) => setTypeId(e.target.value)}
                >
                  {project.types.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="issue-form-field">
                <label className="issue-form-label" htmlFor="issue-create-priority">
                  {t('issues.form.priorityLabel')}
                </label>
                <select
                  id="issue-create-priority"
                  className="issue-form-select"
                  value={priorityId}
                  onChange={(e) => setPriorityId(e.target.value)}
                >
                  {project.priorities.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="issue-form-field">
                <label className="issue-form-label" htmlFor="issue-create-severity">
                  {t('issues.form.severityLabel')}
                </label>
                <select
                  id="issue-create-severity"
                  className="issue-form-select"
                  value={severityId}
                  onChange={(e) => setSeverityId(e.target.value)}
                >
                  {project.severities.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="issue-form-field">
                <label className="issue-form-label" htmlFor="issue-create-assignee">
                  {t('issues.form.assigneeLabel')}
                </label>
                <select
                  id="issue-create-assignee"
                  className="issue-form-select"
                  value={assignedToId}
                  onChange={(e) => setAssignedToId(e.target.value)}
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
                <label className="issue-form-label" htmlFor="issue-create-milestone">
                  {t('issues.form.milestoneLabel')}
                </label>
                <select
                  id="issue-create-milestone"
                  className="issue-form-select"
                  value={milestoneId}
                  onChange={(e) => setMilestoneId(e.target.value)}
                >
                  <option value="">{t('issues.form.noMilestone')}</option>
                  {project.milestones.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {error && (
              <p className="issue-form-error" role="alert">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              <span>{t('common.cancel')}</span>
            </Button>
            <Button type="submit" variant="primary" disabled={isSubmitting}>
              <span>{isSubmitting ? t('issues.form.submitting') : t('issues.form.submit')}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
