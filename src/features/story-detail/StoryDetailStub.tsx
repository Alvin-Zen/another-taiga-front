import { ExternalLink, ArrowLeft } from 'lucide-react';
import { Icon } from '../../components/ui';
import { t, type SupportedLocale } from '../../i18n';

export interface StoryDetailStubProps {
  projectSlug: string;
  storyRef: string;
  legacyUrl: string | null;
  locale: SupportedLocale;
  onBackToKanban?: () => void;
}

export function StoryDetailStub({
  projectSlug,
  storyRef,
  legacyUrl,
  locale,
  onBackToKanban,
}: StoryDetailStubProps) {
  return (
    <section className="shell-stage-stub" aria-labelledby="story-detail-heading">
      <div className="shell-stub-card surface-bordered">
        <div className="shell-stub-eyebrow tabular-nums">
          {projectSlug} / #{storyRef}
        </div>
        <h1 id="story-detail-heading" className="shell-stub-title">
          {t(locale, 'stubStoryTitle')} #{storyRef}
        </h1>
        <p className="shell-stub-body">
          CodeMirror 6 lossless Markdown editor and OCC 3-way diff drawer mount here in Wave 4.
        </p>
        <div className="shell-stub-actions">
          {onBackToKanban && (
            <button type="button" className="ui-btn" data-variant="secondary" onClick={onBackToKanban}>
              <Icon icon={ArrowLeft} size={14} textWeight={500} directional />
              <span>{t(locale, 'backToKanban')}</span>
            </button>
          )}
          {legacyUrl && (
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="primary"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={14} textWeight={500} directional />
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

export default StoryDetailStub;
