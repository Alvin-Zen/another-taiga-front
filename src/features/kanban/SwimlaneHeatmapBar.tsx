import { AlertTriangle } from 'lucide-react';
import { useI18n } from '../../i18n';
import { KanbanIcon } from './KanbanIcon';
import type { SwimlaneHeatmapSummary } from './types';

export interface SwimlaneHeatmapBarProps {
  swimlaneName: string;
  summary: SwimlaneHeatmapSummary;
  columnSpan: number;
}

/**
 * Inline 36px collapsed swimlane miniature segmented heatmap bar (DESIGN.md §7.1).
 * Shows proportional status card distribution, tabular-nums total count, and
 * redundant icon+text WIP warning cues without expanding the swimlane.
 */
export function SwimlaneHeatmapBar({
  swimlaneName,
  summary,
  columnSpan,
}: SwimlaneHeatmapBarProps) {
  const { t } = useI18n();
  const breakdownLabel = summary.segments
    .map((seg) => `${seg.statusName}: ${seg.count}`)
    .join(', ');

  return (
    <div
      role="gridcell"
      aria-colspan={Math.max(1, columnSpan)}
      className="kanban-collapsed-heatmap-cell"
      style={{ gridColumn: `span ${Math.max(1, columnSpan)}` }}
      data-testid="swimlane-heatmap-bar"
      aria-label={t('kanban.summaryLabel', {
        name: swimlaneName,
        count: summary.total,
        breakdown: breakdownLabel,
      })}
    >
      <div
        className="kanban-heatmap-track"
        role="img"
        aria-label={
          summary.total > 0
            ? t('kanban.statusDistribution', { breakdown: breakdownLabel })
            : t('kanban.noStoriesInSwimlane')
        }
      >
        {summary.segments.map((segment) =>
          segment.count > 0 ? (
            <div
              key={segment.statusId}
              className="kanban-heatmap-segment"
              data-status-id={segment.statusId}
              data-over-wip={segment.isOverWip ? 'true' : 'false'}
              title={`${segment.statusName}: ${segment.count}${
                segment.wipLimit !== null ? ` / WIP ${segment.wipLimit}` : ''
              }`}
              style={{
                flexGrow: segment.count,
                backgroundColor: segment.color,
              }}
            />
          ) : null
        )}
      </div>

      <div className="kanban-heatmap-stats">
        <span className="tabular-nums" data-testid="swimlane-heatmap-total">
          {t(summary.total === 1 ? 'kanban.cardCountOne' : 'kanban.cardCountOther', {
            count: summary.total,
          })}
        </span>

        {summary.hasWipWarning && (
          <span
            className="kanban-heatmap-wip-alert"
            data-testid="swimlane-heatmap-wip-warning"
            title={t('kanban.wipExceeded', {
              details: summary.overWipStatuses
                .map((s) => `${s.statusName} (${s.count}/${s.wipLimit})`)
                .join(', '),
            })}
          >
            <KanbanIcon icon={AlertTriangle} size={12} weight={600} />
            <span className="tabular-nums">
              WIP {summary.overWipStatuses.map((s) => `${s.statusName} ${s.count}/${s.wipLimit}`).join(' · ')}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
