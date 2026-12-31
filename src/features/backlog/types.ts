export type BacklogDensity = 'compact' | 'comfortable';

export type BacklogViewMode = 'single' | 'split';

export interface BacklogRole {
  id: number;
  name: string;
  computable: boolean;
  order: number;
  color?: string;
}

export interface BacklogPointOption {
  id: number;
  name: string;
  value: number | null;
  order: number;
}

export interface BacklogStatus {
  id: number;
  name: string;
  color: string;
  isClosed: boolean;
  order: number;
}

export interface BacklogEpic {
  id: number;
  ref: number;
  subject: string;
  color: string;
}

export interface BacklogMember {
  id: number;
  fullName: string;
  username: string;
  photoUrl?: string | null;
  initials: string;
}

export interface BacklogProject {
  id: number;
  slug: string;
  name: string;
  roles: BacklogRole[];
  points: BacklogPointOption[];
  statuses: BacklogStatus[];
  epics: BacklogEpic[];
  members: BacklogMember[];
  /** Optional per-role story point capacity targets keyed by String(role.id) */
  roleCapacities?: Record<string, number>;
}

export interface BacklogMilestone {
  id: number;
  name: string;
  slug: string;
  estimatedStart: string;
  estimatedFinish: string;
  closed: boolean;
  order: number;
  /** Optional per-role story point capacity overrides keyed by String(role.id) */
  roleCapacities?: Record<string, number>;
}

export interface BacklogStory {
  id: number;
  ref: number;
  subject: string;
  status: number;
  milestone: number | null;
  backlogOrder: number;
  sprintOrder: number;
  assignedTo: number | null;
  /** Maps String(roleId) -> pointOptionId */
  points: Record<string, number>;
  epics: number[];
  isBlocked: boolean;
  version: number;
}

export interface StoryPatch {
  subject?: string;
  status?: number;
  milestone?: number | null;
  assignedTo?: number | null;
  points?: Record<string, number>;
  epics?: number[];
  backlogOrder?: number;
  sprintOrder?: number;
}

export interface BulkOrderItem {
  us_id: number;
  order: number;
}

export interface BulkCreateStoriesPayload {
  project_id: number;
  status_id?: number;
  milestone_id?: number | null;
  bulk_stories: string;
}

export interface MilestoneInput {
  name: string;
  estimatedStart: string;
  estimatedFinish: string;
  closed?: boolean;
}

export interface BacklogDataAdapter {
  patchStory?: (
    storyId: number,
    patch: StoryPatch,
    expectedVersion: number
  ) => Promise<BacklogStory | void>;
  bulkUpdateBacklogOrder?: (
    milestoneId: number | null,
    items: BulkOrderItem[],
    clientEpoch: number
  ) => Promise<void>;
  bulkCreateStories?: (payload: BulkCreateStoriesPayload) => Promise<BacklogStory[]>;
  createMilestone?: (input: MilestoneInput) => Promise<BacklogMilestone>;
  updateMilestone?: (
    milestoneId: number,
    input: Partial<MilestoneInput>
  ) => Promise<BacklogMilestone>;
  deleteMilestone?: (milestoneId: number) => Promise<void>;
  onPeekChange?: (peekValue: string | null) => void;
}
