import type { Response } from 'express';

export class SseHub {
  private readonly clients = new Set<Response>();
  private heartbeatTimer?: ReturnType<typeof setInterval>;

  constructor(heartbeatIntervalMs = 20_000) {
    if (heartbeatIntervalMs > 0) {
      this.heartbeatTimer = setInterval(() => {
        for (const res of this.clients) {
          try {
            res.write(': keep-alive\n\n');
          } catch {
            this.clients.delete(res);
          }
        }
      }, heartbeatIntervalMs);
      this.heartbeatTimer.unref?.();
    }
  }

  subscribe(res: Response): () => void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');
    this.clients.add(res);

    const cleanup = () => {
      this.clients.delete(res);
    };
    res.on('close', cleanup);
    return cleanup;
  }

  broadcast(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(payload);
      } catch {
        this.clients.delete(res);
      }
    }
  }

  get clientCount(): number {
    return this.clients.size;
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    for (const res of this.clients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
  }
}
