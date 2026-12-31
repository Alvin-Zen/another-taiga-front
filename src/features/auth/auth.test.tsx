import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimeConfigSchema } from '../../config/runtimeConfig';
import { AuthProvider } from './AuthContext';
import { LoginPage } from './LoginPage';

describe('LoginPage', () => {
  afterEach(() => {
    cleanup();
  });
  it('renders LDAP mode badge and configured OAuth providers from conf.json', () => {
    const config = RuntimeConfigSchema.parse({
      api: 'https://project.will-will.win/api/v1/',
      loginFormType: 'ldap',
      enableGithubAuth: true,
      enableGitlabAuth: true,
    });

    render(
      <AuthProvider apiBaseUrl={config.api} initialSession={null}>
        <LoginPage
          config={config}
          locale="en"
          theme="light"
          onToggleTheme={vi.fn()}
          onSuccess={vi.fn()}
        />
      </AuthProvider>
    );

    expect(screen.getByText('LDAP Login')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub/i })).toHaveAttribute(
      'href',
      'https://project.will-will.win/login?type=github'
    );
    expect(screen.getByRole('link', { name: /GitLab/i })).toHaveAttribute(
      'href',
      'https://project.will-will.win/login?type=gitlab'
    );
  });

  it('validates on submit while keeping the submit button enabled', async () => {
    const config = RuntimeConfigSchema.parse({
      api: 'https://project.will-will.win/api/v1/',
      loginFormType: 'normal',
    });

    render(
      <AuthProvider apiBaseUrl={config.api} initialSession={null}>
        <LoginPage
          config={config}
          locale="en"
          theme="light"
          onToggleTheme={vi.fn()}
          onSuccess={vi.fn()}
        />
      </AuthProvider>
    );

    const submitBtn = screen.getByRole('button', { name: 'Sign in' });
    expect(submitBtn).not.toBeDisabled();

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Enter both your username and password.');
    });
    expect(screen.getByLabelText('Username or email')).toHaveAttribute('aria-invalid', 'true');
  });

  it('redirects to sanitized ?next= path on successful login and blocks open redirects', async () => {
    const config = RuntimeConfigSchema.parse({
      api: 'https://project.will-will.win/api/v1/',
      loginFormType: 'normal',
    });
    const loginFn = vi.fn().mockResolvedValue({
      authToken: 'token-123',
      refreshToken: 'refresh-123',
      user: { id: 1, username: 'alice', fullName: 'Alice' },
    });
    const onSuccess = vi.fn();

    const { rerender } = render(
      <AuthProvider apiBaseUrl={config.api} initialSession={null} loginFn={loginFn}>
        <LoginPage
          config={config}
          locale="en"
          theme="light"
          onToggleTheme={vi.fn()}
          nextPath="/project/demo/kanban?peek=us-13"
          onSuccess={onSuccess}
        />
      </AuthProvider>
    );

    fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith('/project/demo/kanban?peek=us-13');
    });

    onSuccess.mockClear();
    rerender(
      <AuthProvider apiBaseUrl={config.api} initialSession={null} loginFn={loginFn}>
        <LoginPage
          config={config}
          locale="en"
          theme="light"
          onToggleTheme={vi.fn()}
          nextPath="//evil.example.com/phish"
          onSuccess={onSuccess}
        />
      </AuthProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith('/');
    });
  });

  it('prevents duplicate login submissions while a request is in flight', async () => {
    const config = RuntimeConfigSchema.parse({
      api: 'https://project.will-will.win/api/v1/',
      loginFormType: 'normal',
    });
    let resolveLogin!: (value: {
      authToken: string;
      refreshToken: string;
      user: { id: number; username: string; fullName: string };
    }) => void;
    const loginFn = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        })
    );
    const onSuccess = vi.fn();

    render(
      <AuthProvider apiBaseUrl={config.api} initialSession={null} loginFn={loginFn}>
        <LoginPage
          config={config}
          locale="en"
          theme="light"
          onToggleTheme={vi.fn()}
          onSuccess={onSuccess}
        />
      </AuthProvider>
    );

    fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });

    const submitBtn = screen.getByRole('button', { name: 'Sign in' });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(submitBtn).toHaveAttribute('aria-busy', 'true');
    });

    fireEvent.click(submitBtn);
    expect(loginFn).toHaveBeenCalledTimes(1);

    resolveLogin({
      authToken: 'token-123',
      refreshToken: 'refresh-123',
      user: { id: 1, username: 'alice', fullName: 'Alice' },
    });
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
