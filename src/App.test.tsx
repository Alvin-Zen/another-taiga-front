import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory } from '@tanstack/react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { RuntimeConfigSchema } from './config/runtimeConfig';

describe('App root router shell', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('redirects unauthenticated root route to /login with runtime config mode', async () => {
    const config = RuntimeConfigSchema.parse({
      api: 'https://taiga.example.com/api/v1/',
      eventsUrl: 'wss://taiga.example.com/events',
      defaultLanguage: 'en',
      publicRegisterEnabled: true,
      loginFormType: 'ldap',
      maxUploadFileSize: 5242880,
    });

    const history = createMemoryHistory({ initialEntries: ['/'] });
    render(<App config={config} history={history} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign in to Taiga' })).toBeInTheDocument();
    });
    expect(screen.getByText('LDAP Login')).toBeInTheDocument();
  });
});
