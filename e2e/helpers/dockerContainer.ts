import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface StartedContainer {
  id: string;
  port: number;
  baseUrl: string;
  stop: () => void;
}

export const DEFAULT_E2E_IMAGE_TAG = process.env.E2E_IMAGE_TAG ?? 'another-taiga-front:e2e';
export const MAX_COMPRESSED_IMAGE_BYTES = 25_000_000;

function runDocker(args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

export function ensureDockerImageBuilt(imageTag = DEFAULT_E2E_IMAGE_TAG): void {
  if (process.env.E2E_SKIP_DOCKER_BUILD === '1') {
    return;
  }
  const repoRoot = path.resolve(process.cwd());
  execFileSync('docker', ['build', '-t', imageTag, repoRoot], {
    stdio: 'pipe',
  });
}

export function getCompressedImageSizeBytes(imageTag = DEFAULT_E2E_IMAGE_TAG): number {
  const out = execFileSync(
    'bash',
    ['-c', 'set -o pipefail; docker save "$1" | gzip -c | wc -c', '_', imageTag],
    { encoding: 'utf8' }
  ).trim();
  const bytes = Number.parseInt(out, 10);
  if (!Number.isFinite(bytes) || bytes <= 0) {
    throw new Error(`Failed to measure compressed image size from output: "${out}"`);
  }
  return bytes;
}

async function waitForHttp(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for container at ${url}: ${String(lastError)}`);
}

export interface StartContainerOptions {
  imageTag?: string;
  env?: Record<string, string>;
  confJson?: Record<string, unknown>;
  readOnlyRootFs?: boolean;
  waitPath?: string;
}

export async function startContainer(options: StartContainerOptions = {}): Promise<StartedContainer> {
  const imageTag = options.imageTag ?? DEFAULT_E2E_IMAGE_TAG;
  const tempDir = options.confJson
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'atf-e2e-conf-'))
    : null;

  const args: string[] = ['run', '-d', '-p', '127.0.0.1:0:8080'];

  if (options.readOnlyRootFs) {
    args.push(
      '--read-only',
      '--tmpfs',
      '/tmp:rw,mode=1777',
      '--tmpfs',
      '/var/cache/nginx:rw,uid=101,gid=101'
    );
  }

  if (options.env) {
    for (const [key, value] of Object.entries(options.env)) {
      args.push('-e', `${key}=${value}`);
    }
  }

  if (tempDir && options.confJson) {
    const confFile = path.join(tempDir, 'conf.json');
    fs.writeFileSync(confFile, JSON.stringify(options.confJson, null, 2), { mode: 0o644 });
    args.push('-v', `${confFile}:/usr/share/nginx/html/conf.json:ro`);
  }

  args.push(imageTag);

  const id = runDocker(args);
  let cleaned = false;

  const stop = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      execFileSync('docker', ['rm', '-f', id], { stdio: 'ignore' });
    } catch {
      // Container may already be removed
    }
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  };

  try {
    const portLine = runDocker(['port', id, '8080/tcp']).split('\n')[0] ?? '';
    const portStr = portLine.split(':').pop() ?? '';
    const port = Number.parseInt(portStr, 10);
    if (!Number.isFinite(port) || port <= 0) {
      throw new Error(`Unable to resolve container port from "${portLine}"`);
    }

    const baseUrl = `http://127.0.0.1:${port}`;
    await waitForHttp(`${baseUrl}${options.waitPath ?? '/'}`);
    return { id, port, baseUrl, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

export function execInContainer(containerId: string, cmd: string[]): string {
  return runDocker(['exec', containerId, ...cmd]);
}
