export type KanbanDensity = 'compact' | 'comfortable';

export type QuickPickerKind = 'status' | 'assignee' | 'points' | 'milestone' | 'epic';

export interface KanbanStatus {
  id: number;
  name: string;
  slug: string;
  color: string;
  order: number;
  isClosed: boolean;
  wipLimit: number | null;
}

export interface KanbanSwimlane {
  id: number;
  name: string;
  order: number;
}

export interface KanbanMember {
  id: number;
  fullName: string;
  username: string;
  avatarUrl?: string | null;
  color?: string | null;
}

export interface KanbanEpic {
  id: number;
  ref: number;
  subject: string;
  color: string;
}

export interface KanbanMilestone {
  id: number;
  name: string;
  slug: string;
  closed: boolean;
}

export interface KanbanPointOption {
  id: number;
  name: string;
  value: number | null;
}

export interface KanbanUserStory {
  id: number;
  ref: number;
  subject: string;
  statusId: number;
  swimlaneId: number | null;
  kanbanOrder: number;
  assignedToId: number | null;
  totalPoints: number | null;
  milestoneId: number | null;
  epics: KanbanEpic[];
  isBlocked: boolean;
  blockedNote?: string | null;
  version: number;
}

export interface BulkKanbanOrderPayload {
  projectId: number;
  statusId: number;
  swimlaneId: number | null;
  bulkStories: number[];
  afterUserstoryId?: number;
  clientEpoch: number;
}

export interface StoryMoveIntent {
  storyId: number;
  fromStatusId: number;
  fromSwimlaneId: number | null;
  toStatusId: number;
  toSwimlaneId: number | null;
  targetIndex: number;
}

export interface StoryQuickPatch {
  statusId?: number;
  assignedToId?: number | null;
  totalPoints?: number | null;
  milestoneId?: number | null;
  epicId?: number | null;
}

export interface SwimlaneRowDescriptor {
  key: string;
  id: number | null;
  name: string;
  order: number;
  isUncategorized: boolean;
}

export interface StatusHeatmapSegment {
  statusId: number;
  statusName: string;
  color: string;
  count: number;
  fraction: number;
  wipLimit: number | null;
  isOverWip: boolean;
}

export interface SwimlaneHeatmapSummary {
  total: number;
  overWipStatuses: StatusHeatmapSegment[];
  hasWipWarning: boolean;
  segments: StatusHeatmapSegment[];
}

export interface DragStoryData {
  kind: 'kanban-card';
  storyId: number;
  storyRef: number;
  statusId: number;
  swimlaneId: number | null;
  [key: string | symbol]: unknown;
}

export interface DropCellData {
  kind: 'kanban-cell';
  statusId: number;
  swimlaneId: number | null;
  [key: string | symbol]: unknown;
}

export type KanbanCardEdge = 'top' | 'bottom';
