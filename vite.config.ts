import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const configDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * Serves /conf.json only during `vite dev` without placing a static conf.json
 * inside `public/`, guaranteeing `dist/` never embeds build-time runtime config.
 */
function devRuntimeConfigPlugin(): Plugin {
  return {
    name: 'taiga-dev-runtime-config',
    configureServer(server) {
      server.middlewares.use('/conf.json', (_req, res) => {
        const localOverridePath = path.resolve(configDir, 'conf.local.json');
        const examplePath = path.resolve(configDir, 'docker/conf.example.json');
        const targetPath = fs.existsSync(localOverridePath) ? localOverridePath : examplePath;

        if (!fs.existsSync(targetPath)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Local dev conf.json not found' }));
          return;
        }

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        fs.createReadStream(targetPath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), react(), devRuntimeConfigPlugin()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
