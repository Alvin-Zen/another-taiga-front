import { ExternalLink, Layers } from 'lucide-react';
import { Icon } from '../../../components/ui';
import { t, type SupportedLocale } from '../../../i18n';

export interface EpicsStubProps {
  projectSlug: string;
  legacyUrl: string | null;
  locale: SupportedLocale;
}

export function EpicsStub({ projectSlug, legacyUrl, locale }: EpicsStubProps) {
  return (
    <section className="shell-stage-stub" aria-labelledby="epics-heading">
      <div className="shell-stub-card surface-bordered">
        <div className="shell-stub-icon" aria-hidden="true">
          <Icon icon={Layers} size={20} textWeight={500} />
        </div>
        <div className="shell-stub-eyebrow">{projectSlug}</div>
        <h1 id="epics-heading" className="shell-stub-title">
          {t(locale, 'stubEpicsTitle')}
        </h1>
        <p className="shell-stub-body">
          Epics hierarchy and cross-project progress rollups mount here in Wave 4.
        </p>
        {legacyUrl && (
          <div className="shell-stub-actions">
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={14} textWeight={500} directional />
            </a>
          </div>
        )}
      </div>
    </section>
  );
}

export default EpicsStub;
