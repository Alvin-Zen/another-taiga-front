// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTaigaStoryDetailAdapter } from './api';
import { OccConflictError } from './occ';
import type { StoryDetail } from './types';

function makeStory(overrides: Partial<StoryDetail> = {}): StoryDetail {
  return {
    id: 488,
    ref: 14,
    projectId: 3,
    projectSlug: 'another-taiga-front',
    subject: 'Lossless Markdown editor',
    description: 'Line 1\r\nLine 2',
    statusId: 1,
    assignedTo: 10,
    milestoneId: 50,
    swimlaneId: 20,
    points: { '100': 3, '101': 2 },
    tags: ['editor'],
    isBlocked: false,
    blockedNote: '',
    version: 7,
    tasks: [
      {
        id: 901,
        ref: 101,
        subject: 'Wire CodeMirror 6',
        statusId: 1,
        statusName: 'New',
        isClosed: false,
        assignedTo: 10,
        version: 1,
      },
    ],
    comments: [],
    attachments: [],
    ...overrides,
  };
}

function rawStory(overrides: Record<string, unknown> = {}) {
  return {
    id: 488,
    ref: 14,
    project: 3,
    project_extra_info: { slug: 'another-taiga-front' },
    subject: 'Lossless Markdown editor',
    description: 'Line 1\r\nLine 2',
    status: 1,
    assigned_to: 10,
    milestone: 50,
    swimlane: 20,
    points: { '100': 3, '101': 2 },
    tags: [['editor', null]],
    is_blocked: false,
    blocked_note: '',
    version: 7,
    ...overrides,
  };
}

describe('createTaigaStoryDetailAdapter', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('auto-rebases disjoint fields on Taiga HTTP 400 body.version', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: ['Version mismatch'] }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(rawStory({ status: 2, version: 8 })), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(rawStory({ subject: 'Renamed locally', status: 2, version: 9 })),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    globalThis.fetch = fetchMock;

    const adapter = createTaigaStoryDetailAdapter({
      apiBaseUrl: 'https://taiga.test/api/v1/',
      getAuthToken: () => 'jwt-token',
      defaultClosedTaskStatusId: 3,
      defaultOpenTaskStatusId: 1,
    });

    const base = makeStory({ version: 7, statusId: 1 });
    const result = await adapter.patchStory(base, base, { subject: 'Renamed locally' });
    expect(result.story.version).toBe(9);
    expect(result.story.subject).toBe('Renamed locally');
    expect(result.story.statusId).toBe(2);
    expect(result.rebasedFields).toEqual(['Status']);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('throws OccConflictError on same-field HTTP 400 body.version overlap', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: ['Version mismatch'] }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(rawStory({ subject: 'Server edit', version: 8 })), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    globalThis.fetch = fetchMock;

    const adapter = createTaigaStoryDetailAdapter({
      apiBaseUrl: 'https://taiga.test/api/v1',
      getAuthToken: () => null,
    });

    const base = makeStory({ version: 7, subject: 'Original' });
    await expect(adapter.patchStory(base, base, { subject: 'Local edit' })).rejects.toBeInstanceOf(
      OccConflictError
    );
  });

  it('uploads attachment with Taiga FormData fields', async () => {
    const captured: { body: FormData | null } = { body: null };
    globalThis.fetch = vi.fn<typeof fetch>(async (input, init) => {
      if (init?.body instanceof FormData) {
        captured.body = init.body;
      } else if (input instanceof Request) {
        captured.body = await input.clone().formData();
      }
      return new Response(
        JSON.stringify({ id: 99, name: 'spec.png', url: 'https://media.test/spec.png', size: 12 }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const adapter = createTaigaStoryDetailAdapter({
      apiBaseUrl: 'https://taiga.test/api/v1',
      getAuthToken: () => 'jwt',
    });

    const file = new File(['hello world!'], 'spec.png', { type: 'image/png' });
    const uploaded = await adapter.uploadAttachment(3, 488, file);
    expect(uploaded).toEqual({
      id: 99,
      name: 'spec.png',
      url: 'https://media.test/spec.png',
      size: 12,
    });
    expect(captured.body?.get('project')).toBe('3');
    expect(captured.body?.get('object_id')).toBe('488');
    expect(captured.body?.get('attached_file')).toBeInstanceOf(File);
  });

  it('returns incremented server version from addComment and retries once on 400 version error', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: ['Version mismatch'] }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(rawStory({ version: 8 })), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(rawStory({ version: 9 })), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    globalThis.fetch = fetchMock;

    const adapter = createTaigaStoryDetailAdapter({
      apiBaseUrl: 'https://taiga.test/api/v1',
      getAuthToken: () => 'jwt',
    });

    const res = await adapter.addComment(makeStory({ version: 7 }), 'Follow-up note');
    expect(res.version).toBe(9);
    expect(res.comment.body).toBe('Follow-up note');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('throws descriptive error when toggleTask lacks configured status IDs', async () => {
    const adapter = createTaigaStoryDetailAdapter({
      apiBaseUrl: 'https://taiga.test/api/v1',
      getAuthToken: () => 'jwt',
    });

    await expect(
      adapter.toggleTask(makeStory().tasks[0]!, true)
    ).rejects.toThrow('defaultClosedTaskStatusId');
  });
});
