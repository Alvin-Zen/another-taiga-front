// @vitest-environment node
import { HTTPError, type NormalizedOptions } from 'ky';
import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';
import {
  OccConflictError,
  computeThreeWayFieldDiff,
  deepEqual,
  executeWithOccRebase,
  hasOccVersionError,
} from './occ';

function makeHttpError(status: number, body: unknown): HTTPError {
  const response = new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
  const request = new Request('https://taiga.example.com/api/v1/userstories/42', {
    method: 'PATCH',
  });
  return new HTTPError(response, request, {} as NormalizedOptions);
}

describe('HTTP 400 body.version 3-way OCC interceptor', () => {
  it('detects Taiga 6 version OCC payloads cleanly', () => {
    expect(hasOccVersionError({ version: ["Version doesn't match the current one"] })).toBe(true);
    expect(hasOccVersionError({ version: 'Conflict' })).toBe(true);
    expect(hasOccVersionError({ _error_message: 'Wrong version number' })).toBe(true);
    expect(hasOccVersionError({ subject: ['This field is required.'] })).toBe(false);
    expect(hasOccVersionError(null)).toBe(false);
  });

  it('deepEqual handles nested objects, arrays, and cycles', () => {
    expect(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(deepEqual({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(deepEqual(Number.NaN, Number.NaN)).toBe(true);

    const cyclicA: Record<string, unknown> = { x: 1 };
    cyclicA.self = cyclicA;
    const cyclicB: Record<string, unknown> = { x: 1 };
    cyclicB.self = cyclicB;
    expect(deepEqual(cyclicA, cyclicB)).toBe(true);
  });

  it('computes disjoint vs overlapping 3-way field diffs ignoring version key', () => {
    const base = { version: 3, subject: 'Old', description: 'Base desc', tags: ['a'] };
    const latest = { version: 4, subject: 'Server title', description: 'Base desc', tags: ['a'] };
    const disjointPatch = { version: 3, description: 'Local desc' };
    const overlappingPatch = { version: 3, subject: 'Local title' };

    expect(computeThreeWayFieldDiff(base, disjointPatch, latest)).toEqual({
      serverChangedKeys: ['subject'],
      localChangedKeys: ['description'],
      overlappingKeys: [],
    });

    expect(computeThreeWayFieldDiff(base, overlappingPatch, latest)).toEqual({
      serverChangedKeys: ['subject'],
      localChangedKeys: ['subject'],
      overlappingKeys: ['subject'],
    });
  });

  it('silently rebases and retries once when HTTP 400 version diff has disjoint fields', async () => {
    const baseSnapshot = { version: 5, subject: 'Original', status: 1, description: 'Desc' };
    const localPatch = { version: 5, description: 'Edited locally' };
    const latestServer = { version: 6, subject: 'Renamed remotely', status: 2, description: 'Desc' };

    const sendPatch = vi
      .fn()
      .mockRejectedValueOnce(makeHttpError(400, { version: ["Version doesn't match"] }))
      .mockResolvedValueOnce({ ...latestServer, description: 'Edited locally', version: 7 });
    const fetchLatest = vi.fn(async () => latestServer);
    const onAutoRebase = vi.fn();

    const result = await executeWithOccRebase({
      resource: 'userstory#42',
      baseSnapshot,
      localPatch,
      sendPatch,
      fetchLatest,
      onAutoRebase,
    });

    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(sendPatch).toHaveBeenCalledTimes(2);
    expect(sendPatch).toHaveBeenNthCalledWith(2, { version: 6, description: 'Edited locally' });
    expect(onAutoRebase).toHaveBeenCalledTimes(1);
    expect(result.version).toBe(7);
  });

  it('throws OccConflictError with field diff when both local and server edited the same field', async () => {
    const baseSnapshot = { version: 5, subject: 'Original', description: 'Base desc' };
    const localPatch = { version: 5, subject: 'Local subject' };
    const latestServer = { version: 6, subject: 'Server subject', description: 'Base desc' };

    const sendPatch = vi
      .fn()
      .mockRejectedValueOnce(makeHttpError(400, { version: ["Version doesn't match"] }));
    const fetchLatest = vi.fn(async () => latestServer);

    let caught: unknown;
    try {
      await executeWithOccRebase({
        resource: 'userstory#42',
        baseSnapshot,
        localPatch,
        sendPatch,
        fetchLatest,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(OccConflictError);
    const occError = caught as OccConflictError<typeof baseSnapshot>;
    expect(occError.resource).toBe('userstory#42');
    expect(occError.overlappingKeys).toEqual(['subject']);
    expect(occError.localVersion).toBe(5);
    expect(occError.serverVersion).toBe(6);
    expect(occError.fields).toEqual([
      {
        key: 'subject',
        baseValue: 'Original',
        localValue: 'Local subject',
        serverValue: 'Server subject',
      },
    ]);
    expect(sendPatch).toHaveBeenCalledTimes(1);
  });

  it('supports defensive HTTP 409 and 412 conflict status codes', async () => {
    const baseSnapshot = { version: 1, subject: 'A' };
    const latestServer = { version: 2, subject: 'B' };

    for (const status of [409, 412]) {
      const sendPatch = vi.fn().mockRejectedValueOnce(makeHttpError(status, {}));
      const fetchLatest = vi.fn(async () => latestServer);

      await expect(
        executeWithOccRebase({
          resource: 'task#1',
          baseSnapshot,
          localPatch: { version: 1, subject: 'C' },
          sendPatch,
          fetchLatest,
        })
      ).rejects.toBeInstanceOf(OccConflictError);
    }
  });

  it('rethrows non-OCC HTTP 400 validation errors untouched', async () => {
    const sendPatch = vi
      .fn()
      .mockRejectedValueOnce(makeHttpError(400, { subject: ['This field may not be blank.'] }));
    const fetchLatest = vi.fn();

    await expect(
      executeWithOccRebase({
        resource: 'userstory#42',
        baseSnapshot: { version: 1, subject: 'Ok' },
        localPatch: { version: 1, subject: '' },
        sendPatch,
        fetchLatest,
      })
    ).rejects.toBeInstanceOf(HTTPError);

    expect(fetchLatest).not.toHaveBeenCalled();
  });

  it('stops after one silent rebase retry and throws OccConflictError if retry conflicts again', async () => {
    const baseSnapshot = { version: 1, subject: 'Base', description: 'Base desc' };
    const localPatch = { version: 1, description: 'Local desc' };
    const latest1 = { version: 2, subject: 'Server 1', description: 'Base desc' };
    const latest2 = { version: 3, subject: 'Server 2', description: 'Server desc' };

    const sendPatch = vi
      .fn()
      .mockRejectedValueOnce(makeHttpError(400, { version: ['stale 1'] }))
      .mockRejectedValueOnce(makeHttpError(400, { version: ['stale 2'] }));
    const fetchLatest = vi.fn().mockResolvedValueOnce(latest1).mockResolvedValueOnce(latest2);

    await expect(
      executeWithOccRebase({
        resource: 'userstory#42',
        baseSnapshot,
        localPatch,
        sendPatch,
        fetchLatest,
      })
    ).rejects.toBeInstanceOf(OccConflictError);

    expect(sendPatch).toHaveBeenCalledTimes(2);
    expect(fetchLatest).toHaveBeenCalledTimes(2);
  });

  it('intercepts HTTP 400 body.version thrown by real ky/createApiClient when response body is already consumed', async () => {
    const baseSnapshot = { version: 5, subject: 'Original', status: 1, description: 'Base desc' };
    const latestServer = { version: 6, subject: 'Server title', status: 2, description: 'Base desc' };
    const seenBodies: Array<Record<string, unknown>> = [];

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);

      if (request.method === 'GET' && url.pathname.endsWith('/userstories/42')) {
        return new Response(JSON.stringify(latestServer), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const body = JSON.parse(await request.text()) as Record<string, unknown>;
      seenBodies.push(body);

      if (body.version === 5) {
        return new Response(
          JSON.stringify({ version: ["Version doesn't match the current one"] }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ ...latestServer, ...body, version: 7 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => 'jwt-abc',
      getRefreshToken: () => 'refresh-abc',
      fetchImpl,
    });

    const result = await executeWithOccRebase({
      resource: 'userstory#42',
      baseSnapshot,
      localPatch: { version: 5, subject: 'Original', description: 'Edited locally' },
      sendPatch: (patch) =>
        client.patch('userstories/42', { json: patch }).json<typeof baseSnapshot>(),
      fetchLatest: () => client.get('userstories/42').json<typeof baseSnapshot>(),
    });

    expect(result.version).toBe(7);
    expect(result.subject).toBe('Server title');
    expect(result.description).toBe('Edited locally');
    // Unchanged `subject` from localPatch must not overwrite server's concurrent change.
    expect(seenBodies).toEqual([
      { version: 5, subject: 'Original', description: 'Edited locally' },
      { version: 6, description: 'Edited locally' },
    ]);
  });

  it('rethrows non-OCC HTTP 400 thrown by real ky/createApiClient without fetching latest', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ subject: ['This field may not be blank.'] }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
    );

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => 'jwt-abc',
      getRefreshToken: () => 'refresh-abc',
      fetchImpl,
    });
    const fetchLatest = vi.fn();

    await expect(
      executeWithOccRebase({
        resource: 'userstory#42',
        baseSnapshot: { version: 1, subject: 'Ok' },
        localPatch: { version: 1, subject: '' },
        sendPatch: (patch) =>
          client.patch('userstories/42', { json: patch }).json<{ version: number; subject: string }>(),
        fetchLatest,
      })
    ).rejects.toBeInstanceOf(HTTPError);

    expect(fetchLatest).not.toHaveBeenCalled();
  });

  it('omits unchanged localPatch fields during auto-rebase so concurrent server edits are never overwritten', async () => {
    const baseSnapshot = { version: 10, subject: 'Base Title', status: 1, description: 'Base desc' };
    const localPatch = {
      version: 10,
      subject: 'Base Title', // unchanged locally, sent along with form
      status: 1, // unchanged locally
      description: 'Updated desc', // changed locally
    };
    const latestServer = {
      version: 11,
      subject: 'Server Renamed',
      status: 2,
      description: 'Base desc',
    };

    const sendPatch = vi
      .fn()
      .mockRejectedValueOnce(makeHttpError(400, { version: ['conflict'] }))
      .mockResolvedValueOnce({
        version: 12,
        subject: 'Server Renamed',
        status: 2,
        description: 'Updated desc',
      });
    const fetchLatest = vi.fn(async () => latestServer);
    const onAutoRebase = vi.fn();

    await executeWithOccRebase({
      resource: 'userstory#42',
      baseSnapshot,
      localPatch,
      sendPatch,
      fetchLatest,
      onAutoRebase,
    });

    expect(sendPatch).toHaveBeenNthCalledWith(2, {
      version: 11,
      description: 'Updated desc',
    });
    expect(onAutoRebase).toHaveBeenCalledWith(
      expect.objectContaining({
        rebasedPatch: { version: 11, description: 'Updated desc' },
      })
    );
  });
});
