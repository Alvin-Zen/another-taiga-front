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

  const wrapper = createStyledElement('main', {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    boxSizing: 'border-box',
    fontFamily:
      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    backgroundColor: '#f8fafc',
    color: '#0f172a',
  });
  wrapper.setAttribute('role', 'alert');
  wrapper.setAttribute('aria-live', 'assertive');

  const card = createStyledElement('section', {
    width: '100%',
    maxWidth: '640px',
    padding: '20px',
    borderRadius: '14px',
    backgroundColor: '#ffffff',
    border: '1px solid rgba(15, 23, 42, 0.14)',
    boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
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
      backgroundColor: '#fee2e2',
      color: '#991b1b',
      border: '1px solid rgba(153, 27, 27, 0.25)',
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
      color: '#334155',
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
        color: '#475569',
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
        color: '#475569',
      },
      'Failing Configuration Keys'
    );

    const list = createStyledElement('ul', {
      margin: '0 0 16px 0',
      padding: '12px 12px 12px 28px',
      borderRadius: '8px',
      backgroundColor: '#f8fafc',
      border: '1px solid rgba(15, 23, 42, 0.12)',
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
          color: '#991b1b',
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
      borderTop: '1px solid rgba(15, 23, 42, 0.1)',
      fontSize: '12px',
      lineHeight: '1.5',
      color: '#475569',
    },
    'Ensure /conf.json is mounted at /usr/share/nginx/html/conf.json or provided via TAIGA_* container environment variables, and verify Nginx serves location = /conf.json with try_files /conf.json =404.'
  );

  card.append(hint);
  wrapper.append(card);
  root.append(wrapper);
}
