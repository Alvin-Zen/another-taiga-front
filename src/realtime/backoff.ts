/**
 * Bounded exponential backoff with jitter for `taiga-events` reconnects.
 *
 * Follows ADR-0001 §3:
 *   `min(base * 2^attempt, maxDelayMs) * (minJitterFactor + (1 - minJitterFactor) * rng())`
 *
 * Defaults to `maxDelayMs = 60_000` and `minJitterFactor = 0.5` so retries stay
 * bounded, decorrelated across tabs, and free of zero-delay reconnect storms.
 */
export interface BackoffOptions {
  maxDelayMs?: number;
  minJitterFactor?: number;
  rng?: () => number;
}

export const DEFAULT_MAX_RECONNECT_DELAY_MS = 60_000;
export const DEFAULT_MIN_JITTER_FACTOR = 0.5;

export function computeReconnectDelayMs(
  attempt: number,
  baseIntervalMs: number,
  options: BackoffOptions = {}
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const safeBase = Math.max(1, baseIntervalMs);
  const maxDelayMs = Math.max(safeBase, options.maxDelayMs ?? DEFAULT_MAX_RECONNECT_DELAY_MS);
  const minFactor = Math.min(1, Math.max(0, options.minJitterFactor ?? DEFAULT_MIN_JITTER_FACTOR));
  const rng = options.rng ?? Math.random;
  const sample = Math.min(1, Math.max(0, rng()));

  const cappedExponent = Math.min(safeBase * 2 ** safeAttempt, maxDelayMs);
  const jitterMultiplier = minFactor + (1 - minFactor) * sample;

  return Math.round(cappedExponent * jitterMultiplier);
}
