import type { LucideIcon } from 'lucide-react';

export interface KanbanIconProps {
  icon: LucideIcon;
  size?: number;
  weight?: 400 | 500 | 600 | 700;
  directional?: boolean;
  className?: string;
}

function getStrokeWidthForWeight(weight: 400 | 500 | 600 | 700): number {
  if (weight >= 700) return 2.5;
  if (weight >= 500) return 2;
  return 1.5;
}

/**
 * Single-family icon wrapper (`lucide-react`) enforcing:
 * - `currentColor` inheritance
 * - `absoluteStrokeWidth` matched to adjacent text font weight
 * - optional `[dir="rtl"]` mirroring strictly for directional icons
 */
export function KanbanIcon({
  icon: IconComponent,
  size = 16,
  weight = 400,
  directional = false,
  className,
}: KanbanIconProps) {
  const combinedClass = [directional ? 'kanban-icon-directional' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <IconComponent
      size={size}
      color="currentColor"
      absoluteStrokeWidth
      strokeWidth={getStrokeWidthForWeight(weight)}
      aria-hidden="true"
      className={combinedClass || undefined}
      style={{ flexShrink: 0 }}
    />
  );
}
