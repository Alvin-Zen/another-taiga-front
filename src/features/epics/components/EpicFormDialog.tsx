import { useEffect, useState, type FormEvent } from 'react';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui';
import { useI18n } from '../../../i18n';
import type { Epic, EpicCreateInput, EpicMember, EpicPatch, EpicStatusOption } from '../types';

const EPIC_COLORS = [
  'oklch(0.55 0.18 255)',
  'oklch(0.56 0.14 155)',
  'oklch(0.62 0.16 40)',
  'oklch(0.55 0.18 320)',
  'oklch(0.58 0.13 210)',
  'oklch(0.56 0.16 20)',
];

export interface EpicFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  projectId: number;
  epic?: Epic | null;
  statuses: EpicStatusOption[];
  members: EpicMember[];
  onCreate: (input: EpicCreateInput) => Promise<void>;
  onUpdate: (epic: Epic, patch: EpicPatch) => Promise<boolean>;
}

export function EpicFormDialog({
  open,
  onOpenChange,
  mode,
  projectId,
  epic,
  statuses,
  members,
  onCreate,
  onUpdate,
}: EpicFormDialogProps) {
  const { t } = useI18n();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(EPIC_COLORS[0]);
  const [statusId, setStatusId] = useState<number>(statuses[0]?.id ?? 1);
  const [assignedTo, setAssignedTo] = useState<number | null>(null);
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && epic) {
      setSubject(epic.subject);
      setDescription(epic.description);
      setColor(epic.color);
      setStatusId(epic.status);
      setAssignedTo(epic.assignedTo);
    } else {
      setSubject('');
      setDescription('');
      setColor(EPIC_COLORS[0]);
      setStatusId(statuses[0]?.id ?? 1);
      setAssignedTo(null);
    }
    setSubjectError(null);
    setSubmitError(null);
    setIsSaving(false);
  }, [open, mode, epic, statuses]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedSubject = subject.trim();
    if (!trimmedSubject) {
      setSubjectError(t('epics.form.subjectRequired'));
      return;
    }

    setSubjectError(null);
    setSubmitError(null);
    setIsSaving(true);

    try {
      if (mode === 'create') {
        await onCreate({
          project: projectId,
          subject: trimmedSubject,
          description,
          color,
          status: statusId,
          assignedTo,
        });
        onOpenChange(false);
      } else if (epic) {
        const patch: EpicPatch = {};
        if (trimmedSubject !== epic.subject) patch.subject = trimmedSubject;
        if (description !== epic.description) patch.description = description;
        if (color !== epic.color) patch.color = color;
        if (statusId !== epic.status) patch.status = statusId;
        if (assignedTo !== epic.assignedTo) patch.assignedTo = assignedTo;

        const closedByHandler = await onUpdate(epic, patch);
        if (closedByHandler) {
          onOpenChange(false);
        }
      }
    } catch {
      setSubmitError(t('epics.form.saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby="epic-form-description">
        <DialogHeader>
          <DialogTitle>
            {mode === 'create' ? t('epics.form.createTitle') : t('epics.form.editTitle')}
          </DialogTitle>
          <DialogDescription id="epic-form-description">
            {mode === 'create'
              ? t('epics.form.createDescription')
              : t('epics.form.editDescription')}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <DialogBody className="epics-form-grid">
            <div className="epics-field">
              <label className="epics-field-label" htmlFor="epic-subject-input">
                {t('epics.form.subjectLabel')}
              </label>
              <input
                id="epic-subject-input"
                type="text"
                className="epics-field-input"
                value={subject}
                onChange={(event) => {
                  setSubject(event.target.value);
                  if (subjectError) setSubjectError(null);
                }}
                placeholder={t('epics.form.subjectPlaceholder')}
                aria-invalid={subjectError ? 'true' : undefined}
                aria-describedby={subjectError ? 'epic-subject-error' : undefined}
                autoFocus
              />
              {subjectError ? (
                <p id="epic-subject-error" className="epics-field-error" role="alert">
                  {subjectError}
                </p>
              ) : null}
            </div>

            <div className="epics-field">
              <label className="epics-field-label" htmlFor="epic-description-input">
                {t('epics.form.descriptionLabel')}
              </label>
              <textarea
                id="epic-description-input"
                className="epics-field-textarea"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={t('epics.form.descriptionPlaceholder')}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="epics-field">
                <label className="epics-field-label" htmlFor="epic-status-select">
                  {t('epics.form.statusLabel')}
                </label>
                <select
                  id="epic-status-select"
                  className="epics-field-input"
                  value={statusId}
                  onChange={(event) => setStatusId(Number(event.target.value))}
                >
                  {statuses.map((status) => (
                    <option key={status.id} value={status.id}>
                      {status.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="epics-field">
                <label className="epics-field-label" htmlFor="epic-assignee-select">
                  {t('epics.form.assigneeLabel')}
                </label>
                <select
                  id="epic-assignee-select"
                  className="epics-field-input"
                  value={assignedTo === null ? '' : String(assignedTo)}
                  onChange={(event) =>
                    setAssignedTo(event.target.value === '' ? null : Number(event.target.value))
                  }
                >
                  <option value="">{t('common.unassigned')}</option>
                  {members.map((member) => (
                    <option key={member.id} value={String(member.id)}>
                      {member.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="epics-field">
              <span className="epics-field-label">{t('epics.form.colorLabel')}</span>
              <div className="epics-color-row" role="group" aria-label={t('epics.form.colorLabel')}>
                {EPIC_COLORS.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-pressed={color === swatch}
                    aria-label={swatch}
                    className="epics-swatch-btn"
                    style={{ backgroundColor: swatch }}
                    onClick={() => setColor(swatch)}
                  />
                ))}
              </div>
            </div>

            {submitError ? (
              <p className="epics-field-error" role="alert">
                {submitError}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={isSaving}>
              {mode === 'create' ? t('common.create') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
