import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IssueSchema } from '../../api/schemas';
import { I18nProvider } from '../../i18n';
import { IssueDetailPanel } from './components/IssueDetailPanel';
import { IssuesWorkspace } from './components/IssuesWorkspace';
import type { IssueComment, IssueItem, IssuesProject } from './types';

const mockProject: IssuesProject = {
  id: 3,
  slug: 'another-taiga-front',
  name: 'another-taiga-front',
  isIssuesActivated: true,
  statuses: [
    { id: 1, name: 'New', color: '#70728f', isClosed: false },
    { id: 2, name: 'In progress', color: '#40a8e4', isClosed: false },
    { id: 3, name: 'Closed', color: '#a8e440', isClosed: true },
  ],
  types: [
    { id: 10, name: 'Bug', color: '#e44057' },
    { id: 11, name: 'Enhancement', color: '#40e4ce' },
  ],
  priorities: [
    { id: 20, name: 'Normal', color: '#a8e440' },
    { id: 21, name: 'High', color: '#e4a240' },
  ],
  severities: [
    { id: 30, name: 'Normal', color: '#40e47c' },
    { id: 31, name: 'Critical', color: '#d35450' },
  ],
  members: [
    { id: 6, fullName: 'Ethan Zen', photo: null },
    { id: 7, fullName: 'Alex Lin', photo: null },
  ],
  milestones: [{ id: 100, name: 'Phase 2', closed: false }],
  defaultStatusId: 1,
  defaultTypeId: 10,
  defaultPriorityId: 20,
  defaultSeverityId: 30,
};

const mockIssues: IssueItem[] = [
  {
    id: 501,
    ref: 1,
    project: 3,
    subject: 'Login spinner hangs on timeout',
    description: '### Repro\n- Disconnect network\n- Submit login form',
    version: 2,
    statusId: 1,
    statusName: 'New',
    statusColor: '#70728f',
    isClosed: false,
    typeId: 10,
    typeName: 'Bug',
    typeColor: '#e44057',
    priorityId: 21,
    priorityName: 'High',
    priorityColor: '#e4a240',
    severityId: 31,
    severityName: 'Critical',
    severityColor: '#d35450',
    milestoneId: 100,
    assignedToId: 6,
    assignedToName: 'Ethan Zen',
    assignedToPhoto: null,
    ownerName: 'Ethan Zen',
    isBlocked: true,
    blockedNote: 'Waiting on backend timeout config',
    tags: ['auth'],
  },
  {
    id: 502,
    ref: 2,
    project: 3,
    subject: 'Add CSV export to backlog',
    description: '',
    version: 1,
    statusId: 2,
    statusName: 'In progress',
    statusColor: '#40a8e4',
    isClosed: false,
    typeId: 11,
    typeName: 'Enhancement',
    typeColor: '#40e4ce',
    priorityId: 20,
    priorityName: 'Normal',
    priorityColor: '#a8e440',
    severityId: 30,
    severityName: 'Normal',
    severityColor: '#40e47c',
    milestoneId: null,
    assignedToId: null,
    assignedToName: null,
    assignedToPhoto: null,
    ownerName: 'Alex Lin',
    isBlocked: false,
    blockedNote: '',
    tags: [],
  },
];

const mockComments: IssueComment[] = [
  {
    id: 'c-1',
    authorName: 'Alex Lin',
    authorPhoto: null,
    comment: 'Confirmed on `Chrome 131`.',
    createdAt: '2027-01-01T10:00:00Z',
  },
];

function wrap(ui: React.ReactElement, language: 'en' | 'zh-hans' = 'en') {
  return render(<I18nProvider language={language}>{ui}</I18nProvider>);
}

describe('Issues module', () => {
  afterEach(() => {
    cleanup();
  });

  it('parses public Taiga 6 IssueSchema payloads with nullable fields', () => {
    const parsed = IssueSchema.parse({
      id: 42,
      ref: 7,
      subject: 'Sample issue',
      version: 1,
      type: 10,
      priority: 20,
      severity: 30,
      milestone: null,
      assigned_to: null,
      tags: null,
    });
    expect(parsed.ref).toBe(7);
    expect(parsed.subject).toBe('Sample issue');
  });

  it('renders issues list, filters by query & type, and calls onSelectIssue / onPatchIssue', async () => {
    const onSelectIssue = vi.fn();
    const onCreateIssue = vi.fn().mockResolvedValue(undefined);
    const onPatchIssue = vi.fn().mockResolvedValue(mockIssues[0]);

    wrap(
      <IssuesWorkspace
        project={mockProject}
        issues={mockIssues}
        onSelectIssue={onSelectIssue}
        onCreateIssue={onCreateIssue}
        onPatchIssue={onPatchIssue}
      />
    );

    expect(screen.getByText('Login spinner hangs on timeout')).toBeInTheDocument();
    expect(screen.getByText('Add CSV export to backlog')).toBeInTheDocument();
    expect(screen.getByText('Blocked')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Login spinner hangs on timeout'));
    expect(onSelectIssue).toHaveBeenCalledWith(1);

    fireEvent.change(screen.getByLabelText('Status #1'), { target: { value: '3' } });
    expect(onPatchIssue).toHaveBeenCalledWith(501, { version: 2, status: 3 });

    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter issues' }), {
      target: { value: 'CSV' },
    });
    expect(screen.queryByText('Login spinner hangs on timeout')).not.toBeInTheDocument();
    expect(screen.getByText('Add CSV export to backlog')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0]);
    expect(screen.getByText('Login spinner hangs on timeout')).toBeInTheDocument();
  });

  it('opens create issue dialog, submits, and resets state on reopen', async () => {
    const onCreateIssue = vi.fn().mockResolvedValue(undefined);

    wrap(
      <IssuesWorkspace
        project={mockProject}
        issues={mockIssues}
        onSelectIssue={vi.fn()}
        onCreateIssue={onCreateIssue}
        onPatchIssue={vi.fn().mockResolvedValue(mockIssues[0])}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /New Issue/i }));
    const titleInput = screen.getByLabelText('Title') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'Crash on empty filter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Issue' }));

    await waitFor(() => {
      expect(onCreateIssue).toHaveBeenCalledWith(
        expect.objectContaining({
          project: 3,
          subject: 'Crash on empty filter',
          status: 1,
          type: 10,
          priority: 20,
          severity: 30,
        })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /New Issue/i }));
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('');
  });

  it('defaults non-empty issue description to Preview, disables clean Save, and renders Markdown comments', () => {
    wrap(
      <IssueDetailPanel
        issue={mockIssues[0]}
        project={mockProject}
        comments={mockComments}
        mode="peek"
        onPatch={vi.fn().mockResolvedValue(mockIssues[0])}
        onPostComment={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(screen.getByText('Repro')).toBeInTheDocument();
    expect(screen.getByText('Chrome 131')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Updated login spinner bug' },
    });
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('renders localized zh-Hans labels cleanly', () => {
    wrap(
      <IssuesWorkspace
        project={{ ...mockProject, isIssuesActivated: false }}
        issues={[]}
        legacyModulesUrl="https://project.will-will.win/legacy/project/another-taiga-front/admin/project-profile/modules"
        onSelectIssue={vi.fn()}
        onCreateIssue={vi.fn().mockResolvedValue(undefined)}
        onPatchIssue={vi.fn().mockResolvedValue(mockIssues[0])}
      />,
      'zh-hans'
    );

    expect(screen.getByText('缺陷与问题')).toBeInTheDocument();
    expect(screen.getByText('新建问题')).toBeInTheDocument();
    expect(screen.getByText('暂无问题')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /前往旧版模块设置/ })).toBeInTheDocument();
  });
});
