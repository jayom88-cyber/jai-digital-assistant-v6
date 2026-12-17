import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(WORKSPACE_ROOT, 'public');

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Failed to acquire free port')));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function spawnServer(mode: 'production' | 'development'): Promise<{
  child: ChildProcess;
  port: number;
  baseUrl: string;
}> {
  const port = await getFreePort();

  const child = spawn(process.execPath, ['--import', 'tsx', path.join(WORKSPACE_ROOT, 'server.ts')], {
    cwd: WORKSPACE_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: mode,
      DISABLE_HMR: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  let stderrBuf = '';

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(
        new Error(
          `Timed out waiting for ${mode} server on port ${port}.\nstdout: ${stdoutBuf}\nstderr: ${stderrBuf}`
        )
      );
    }, 15000);

    const onData = (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      stdoutBuf += text;
      if (stdoutBuf.includes(`:${port}`)) {
        clearTimeout(timeout);
        resolve();
      }
    };

    child.stdout?.on('data', onData);
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf-8');
    });

    child.once('exit', (code) => {
      clearTimeout(timeout);
      reject(
        new Error(
          `${mode} server exited prematurely (code=${code}).\nstdout: ${stdoutBuf}\nstderr: ${stderrBuf}`
        )
      );
    });
  });

  return {
    child,
    port,
    baseUrl: `http://127.0.0.1:${port}`,
  };
}

async function stopServer(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const killTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve();
    }, 3000);

    child.once('exit', () => {
      clearTimeout(killTimer);
      resolve();
    });

    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(killTimer);
      resolve();
    }
  });
}

function sendRawWebSocketUpgrade(
  port: number,
  targetPath: string
): Promise<{ statusCode: number; headersRaw: string; body: string }> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    let rawResponse = '';

    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`Timed out waiting for WebSocket upgrade response on ${targetPath}`));
    }, 5000);

    socket.on('connect', () => {
      const request = [
        `GET ${targetPath} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
        'Connection: Upgrade',
        'Upgrade: websocket',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version: 13',
        '',
        '',
      ].join('\r\n');
      socket.write(request);
    });

    socket.on('data', (chunk) => {
      rawResponse += chunk.toString('utf-8');
    });

    socket.on('end', () => {
      clearTimeout(timer);
      const [headersRaw = '', ...bodyParts] = rawResponse.split('\r\n\r\n');
      const statusMatch = headersRaw.match(/^HTTP\/1\.1\s+(\d{3})/);
      const statusCode = statusMatch ? Number(statusMatch[1]) : 0;
      resolve({
        statusCode,
        headersRaw,
        body: bodyParts.join('\r\n\r\n'),
      });
    });

    socket.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function assertSanitizedErrorPayload(rawBody: string): { error: string; retryAfter?: number } {
  expect(rawBody).not.toContain('GEMINI_API_KEY');
  expect(rawBody).not.toMatch(/\bat\s+\S+\s+\([^)]+:\d+:\d+\)/);
  expect(rawBody).not.toMatch(/SyntaxError:|TypeError:|ReferenceError:/);

  const parsed = JSON.parse(rawBody) as { error?: unknown; retryAfter?: number };
  expect(typeof parsed.error).toBe('string');
  expect((parsed.error as string).trim().length).toBeGreaterThan(0);
  return parsed as { error: string; retryAfter?: number };
}

describe('Public Studio & Brand Asset Integrity', () => {
  const REQUIRED_ASSETS = [
    // JAILA studio avatar & expression layers
    'avatars/jaila-resting.jpg',
    'avatars/jaila-idle.mp4',
    'avatars/jaila-thinking.mp4',
    'avatars/jaila-listening.mp4',
    'avatars/jaila-speaking.mp4',
    'avatars/jaila-bargein.mp4',
    'avatars/jaila-smile.mp4',
    'avatars/jaila-surprise.mp4',
    'avatars/jaila-empathy.mp4',
    'avatars/jaila-laugh.mp4',
    'avatars/jaila-birthday.mp4',
    'avatars/jaila-juggle.mp4',
    // Founder, mandala & backdrop assets
    'avatars/jay-rio.jpg',
    'assets/jai-mandala.jpg',
    'assets/backgrounds/nebula-jaila.webp',
  ];

  it.each(REQUIRED_ASSETS)('verifies public/%s exists and is non-empty on disk', (relativeAssetPath) => {
    const fullPath = path.join(PUBLIC_DIR, relativeAssetPath);
    expect(fs.existsSync(fullPath)).toBe(true);
    const stat = fs.statSync(fullPath);
    expect(stat.isFile()).toBe(true);
    expect(stat.size).toBeGreaterThan(0);
  });
});

describe('Backend HTTP & WebSocket Security Boundaries (server.ts)', () => {
  let prodServer: { child: ChildProcess; port: number; baseUrl: string } | null = null;
  let devServer: { child: ChildProcess; port: number; baseUrl: string } | null = null;

  beforeAll(async () => {
    prodServer = await spawnServer('production');
    devServer = await spawnServer('development');
  });

  afterAll(async () => {
    await Promise.all([
      stopServer(prodServer?.child ?? null),
      stopServer(devServer?.child ?? null),
    ]);
  });

  it('rejects unauthenticated /api/gemini requests in production with HTTP 401 and sanitized JSON', async () => {
    const res = await fetch(`${prodServer!.baseUrl}/api/gemini`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Hello JAILA' }),
    });

    const rawBody = await res.text();
    expect(res.status).toBe(401);
    assertSanitizedErrorPayload(rawBody);
  });

  it('rejects invalid Bearer tokens on /api/gemini with HTTP 401 and sanitized JSON', async () => {
    const res = await fetch(`${prodServer!.baseUrl}/api/gemini`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.jwt.token',
      },
      body: JSON.stringify({ prompt: 'Hello JAILA' }),
    });

    const rawBody = await res.text();
    expect(res.status).toBe(401);
    assertSanitizedErrorPayload(rawBody);
  });

  it('rejects unauthenticated and invalid-token /live WebSocket upgrades in production with HTTP 401', async () => {
    const missingTokenRes = await sendRawWebSocketUpgrade(prodServer!.port, '/live');
    expect(missingTokenRes.statusCode).toBe(401);
    assertSanitizedErrorPayload(missingTokenRes.body);

    const invalidTokenRes = await sendRawWebSocketUpgrade(
      prodServer!.port,
      '/live?token=invalid.jwt.token'
    );
    expect(invalidTokenRes.statusCode).toBe(401);
    assertSanitizedErrorPayload(invalidTokenRes.body);
  });

  it('returns HTTP 400 with sanitized JSON on malformed JSON payloads without leaking stack traces', async () => {
    const res = await fetch(`${prodServer!.baseUrl}/api/gemini`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{malformed-json',
    });

    const rawBody = await res.text();
    expect(res.status).toBe(400);
    const parsed = assertSanitizedErrorPayload(rawBody);
    expect(parsed.error.toLowerCase()).toContain('json');
  });

  it('enforces sliding-window rate limits with HTTP 429 and Retry-After header on burst traffic', async () => {
    const testIp = '198.51.100.77';

    // /api/generate-music allows 5 req/min; empty JSON payload fails fast with 400 without calling Gemini
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${devServer!.baseUrl}/api/generate-music`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': testIp,
        },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(400);
      assertSanitizedErrorPayload(await res.text());
    }

    // 6th request within the same window must trip the sliding-window rate limiter
    const throttled = await fetch(`${devServer!.baseUrl}/api/generate-music`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': testIp,
      },
      body: JSON.stringify({}),
    });

    const rawBody = await throttled.text();
    expect(throttled.status).toBe(429);

    const retryAfterHeader = throttled.headers.get('retry-after');
    expect(retryAfterHeader).not.toBeNull();
    expect(Number(retryAfterHeader)).toBeGreaterThan(0);

    const parsed = assertSanitizedErrorPayload(rawBody);
    expect(typeof parsed.retryAfter).toBe('number');
    expect(parsed.retryAfter!).toBeGreaterThan(0);
  });
});
