// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EventSource } from 'eventsource';
import { startInspectorServer, type InspectorServerHandle } from '../../src/server/app';
import { ProfileStore } from '../../src/config/profiles';
import { App } from '../src/App';

vi.mock('../../src/config/discover', () => ({ discoverServers: () => [] }));

let server: InspectorServerHandle;

beforeEach(async () => {
  const profiles = new ProfileStore();
  vi.spyOn(profiles, 'list').mockReturnValue([]);
  server = await startInspectorServer({ port: 0, profiles });
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
    realFetch(new URL(path, server.url), init));
  vi.stubGlobal('EventSource', class extends EventSource {
    constructor(path: string) {
      // Node fetch rejects jsdom's AbortSignal. The server closes the stream in teardown.
      super(new URL(path, server.url), {
        fetch: (url, options) => realFetch(url, { ...options, signal: undefined }),
      });
    }
  });
  render(<App />);
  click('Connect');
  await screen.findByRole('heading', { name: 'calculator' });
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await server.close();
});

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it('validates JSON, executes a tool and receives history and frames over SSE', async () => {
  const editor = screen.getByLabelText(/Arguments/);
  fireEvent.change(editor, { target: { value: '[]' } });
  click('Run tool');
  expect((await screen.findByRole('alert')).textContent).toMatch(/JSON object/);
  fireEvent.change(editor, { target: { value: '{"operation":"add","a":37,"b":5}' } });
  click('Run tool');
  expect((await screen.findByRole('status')).textContent).toContain('"result": 42');
  click('History');
  await screen.findByText('Tool calls (1)');
  click('Clear history');
  await screen.findByText('Tool calls (0)');
  click('Traffic');
  await screen.findByText(/tools\/call · request/);
  click('Pin for comparison');
  click(/tools\/call · request/);
  click(/Compare #/);
  await screen.findByText(/"kind": "removed"/);
  click('Disconnect');
  await screen.findByText('Disconnected');
  expect(screen.getByText(/tools\/call · request/)).toBeTruthy();
});

it('reads demo resources, expands prompts, diagnoses the server and clears stderr', async () => {
  click('Resources');
  click('Read resource');
  await screen.findByText(/MCPector Built-in Demo Server/);
  click('Prompts');
  fireEvent.change(screen.getByLabelText(/text \(required\)/), { target: { value: 'A short passage.' } });
  click('Get prompt');
  await screen.findByText(/A short passage\./, { selector: 'code' });
  click('Doctor');
  click('Run doctor');
  await screen.findByText(/6 passed/);
  click('Stderr');
  await screen.findByText(/starting stdio MCP server/);
  click('Clear stderr');
  await screen.findByText(/No stderr output/);
});

it('refreshes tools when another client reconnects the bridge', async () => {
  await server.session.disconnect();
  await screen.findByText('Disconnected');
  await server.session.connect({ mode: 'demo' });
  await screen.findByRole('heading', { name: 'calculator' });
  expect(screen.getByRole('button', { name: 'Run tool' })).toBeTruthy();
});
