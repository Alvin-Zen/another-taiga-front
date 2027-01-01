import { ExternalLink, X } from 'lucide-react';
import { Button, Icon } from '../../components/ui';
import { t, type SupportedLocale } from '../../i18n';

export interface PeekDrawerStubProps {
  projectSlug: string;
  peekRef: number;
  legacyUrl: string;
  locale: SupportedLocale;
  onClose: () => void;
}

/**
 * Push-Aside Peek Dock stub reserving the side-by-side split slot in `AppShell`.
 * Wave 4 replaces this inner body with the resizable 420px ~ 55% Peek Dock.
 */
export function PeekDrawerStub({
  projectSlug,
  peekRef,
  legacyUrl,
  locale,
  onClose,
}: PeekDrawerStubProps) {
  return (
    <aside
      className="shell-peek-stub"
      aria-label={`${t(locale, 'stubPeekTitle')} #${peekRef}`}
    >
      <header className="shell-peek-header">
        <span className="shell-peek-title tabular-nums">
          {projectSlug} · #{peekRef}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          aria-label={t(locale, 'closePeek')}
        >
          <Icon icon={X} size={14} textWeight={500} />
        </Button>
      </header>
      <div className="shell-peek-body scroll-contain">
        <p className="shell-stub-body">
          Push-Aside Peek Dock slot ready for Wave 4 (<code>?peek=us-{peekRef}</code>).
        </p>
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
    </aside>
  );
}

export default PeekDrawerStub;
