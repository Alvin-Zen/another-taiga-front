import { useCallback, useEffect, useRef, useState } from 'react';
import { shouldApplyServerEpoch } from './capacity';
import type { BulkOrderItem } from './types';

export interface BulkOrderErrorContext {
  milestoneId: number | null;
  items: BulkOrderItem[];
  epoch: number;
}

export interface UseDebouncedBulkOrderOptions {
  delayMs?: number;
  onCommit?: (
    milestoneId: number | null,
    items: BulkOrderItem[],
    clientEpoch: number
  ) => Promise<void> | void;
  onError?: (error: unknown, context: BulkOrderErrorContext) => void;
  onStaleResponseIgnored?: (responseEpoch: number, latestEpoch: number) => void;
}

interface PendingBucket {
  milestoneId: number | null;
  items: BulkOrderItem[];
  epoch: number;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Coalesces rapid single/multi-select drag reorders and cross-sprint moves into
 * per-bucket debounced `bulk_update_backlog_order` requests tagged with a monotonic `clientEpoch`.
 */
export function useDebouncedBulkOrder({
  delayMs = 200,
  onCommit,
  onError,
  onStaleResponseIgnored,
}: UseDebouncedBulkOrderOptions) {
  const latestEpochRef = useRef(0);
  const latestEpochPerBucketRef = useRef<Map<number | null, number>>(new Map());
  const bucketsRef = useRef<Map<number | null, PendingBucket>>(new Map());
  const inFlightCountRef = useRef(0);
  const [isPending, setIsPending] = useState(false);

  const syncPendingState = useCallback(() => {
    setIsPending(bucketsRef.current.size > 0 || inFlightCountRef.current > 0);
  }, []);

  const flushBucket = useCallback(
    (bucketKey: number | null) => {
      const payload = bucketsRef.current.get(bucketKey);
      if (!payload) {
        syncPendingState();
        return;
      }
      clearTimeout(payload.timer);
      bucketsRef.current.delete(bucketKey);

      if (!onCommit) {
        syncPendingState();
        return;
      }

      const { milestoneId, items, epoch } = payload;
      inFlightCountRef.current += 1;
      syncPendingState();

      let commitResult: Promise<void> | void;
      try {
        commitResult = onCommit(milestoneId, items, epoch);
      } catch (error: unknown) {
        onError?.(error, { milestoneId, items, epoch });
        inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
        syncPendingState();
        return;
      }

      Promise.resolve(commitResult)
        .then(() => {
          const latestForBucket =
            latestEpochPerBucketRef.current.get(milestoneId) ?? epoch;
          if (!shouldApplyServerEpoch(epoch, latestForBucket)) {
            onStaleResponseIgnored?.(epoch, latestForBucket);
          }
        })
        .catch((error: unknown) => {
          onError?.(error, { milestoneId, items, epoch });
        })
        .finally(() => {
          inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
          syncPendingState();
        });
    },
    [onCommit, onError, onStaleResponseIgnored, syncPendingState]
  );

  const flush = useCallback(
    (milestoneId?: number | null) => {
      if (milestoneId !== undefined) {
        flushBucket(milestoneId);
        return;
      }
      const keys = Array.from(bucketsRef.current.keys());
      for (const key of keys) {
        flushBucket(key);
      }
    },
    [flushBucket]
  );

  const scheduleReorder = useCallback(
    (milestoneId: number | null, items: BulkOrderItem[]) => {
      latestEpochRef.current += 1;
      const epoch = latestEpochRef.current;
      latestEpochPerBucketRef.current.set(milestoneId, epoch);

      const existing = bucketsRef.current.get(milestoneId);
      if (existing) {
        clearTimeout(existing.timer);
      }

      const timer = setTimeout(() => {
        flushBucket(milestoneId);
      }, delayMs);

      bucketsRef.current.set(milestoneId, { milestoneId, items, epoch, timer });
      syncPendingState();

      return epoch;
    },
    [delayMs, flushBucket, syncPendingState]
  );

  useEffect(() => {
    const buckets = bucketsRef.current;
    return () => {
      for (const bucket of buckets.values()) {
        clearTimeout(bucket.timer);
      }
      buckets.clear();
    };
  }, []);

  return {
    scheduleReorder,
    flush,
    isPending,
    latestEpochRef,
  };
}
