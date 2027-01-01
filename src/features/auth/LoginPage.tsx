import { useRef, useState, type FormEvent } from 'react';
import { ExternalLink, KeyRound, Moon, ShieldCheck, Sun } from 'lucide-react';
import { Button, Icon } from '../../components/ui';
import type { RuntimeConfig } from '../../config/runtimeConfig';
import { t, type SupportedLocale } from '../../i18n';
import { sanitizeNextPath } from '../filters/searchSchema';
import { buildLegacyTaigaUrl } from '../projects/projectsApi';
import { getEnabledOAuthProviders } from './authApi';
import { useAuth } from './AuthContext';
import './auth.css';

export interface LoginPageProps {
  config: RuntimeConfig;
  locale: SupportedLocale;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  nextPath?: string;
  onSuccess: (redirectPath: string) => void;
}

export function LoginPage({
  config,
  locale,
  theme,
  onToggleTheme,
  nextPath,
  onSuccess,
}: LoginPageProps) {
  const { login, isSubmitting, error: authError, clearError } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const oauthProviders = getEnabledOAuthProviders(config);
  const legacyLoginUrl = buildLegacyTaigaUrl(config.api, '/login', config.legacyUrl);
  const isLdap = config.loginFormType === 'ldap';
  const targetNext = sanitizeNextPath(nextPath, '/');

  const combinedError = validationError ?? authError;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    clearError();

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setValidationError(t(locale, 'validationRequired'));
      if (!trimmedUser) {
        usernameRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }
      return;
    }

    setValidationError(null);
    try {
      await login({
        username: trimmedUser,
        password,
        type: config.loginFormType,
      });
      onSuccess(targetNext);
    } catch {
      // AuthContext stores the error message for the alert region.
    }
  }

  return (
    <div className="auth-shell">
      <header className="auth-topbar">
        <span className="auth-brand">{t(locale, 'brandName')}</span>
        <div className="auth-topbar-actions">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t(locale, 'themeDark') : t(locale, 'themeLight')}
          >
            <Icon icon={theme === 'dark' ? Sun : Moon} size={14} textWeight={500} />
          </Button>
          {legacyLoginUrl && (
            <a
              href={legacyLoginUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="auth-legacy-link"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={13} textWeight={500} directional />
            </a>
          )}
        </div>
      </header>

      <main id="main-content" className="auth-main" tabIndex={-1}>
        <section className="auth-card surface-bordered" aria-labelledby="login-heading">
          <div className="auth-card-header">
            <div className="auth-mode-row">
              <span className="auth-mode-badge" data-mode={config.loginFormType}>
                <Icon icon={isLdap ? ShieldCheck : KeyRound} size={13} textWeight={500} />
                <span>{isLdap ? t(locale, 'loginModeLdap') : t(locale, 'loginModeNormal')}</span>
              </span>
            </div>
            <h1 id="login-heading" className="auth-title">
              {t(locale, 'loginTitle')}
            </h1>
            <p className="auth-subtitle">{t(locale, 'loginSubtitle')}</p>
          </div>

          <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
            <div className="auth-field">
              <label htmlFor="login-username" className="auth-label">
                {t(locale, 'usernameLabel')}
              </label>
              <input
                ref={usernameRef}
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (validationError) setValidationError(null);
                  if (authError) clearError();
                }}
                aria-invalid={Boolean(validationError && !username.trim())}
                aria-describedby={combinedError ? 'login-error' : undefined}
                className="auth-input"
              />
            </div>

            <div className="auth-field">
              <label htmlFor="login-password" className="auth-label">
                {t(locale, 'passwordLabel')}
              </label>
              <input
                ref={passwordRef}
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (validationError) setValidationError(null);
                  if (authError) clearError();
                }}
                aria-invalid={Boolean(validationError && !password)}
                aria-describedby={combinedError ? 'login-error' : undefined}
                className="auth-input"
              />
            </div>

            <div
              id="login-error"
              role="alert"
              className="auth-error"
              hidden={!combinedError}
            >
              {combinedError ?? ''}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="auth-submit"
              aria-busy={isSubmitting}
            >
              {isSubmitting ? t(locale, 'signingIn') : t(locale, 'signInButton')}
            </Button>
          </form>

          {oauthProviders.length > 0 && (
            <div className="auth-oauth-section">
              <div className="auth-divider">
                <span>{t(locale, 'oauthDivider')}</span>
              </div>
              <div className="auth-oauth-list">
                {oauthProviders.map((provider) => (
                  <a
                    key={provider.id}
                    href={provider.href}
                    className="auth-oauth-btn surface-bordered"
                  >
                    <span>{t(locale, provider.labelKey)}</span>
                    <Icon icon={ExternalLink} size={13} textWeight={500} directional />
                  </a>
                ))}
              </div>
              <p className="auth-oauth-note">{t(locale, 'oauthNote')}</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
