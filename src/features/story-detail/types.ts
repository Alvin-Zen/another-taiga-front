import { z } from 'zod';

export const StoryUserRefSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  fullName: z.string(),
  avatarUrl: z.string().nullable().default(null),
});

export type StoryUserRef = z.infer<typeof StoryUserRefSchema>;

export interface StoryStatusOption {
  id: number;
  name: string;
  color?: string | null;
  isClosed?: boolean;
}

export interface StorySprintOption {
  id: number;
  name: string;
  closed?: boolean;
}

export interface StorySwimlaneOption {
  id: number;
  name: string;
}

export interface StoryRoleOption {
  id: number;
  name: string;
  computable: boolean;
}

export interface StoryPointOption {
  id: number;
  name: string;
  value: number | null;
}

export interface StoryReferenceOption {
  ref: number;
  subject: string;
  kind?: 'us' | 'task' | 'issue';
}

export interface StoryTask {
  id: number;
  ref: number;
  subject: string;
  statusId: number;
  statusName: string;
  isClosed: boolean;
  assignedTo: number | null;
  version: number;
}

export interface StoryComment {
  id: string;
  author: StoryUserRef;
  body: string;
  createdAt: string;
}

export interface StoryAttachment {
  id: number;
  name: string;
  url: string;
  size: number;
}

export interface StoryDetail {
  id: number;
  ref: number;
  projectId: number;
  projectSlug: string;
  subject: string;
  description: string;
  statusId: number;
  assignedTo: number | null;
  milestoneId: number | null;
  swimlaneId: number | null;
  points: Record<string, number | null>;
  tags: string[];
  isBlocked: boolean;
  blockedNote: string;
  version: number;
  tasks: StoryTask[];
  comments: StoryComment[];
  attachments: StoryAttachment[];
}

export interface StoryPatch {
  subject?: string;
  description?: string;
  statusId?: number;
  assignedTo?: number | null;
  milestoneId?: number | null;
  swimlaneId?: number | null;
  points?: Record<string, number | null>;
  tags?: string[];
  isBlocked?: boolean;
  blockedNote?: string;
}

export type StoryDetailMode = 'page' | 'dock';

export interface StoryProjectMetadata {
  statuses: StoryStatusOption[];
  members: StoryUserRef[];
  roles: StoryRoleOption[];
  points: StoryPointOption[];
  sprints: StorySprintOption[];
  swimlanes: StorySwimlaneOption[];
  references?: StoryReferenceOption[];
}

export interface StoryMutationResult {
  story: StoryDetail;
  rebasedFields: string[];
}

export interface StoryCommentResult {
  comment: StoryComment;
  version: number;
}

export interface StoryDetailAdapter {
  patchStory: (
    story: StoryDetail,
    baseSnapshot: StoryDetail,
    localPatch: StoryPatch
  ) => Promise<StoryMutationResult>;
  uploadAttachment: (
    projectId: number,
    storyId: number,
    file: File
  ) => Promise<StoryAttachment>;
  createTask: (
    projectId: number,
    storyId: number,
    subject: string
  ) => Promise<StoryTask>;
  toggleTask: (task: StoryTask, isClosed: boolean) => Promise<StoryTask>;
  addComment: (story: StoryDetail, body: string) => Promise<StoryCommentResult>;
}

export interface StoryDetailPanelProps {
  projectId: number;
  usRef: number;
  mode: StoryDetailMode;
  story: StoryDetail;
  metadata: StoryProjectMetadata;
  adapter: StoryDetailAdapter;
  maxUploadFileSize?: number | null;
  onStoryUpdated?: (story: StoryDetail) => void;
  onClose?: () => void;
  onOpenFullPage?: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  className?: string;
}
