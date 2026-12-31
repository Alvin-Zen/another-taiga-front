import { useI18n } from '../../../i18n';
import type { EpicProgress } from '../types';

export interface EpicProgressBarProps {
  progress: EpicProgress;
}

export function EpicProgressBar({ progress }: EpicProgressBarProps) {
  const { t, formatNumber } = useI18n();

  const ariaLabel =
    progress.total === 0
      ? t('epics.row.noStories')
      : t('epics.row.progressSummary', {
          closed: formatNumber(progress.closed),
          total: formatNumber(progress.total),
          percent: formatNumber(progress.percent),
        });

  return (
    <div className="epics-progress-cell" role="cell" data-testid="epic-progress">
      <div
        className="epics-progress-track"
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={progress.total || 1}
        aria-valuenow={progress.closed}
        title={ariaLabel}
      >
        {progress.segments.map((segment) => (
          <span
            key={segment.key}
            className="epics-progress-segment"
            data-segment-closed={segment.isClosed ? 'true' : 'false'}
            style={{
              width: `${segment.percentage}%`,
              backgroundColor: segment.color,
            }}
          />
        ))}
      </div>
      <span className="epics-progress-count tabular-nums" data-testid="epic-progress-count">
        {t('epics.row.progressCount', {
          closed: formatNumber(progress.closed),
          total: formatNumber(progress.total),
        })}
      </span>
    </div>
  );
}
