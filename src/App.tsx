import type { RuntimeConfig } from './config/runtimeConfig';
import './styles/boot.css';

export interface AppProps {
  config: RuntimeConfig;
}

/**
 * Phase 0 runtime shell mounted only after `/conf.json` passes Zod validation.
 */
export function App({ config }: AppProps) {
  return (
    <main className="boot-shell">
      <section className="boot-card" aria-label="Runtime configuration summary">
        <header className="boot-header">
          <h1 className="boot-title">another-taiga-front</h1>
          <span className="boot-status">Runtime Config Verified</span>
        </header>
        <p className="boot-subtitle">
          Zero-rebuild runtime configuration loaded from <code>/conf.json</code> and validated via
          Zod prior to application bootstrap.
        </p>
        <dl className="boot-grid">
          <div className="boot-item">
            <dt>API Base URL</dt>
            <dd>{config.api}</dd>
          </div>
          <div className="boot-item">
            <dt>Events WebSocket URL</dt>
            <dd>{config.eventsUrl ?? 'Disabled (null)'}</dd>
          </div>
          <div className="boot-item">
            <dt>Default Language</dt>
            <dd>{config.defaultLanguage}</dd>
          </div>
          <div className="boot-item">
            <dt>Login Mode</dt>
            <dd>{config.loginFormType}</dd>
          </div>
          <div className="boot-item">
            <dt>Public Registration</dt>
            <dd>{config.publicRegisterEnabled ? 'Enabled' : 'Disabled'}</dd>
          </div>
          <div className="boot-item">
            <dt>Heartbeat Interval / Missed Limit</dt>
            <dd className="tabular-nums">
              {config.eventsHeartbeatIntervalTime} ms / {config.eventsMaxMissedHeartbeats}
            </dd>
          </div>
          <div className="boot-item">
            <dt>Reconnect Try Interval</dt>
            <dd className="tabular-nums">{config.eventsReconnectTryInterval} ms</dd>
          </div>
          <div className="boot-item">
            <dt>Max Upload Size</dt>
            <dd className="tabular-nums">
              {config.maxUploadFileSize !== null ? `${config.maxUploadFileSize} bytes` : 'Unlimited'}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
