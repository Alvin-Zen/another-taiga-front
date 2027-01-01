import { ArrowLeft, ExternalLink, Landmark } from 'lucide-react';
import { Icon } from '../components/ui';
import { t, type SupportedLocale } from '../i18n';

export interface LegacyRouteCardProps {
  moduleName: string;
  routePath: string;
  legacyUrl: string | null;
  locale: SupportedLocale;
  onBackToKanban?: () => void;
}

/**
 * Fallback redirect card rendered for deferred routes (`/admin/*`, `/wiki/*`, `/issues/*`).
 */
export function LegacyRouteCard({
  moduleName,
  routePath,
  legacyUrl,
  locale,
  onBackToKanban,
}: LegacyRouteCardProps) {
  return (
    <section className="shell-stage-stub" aria-labelledby="legacy-route-heading">
      <div className="shell-stub-card surface-bordered">
        <div className="shell-stub-icon" aria-hidden="true">
          <Icon icon={Landmark} size={20} textWeight={500} />
        </div>
        <div className="shell-stub-eyebrow">
          {moduleName} · <code>{routePath}</code>
        </div>
        <h1 id="legacy-route-heading" className="shell-stub-title">
          {legacyUrl ? t(locale, 'legacyCardTitle') : t(locale, 'legacyCardUnconfiguredTitle')}
        </h1>
        <p id="legacy-route-description" className="shell-stub-body">
          {legacyUrl
            ? t(locale, 'legacyCardDescription')
            : t(locale, 'legacyCardUnconfiguredDescription')}
        </p>
        <div className="shell-stub-actions">
          {onBackToKanban && (
            <button
              type="button"
              className="ui-btn"
              data-variant={legacyUrl ? 'secondary' : 'primary'}
              data-leading-icon="true"
              onClick={onBackToKanban}
            >
              <Icon icon={ArrowLeft} size={14} textWeight={500} directional />
              <span>{t(locale, 'backToKanban')}</span>
            </button>
          )}
          {legacyUrl ? (
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="primary"
              data-trailing-icon="true"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={14} textWeight={500} directional />
            </a>
          ) : (
            <button
              type="button"
              className="ui-btn"
              data-variant="secondary"
              disabled
              aria-describedby="legacy-route-description"
              title={t(locale, 'legacyUnconfiguredHint')}
            >
              <span>{t(locale, 'legacyUnconfiguredHint')}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
