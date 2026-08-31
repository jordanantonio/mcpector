import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { stripVTControlCharacters } from 'node:util';
import { createInterface } from 'node:readline';

const child = spawn(process.execPath, [
  'bin/mcpector.js', 'inspect', '--demo', '--no-open', '--port', '0',
], { stdio: ['ignore', 'pipe', 'inherit'] });
const exited = once(child, 'exit');
const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
const output = createInterface({ input: child.stdout });

try {
  let url;
  for await (const line of output) {
    url = stripVTControlCharacters(line).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (url) break;
  }
  assert.ok(url, 'Inspector did not print a loopback URL');
  const html = await (await fetch(url)).text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
  assert.ok(assets.some(path => path.endsWith('.js')));
  assert.ok(assets.some(path => path.endsWith('.css')));
  for (const path of assets) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript|text\/css/);
    await response.arrayBuffer();
  }
  const status = await (await fetch(url + '/api/status')).json();
  assert.equal(status.connected, true);
  assert.equal(status.initializeResult.serverInfo.name, 'mcpector-demo-server');
} finally {
  child.kill('SIGTERM');
  const [code, signal] = await exited;
  clearTimeout(timer);
  assert.equal(signal, null);
  assert.equal(code, 0);
}
console.log('Inspector served bundled assets, connected to the demo and shut down cleanly.');
