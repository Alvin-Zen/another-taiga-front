import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useI18n } from '../../../i18n';
import type { BacklogMilestone, BacklogStatus } from '../types';
import '../backlog.css';

export interface StoryCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  statuses: BacklogStatus[];
  milestones: BacklogMilestone[];
  defaultMilestoneId: number | null;
  onCreate: (payload: {
    titles: string[];
    statusId: number | undefined;
    milestoneId: number | null;
  }) => Promise<void> | void;
}

export function StoryCreateDialog({
  open,
  onOpenChange,
  statuses,
  milestones,
  defaultMilestoneId,
  onCreate,
}: StoryCreateDialogProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [singleTitle, setSingleTitle] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [statusId, setStatusId] = useState<string>(() =>
    statuses[0] ? String(statuses[0].id) : ''
  );
  const [milestoneId, setMilestoneId] = useState<string>(() =>
    defaultMilestoneId !== null ? String(defaultMilestoneId) : ''
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const singleInputRef = useRef<HTMLInputElement>(null);
  const bulkInputRef = useRef<HTMLTextAreaElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open) return;

    const defaultIsValid =
      defaultMilestoneId !== null && milestones.some((m) => m.id === defaultMilestoneId);

    if (justOpened) {
      setMode('single');
      setStatusId(statuses[0] ? String(statuses[0].id) : '');
      setMilestoneId(defaultIsValid ? String(defaultMilestoneId) : '');
      setError(null);
      return;
    }

    if (milestoneId && !milestones.some((m) => String(m.id) === milestoneId)) {
      setMilestoneId(defaultIsValid ? String(defaultMilestoneId) : '');
    }
    if (statusId && !statuses.some((s) => String(s.id) === statusId)) {
      setStatusId(statuses[0] ? String(statuses[0].id) : '');
    }
  }, [open, defaultMilestoneId, milestones, statuses, milestoneId, statusId]);

  const resetAndClose = () => {
    setMode('single');
    setSingleTitle('');
    setBulkText('');
    setError(null);
    onOpenChange(false);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const titles =
      mode === 'single'
        ? [singleTitle.trim()].filter(Boolean)
        : bulkText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);

    if (titles.length === 0) {
      setError(
        mode === 'single'
          ? t('backlog.createStory.titleRequired')
          : t('backlog.createStory.bulkRequired')
      );
      if (mode === 'single') {
        singleInputRef.current?.focus();
      } else {
        bulkInputRef.current?.focus();
      }
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onCreate({
        titles,
        statusId: statusId ? Number(statusId) : undefined,
        milestoneId: milestoneId ? Number(milestoneId) : null,
      });
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('backlog.createStory.createError'));
    } finally {
      setSubmitting(false);
    }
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
                {t('backlog.createStory.title')}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="backlog-search-clear"
                  style={{ position: 'static' }}
                  aria-label={t('backlog.createStory.closeDialog')}
                >
                  <X size={16} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <div className="backlog-dialog-body">
              <div role="tablist" aria-label={t('backlog.createStory.modeLabel')} className="backlog-toolbar-group">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'single'}
                  className={`backlog-btn${mode === 'single' ? ' backlog-btn-active' : ''}`}
                  onClick={() => {
                    setMode('single');
                    setError(null);
                  }}
                >
                  {t('backlog.createStory.singleMode')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'bulk'}
                  className={`backlog-btn${mode === 'bulk' ? ' backlog-btn-active' : ''}`}
                  onClick={() => {
                    setMode('bulk');
                    setError(null);
                  }}
                >
                  {t('backlog.createStory.bulkMode')}
                </button>
              </div>

              {mode === 'single' ? (
                <div className="backlog-field">
                  <label htmlFor="backlog-story-title">{t('backlog.createStory.titleLabel')}</label>
                  <input
                    ref={singleInputRef}
                    id="backlog-story-title"
                    name="subject"
                    type="text"
                    className="backlog-input"
                    value={singleTitle}
                    onChange={(e) => setSingleTitle(e.target.value)}
                    aria-invalid={error ? 'true' : undefined}
                    aria-describedby={error ? 'backlog-create-error' : undefined}
                    placeholder={t('backlog.createStory.titlePlaceholder')}
                  />
                </div>
              ) : (
                <div className="backlog-field">
                  <label htmlFor="backlog-bulk-stories">
                    {t('backlog.createStory.bulkLabel')}
                  </label>
                  <textarea
                    ref={bulkInputRef}
                    id="backlog-bulk-stories"
                    name="bulk_stories"
                    className="backlog-textarea"
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    aria-invalid={error ? 'true' : undefined}
                    aria-describedby={error ? 'backlog-create-error' : undefined}
                    placeholder={t('backlog.createStory.bulkPlaceholder')}
                  />
                </div>
              )}

              <div className="backlog-form-row">
                <div className="backlog-field">
                  <label htmlFor="backlog-create-status">{t('backlog.createStory.initialStatus')}</label>
                  <select
                    id="backlog-create-status"
                    name="status"
                    className="backlog-select"
                    value={statusId}
                    onChange={(e) => setStatusId(e.target.value)}
                  >
                    {statuses.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="backlog-field">
                  <label htmlFor="backlog-create-milestone">{t('backlog.createStory.destination')}</label>
                  <select
                    id="backlog-create-milestone"
                    name="milestone"
                    className="backlog-select"
                    value={milestoneId}
                    onChange={(e) => setMilestoneId(e.target.value)}
                  >
                    <option value="">{t('backlog.createStory.backlogOption')}</option>
                    {milestones.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {error && (
                <p id="backlog-create-error" role="alert" className="backlog-field-error">
                  {error}
                </p>
              )}
            </div>

            <div className="backlog-dialog-footer">
              <button type="button" className="backlog-btn" onClick={resetAndClose}>
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="backlog-btn backlog-btn-primary"
                disabled={submitting}
              >
                {mode === 'single'
                  ? t('backlog.createStory.submitSingle')
                  : t('backlog.createStory.submitBulk')}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
