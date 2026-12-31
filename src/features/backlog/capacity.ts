import type {
  BacklogMilestone,
  BacklogPointOption,
  BacklogProject,
  BacklogRole,
  BacklogStory,
} from './types';

export interface RoleCapacityItem {
  roleId: number;
  roleName: string;
  color: string;
  allocatedPoints: number;
  capacityPoints: number;
  /** Clamped 0..1 fill ratio for GPU-composited scaleX transform */
  fillRatio: number;
  /** Raw ratio (can exceed 1.0 when over capacity) */
  rawRatio: number;
  isOverCapacity: boolean;
}

const DEFAULT_ROLE_COLORS = [
  'oklch(0.58 0.16 255)',
  'oklch(0.58 0.15 160)',
  'oklch(0.64 0.16 55)',
  'oklch(0.58 0.18 305)',
  'oklch(0.60 0.16 200)',
] as const;

export const DEFAULT_ROLE_CAPACITY = 20;

export function buildPointsMap(points: BacklogPointOption[]): Map<number, BacklogPointOption> {
  const map = new Map<number, BacklogPointOption>();
  for (const point of points) {
    map.set(point.id, point);
  }
  return map;
}

export function getComputableRoles(roles: BacklogRole[]): BacklogRole[] {
  return roles
    .filter((role) => role.computable)
    .slice()
    .sort((a, b) => a.order - b.order);
}

export function resolveStoryRolePoints(
  story: BacklogStory,
  roleId: number,
  pointsMap: Map<number, BacklogPointOption>
): number {
  const pointId = story.points[String(roleId)];
  if (typeof pointId !== 'number') return 0;
  const option = pointsMap.get(pointId);
  if (!option || option.value === null || !Number.isFinite(option.value)) return 0;
  return option.value;
}

export function calculateStoryTotalPoints(
  story: BacklogStory,
  computableRoles: BacklogRole[],
  pointsMap: Map<number, BacklogPointOption>
): number {
  let sum = 0;
  for (const role of computableRoles) {
    sum += resolveStoryRolePoints(story, role.id, pointsMap);
  }
  return sum;
}

export function calculateRoleCapacityBreakdown(
  stories: BacklogStory[],
  project: BacklogProject,
  milestone: BacklogMilestone | null
): RoleCapacityItem[] {
  const computableRoles = getComputableRoles(project.roles);
  const pointsMap = buildPointsMap(project.points);

  return computableRoles.map((role, index) => {
    const roleKey = String(role.id);
    let allocatedPoints = 0;
    for (const story of stories) {
      allocatedPoints += resolveStoryRolePoints(story, role.id, pointsMap);
    }

    const rawCapacity =
      milestone?.roleCapacities?.[roleKey] ??
      project.roleCapacities?.[roleKey] ??
      DEFAULT_ROLE_CAPACITY;
    const capacityPoints = rawCapacity > 0 ? rawCapacity : DEFAULT_ROLE_CAPACITY;
    const rawRatio = allocatedPoints / capacityPoints;

    return {
      roleId: role.id,
      roleName: role.name,
      color: role.color ?? DEFAULT_ROLE_COLORS[index % DEFAULT_ROLE_COLORS.length],
      allocatedPoints,
      capacityPoints,
      fillRatio: Math.max(0, Math.min(1, rawRatio)),
      rawRatio,
      isOverCapacity: allocatedPoints > capacityPoints,
    };
  });
}

export function formatPoints(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Number.isInteger(value)) return String(value);
  return Number(value.toFixed(1)).toString();
}

export function getRowHeightForDensity(density: 'compact' | 'comfortable'): number {
  return density === 'comfortable' ? 40 : 32;
}

/**
 * Prevents stale out-of-order server responses from reverting newer optimistic reorders.
 */
export function shouldApplyServerEpoch(responseEpoch: number, latestClientEpoch: number): boolean {
  return responseEpoch >= latestClientEpoch;
}
