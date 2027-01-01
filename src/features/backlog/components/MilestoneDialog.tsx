import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useI18n } from '../../../i18n';
import type { BacklogMilestone, MilestoneInput } from '../types';
import '../backlog.css';

export interface MilestoneDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  milestone: BacklogMilestone | null;
  onSave: (input: MilestoneInput, existingId: number | null) => Promise<void> | void;
  onDelete?: (milestoneId: number) => Promise<void> | void;
}

function formatDateOffset(daysFromToday: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function MilestoneDialog({
  open,
  onOpenChange,
  milestone,
  onSave,
  onDelete,
}: MilestoneDialogProps) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [estimatedStart, setEstimatedStart] = useState(() => formatDateOffset(0));
  const [estimatedFinish, setEstimatedFinish] = useState(() => formatDateOffset(13));
  const [closed, setClosed] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      setName(milestone?.name ?? '');
      setEstimatedStart(milestone?.estimatedStart ?? formatDateOffset(0));
      setEstimatedFinish(milestone?.estimatedFinish ?? formatDateOffset(13));
      setClosed(milestone?.closed ?? false);
      setConfirmingDelete(false);
      setError(null);
    }
  }, [open, milestone]);

  useEffect(() => {
    if (confirmingDelete) {
      cancelDeleteRef.current?.focus();
    }
  }, [confirmingDelete]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t('backlog.milestoneDialog.nameRequired'));
      nameInputRef.current?.focus();
      return;
    }
    if (!estimatedStart || !estimatedFinish) {
      setError(t('backlog.milestoneDialog.datesRequired'));
      return;
    }
    if (estimatedFinish < estimatedStart) {
      setError(t('backlog.milestoneDialog.endAfterStart'));
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSave(
        {
          name: trimmed,
          estimatedStart,
          estimatedFinish,
          closed,
        },
        milestone?.id ?? null
      );
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('backlog.milestoneDialog.saveError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!milestone || !onDelete) return;
    setError(null);
    setSubmitting(true);
    try {
      await onDelete(milestone.id);
      setConfirmingDelete(false);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('backlog.milestoneDialog.deleteError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelDelete = () => {
    setConfirmingDelete(false);
    queueMicrotask(() => deleteTriggerRef.current?.focus());
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="backlog-dialog-overlay" />
        <Dialog.Content
          className="backlog-dialog-content"
          aria-describedby={undefined}
        >
          <form onSubmit={handleSubmit}>
            <div className="backlog-dialog-header">
              <Dialog.Title className="backlog-dialog-title">
                {milestone ? t('backlog.milestoneDialog.editTitle') : t('backlog.milestoneDialog.newTitle')}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="backlog-search-clear"
                  style={{ position: 'static' }}
                  aria-label={t('backlog.milestoneDialog.closeDialog')}
                >
                  <X size={16} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <div className="backlog-dialog-body">
              <div className="backlog-field">
                <label htmlFor="backlog-sprint-name">{t('backlog.milestoneDialog.nameLabel')}</label>
                <input
                  ref={nameInputRef}
                  id="backlog-sprint-name"
                  name="name"
                  type="text"
                  className="backlog-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={error ? 'true' : undefined}
                  aria-describedby={error ? 'backlog-sprint-error' : undefined}
                  placeholder={t('backlog.milestoneDialog.namePlaceholder')}
                />
              </div>

              <div className="backlog-form-row">
                <div className="backlog-field">
                  <label htmlFor="backlog-sprint-start">{t('backlog.milestoneDialog.startDateLabel')}</label>
                  <input
                    id="backlog-sprint-start"
                    name="estimatedStart"
                    type="date"
                    className="backlog-input backlog-tabular"
                    value={estimatedStart}
                    onChange={(e) => setEstimatedStart(e.target.value)}
                  />
                </div>
                <div className="backlog-field">
                  <label htmlFor="backlog-sprint-end">{t('backlog.milestoneDialog.endDateLabel')}</label>
                  <input
                    id="backlog-sprint-end"
                    name="estimatedFinish"
                    type="date"
                    className="backlog-input backlog-tabular"
                    value={estimatedFinish}
                    onChange={(e) => setEstimatedFinish(e.target.value)}
                  />
                </div>
              </div>

              {milestone && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '0.8125rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={closed}
                    onChange={(e) => setClosed(e.target.checked)}
                  />
                  {t('backlog.milestoneDialog.markClosed')}
                </label>
              )}

              {milestone && confirmingDelete && (
                <div
                  className="backlog-confirm-box"
                  role="alertdialog"
                  aria-labelledby="backlog-delete-sprint-heading"
                >
                  <p id="backlog-delete-sprint-heading" className="backlog-confirm-text">
                    {t('backlog.milestoneDialog.deleteConfirm', { name: milestone.name })}
                  </p>
                  <div className="backlog-toolbar-group">
                    <button
                      ref={cancelDeleteRef}
                      type="button"
                      className="backlog-btn"
                      disabled={submitting}
                      onClick={handleCancelDelete}
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      className="backlog-btn backlog-btn-danger-solid"
                      disabled={submitting}
                      onClick={handleConfirmDelete}
                    >
                      {t('backlog.milestoneDialog.confirmDelete')}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <p id="backlog-sprint-error" role="alert" className="backlog-field-error">
                  {error}
                </p>
              )}
            </div>

            <div
              className="backlog-dialog-footer"
              style={{ justifyContent: milestone && onDelete ? 'space-between' : 'flex-end' }}
            >
              {milestone && onDelete && (
                <button
                  ref={deleteTriggerRef}
                  type="button"
                  className="backlog-btn backlog-btn-danger"
                  disabled={submitting || confirmingDelete}
                  onClick={() => setConfirmingDelete(true)}
                >
                  {t('backlog.milestoneDialog.deleteSprint')}
                </button>
              )}
              <div className="backlog-toolbar-group">
                <button
                  type="button"
                  className="backlog-btn"
                  onClick={() => onOpenChange(false)}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="backlog-btn backlog-btn-primary"
                  disabled={submitting}
                >
                  {milestone ? t('backlog.milestoneDialog.saveSprint') : t('backlog.milestoneDialog.createSprint')}
                </button>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
