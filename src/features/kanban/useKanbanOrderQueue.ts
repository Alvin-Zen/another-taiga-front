import { useCallback, useEffect, useRef } from 'react';
import type { BulkKanbanOrderPayload } from './types';

export interface UseKanbanOrderQueueOptions {
  projectId: number;
  debounceMs?: number;
  onBulkUpdateOrder?: (payload: BulkKanbanOrderPayload) => Promise<void> | void;
  onStaleResponseIgnored?: (epoch: number) => void;
  onRollback?: (error: unknown, payload: BulkKanbanOrderPayload) => void;
}

interface PendingBatch {
  statusId: number;
  swimlaneId: number | null;
  bulkStories: number[];
  afterUserstoryId?: number;
  clientEpoch: number;
}

/**
 * Debounced coalescing queue for `bulk_update_kanban_order`.
 *
 * - Coalesces rapid consecutive moves targeting the same `(swimlaneId, statusId)` cell
 *   into a single debounced request.
 * - Assigns a strictly monotonic `clientEpoch` to every enqueue/dispatch so late,
 *   out-of-order responses never cause cards to jump back to stale positions.
 */
export function useKanbanOrderQueue({
  projectId,
  debounceMs = 300,
  onBulkUpdateOrder,
  onStaleResponseIgnored,
  onRollback,
}: UseKanbanOrderQueueOptions) {
  const epochRef = useRef(0);
  const latestCommittedEpochRef = useRef(0);
  const pendingByCellRef = useRef<Map<string, PendingBatch>>(new Map());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onBulkUpdateRef = useRef(onBulkUpdateOrder);
  const onStaleRef = useRef(onStaleResponseIgnored);
  const onRollbackRef = useRef(onRollback);

  useEffect(() => {
    onBulkUpdateRef.current = onBulkUpdateOrder;
    onStaleRef.current = onStaleResponseIgnored;
    onRollbackRef.current = onRollback;
  }, [onBulkUpdateOrder, onStaleResponseIgnored, onRollback]);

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
        afterUserstoryId: batch.afterUserstoryId,
        clientEpoch: batch.clientEpoch,
      };

      void Promise.resolve()
        .then(() => handler(payload))
        .then(() => {
          if (batch.clientEpoch < latestCommittedEpochRef.current) {
            onStaleRef.current?.(batch.clientEpoch);
            return;
          }
          latestCommittedEpochRef.current = batch.clientEpoch;
        })
        .catch((error: unknown) => {
          if (batch.clientEpoch < epochRef.current) {
            // A newer optimistic intent already superseded this failed batch.
            onStaleRef.current?.(batch.clientEpoch);
            return;
          }
          onRollbackRef.current?.(error, payload);
        });
    }
  }, [projectId]);

  const enqueue = useCallback(
    (entry: {
      statusId: number;
      swimlaneId: number | null;
      bulkStories: number[];
      afterUserstoryId?: number;
    }): number => {
      const nextEpoch = epochRef.current + 1;
      epochRef.current = nextEpoch;

      const cellKey = `${entry.swimlaneId ?? 'null'}::${entry.statusId}`;
      pendingByCellRef.current.set(cellKey, {
        statusId: entry.statusId,
        swimlaneId: entry.swimlaneId,
        bulkStories: entry.bulkStories,
        afterUserstoryId: entry.afterUserstoryId,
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

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return { enqueue, flush, getCurrentEpoch };
}
