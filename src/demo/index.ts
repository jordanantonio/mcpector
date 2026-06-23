import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

export * from './demoServer.js';

export function getDemoServerCommand(): { command: string; args: string[] } {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const jsPath = path.resolve(currentDir, 'demoRunner.js');
  if (fs.existsSync(jsPath)) {
    return { command: process.execPath, args: [jsPath] };
  }
  // Fallback when running from TypeScript source via vitest/tsx
  const distPath = path.resolve(currentDir, '../../dist/demo/demoRunner.js');
  if (fs.existsSync(distPath)) {
    return { command: process.execPath, args: [distPath] };
  }
  return { command: process.execPath, args: [jsPath] };
}
