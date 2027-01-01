import type { BacklogMilestone, BacklogProject, BacklogStory } from '../../src/features/backlog';
import type {
  KanbanEpic,
  KanbanMember,
  KanbanMilestone,
  KanbanPointOption,
  KanbanStatus,
  KanbanSwimlane,
  KanbanUserStory,
} from '../../src/features/kanban';
import type { StoryDetail, StoryProjectMetadata } from '../../src/features/story-detail';

export const HARNESS_STATUSES: KanbanStatus[] = [
  { id: 101, name: 'New', slug: 'new', color: 'oklch(0.58 0.02 260)', order: 1, isClosed: false, wipLimit: null },
  { id: 102, name: 'Ready', slug: 'ready', color: 'oklch(0.58 0.16 245)', order: 2, isClosed: false, wipLimit: 2 },
  { id: 103, name: 'In Progress', slug: 'in-progress', color: 'oklch(0.68 0.15 70)', order: 3, isClosed: false, wipLimit: 2 },
  { id: 104, name: 'Done', slug: 'done', color: 'oklch(0.6 0.14 155)', order: 4, isClosed: true, wipLimit: null },
];

export const HARNESS_SWIMLANES: KanbanSwimlane[] = [
  { id: 201, name: 'Platform Core', order: 1 },
  { id: 202, name: 'Design System', order: 2 },
];

export const HARNESS_MEMBERS: KanbanMember[] = [
  { id: 7, fullName: 'Alice Chen', username: 'alice', avatarUrl: null },
  { id: 8, fullName: 'Bob Patel', username: 'bob', avatarUrl: null },
];

export const HARNESS_POINTS: KanbanPointOption[] = [
  { id: 10, name: '?', value: null },
  { id: 11, name: '1', value: 1 },
  { id: 12, name: '2', value: 2 },
  { id: 13, name: '3', value: 3 },
  { id: 14, name: '5', value: 5 },
  { id: 15, name: '8', value: 8 },
];

export const HARNESS_MILESTONES: KanbanMilestone[] = [
  { id: 301, name: 'Sprint 14', slug: 'sprint-14', closed: false },
  { id: 302, name: 'Sprint 15', slug: 'sprint-15', closed: false },
];

export const HARNESS_EPICS: KanbanEpic[] = [
  { id: 401, ref: 1, subject: 'Drop-in Shell', color: 'oklch(0.55 0.18 270)' },
  { id: 402, ref: 2, subject: 'Realtime Sync', color: 'oklch(0.58 0.14 215)' },
];

export const HARNESS_KANBAN_STORIES: KanbanUserStory[] = [
  {
    id: 1,
    ref: 101,
    subject: 'Verify dual-mode /conf.json container startup',
    statusId: 101,
    swimlaneId: 201,
    kanbanOrder: 1,
    assignedToId: 7,
    totalPoints: 3,
    milestoneId: 301,
    epics: [HARNESS_EPICS[0]],
    isBlocked: false,
    version: 1,
  },
  {
    id: 2,
    ref: 102,
    subject: 'Implement single-flight 401 JWT refresh mutex',
    statusId: 102,
    swimlaneId: 201,
    kanbanOrder: 1,
    assignedToId: 8,
    totalPoints: 5,
    milestoneId: 301,
    epics: [HARNESS_EPICS[1]],
    isBlocked: false,
    version: 2,
  },
  {
    id: 3,
    ref: 103,
    subject: 'Tune 2D sticky axes and WIP heatmap bar',
    statusId: 103,
    swimlaneId: 201,
    kanbanOrder: 1,
    assignedToId: 7,
    totalPoints: 2,
    milestoneId: 301,
    epics: [HARNESS_EPICS[0]],
    isBlocked: true,
    blockedNote: 'Waiting for UX signoff',
    version: 1,
  },
  {
    id: 4,
    ref: 104,
    subject: 'Polish OKLCH dark-mode rim shadows',
    statusId: 102,
    swimlaneId: 202,
    kanbanOrder: 1,
    assignedToId: 7,
    totalPoints: 1,
    milestoneId: 301,
    epics: [HARNESS_EPICS[0]],
    isBlocked: false,
    version: 1,
  },
  {
    id: 5,
    ref: 105,
    subject: 'Uncategorized story for swimlane: null bucket',
    statusId: 101,
    swimlaneId: null,
    kanbanOrder: 1,
    assignedToId: null,
    totalPoints: 2,
    milestoneId: null,
    epics: [],
    isBlocked: false,
    version: 1,
  },
];

export const HARNESS_BACKLOG_PROJECT: BacklogProject = {
  id: 42,
  slug: 'demo-project',
  name: 'Demo Taiga Workspace',
  roles: [
    { id: 1, name: 'Front', computable: true, order: 1 },
    { id: 2, name: 'Back', computable: true, order: 2 },
    { id: 3, name: 'Design', computable: false, order: 3 },
  ],
  points: [
    { id: 10, name: '?', value: null, order: 1 },
    { id: 11, name: '1', value: 1, order: 2 },
    { id: 12, name: '2', value: 2, order: 3 },
    { id: 13, name: '3', value: 3, order: 4 },
    { id: 14, name: '5', value: 5, order: 5 },
  ],
  statuses: [
    { id: 101, name: 'New', color: 'oklch(0.58 0.02 260)', isClosed: false, order: 1 },
    { id: 102, name: 'Ready', color: 'oklch(0.58 0.16 245)', isClosed: false, order: 2 },
    { id: 104, name: 'Done', color: 'oklch(0.6 0.14 155)', isClosed: true, order: 3 },
  ],
  epics: HARNESS_EPICS,
  members: [
    { id: 7, fullName: 'Alice Chen', username: 'alice', initials: 'AC' },
    { id: 8, fullName: 'Bob Patel', username: 'bob', initials: 'BP' },
  ],
  roleCapacities: { '1': 8, '2': 8 },
};

export const HARNESS_BACKLOG_MILESTONES: BacklogMilestone[] = [
  {
    id: 301,
    name: 'Sprint 14',
    slug: 'sprint-14',
    estimatedStart: '2027-01-01',
    estimatedFinish: '2027-01-14',
    closed: false,
    order: 1,
    roleCapacities: { '1': 8, '2': 8 },
  },
  {
    id: 302,
    name: 'Sprint 15',
    slug: 'sprint-15',
    estimatedStart: '2027-01-15',
    estimatedFinish: '2027-01-28',
    closed: false,
    order: 2,
    roleCapacities: { '1': 10, '2': 10 },
  },
];

export const HARNESS_BACKLOG_STORIES: BacklogStory[] = [
  {
    id: 201,
    ref: 201,
    subject: 'Add dual-pane sprint planner role waterline bars',
    status: 101,
    milestone: null,
    backlogOrder: 10,
    sprintOrder: 0,
    assignedTo: 7,
    points: { '1': 13, '2': 12 }, // Front 3, Back 2
    epics: [401],
    isBlocked: false,
    version: 1,
  },
  {
    id: 202,
    ref: 202,
    subject: 'Preserve byte-exact CodeMirror 6 Markdown payloads',
    status: 102,
    milestone: null,
    backlogOrder: 20,
    sprintOrder: 0,
    assignedTo: 8,
    points: { '1': 12, '2': 14 }, // Front 2, Back 5
    epics: [402],
    isBlocked: false,
    version: 1,
  },
  {
    id: 203,
    ref: 203,
    subject: 'Ship Push-Aside Peek Dock keyboard resize handle',
    status: 102,
    milestone: 301,
    backlogOrder: 0,
    sprintOrder: 10,
    assignedTo: 7,
    points: { '1': 14, '2': 11 }, // Front 5, Back 1
    epics: [401],
    isBlocked: false,
    version: 1,
  },
  {
    id: 204,
    ref: 204,
    subject: 'Wire taiga-events self-echo suppression guard',
    status: 104,
    milestone: 301,
    backlogOrder: 0,
    sprintOrder: 20,
    assignedTo: 8,
    points: { '1': 11, '2': 13 }, // Front 1, Back 3
    epics: [402],
    isBlocked: false,
    version: 1,
  },
];

// Intentionally awkward legacy Taiga Markdown with exact whitespace, tables, inline HTML, and fenced blocks.
export const TRICKY_LEGACY_MARKDOWN = [
  '# Legacy   Spec   Heading',
  '',
  'Paragraph  with   double spaces and *asterisks* plus _underscores_.',
  '',
  '*  Item A  with trailing spaces  ',
  '-   Item B mixed bullet',
  '',
  '## GFM Typography',
  '',
  '### Nested Checklist & Quote',
  '',
  '1. Ordered parent item',
  '  - Two-space nested child A',
  '  - Two-space nested child B',
  '2. Second ordered item',
  '',
  '> Blockquote with distinct left border and muted surface.',
  '',
  '| Col A  |   Col B |',
  '| :----- | ------: |',
  '|   10   |  20.00  |',
  '',
  '<div class="legacy-note">Keep <b>raw</b> HTML untouched.</div>',
  '',
  '```json',
  '{  "keep":   "spacing"  }',
  '```',
  '',
  '[ref-link]: https://example.com/docs "Ref Title"',
  '',
].join('\n');

export const HARNESS_STORY_METADATA: StoryProjectMetadata = {
  statuses: [
    { id: 101, name: 'New', isClosed: false },
    { id: 102, name: 'Ready', isClosed: false },
    { id: 103, name: 'In Progress', isClosed: false },
    { id: 104, name: 'Done', isClosed: true },
  ],
  members: [
    { id: 7, username: 'alice', fullName: 'Alice Chen', avatarUrl: null },
    { id: 8, username: 'bob', fullName: 'Bob Patel', avatarUrl: null },
  ],
  roles: [
    { id: 1, name: 'Front', computable: true },
    { id: 2, name: 'Back', computable: true },
  ],
  points: [
    { id: 10, name: '?', value: null },
    { id: 11, name: '1', value: 1 },
    { id: 12, name: '2', value: 2 },
    { id: 13, name: '3', value: 3 },
    { id: 14, name: '5', value: 5 },
  ],
  sprints: [
    { id: 301, name: 'Sprint 14', closed: false },
    { id: 302, name: 'Sprint 15', closed: false },
  ],
  swimlanes: [
    { id: 201, name: 'Platform Core' },
    { id: 202, name: 'Design System' },
  ],
  references: [
    { ref: 101, subject: 'Verify dual-mode /conf.json container startup', kind: 'us' },
    { ref: 102, subject: 'Implement single-flight 401 JWT refresh mutex', kind: 'us' },
  ],
};

export const HARNESS_STORY_DETAIL: StoryDetail = {
  id: 501,
  ref: 42,
  projectId: 42,
  projectSlug: 'demo-project',
  subject: 'Lossless CodeMirror 6 editing and OCC 3-way diff',
  description: TRICKY_LEGACY_MARKDOWN,
  statusId: 102,
  assignedTo: 7,
  milestoneId: 301,
  swimlaneId: 201,
  points: { '1': 13, '2': 12 },
  tags: ['clean-room', 'wave-6'],
  isBlocked: false,
  blockedNote: '',
  version: 5,
  tasks: [
    {
      id: 901,
      ref: 12,
      subject: 'Confirm raw Markdown round-trip equality',
      statusId: 1,
      statusName: 'Open',
      isClosed: false,
      assignedTo: 7,
      version: 1,
    },
  ],
  comments: [
    {
      id: 'c-1',
      author: { id: 8, username: 'bob', fullName: 'Bob Patel', avatarUrl: null },
      body: 'Ready for Wave 6 E2E acceptance. Verified commit `ccddf402` at https://github.com/Alvin-Zen/another-taiga-front.',
      createdAt: '2027-01-01T00:00:00.000Z',
    },
  ],
  attachments: [],
};
