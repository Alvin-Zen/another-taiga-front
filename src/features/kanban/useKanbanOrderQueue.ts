import { useCallback, useEffect, useRef } from 'react';
import { getCellKey } from './kanbanUtils';
import type { BulkKanbanOrderPayload } from './types';

export interface UseKanbanOrderQueueOptions {
  projectId: number;
  debounceMs?: number;
  onBulkUpdateOrder?: (payload: BulkKanbanOrderPayload) => Promise<void> | void;
  onCommit?: (payload: BulkKanbanOrderPayload) => void;
  onStaleResponseIgnored?: (epoch: number) => void;
  onRollback?: (error: unknown, payload: BulkKanbanOrderPayload) => void;
}

interface PendingBatch {
  cellKey: string;
  statusId: number;
  swimlaneId: number | null;
  bulkStories: number[];
  clientEpoch: number;
}

/**
 * Debounced coalescing queue for `bulk_update_kanban_order`.
 *
 * - Coalesces rapid consecutive moves targeting the same `(swimlaneId, statusId)` cell
 *   into a single debounced full-column ordered `bulkStories` request.
 * - Tracks `clientEpoch` per cell so concurrent cross-cell failures are never masked
 *   by unrelated cells succeeding, while late out-of-order responses for the same cell
 *   are ignored safely.
 */
export function useKanbanOrderQueue({
  projectId,
  debounceMs = 300,
  onBulkUpdateOrder,
  onCommit,
  onStaleResponseIgnored,
  onRollback,
}: UseKanbanOrderQueueOptions) {
  const epochRef = useRef(0);
  const latestEnqueuedEpochByCellRef = useRef<Map<string, number>>(new Map());
  const latestCommittedEpochByCellRef = useRef<Map<string, number>>(new Map());
  const pendingByCellRef = useRef<Map<string, PendingBatch>>(new Map());
  const inFlightCountRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onBulkUpdateRef = useRef(onBulkUpdateOrder);
  const onCommitRef = useRef(onCommit);
  const onStaleRef = useRef(onStaleResponseIgnored);
  const onRollbackRef = useRef(onRollback);

  useEffect(() => {
    onBulkUpdateRef.current = onBulkUpdateOrder;
    onCommitRef.current = onCommit;
    onStaleRef.current = onStaleResponseIgnored;
    onRollbackRef.current = onRollback;
  }, [onBulkUpdateOrder, onCommit, onStaleResponseIgnored, onRollback]);

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const handler = onBulkUpdateRef.current;
    if (!handler || pendingByCellRef.current.size === 0) {
      pendingByCellRef.current.clear();
      return;
    }

    const batches = Array.from(pendingByCellRef.current.values());
    pendingByCellRef.current.clear();

    for (const batch of batches) {
      const payload: BulkKanbanOrderPayload = {
        projectId,
        statusId: batch.statusId,
        swimlaneId: batch.swimlaneId,
        bulkStories: batch.bulkStories,
        clientEpoch: batch.clientEpoch,
      };

      inFlightCountRef.current += 1;
      void Promise.resolve()
        .then(() => handler(payload))
        .then(() => {
          const latestCommitted = latestCommittedEpochByCellRef.current.get(batch.cellKey) ?? 0;
          if (batch.clientEpoch < latestCommitted) {
            onStaleRef.current?.(batch.clientEpoch);
            return;
          }
          latestCommittedEpochByCellRef.current.set(batch.cellKey, batch.clientEpoch);
          onCommitRef.current?.(payload);
        })
        .catch((error: unknown) => {
          const latestEnqueued = latestEnqueuedEpochByCellRef.current.get(batch.cellKey) ?? 0;
          if (batch.clientEpoch < latestEnqueued) {
            // A newer optimistic intent for the same cell already superseded this failed batch.
            onStaleRef.current?.(batch.clientEpoch);
            return;
          }
          onRollbackRef.current?.(error, payload);
        })
        .finally(() => {
          inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
        });
    }
  }, [projectId]);

  const enqueue = useCallback(
    (entry: {
      statusId: number;
      swimlaneId: number | null;
      bulkStories: number[];
    }): number => {
      const nextEpoch = epochRef.current + 1;
      epochRef.current = nextEpoch;

      const cellKey = getCellKey(entry.swimlaneId, entry.statusId);
      latestEnqueuedEpochByCellRef.current.set(cellKey, nextEpoch);
      pendingByCellRef.current.set(cellKey, {
        cellKey,
        statusId: entry.statusId,
        swimlaneId: entry.swimlaneId,
        bulkStories: entry.bulkStories,
        clientEpoch: nextEpoch,
      });

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(flush, debounceMs);

      return nextEpoch;
    },
    [debounceMs, flush]
  );

  const getCurrentEpoch = useCallback(() => epochRef.current, []);
  const hasPendingActivity = useCallback(
    () => pendingByCellRef.current.size > 0 || inFlightCountRef.current > 0,
    []
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return { enqueue, flush, getCurrentEpoch, hasPendingActivity };
}
