import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { renderBootError } from './config/renderBootError';
import { isRtlLanguage, loadRuntimeConfig } from './config/runtimeConfig';

async function bootstrap(): Promise<void> {
  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Root mount element #root not found in document');
  }

  try {
    const config = await loadRuntimeConfig();
    document.documentElement.lang = config.defaultLanguage;
    document.documentElement.dir = isRtlLanguage(config) ? 'rtl' : 'ltr';

    createRoot(rootElement).render(
      <StrictMode>
        <App config={config} />
      </StrictMode>
    );
  } catch (error) {
    renderBootError(rootElement, error);
  }
}

void bootstrap();
