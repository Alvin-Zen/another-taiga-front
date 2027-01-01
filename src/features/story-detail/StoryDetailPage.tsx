import { ArrowLeft } from 'lucide-react';
import { Button, Icon } from '../../components/ui';
import { useI18n } from '../../i18n';
import { StoryDetailPanel } from './StoryDetailPanel';
import './story-detail.css';
import type { StoryDetailPanelProps } from './types';

export interface StoryDetailPageProps
  extends Omit<StoryDetailPanelProps, 'mode' | 'onOpenFullPage'> {
  projectSlug: string;
  projectName?: string;
  onBack?: () => void;
}

/**
 * Standalone detail page for route `/project/$slug/us/$ref`.
 * Reuses `<StoryDetailPanel mode="page" />` so dock and page share identical editing & OCC logic.
 */
export function StoryDetailPage({
  projectSlug,
  projectName,
  onBack,
  ...panelProps
}: StoryDetailPageProps) {
  const { t } = useI18n();
  return (
    <div className="sd-page" data-project-slug={projectSlug}>
      <header className="sd-page-header">
        <div className="sd-breadcrumb">
          {onBack ? (
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={<Icon icon={ArrowLeft} size={14} textWeight={500} directional />}
              onClick={onBack}
            >
              {t('storyDetail.back')}
            </Button>
          ) : null}
          <span>{projectName ?? projectSlug}</span>
          <span aria-hidden="true">/</span>
          <span className="sd-breadcrumb-current">US-#{panelProps.usRef}</span>
        </div>
      </header>

      <main className="sd-page-body scroll-contain">
        <StoryDetailPanel {...panelProps} mode="page" />
      </main>
    </div>
  );
}
