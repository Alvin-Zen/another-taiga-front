import { describe, expect, it } from 'vitest';
import { renderBootError } from './renderBootError';
import { RuntimeConfigError } from './runtimeConfig';

describe('renderBootError', () => {
  it('renders HTTP status and guidance for missing /conf.json', () => {
    const root = document.createElement('div');
    const error = new RuntimeConfigError('HTTP_ERROR', 'Failed to load /conf.json (HTTP 404)', {
      httpStatus: 404,
    });

    renderBootError(root, error);

    const alert = root.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(root.textContent).toContain('HTTP_ERROR · HTTP 404');
    expect(root.textContent).toContain('Failed to load /conf.json (HTTP 404)');
    expect(root.textContent).toContain('try_files /conf.json =404');
  });

  it('renders exact failing Zod schema keys without HTML injection', () => {
    const root = document.createElement('div');
    const error = new RuntimeConfigError(
      'SCHEMA_VALIDATION_ERROR',
      'Invalid /conf.json schema (api: String must contain at least 1 character(s))',
      {
        issues: [
          { path: 'api', message: 'String must contain at least 1 character(s)' },
          { path: 'eventsMaxMissedHeartbeats', message: '<script>alert(1)</script>' },
        ],
      }
    );

    renderBootError(root, error);

    expect(root.querySelector('script')).toBeNull();
    expect(root.textContent).toContain('api');
    expect(root.textContent).toContain('eventsMaxMissedHeartbeats');
    expect(root.textContent).toContain('<script>alert(1)</script>');
  });

  it('renders content-type diagnostic when Nginx returns text/html', () => {
    const root = document.createElement('div');
    const error = new RuntimeConfigError(
      'INVALID_CONTENT_TYPE',
      'Invalid /conf.json content-type "text/html"',
      { contentType: 'text/html' }
    );

    renderBootError(root, error);

    expect(root.textContent).toContain('INVALID_CONTENT_TYPE');
    expect(root.textContent).toContain('Received Content-Type: text/html');
  });
});
