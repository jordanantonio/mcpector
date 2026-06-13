import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { NdjsonFramer, serializeFrame } from '../protocol/framer.js';
import type { JsonRpcMessage } from '../protocol/jsonrpc.js';
import type { McpTransport, TransportEvents } from './types.js';

export interface StdioTransportOptions {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  shutdownTimeoutMs?: number;
}

export class StdioTransport implements McpTransport {
  public readonly kind = 'stdio' as const;
  public readonly label: string;

  private readonly command: string;
  private readonly args: string[];
  private readonly env?: Record<string, string>;
  private readonly cwd?: string;
  private readonly shutdownTimeoutMs: number;

  private proc?: ChildProcess;
  private open = false;
  private closing = false;
  private stderrBuffer = '';
  private readonly emitter = new EventEmitter();
  private readonly framer: NdjsonFramer;

  constructor(options: StdioTransportOptions) {
    this.command = options.command;
    this.args = options.args ?? [];
    this.env = options.env;
    this.cwd = options.cwd;
    this.shutdownTimeoutMs = options.shutdownTimeoutMs ?? 3000;
    this.label = [this.command, ...this.args].join(' ');

    this.framer = new NdjsonFramer({
      onMessage: (message, raw) => {
        this.emitter.emit('message', message, raw);
      },
      onError: ({ raw, error }) => {
        this.emitter.emit(
          'error',
          new Error(`Failed to parse stdout frame (${error.message}): ${raw.slice(0, 160)}`),
        );
      },
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  get pid(): number | undefined {
    return this.proc?.pid;
  }

  async start(): Promise<void> {
    if (this.open) return;

    const mergedEnv: NodeJS.ProcessEnv = {
      ...process.env,
      ...this.env,
    };

    const child = spawn(this.command, this.args, {
      cwd: this.cwd,
      env: mergedEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.proc = child;

    await new Promise<void>((resolve, reject) => {
      const onSpawn = () => {
        cleanup();
        this.open = true;
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(new Error(`Failed to spawn "${this.command}": ${err.message}`));
      };
      const cleanup = () => {
        child.off('spawn', onSpawn);
        child.off('error', onError);
      };
      child.once('spawn', onSpawn);
      child.once('error', onError);
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      this.framer.push(chunk);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      this.handleStderrChunk(chunk.toString('utf8'));
    });

    child.on('error', (err: Error) => {
      this.emitter.emit('error', err);
    });

    child.on('close', (code, signal) => {
      this.flushStderr();
      this.framer.flush();
      const wasOpen = this.open;
      this.open = false;
      if (wasOpen || !this.closing) {
        this.emitter.emit('close', {
          code,
          signal: signal ?? null,
          reason: code !== null ? `Process exited with code ${code}` : `Process killed by ${signal}`,
        });
      }
    });
  }

  async send(message: JsonRpcMessage): Promise<void> {
    if (!this.open || !this.proc?.stdin || this.proc.stdin.destroyed) {
      throw new Error('StdioTransport is not open');
    }

    const frame = serializeFrame(message);
    await new Promise<void>((resolve, reject) => {
      this.proc!.stdin!.write(frame, 'utf8', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  async close(): Promise<void> {
    if (!this.proc) return;
    this.closing = true;
    const child = this.proc;

    if (!this.open && child.exitCode !== null) {
      this.proc = undefined;
      return;
    }

    try {
      child.stdin?.end();
    } catch {
      // ignore stdin close errors
    }

    await new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.killed) {
        resolve();
        return;
      }

      const timer = setTimeout(() => {
        if (child.exitCode === null) {
          child.kill('SIGKILL');
        }
        resolve();
      }, this.shutdownTimeoutMs);
      timer.unref?.();

      child.once('close', () => {
        clearTimeout(timer);
        resolve();
      });

      child.kill('SIGTERM');
    });

    this.open = false;
    this.proc = undefined;
  }

  on<K extends keyof TransportEvents>(event: K, listener: TransportEvents[K]): () => void {
    this.emitter.on(event, listener);
    return () => {
      this.emitter.off(event, listener);
    };
  }

  private handleStderrChunk(text: string): void {
    this.stderrBuffer += text;
    let idx: number;
    while ((idx = this.stderrBuffer.indexOf('\n')) !== -1) {
      const line = this.stderrBuffer.slice(0, idx).replace(/\r$/, '');
      this.stderrBuffer = this.stderrBuffer.slice(idx + 1);
      this.emitter.emit('stderr', {
        timestamp: new Date().toISOString(),
        line,
      });
    }
  }

  private flushStderr(): void {
    if (this.stderrBuffer.length > 0) {
      const line = this.stderrBuffer.replace(/\r$/, '');
      this.stderrBuffer = '';
      this.emitter.emit('stderr', {
        timestamp: new Date().toISOString(),
        line,
      });
    }
  }
}
