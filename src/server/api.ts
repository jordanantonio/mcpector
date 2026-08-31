import { Router, type Request, type Response } from 'express';
import { discoverServers } from '../config/discover.js';
import { ProfileStore } from '../config/profiles.js';
import { exportAsHar, exportAsJsonTrace } from '../traffic/exporter.js';
import { diffJson } from '../traffic/diff.js';
import type { SessionManager, ConnectRequest } from './sessionManager.js';
import type { SseHub } from './sseHub.js';

function isConnectRequest(body: unknown): body is ConnectRequest {
  if (!body || typeof body !== 'object' || !('mode' in body)) return false;
  if (body.mode === 'demo') return true;
  if (body.mode === 'stdio') {
    return 'command' in body && typeof body.command === 'string' && !!body.command.trim() &&
      (!('args' in body) || (Array.isArray(body.args) && body.args.every(arg => typeof arg === 'string')));
  }
  if (body.mode !== 'http' || !('url' in body) || typeof body.url !== 'string') return false;
  return URL.canParse(body.url) && ['http:', 'https:'].includes(new URL(body.url).protocol);
}

export function createApiRouter(
  session: SessionManager,
  hub: SseHub,
  profiles = new ProfileStore(),
): Router {
  const router = Router();
  let connecting = false;

  router.get('/events', (_req: Request, res: Response) => {
    hub.subscribe(res);
  });

  router.get('/status', (_req: Request, res: Response) => {
    res.json(session.getStatus());
  });

  router.post('/connect', async (req: Request, res: Response) => {
    if (!isConnectRequest(req.body)) {
      res.status(400).json({ error: 'Expected demo, a stdio command, or an HTTP(S) URL' });
      return;
    }
    if (connecting) {
      res.status(409).json({ error: 'Another connection is in progress' });
      return;
    }
    connecting = true;
    try {
      res.json(await session.connect(req.body));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    } finally {
      connecting = false;
    }
  });

  router.post('/disconnect', async (_req: Request, res: Response) => {
    await session.disconnect();
    res.json(session.getStatus());
  });

  router.post('/ping', async (_req: Request, res: Response) => {
    try {
      const result = await session.ping();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/tools', async (_req: Request, res: Response) => {
    try {
      const tools = await session.listTools();
      res.json({ tools });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/tools/call', async (req: Request, res: Response) => {
    try {
      const { name, arguments: args } = req.body as {
        name?: string;
        arguments?: Record<string, unknown>;
      };
      if (!name || typeof name !== 'string') {
        res.status(400).json({ error: 'Missing tool name' });
        return;
      }
      const entry = await session.callTool(name, args ?? {});
      res.json(entry);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/history', (_req: Request, res: Response) => {
    res.json({ history: session.getCallHistory() });
  });

  router.delete('/history', (_req: Request, res: Response) => {
    session.clearCallHistory();
    res.json({ ok: true });
  });

  router.get('/resources', async (_req: Request, res: Response) => {
    try {
      const resources = await session.listResources();
      res.json({ resources });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/resources/read', async (req: Request, res: Response) => {
    try {
      const { uri } = req.body as { uri?: string };
      if (!uri || typeof uri !== 'string') {
        res.status(400).json({ error: 'Missing resource uri' });
        return;
      }
      const data = await session.readResource(uri);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/prompts', async (_req: Request, res: Response) => {
    try {
      const prompts = await session.listPrompts();
      res.json({ prompts });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/prompts/get', async (req: Request, res: Response) => {
    try {
      const { name, arguments: args } = req.body as {
        name?: string;
        arguments?: Record<string, string>;
      };
      if (!name || typeof name !== 'string') {
        res.status(400).json({ error: 'Missing prompt name' });
        return;
      }
      const data = await session.getPrompt(name, args);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/traffic', (req: Request, res: Response) => {
    const direction =
      req.query.direction === 'in' || req.query.direction === 'out'
        ? req.query.direction
        : undefined;
    const method = typeof req.query.method === 'string' ? req.query.method : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const errorsOnly = req.query.errorsOnly === 'true';

    res.json({
      entries: session.getTraffic({ direction, method, search, errorsOnly }),
      stats: session.getTrafficStats(),
    });
  });

  router.delete('/traffic', (_req: Request, res: Response) => {
    session.clearTraffic();
    res.json({ ok: true });
  });

  router.get('/traffic/export', (req: Request, res: Response) => {
    const format = req.query.format === 'har' ? 'har' : 'json';
    const entries = session.getTraffic();
    const target = session.getStatus().target ?? 'unknown';

    if (format === 'har') {
      const har = exportAsHar(entries, target);
      res.setHeader('Content-Disposition', 'attachment; filename="mcpector-trace.har"');
      res.json(har);
    } else {
      const trace = exportAsJsonTrace(entries, session.getTrafficStats(), target);
      res.setHeader('Content-Disposition', 'attachment; filename="mcpector-trace.json"');
      res.json(trace);
    }
  });

  router.post('/traffic/diff', (req: Request, res: Response) => {
    const { left, right } = req.body as { left?: unknown; right?: unknown };
    res.json({ diffs: diffJson(left, right) });
  });

  router.get('/stderr', (_req: Request, res: Response) => {
    res.json({ entries: session.getStderr() });
  });

  router.delete('/stderr', (_req: Request, res: Response) => {
    session.clearStderr();
    res.json({ ok: true });
  });

  router.post('/doctor', async (_req: Request, res: Response) => {
    try {
      const report = await session.runDoctor();
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/discover', (_req: Request, res: Response) => {
    res.json({ servers: discoverServers() });
  });

  router.get('/profiles', (_req: Request, res: Response) => {
    res.json({ profiles: profiles.list() });
  });

  router.post('/profiles', (req: Request, res: Response) => {
    const body = req.body as {
      name?: string;
      transport?: 'stdio' | 'http';
      command?: string;
      args?: string[];
      env?: Record<string, string>;
      url?: string;
      headers?: Record<string, string>;
    };
    if (!body?.name || (body.transport !== 'stdio' && body.transport !== 'http')) {
      res.status(400).json({ error: 'Profile requires name and transport (stdio|http)' });
      return;
    }
    const saved = profiles.save({
      name: body.name,
      transport: body.transport,
      command: body.command,
      args: body.args,
      env: body.env,
      url: body.url,
      headers: body.headers,
    });
    res.json(saved);
  });

  router.delete('/profiles/:name', (req: Request, res: Response) => {
    const deleted = profiles.delete(String(req.params.name));
    res.json({ deleted });
  });

  return router;
}
