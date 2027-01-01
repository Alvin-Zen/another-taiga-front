import { RuntimeConfigError } from './runtimeConfig';

function createStyledElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: Partial<CSSStyleDeclaration>,
  text?: string
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  Object.assign(element.style, styles);
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

const BOOT_ERROR_STYLES = `
.atf-boot-error {
  --be-canvas: oklch(0.985 0.002 260);
  --be-card: oklch(1 0 0);
  --be-subtle: oklch(0.985 0.002 260);
  --be-text-primary: oklch(0.205 0.015 260);
  --be-text-secondary: oklch(0.39 0.015 260);
  --be-text-muted: oklch(0.45 0.015 260);
  --be-border: oklch(0 0 0 / 0.14);
  --be-border-soft: oklch(0 0 0 / 0.1);
  --be-danger-bg: oklch(0.945 0.035 25);
  --be-danger-text: oklch(0.42 0.18 25);
  --be-danger-border: oklch(0.42 0.18 25 / 0.25);
  --be-shadow: 0 4px 16px oklch(0.205 0.015 260 / 0.08);
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  .atf-boot-error {
    --be-canvas: oklch(0.165 0.01 260);
    --be-card: oklch(0.205 0.012 260);
    --be-subtle: oklch(0.235 0.012 260);
    --be-text-primary: oklch(0.955 0.005 260);
    --be-text-secondary: oklch(0.8 0.01 260);
    --be-text-muted: oklch(0.71 0.012 260);
    --be-border: oklch(1 0 0 / 0.14);
    --be-border-soft: oklch(1 0 0 / 0.1);
    --be-danger-bg: oklch(0.26 0.065 25);
    --be-danger-text: oklch(0.82 0.11 25);
    --be-danger-border: oklch(0.69 0.17 25 / 0.35);
    --be-shadow: 0 8px 24px oklch(0 0 0 / 0.45);
    color-scheme: dark;
  }
}
`;

/**
 * Renders a zero-dependency diagnostic error screen directly into `root`
 * when `/conf.json` fails to load or validate prior to React initialization.
 */
export function renderBootError(root: HTMLElement, error: unknown): void {
  const configError =
    error instanceof RuntimeConfigError
      ? error
      : new RuntimeConfigError(
          'NETWORK_ERROR',
          error instanceof Error ? error.message : 'Unknown runtime configuration failure',
          { cause: error }
        );

  root.replaceChildren();

  const styleEl = document.createElement('style');
  styleEl.textContent = BOOT_ERROR_STYLES;

  const wrapper = createStyledElement('main', {
    minHeight: '100dvh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    boxSizing: 'border-box',
    fontFamily:
      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    backgroundColor: 'var(--be-canvas)',
    color: 'var(--be-text-primary)',
  });
  wrapper.className = 'atf-boot-error';
  wrapper.setAttribute('role', 'alert');
  wrapper.setAttribute('aria-live', 'assertive');

  const card = createStyledElement('section', {
    width: '100%',
    maxWidth: '640px',
    padding: '20px',
    borderRadius: '14px',
    backgroundColor: 'var(--be-card)',
    border: '1px solid var(--be-border)',
    boxShadow: 'var(--be-shadow)',
  });

  const badge = createStyledElement(
    'span',
    {
      display: 'inline-block',
      padding: '4px 10px',
      borderRadius: '6px',
      fontSize: '12px',
      fontWeight: '600',
      letterSpacing: '0.02em',
      fontVariantNumeric: 'tabular-nums',
      backgroundColor: 'var(--be-danger-bg)',
      color: 'var(--be-danger-text)',
      border: '1px solid var(--be-danger-border)',
      marginBottom: '12px',
    },
    configError.httpStatus !== undefined
      ? `${configError.code} · HTTP ${configError.httpStatus}`
      : configError.code
  );

  const heading = createStyledElement(
    'h1',
    {
      margin: '0 0 8px 0',
      fontSize: '20px',
      fontWeight: '600',
      lineHeight: '1.3',
    },
    'Runtime Configuration Error (/conf.json)'
  );

  const summary = createStyledElement(
    'p',
    {
      margin: '0 0 16px 0',
      fontSize: '14px',
      lineHeight: '1.5',
      color: 'var(--be-text-secondary)',
    },
    configError.message
  );

  card.append(badge, heading, summary);

  if (configError.contentType) {
    const ctLine = createStyledElement(
      'p',
      {
        margin: '0 0 12px 0',
        fontSize: '13px',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        color: 'var(--be-text-muted)',
      },
      `Received Content-Type: ${configError.contentType}`
    );
    card.append(ctLine);
  }

  if (configError.issues.length > 0) {
    const issuesHeading = createStyledElement(
      'h2',
      {
        margin: '0 0 8px 0',
        fontSize: '13px',
        fontWeight: '600',
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        color: 'var(--be-text-muted)',
      },
      'Failing Configuration Keys'
    );

    const list = createStyledElement('ul', {
      margin: '0 0 16px 0',
      padding: '12px 12px 12px 28px',
      borderRadius: '8px',
      backgroundColor: 'var(--be-subtle)',
      border: '1px solid var(--be-border-soft)',
      fontSize: '13px',
      lineHeight: '1.5',
    });

    for (const issue of configError.issues) {
      const item = createStyledElement('li', { marginBottom: '4px' });
      const keyEl = createStyledElement(
        'code',
        {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          fontWeight: '600',
          color: 'var(--be-danger-text)',
        },
        issue.path
      );
      const sep = document.createTextNode(`: ${issue.message}`);
      item.append(keyEl, sep);
      list.append(item);
    }

    card.append(issuesHeading, list);
  }

  const hint = createStyledElement(
    'p',
    {
      margin: '0',
      paddingTop: '12px',
      borderTop: '1px solid var(--be-border-soft)',
      fontSize: '12px',
      lineHeight: '1.5',
      color: 'var(--be-text-muted)',
    },
    'Ensure /conf.json is mounted at /usr/share/nginx/html/conf.json or provided via TAIGA_* container environment variables, and verify Nginx serves location = /conf.json with try_files /conf.json =404.'
  );

  card.append(hint);
  wrapper.append(card);
  root.append(styleEl, wrapper);
}
