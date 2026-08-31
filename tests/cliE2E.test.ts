import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const run = promisify(execFile);
const cli = (...args: string[]) =>
  run(process.execPath, ['bin/mcpector.js', ...args], { timeout: 10_000 });

describe('compiled CLI', () => {
  it('lists capabilities from a standalone mcpector demo process over stdio', async () => {
    const { stdout } = await cli('list', '--json', '--', process.execPath, 'bin/mcpector.js', 'demo');
    const result = JSON.parse(stdout);
    expect(result.serverInfo.name).toBe('mcpector-demo-server');
    expect(result.tools).toHaveLength(5);
    expect(result.resources).toHaveLength(3);
    expect(result.prompts).toHaveLength(2);
  });

  it('returns complete JSON for large tool results piped to another process', async () => {
    const message = 'abc'.repeat(5000);
    const { stdout } = await cli('call', 'echo', '--demo', '--json', '--args',
      JSON.stringify({ message, repeat: 8 }));
    expect(JSON.parse(stdout).result.content[0].text).toBe(Array(8).fill(message).join('\n'));
  });

  it('reports tool errors to scripts through the exit code and JSON', async () => {
    await expect(cli('call', 'error-sim', '--demo', '--json')).rejects.toMatchObject({
      code: 1,
      stdout: expect.stringContaining('"isError": true'),
    });
  });

  it('runs the doctor against the bundled demo', async () => {
    const { stdout } = await cli('doctor', '--demo', '--json');
    expect(JSON.parse(stdout)).toMatchObject({ failed: 0, passed: 6 });
  });
});
