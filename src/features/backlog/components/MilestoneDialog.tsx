import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { BacklogMilestone, MilestoneInput } from '../types';

export interface MilestoneDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  milestone: BacklogMilestone | null;
  onSave: (input: MilestoneInput, existingId: number | null) => Promise<void> | void;
  onDelete?: (milestoneId: number) => Promise<void> | void;
}

export function MilestoneDialog({
  open,
  onOpenChange,
  milestone,
  onSave,
  onDelete,
}: MilestoneDialogProps) {
  const [name, setName] = useState('');
  const [estimatedStart, setEstimatedStart] = useState('2027-01-01');
  const [estimatedFinish, setEstimatedFinish] = useState('2027-01-14');
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(milestone?.name ?? '');
      setEstimatedStart(milestone?.estimatedStart ?? '2027-01-01');
      setEstimatedFinish(milestone?.estimatedFinish ?? '2027-01-14');
      setClosed(milestone?.closed ?? false);
      setError(null);
    }
  }, [open, milestone]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Sprint name is required.');
      nameInputRef.current?.focus();
      return;
    }
    if (estimatedFinish < estimatedStart) {
      setError('End date must be on or after the start date.');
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
      setError(err instanceof Error ? err.message : 'Unable to save sprint.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!milestone || !onDelete) return;
    setSubmitting(true);
    try {
      await onDelete(milestone.id);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete sprint.');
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
                {milestone ? 'Edit Sprint' : 'New Sprint'}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="backlog-search-clear"
                  style={{ position: 'static' }}
                  aria-label="Close dialog"
                >
                  <X size={16} strokeWidth={1.75} absoluteStrokeWidth aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <div className="backlog-dialog-body">
              <div className="backlog-field">
                <label htmlFor="backlog-sprint-name">Sprint name</label>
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
                  placeholder="e.g. Sprint 4"
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                  gap: '12px',
                }}
              >
                <div className="backlog-field">
                  <label htmlFor="backlog-sprint-start">Start date</label>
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
                  <label htmlFor="backlog-sprint-end">End date</label>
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
                  Mark sprint as closed
                </label>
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
                  type="button"
                  className="backlog-btn backlog-btn-danger"
                  disabled={submitting}
                  onClick={handleDelete}
                >
                  Delete sprint
                </button>
              )}
              <div className="backlog-toolbar-group">
                <button
                  type="button"
                  className="backlog-btn"
                  onClick={() => onOpenChange(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="backlog-btn backlog-btn-primary"
                  disabled={submitting}
                >
                  {milestone ? 'Save sprint' : 'Create sprint'}
                </button>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
