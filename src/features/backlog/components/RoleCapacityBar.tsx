import { AlertTriangle } from 'lucide-react';
import { formatPoints, type RoleCapacityItem } from '../capacity';

export interface RoleCapacityBarProps {
  items: RoleCapacityItem[];
  compact?: boolean;
  label?: string;
}

/**
 * Per-role story point capacity waterline bars for computable roles (`DESIGN.md §7.2`).
 * Uses GPU-composited `scaleX` from inline-start so optimistic updates snap immediately in 0ms.
 */
export function RoleCapacityBar({
  items,
  compact = false,
  label = 'Per-role story point capacity',
}: RoleCapacityBarProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div
      className="backlog-capacity-panel"
      role="region"
      aria-label={label}
      data-testid="role-capacity-bar"
      data-compact={compact ? 'true' : 'false'}
    >
      {items.map((item) => {
        const allocatedText = formatPoints(item.allocatedPoints);
        const capacityText = formatPoints(item.capacityPoints);
        const percent = Math.round(item.rawRatio * 100);

        return (
          <div
            key={item.roleId}
            className="backlog-capacity-item"
            data-testid={`capacity-role-${item.roleId}`}
            data-role-id={item.roleId}
            data-allocated-points={item.allocatedPoints}
            data-capacity-points={item.capacityPoints}
            data-over-capacity={item.isOverCapacity ? 'true' : 'false'}
          >
            <div className="backlog-capacity-meta">
              <span className="backlog-capacity-role">{item.roleName}</span>
              <span
                className="backlog-capacity-value backlog-tabular"
                data-over={item.isOverCapacity ? 'true' : 'false'}
              >
                {item.isOverCapacity && (
                  <AlertTriangle
                    size={12}
                    strokeWidth={2}
                    absoluteStrokeWidth
                    aria-hidden="true"
                  />
                )}
                <span>
                  {allocatedText} / {capacityText}
                </span>
                {item.isOverCapacity && <span>Over</span>}
              </span>
            </div>
            <div
              className="backlog-capacity-track"
              role="meter"
              aria-label={`${item.roleName} capacity`}
              aria-valuemin={0}
              aria-valuemax={item.capacityPoints}
              aria-valuenow={item.allocatedPoints}
              aria-valuetext={`${allocatedText} of ${capacityText} points (${percent}%)${
                item.isOverCapacity ? ', over capacity' : ''
              }`}
            >
              <div
                className="backlog-capacity-fill"
                style={{
                  backgroundColor: item.isOverCapacity ? 'var(--bl-danger)' : item.color,
                  transform: `scaleX(${item.fillRatio})`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
