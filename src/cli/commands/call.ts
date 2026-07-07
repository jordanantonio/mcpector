import { McpClient } from '../../protocol/client.js';
import { formatBytes, measurePayload } from '../../protocol/tokens.js';
import type { ParsedCliArgs } from '../args.js';
import { style } from '../format.js';
import { createTransportFromArgs } from '../resolveTarget.js';

export async function runCallCommand(args: ParsedCliArgs): Promise<number> {
  const toolName = args.positionals[0];
  if (!toolName) {
    throw new Error('Missing tool name. Usage: mcpector call <tool-name> --args \'{"..."}\' -- <cmd>');
  }

  let parsedToolArgs: Record<string, unknown> = {};
  if (args.argsJson) {
    try {
      const parsed = JSON.parse(args.argsJson);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('--args must be a JSON object');
      }
      parsedToolArgs = parsed as Record<string, unknown>;
    } catch (err) {
      throw new Error(`Invalid JSON in --args: ${(err as Error).message}`);
    }
  }

  const transport = createTransportFromArgs(args);
  const client = new McpClient({
    transport,
    defaultTimeoutMs: args.timeoutMs ?? 30_000,
  });

  try {
    await client.connect();
    const { result, latencyMs } = await client.callTool(toolName, parsedToolArgs);
    const metrics = measurePayload(result);

    if (args.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            tool: toolName,
            latencyMs,
            bytes: metrics.bytes,
            estimatedTokens: metrics.estimatedTokens,
            isError: Boolean(result.isError),
            result,
          },
          null,
          2,
        )}\n`,
      );
      return result.isError ? 1 : 0;
    }

    const statusLabel = result.isError
      ? style('ERROR', 'bold', 'red')
      : style('OK', 'bold', 'green');

    console.log(
      `${statusLabel}  ${style(toolName, 'bold', 'cyan')}  ` +
        `${style(`${latencyMs}ms`, 'yellow')}  ` +
        `${style(`${formatBytes(metrics.bytes)} · ~${metrics.estimatedTokens} tokens`, 'dim')}\n`,
    );

    if (result.structuredContent !== undefined) {
      console.log(JSON.stringify(result.structuredContent, null, 2));
    } else {
      for (const block of result.content ?? []) {
        if (block.type === 'text') {
          console.log(block.text);
        } else if (block.type === 'image') {
          console.log(style(`[image: ${block.mimeType}, ${block.data.length} base64 chars]`, 'dim'));
        } else if (block.type === 'resource') {
          console.log(style(`[resource: ${block.resource.uri}]`, 'cyan'));
          if (block.resource.text) console.log(block.resource.text);
        }
      }
    }

    return result.isError ? 1 : 0;
  } finally {
    await client.close();
  }
}
