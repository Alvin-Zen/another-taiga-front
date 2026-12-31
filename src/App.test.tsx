import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { RuntimeConfigSchema } from './config/runtimeConfig';

describe('App runtime bootstrap shell', () => {
  it('renders verified runtime config values', () => {
    const config = RuntimeConfigSchema.parse({
      api: 'https://taiga.example.com/api/v1/',
      eventsUrl: 'wss://taiga.example.com/events',
      defaultLanguage: 'en',
      publicRegisterEnabled: true,
      loginFormType: 'ldap',
      maxUploadFileSize: 5242880,
    });

    render(<App config={config} />);

    expect(screen.getByText('Runtime Config Verified')).toBeInTheDocument();
    expect(screen.getByText('https://taiga.example.com/api/v1/')).toBeInTheDocument();
    expect(screen.getByText('wss://taiga.example.com/events')).toBeInTheDocument();
    expect(screen.getByText('ldap')).toBeInTheDocument();
    expect(screen.getByText('Enabled')).toBeInTheDocument();
    expect(screen.getByText('5242880 bytes')).toBeInTheDocument();
  });
});
