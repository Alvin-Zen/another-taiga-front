import { useCallback, useEffect, useRef, useState } from 'react';
import { shouldApplyServerEpoch } from './capacity';
import type { BulkOrderItem } from './types';

export interface UseDebouncedBulkOrderOptions {
  delayMs?: number;
  onCommit?: (
    milestoneId: number | null,
    items: BulkOrderItem[],
    clientEpoch: number
  ) => Promise<void> | void;
  onStaleResponseIgnored?: (responseEpoch: number, latestEpoch: number) => void;
}

/**
 * Coalesces rapid single/multi-select drag reorders and cross-sprint moves into
 * debounced `bulk_update_backlog_order` requests tagged with a monotonic `clientEpoch`.
 */
export function useDebouncedBulkOrder({
  delayMs = 200,
  onCommit,
  onStaleResponseIgnored,
}: UseDebouncedBulkOrderOptions) {
  const latestEpochRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<{ milestoneId: number | null; items: BulkOrderItem[]; epoch: number } | null>(null);
  const [isPending, setIsPending] = useState(false);

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const payload = pendingRef.current;
    pendingRef.current = null;
    if (!payload || !onCommit) {
      setIsPending(false);
      return;
    }
    const { milestoneId, items, epoch } = payload;
    Promise.resolve(onCommit(milestoneId, items, epoch))
      .then(() => {
        if (!shouldApplyServerEpoch(epoch, latestEpochRef.current)) {
          onStaleResponseIgnored?.(epoch, latestEpochRef.current);
        }
      })
      .finally(() => {
        if (epoch >= latestEpochRef.current) {
          setIsPending(false);
        }
      });
  }, [onCommit, onStaleResponseIgnored]);

  const scheduleReorder = useCallback(
    (milestoneId: number | null, items: BulkOrderItem[]) => {
      latestEpochRef.current += 1;
      const epoch = latestEpochRef.current;
      pendingRef.current = { milestoneId, items, epoch };
      setIsPending(true);

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        flush();
      }, delayMs);

      return epoch;
    },
    [delayMs, flush]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return {
    scheduleReorder,
    flush,
    isPending,
    latestEpochRef,
  };
}
