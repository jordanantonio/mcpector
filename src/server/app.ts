import express, { type Express } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SseHub } from './sseHub.js';
import { SessionManager, type ConnectRequest } from './sessionManager.js';
import { createApiRouter } from './api.js';
import { ProfileStore } from '../config/profiles.js';

export interface InspectorServerOptions {
  host?: string;
  port?: number;
  webDir?: string;
  defaultTimeoutMs?: number;
  profiles?: ProfileStore;
  initialConnection?: ConnectRequest;
}

export interface InspectorServerHandle {
  app: Express;
  server: http.Server;
  host: string;
  port: number;
  url: string;
  session: SessionManager;
  close: () => Promise<void>;
}

export function resolveWebDistDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../web'),
    path.resolve(currentDir, '../../dist/web'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0];
}

export function createInspectorApp(options: {
  host?: string;
  webDir?: string;
  defaultTimeoutMs?: number;
  profiles?: ProfileStore;
} = {}): { app: Express; session: SessionManager; hub: SseHub } {
  const app = express();
  const hub = new SseHub();
  const session = new SessionManager(hub, options.defaultTimeoutMs);

  // This API can start local processes. Reject foreign browser origins and hosts
  // before parsing requests, including requests to the event stream.
  const hosts = new Set(['127.0.0.1', 'localhost', '[::1]', (options.host ?? '127.0.0.1').toLowerCase()]);
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (!hosts.has(req.hostname?.toLowerCase()) ||
        (origin && origin !== req.protocol + '://' + req.get('host'))) {
      res.status(403).json({ error: 'Untrusted inspector host or origin' });
      return;
    }
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use('/api', createApiRouter(session, hub, options.profiles));

  const webDir = options.webDir ?? resolveWebDistDir();
  if (fs.existsSync(webDir)) {
    app.use(express.static(webDir));
    app.get('/{*splat}', (_req, res, next) => {
      const indexFile = path.join(webDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        next();
      }
    });
  }

  return { app, session, hub };
}

export async function startInspectorServer(
  options: InspectorServerOptions = {},
): Promise<InspectorServerHandle> {
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 6274;
  const { app, session, hub } = createInspectorApp({
    host,
    webDir: options.webDir,
    defaultTimeoutMs: options.defaultTimeoutMs,
    profiles: options.profiles,
  });

  const server = http.createServer(app);
  try {
    if (options.initialConnection) await session.connect(options.initialConnection);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(requestedPort, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    hub.close();
    await session.disconnect();
    throw error;
  }

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : requestedPort;
  const url = `http://${host.includes(':') ? `[${host}]` : host}:${port}`;

  return {
    app,
    server,
    host,
    port,
    url,
    session,
    close: async () => {
      await session.disconnect();
      hub.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
