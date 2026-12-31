import { AlertTriangle, Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './Button';
import { cn } from './cn';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './Dialog';
import { Icon } from './Icon';

export type OccConflictResolutionChoice = 'local' | 'server';

export interface OccConflictField {
  key: string;
  label: string;
  localValue: unknown;
  serverValue: unknown;
}

export interface OccConflictDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resourceLabel: string;
  localVersion?: number;
  serverVersion?: number;
  conflicts: OccConflictField[];
  onResolve: (resolved: Record<string, unknown>) => void;
}

function formatConflictValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function OccConflictDialog({
  open,
  onOpenChange,
  resourceLabel,
  localVersion,
  serverVersion,
  conflicts,
  onResolve,
}: OccConflictDialogProps) {
  const [choices, setChoices] = useState<Record<string, OccConflictResolutionChoice>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const defaults: Record<string, OccConflictResolutionChoice> = {};
    for (const conflict of conflicts) {
      defaults[conflict.key] = 'local';
    }
    setChoices(defaults);
    setCopiedKey(null);
  }, [open, conflicts]);

  const handleCopyDraft = async (field: OccConflictField) => {
    const text = formatConflictValue(field.localValue);
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard API may be unavailable in headless or restricted contexts.
    }
    setCopiedKey(field.key);
  };

  const handleApply = () => {
    const resolved: Record<string, unknown> = {};
    for (const field of conflicts) {
      const choice = choices[field.key] ?? 'local';
      resolved[field.key] = choice === 'server' ? field.serverValue : field.localValue;
    }
    onResolve(resolved);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" aria-describedby="occ-conflict-description">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon
              icon={AlertTriangle}
              size={18}
              textWeight={600}
              className="text-[var(--color-warning-text)]"
            />
            <span>Resolve version conflict</span>
          </DialogTitle>
          <DialogDescription id="occ-conflict-description">
            <span>{resourceLabel} was updated elsewhere while you were editing.</span>
            {localVersion !== undefined && serverVersion !== undefined ? (
              <span className="tabular-nums ms-1 text-[var(--text-muted)]">
                (local v{localVersion} vs server v{serverVersion})
              </span>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-4">
          {conflicts.map((field) => {
            const selected = choices[field.key] ?? 'local';
            return (
              <section
                key={field.key}
                data-conflict-field={field.key}
                className="surface-bordered rounded-[var(--radius-card-sm)] bg-[var(--surface-card)] p-3"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                    {field.label}
                  </h3>
                  <Button
                    size="sm"
                    variant="ghost"
                    leadingIcon={
                      <Icon
                        icon={copiedKey === field.key ? Check : Copy}
                        size={13}
                        textWeight={500}
                      />
                    }
                    onClick={() => void handleCopyDraft(field)}
                  >
                    {copiedKey === field.key ? 'Copied' : 'Copy draft'}
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <button
                    type="button"
                    data-choice="local"
                    aria-pressed={selected === 'local'}
                    onClick={() => setChoices((prev) => ({ ...prev, [field.key]: 'local' }))}
                    className={cn(
                      'flex flex-col gap-1.5 rounded-[var(--radius-control)] border p-2.5 text-start transition-colors duration-[var(--duration-hover)]',
                      selected === 'local'
                        ? 'border-[var(--color-accent-solid)] bg-[var(--diff-local-bg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]'
                    )}
                  >
                    <span className="flex items-center justify-between gap-2 text-[0.75rem] font-semibold text-[var(--diff-local-text)]">
                      <span>Keep local (Yours)</span>
                      {selected === 'local' ? <Icon icon={Check} size={13} textWeight={600} /> : null}
                    </span>
                    <pre className="m-0 max-h-36 overflow-auto whitespace-pre-wrap break-words font-mono text-[0.75rem] leading-[1.4] text-[var(--text-primary)] scroll-contain">
                      {formatConflictValue(field.localValue)}
                    </pre>
                  </button>

                  <button
                    type="button"
                    data-choice="server"
                    aria-pressed={selected === 'server'}
                    onClick={() => setChoices((prev) => ({ ...prev, [field.key]: 'server' }))}
                    className={cn(
                      'flex flex-col gap-1.5 rounded-[var(--radius-control)] border p-2.5 text-start transition-colors duration-[var(--duration-hover)]',
                      selected === 'server'
                        ? 'border-[var(--color-warning-solid)] bg-[var(--diff-server-bg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]'
                    )}
                  >
                    <span className="flex items-center justify-between gap-2 text-[0.75rem] font-semibold text-[var(--diff-server-text)]">
                      <span>Use server (Theirs)</span>
                      {selected === 'server' ? <Icon icon={Check} size={13} textWeight={600} /> : null}
                    </span>
                    <pre className="m-0 max-h-36 overflow-auto whitespace-pre-wrap break-words font-mono text-[0.75rem] leading-[1.4] text-[var(--text-primary)] scroll-contain">
                      {formatConflictValue(field.serverValue)}
                    </pre>
                  </button>
                </div>
              </section>
            );
          })}
        </DialogBody>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleApply}>
            Apply resolution
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
