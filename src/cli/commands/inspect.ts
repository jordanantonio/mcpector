import { spawn } from 'node:child_process';
import { startInspectorServer } from '../../server/app.js';
import type { ParsedCliArgs } from '../args.js';
import { style } from '../format.js';
import { resolveConnectRequest } from '../resolveTarget.js';

function openBrowser(url: string): void {
  try {
    if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).on('error', () => console.warn('Could not open the browser. Open ' + url)).unref();
    } else if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).on('error', () => console.warn('Could not open the browser. Open ' + url)).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).on('error', () => console.warn('Could not open the browser. Open ' + url)).unref();
    }
  } catch {
    // Best-effort browser open
  }
}

export async function runInspectCommand(args: ParsedCliArgs): Promise<number> {
  const initialConnection = resolveConnectRequest(args);
  const handle = await startInspectorServer({
    host: args.host,
    port: args.port,
    initialConnection,
    defaultTimeoutMs: args.timeoutMs,
  });

  console.log('');
  console.log(`  ${style('MCPector Web Inspector', 'bold', 'cyan')} running at ${style(handle.url, 'bold', 'green')}`);
  const status = handle.session.getStatus();
  if (status.connected && status.initializeResult) {
    console.log(
      `  Connected to ${style(status.initializeResult.serverInfo.name, 'bold')} ` +
        `${style(`v${status.initializeResult.serverInfo.version}`, 'dim')} (${status.target})`,
    );
  } else {
    console.log(`  ${style('No target connected yet — pick Demo, Stdio, or HTTP in the UI.', 'dim')}`);
  }
  console.log(`  ${style('Press Ctrl+C to stop.', 'dim')}\n`);

  if (!args.noOpen) {
    openBrowser(handle.url);
  }

  await new Promise<void>((resolve) => {
    const shutdown = async () => {
      console.log(`\n${style('Shutting down MCPector...', 'dim')}`);
      await handle.close();
      resolve();
    };
    process.once('SIGINT', () => void shutdown());
    process.once('SIGTERM', () => void shutdown());
  });

  return 0;
}
