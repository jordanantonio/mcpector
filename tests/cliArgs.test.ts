import { describe, expect, it } from 'vitest';
import { parseCliArgs } from '../src/cli/args.js';
import { formatTable, stripAnsi } from '../src/cli/format.js';

describe('CLI argument parser and formatter', () => {
  it('parses inspect with passthrough stdio command and env', () => {
    const parsed = parseCliArgs([
      'inspect',
      '--port',
      '7000',
      '--no-open',
      '-e',
      'DEBUG=1',
      '--',
      'node',
      'server.js',
      '--verbose',
    ]);

    expect(parsed.command).toBe('inspect');
    expect(parsed.port).toBe(7000);
    expect(parsed.noOpen).toBe(true);
    expect(parsed.env).toEqual({ DEBUG: '1' });
    expect(parsed.passthroughCommand).toBe('node');
    expect(parsed.passthroughArgs).toEqual(['server.js', '--verbose']);
  });

  it('parses call with tool name, --args, --url, and headers', () => {
    const parsed = parseCliArgs([
      'call',
      'calculator',
      '--args',
      '{"operation":"add","a":2,"b":3}',
      '--url',
      'https://mcp.example.com/rpc',
      '--token',
      'tok-1',
      '-H',
      'X-Custom: val',
      '--json',
    ]);

    expect(parsed.command).toBe('call');
    expect(parsed.positionals).toEqual(['calculator']);
    expect(parsed.argsJson).toBe('{"operation":"add","a":2,"b":3}');
    expect(parsed.url).toBe('https://mcp.example.com/rpc');
    expect(parsed.authToken).toBe('tok-1');
    expect(parsed.headers).toEqual({ 'X-Custom': 'val' });
    expect(parsed.json).toBe(true);
  });

  it('defaults bare --demo to inspect mode and empty args to help', () => {
    expect(parseCliArgs(['--demo']).command).toBe('inspect');
    expect(parseCliArgs(['--demo']).demo).toBe(true);
    expect(parseCliArgs([]).command).toBe('help');
  });

  it('formats aligned tables cleanly', () => {
    const table = stripAnsi(
      formatTable(
        ['NAME', 'TYPE'],
        [
          ['calculator', 'tool'],
          ['echo', 'tool'],
        ],
      ),
    );
    expect(table).toContain('NAME');
    expect(table).toContain('calculator  tool');
  });
});

describe('invalid CLI arguments', () => {
  it.each([['unknown'], ['--url'], ['-p', '99999'], ['--timeout', '5s'], ['--typo']])(
    'rejects %s instead of starting an unintended inspector', (...argv) => {
      expect(() => parseCliArgs(argv)).toThrow();
    },
  );
});
