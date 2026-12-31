import { CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isEditableTarget } from '../command-palette/activeStoryTarget';
import {
  MarkdownEditor,
  OccConflictError,
  StoryDetailPage,
  StoryDetailPanel,
  buildMarkdownAttachmentSyntax,
  buildStoryMentionSource,
  buildStoryPatch,
  computeThreeWayDiff,
  isOccConflictResponse,
  sanitizePreviewUrl,
  validateAttachmentFile,
  type StoryDetail,
  type StoryDetailAdapter,
  type StoryProjectMetadata,
} from './index';

afterEach(() => {
  cleanup();
});

const COMPLEX_LOSSLESS_MARKDOWN = [
  '# Spec   ',
  '',
  '',
  '* item one with trailing spaces   ',
  '+ mixed marker two',
  '-   extra spaces after hyphen',
  '',
  '| Col A   |   Col B |',
  '| :---    |    ---: |',
  '| 1       |     200 |',
  '',
  '<div class="legacy-note">inline HTML stays untouched</div>',
  '',
  '```ts',
  'const keep = "exact bytes";',
  '```',
  '',
  'Ending line with CRLF',
].join('\r\n');

const SAMPLE_METADATA: StoryProjectMetadata = {
  statuses: [
    { id: 1, name: 'New' },
    { id: 2, name: 'In progress' },
    { id: 3, name: 'Done', isClosed: true },
  ],
  members: [
    { id: 10, username: 'alice', fullName: 'Alice Lin', avatarUrl: null },
    { id: 11, username: 'bob', fullName: 'Bob Chen', avatarUrl: null },
  ],
  roles: [
    { id: 100, name: 'Frontend', computable: true },
    { id: 101, name: 'Backend', computable: true },
    { id: 102, name: 'Observer', computable: false },
  ],
  points: [
    { id: 1, name: '1', value: 1 },
    { id: 2, name: '2', value: 2 },
    { id: 3, name: '3', value: 3 },
    { id: 5, name: '5', value: 5 },
  ],
  sprints: [
    { id: 50, name: 'Sprint 14' },
    { id: 51, name: 'Sprint 15' },
  ],
  swimlanes: [
    { id: 20, name: 'Core UI' },
    { id: 21, name: 'Platform' },
  ],
  references: [
    { ref: 14, subject: 'Lossless Markdown editor', kind: 'us' },
    { ref: 15, subject: 'Epics & RTL polish', kind: 'us' },
  ],
};

function makeStory(overrides: Partial<StoryDetail> = {}): StoryDetail {
  return {
    id: 488,
    ref: 14,
    projectId: 3,
    projectSlug: 'another-taiga-front',
    subject: 'Lossless Markdown editor',
    description: COMPLEX_LOSSLESS_MARKDOWN,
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
    comments: [
      {
        id: 'c-1',
        author: { id: 11, username: 'bob', fullName: 'Bob Chen', avatarUrl: null },
        body: 'Keep original CRLF and table alignment intact.',
        createdAt: '2026-12-31T10:00:00Z',
      },
    ],
    attachments: [],
    ...overrides,
  };
}

function makeAdapter(overrides: Partial<StoryDetailAdapter> = {}): StoryDetailAdapter {
  return {
    patchStory: vi.fn(async (story, _base, patch) => ({
      story: {
        ...story,
        ...patch,
        version: story.version + 1,
      },
      rebasedFields: [],
    })),
    uploadAttachment: vi.fn(async (_projectId, _storyId, file) => ({
      id: 77,
      name: file.name,
      url: `https://media.example.com/${file.name}`,
      size: file.size,
    })),
    createTask: vi.fn(async (_projectId, _storyId, subject) => ({
      id: 902,
      ref: 102,
      subject,
      statusId: 1,
      statusName: 'New',
      isClosed: false,
      assignedTo: null,
      version: 1,
    })),
    toggleTask: vi.fn(async (task, isClosed) => ({
      ...task,
      isClosed,
      version: task.version + 1,
    })),
    addComment: vi.fn(async (_story, body) => ({
      id: 'c-2',
      author: { id: 10, username: 'alice', fullName: 'Alice Lin', avatarUrl: null },
      body,
      createdAt: '2026-12-31T11:00:00Z',
    })),
    ...overrides,
  };
}

describe('Lossless Markdown invariant', () => {
  it('omits description from patch when unchanged and preserves complex bytes', () => {
    const base = makeStory();
    const unchangedDraft = makeStory();
    expect(buildStoryPatch(base, unchangedDraft)).toEqual({});

    const titleOnlyDraft = makeStory({ subject: 'Updated title' });
    const patch = buildStoryPatch(base, titleOnlyDraft);
    expect(patch).toEqual({ subject: 'Updated title' });
    expect('description' in patch).toBe(false);
    expect(base.description).toBe(COMPLEX_LOSSLESS_MARKDOWN);
  });

  it('does not mutate complex Markdown on open -> save or open -> cancel', async () => {
    const story = makeStory();
    const adapter = makeAdapter();

    render(
      <StoryDetailPanel
        projectId={3}
        usRef={14}
        mode="dock"
        story={story}
        metadata={SAMPLE_METADATA}
        adapter={adapter}
      />
    );

    // Save without editing -> no PATCH emitted, description stays byte-identical
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(adapter.patchStory).not.toHaveBeenCalled();
    expect(screen.getByText('No changes to save.')).toBeInTheDocument();

    // Edit title only -> PATCH omits description completely
    const titleInput = screen.getByLabelText('Story title');
    fireEvent.change(titleInput, { target: { value: 'Renamed story' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(adapter.patchStory).toHaveBeenCalledTimes(1);
    });
    const sentPatch = vi.mocked(adapter.patchStory).mock.calls[0]?.[2];
    expect(sentPatch).toEqual({ subject: 'Renamed story' });
    expect('description' in (sentPatch ?? {})).toBe(false);

    // Cancel after editing title restores original snapshot without mutating description
    fireEvent.change(titleInput, { target: { value: 'Temporary title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect((titleInput as HTMLTextAreaElement).value).toBe('Renamed story');
  });

  it('marks .cm-editor editable for global shortcut bypass', () => {
    const onChange = vi.fn();
    render(
      <MarkdownEditor
        value="Hello world"
        onChange={onChange}
        references={SAMPLE_METADATA.references}
        members={SAMPLE_METADATA.members}
      />
    );

    const cmContent = screen.getByTestId('story-markdown-input');
    expect(cmContent.closest('.cm-editor')).not.toBeNull();
    expect(isEditableTarget(cmContent)).toBe(true);
  });
});

describe('Safe GFM preview & sanitization', () => {
  it('blocks javascript:, vbscript:, and data: URLs while allowing safe links', () => {
    expect(sanitizePreviewUrl('javascript:alert(1)', 'link')).toBe('');
    expect(sanitizePreviewUrl('vbscript:msgbox(1)', 'link')).toBe('');
    expect(sanitizePreviewUrl('data:text/html,<script>alert(1)</script>', 'link')).toBe('');
    expect(sanitizePreviewUrl('https://example.com/docs', 'link')).toBe('https://example.com/docs');
    expect(sanitizePreviewUrl('/project/demo/us/14', 'link')).toBe('/project/demo/us/14');
    expect(sanitizePreviewUrl('mailto:team@example.com', 'link')).toBe('mailto:team@example.com');
  });

  it('renders GFM tables safely and neutralizes dangerous links and raw HTML', () => {
    const dangerousMd = [
      '[Click me](javascript:alert(1))',
      '',
      '<img src=x onerror=alert(1)>',
      '',
      '| Name | Count |',
      '| --- | --- |',
      '| Tasks | 3 |',
    ].join('\n');

    render(
      <MarkdownEditor
        value={dangerousMd}
        onChange={() => {}}
        defaultViewMode="preview"
      />
    );

    const preview = screen.getByTestId('story-markdown-preview');
    expect(preview.querySelector('a')).toBeNull();
    expect(preview.querySelector('img')).toBeNull();
    expect(within(preview).getByText('Tasks')).toBeInTheDocument();
    expect(within(preview).getByText('3')).toBeInTheDocument();
  });
});

describe('Attachment validation & autocomplete', () => {
  it('validates maxUploadFileSize and rejects empty or oversized files with actionable copy', () => {
    const emptyCheck = validateAttachmentFile(
      { name: 'empty.png', size: 0, type: 'image/png' },
      1024
    );
    expect(emptyCheck.ok).toBe(false);
    expect(emptyCheck.error).toContain('empty');

    const tooLargeCheck = validateAttachmentFile(
      { name: 'mockup.png', size: 2 * 1024 * 1024, type: 'image/png' },
      1024 * 1024
    );
    expect(tooLargeCheck.ok).toBe(false);
    expect(tooLargeCheck.error).toContain('2.0 MB');
    expect(tooLargeCheck.error).toContain('1.0 MB');

    const okCheck = validateAttachmentFile(
      { name: 'diagram.png', size: 512, type: 'image/png' },
      1024
    );
    expect(okCheck.ok).toBe(true);
    expect(buildMarkdownAttachmentSyntax('diagram.png', 'https://cdn.test/diagram.png', true)).toBe(
      '![diagram](https://cdn.test/diagram.png)'
    );
  });

  it('shows inline error when pasted/selected file exceeds maxUploadFileSize', async () => {
    const uploadAttachment = vi.fn();
    render(
      <MarkdownEditor
        value=""
        onChange={() => {}}
        maxUploadFileSize={100}
        onUploadAttachment={uploadAttachment}
      />
    );

    const fileInput = screen.getByLabelText('Choose attachment file');
    const oversized = new File([new Uint8Array(256)], 'big.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [oversized] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('exceeds the 100 B upload limit');
    });
    expect(uploadAttachment).not.toHaveBeenCalled();
  });

  it('provides #ref and @username autocomplete options', () => {
    const source = buildStoryMentionSource(
      SAMPLE_METADATA.references ?? [],
      SAMPLE_METADATA.members
    );

    const refState = EditorState.create({ doc: 'See #1' });
    const refResult = source(new CompletionContext(refState, refState.doc.length, true));
    expect(refResult?.options.map((o) => o.label)).toEqual(['#14', '#15']);

    const userState = EditorState.create({ doc: 'Ping @a' });
    const userResult = source(new CompletionContext(userState, userState.doc.length, true));
    expect(userResult?.options.map((o) => o.label)).toEqual(['@alice', '@bob']);
  });
});

describe('3-way OCC detection & visual diff resolution', () => {
  it('detects Taiga HTTP 400 version error as well as 409/412', () => {
    expect(isOccConflictResponse(400, { version: ['Version mismatch'] })).toBe(true);
    expect(isOccConflictResponse(400, { subject: ['Required'] })).toBe(false);
    expect(isOccConflictResponse(409, null)).toBe(true);
    expect(isOccConflictResponse(412, null)).toBe(true);
  });

  it('distinguishes disjoint-field rebase from same-field conflict', () => {
    const base = makeStory({ version: 7, subject: 'Alpha', statusId: 1 });
    const latestDisjoint = makeStory({ version: 8, subject: 'Alpha', statusId: 2 });
    const disjointDiff = computeThreeWayDiff(base, { subject: 'Beta' }, latestDisjoint);
    expect(disjointDiff.overlappingKeys).toEqual([]);
    expect(disjointDiff.serverChangedKeys).toEqual(['statusId']);

    const latestOverlap = makeStory({ version: 8, subject: 'Server title', statusId: 1 });
    const overlapDiff = computeThreeWayDiff(base, { subject: 'Local title' }, latestOverlap);
    expect(overlapDiff.overlappingKeys).toEqual(['subject']);
  });

  it('shows non-blocking notice on silent disjoint-field auto-rebase', async () => {
    const story = makeStory();
    const adapter = makeAdapter({
      patchStory: vi.fn(async (current, _base, patch) => ({
        story: { ...current, ...patch, statusId: 2, version: current.version + 1 },
        rebasedFields: ['Status'],
      })),
    });

    render(
      <StoryDetailPanel
        projectId={3}
        usRef={14}
        mode="dock"
        story={story}
        metadata={SAMPLE_METADATA}
        adapter={adapter}
      />
    );

    fireEvent.change(screen.getByLabelText('Story title'), {
      target: { value: 'Local renamed title' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'Saved changes after syncing latest updates to Status.'
      );
    });
  });

  it('opens OccConflictDialog on same-field conflict and applies chosen side', async () => {
    const base = makeStory({ subject: 'Original title', version: 7 });
    const latestServer = makeStory({ subject: 'Server title', version: 8 });

    const patchStory = vi
      .fn<StoryDetailAdapter['patchStory']>()
      .mockRejectedValueOnce(
        new OccConflictError({
          resourceLabel: 'US-#14',
          baseSnapshot: base,
          localPatch: { subject: 'My local title' },
          latestServer,
          overlappingKeys: ['subject'],
        })
      )
      .mockResolvedValueOnce({
        story: { ...latestServer, subject: 'My local title', version: 9 },
        rebasedFields: [],
      });

    const adapter = makeAdapter({ patchStory });

    render(
      <StoryDetailPage
        projectId={3}
        projectSlug="another-taiga-front"
        usRef={14}
        story={base}
        metadata={SAMPLE_METADATA}
        adapter={adapter}
      />
    );

    fireEvent.change(screen.getByLabelText('Story title'), {
      target: { value: 'My local title' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Resolve version conflict')).toBeInTheDocument();
    expect(within(dialog).getByText('My local title')).toBeInTheDocument();
    expect(within(dialog).getByText('Server title')).toBeInTheDocument();

    // Keep local (Yours) and apply resolution
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply resolution' }));

    await waitFor(() => {
      expect(patchStory).toHaveBeenCalledTimes(2);
    });
    expect(patchStory.mock.calls[1]?.[0].version).toBe(8);
    expect(patchStory.mock.calls[1]?.[2]).toEqual({ subject: 'My local title' });
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Conflict resolved and saved (v9).');
    });
  });

  it('supports adding tasks, toggling tasks, and posting comments', async () => {
    const adapter = makeAdapter();
    render(
      <StoryDetailPanel
        projectId={3}
        usRef={14}
        mode="page"
        story={makeStory()}
        metadata={SAMPLE_METADATA}
        adapter={adapter}
      />
    );

    fireEvent.change(screen.getByLabelText('New task title'), {
      target: { value: 'Add OCC unit tests' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() => {
      expect(screen.getByText('Add OCC unit tests')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Complete task #101' }));
    await waitFor(() => {
      expect(adapter.toggleTask).toHaveBeenCalledTimes(1);
    });

    fireEvent.change(screen.getByLabelText('New comment'), {
      target: { value: 'Looks ready for review.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));

    await waitFor(() => {
      expect(screen.getByText('Looks ready for review.')).toBeInTheDocument();
    });
  });
});
