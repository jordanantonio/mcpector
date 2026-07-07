import { DemoMcpServer } from '../../demo/demoServer.js';

export async function runDemoCommand(): Promise<number> {
  const server = new DemoMcpServer();
  server.runStdio();
  await new Promise<void>((resolve) => {
    process.stdin.once('end', () => resolve());
    process.once('SIGINT', () => resolve());
    process.once('SIGTERM', () => resolve());
  });
  return 0;
}
