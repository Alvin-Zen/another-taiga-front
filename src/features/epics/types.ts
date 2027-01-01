export type EpicsDensity = 'compact' | 'comfortable';

export interface EpicStatusOption {
  id: number;
  name: string;
  color: string;
  isClosed: boolean;
  order: number;
}

export interface EpicMember {
  id: number;
  fullName: string;
  username: string;
  photoUrl?: string | null;
}

export interface EpicStory {
  id: number;
  ref: number;
  subject: string;
  status: number;
  statusName: string;
  statusColor: string;
  isClosed: boolean;
  isBlocked?: boolean;
  assignedTo?: number | null;
  totalPoints?: number | null;
}

export interface Epic {
  id: number;
  ref: number;
  subject: string;
  description: string;
  color: string;
  status: number;
  assignedTo: number | null;
  project: number;
  version: number;
  isBlocked?: boolean;
  relatedStoryIds: number[];
}

export interface EpicsProject {
  id: number;
  slug: string;
  name: string;
  epicStatuses: EpicStatusOption[];
  members: EpicMember[];
  availableStories: EpicStory[];
}

export interface EpicProgressSegment {
  key: string;
  label: string;
  color: string;
  count: number;
  percentage: number;
  isClosed: boolean;
}

export interface EpicProgress {
  total: number;
  closed: number;
  open: number;
  blocked: number;
  percent: number;
  segments: EpicProgressSegment[];
}

export interface EpicCreateInput {
  project: number;
  subject: string;
  description: string;
  color: string;
  status: number;
  assignedTo: number | null;
}

export interface EpicPatch {
  subject?: string;
  description?: string;
  color?: string;
  status?: number;
  assignedTo?: number | null;
}

export interface EpicOccConflictError {
  kind: 'OCC_CONFLICT';
  epicId: number;
  localVersion: number;
  serverVersion: number;
  baseSnapshot: Epic;
  localPatch: EpicPatch;
  latestServer: Epic;
  overlappingKeys: Array<keyof EpicPatch>;
}

export function isEpicOccConflictError(error: unknown): error is EpicOccConflictError {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { kind?: string }).kind === 'OCC_CONFLICT'
  );
}

export interface EpicsDataAdapter {
  createEpic?: (input: EpicCreateInput) => Promise<Epic>;
  patchEpic?: (
    epicId: number,
    patch: EpicPatch,
    expectedVersion: number,
    baseSnapshot: Epic
  ) => Promise<Epic>;
  fetchLatestEpic?: (epicId: number) => Promise<Epic>;
  linkUserStory?: (epicId: number, userStoryId: number) => Promise<void>;
  unlinkUserStory?: (epicId: number, userStoryId: number) => Promise<void>;
  onPeekChange?: (peekValue: string | null) => void;
}
