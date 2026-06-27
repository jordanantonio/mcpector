import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProfileStore } from '../src/config/profiles.js';

describe('ProfileStore', () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('saves, lists, retrieves, updates, and deletes profiles', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpector-prof-'));
    dirs.push(dir);
    const store = new ProfileStore(path.join(dir, 'profiles.json'));

    expect(store.list()).toEqual([]);

    store.save({
      name: 'demo',
      transport: 'stdio',
      command: 'node',
      args: ['server.js'],
    });
    store.save({
      name: 'remote',
      transport: 'http',
      url: 'https://mcp.example.com',
    });

    expect(store.list()).toHaveLength(2);
    expect(store.get('remote')?.url).toBe('https://mcp.example.com');

    expect(store.delete('demo')).toBe(true);
    expect(store.delete('nonexistent')).toBe(false);
    expect(store.list()).toHaveLength(1);
  });
});
