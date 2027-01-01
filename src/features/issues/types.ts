export interface IssueAttributeOption {
  id: number;
  name: string;
  color: string | null;
  order?: number;
  isClosed?: boolean;
}

export interface IssueMemberOption {
  id: number;
  fullName: string;
  photo: string | null;
}

export interface IssueMilestoneOption {
  id: number;
  name: string;
  closed: boolean;
}

export interface IssueItem {
  id: number;
  ref: number;
  project: number;
  subject: string;
  description: string;
  version: number;
  statusId: number | null;
  statusName: string;
  statusColor: string;
  isClosed: boolean;
  typeId: number | null;
  typeName: string | null;
  typeColor: string | null;
  priorityId: number | null;
  priorityName: string | null;
  priorityColor: string | null;
  severityId: number | null;
  severityName: string | null;
  severityColor: string | null;
  milestoneId: number | null;
  assignedToId: number | null;
  assignedToName: string | null;
  assignedToPhoto: string | null;
  ownerName: string | null;
  isBlocked: boolean;
  blockedNote: string;
  tags: string[];
  createdDate?: string;
  modifiedDate?: string;
}

export interface IssueComment {
  id: string;
  authorName: string;
  authorPhoto: string | null;
  comment: string;
  createdAt: string;
}

export interface IssuesProject {
  id: number;
  slug: string;
  name: string;
  isIssuesActivated: boolean;
  statuses: IssueAttributeOption[];
  types: IssueAttributeOption[];
  priorities: IssueAttributeOption[];
  severities: IssueAttributeOption[];
  members: IssueMemberOption[];
  milestones: IssueMilestoneOption[];
  defaultStatusId: number | null;
  defaultTypeId: number | null;
  defaultPriorityId: number | null;
  defaultSeverityId: number | null;
}

export interface IssueCreateInput {
  project: number;
  subject: string;
  description?: string;
  status?: number | null;
  type?: number | null;
  priority?: number | null;
  severity?: number | null;
  assignedTo?: number | null;
  milestone?: number | null;
}

export interface IssuePatch {
  version: number;
  subject?: string;
  description?: string;
  status?: number | null;
  type?: number | null;
  priority?: number | null;
  severity?: number | null;
  assignedTo?: number | null;
  milestone?: number | null;
  isBlocked?: boolean;
  blockedNote?: string;
}

export class IssueOccConflictError extends Error {
  readonly code = 'ISSUE_OCC_CONFLICT';
  readonly localVersion: number;
  readonly serverIssue: IssueItem;
  readonly localPatch: IssuePatch;

  constructor(localVersion: number, serverIssue: IssueItem, localPatch: IssuePatch) {
    super(`Issue #${serverIssue.ref} version conflict: local v${localVersion} vs server v${serverIssue.version}`);
    this.name = 'IssueOccConflictError';
    this.localVersion = localVersion;
    this.serverIssue = serverIssue;
    this.localPatch = localPatch;
  }
}

export function isIssueOccConflictError(error: unknown): error is IssueOccConflictError {
  return error instanceof IssueOccConflictError;
}

export interface IssuesDataAdapter {
  createIssue?: (input: IssueCreateInput) => Promise<IssueItem>;
  patchIssue?: (issueId: number, patch: IssuePatch) => Promise<IssueItem>;
  postComment?: (issueId: number, version: number, comment: string) => Promise<IssueComment>;
  deleteIssue?: (issueId: number) => Promise<void>;
}
