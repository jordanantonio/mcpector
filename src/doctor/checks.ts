import type { McpClient } from '../protocol/client.js';
import { JSON_RPC_ERROR_CODES, JsonRpcError } from '../protocol/jsonrpc.js';
import { SUPPORTED_PROTOCOL_VERSIONS } from '../protocol/types.js';
import { validateToolSchema } from '../protocol/validator.js';
import type { CheckResult, DoctorThresholds } from './types.js';

export function checkHandshakeSpeed(
  client: McpClient,
  thresholds: DoctorThresholds = {},
): CheckResult {
  const warnMs = thresholds.handshakeWarnMs ?? 500;
  const failMs = thresholds.handshakeFailMs ?? 2000;
  const ms = client.handshakeLatencyMs ?? 0;

  if (ms > failMs) {
    return {
      id: 'handshake-speed',
      title: 'Initialize Handshake Speed',
      status: 'fail',
      summary: `Handshake took ${ms}ms (exceeds ${failMs}ms threshold)`,
      durationMs: ms,
    };
  }
  if (ms > warnMs) {
    return {
      id: 'handshake-speed',
      title: 'Initialize Handshake Speed',
      status: 'warn',
      summary: `Handshake took ${ms}ms (above ${warnMs}ms target)`,
      durationMs: ms,
    };
  }
  return {
    id: 'handshake-speed',
    title: 'Initialize Handshake Speed',
    status: 'pass',
    summary: `Completed initialize handshake in ${ms}ms`,
    durationMs: ms,
  };
}

export function checkServerIdentity(client: McpClient): CheckResult {
  const start = performance.now();
  const init = client.initializeResult;
  const details: string[] = [];

  if (!init) {
    return {
      id: 'server-identity',
      title: 'Server Identity & Protocol Version',
      status: 'fail',
      summary: 'No initialize result recorded',
      durationMs: 0,
    };
  }

  const versionKnown = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(
    init.protocolVersion,
  );
  if (!versionKnown) {
    details.push(`Unrecognized protocolVersion "${init.protocolVersion}"`);
  }
  if (!init.serverInfo?.name) {
    details.push('Missing serverInfo.name');
  }
  if (!init.serverInfo?.version) {
    details.push('Missing serverInfo.version');
  }

  const durationMs = Math.round((performance.now() - start) * 100) / 100;
  if (!init.serverInfo?.name) {
    return {
      id: 'server-identity',
      title: 'Server Identity & Protocol Version',
      status: 'fail',
      summary: 'Server omitted required serverInfo metadata',
      durationMs,
      details,
    };
  }

  if (details.length > 0) {
    return {
      id: 'server-identity',
      title: 'Server Identity & Protocol Version',
      status: 'warn',
      summary: `${init.serverInfo.name}@${init.serverInfo.version || 'unknown'} (${init.protocolVersion})`,
      durationMs,
      details,
    };
  }

  return {
    id: 'server-identity',
    title: 'Server Identity & Protocol Version',
    status: 'pass',
    summary: `${init.serverInfo.name}@${init.serverInfo.version} (MCP ${init.protocolVersion})`,
    durationMs,
  };
}

export async function checkPingResponsiveness(
  client: McpClient,
  thresholds: DoctorThresholds = {},
): Promise<CheckResult> {
  const warnMs = thresholds.pingWarnMs ?? 200;
  const failMs = thresholds.pingFailMs ?? 1500;
  const start = performance.now();

  try {
    const { latencyMs } = await client.ping({ timeoutMs: failMs + 500 });
    if (latencyMs > failMs) {
      return {
        id: 'ping-responsiveness',
        title: 'Ping Responsiveness',
        status: 'fail',
        summary: `Ping responded in ${latencyMs}ms (exceeds ${failMs}ms)`,
        durationMs: latencyMs,
      };
    }
    if (latencyMs > warnMs) {
      return {
        id: 'ping-responsiveness',
        title: 'Ping Responsiveness',
        status: 'warn',
        summary: `Ping responded in ${latencyMs}ms (above ${warnMs}ms target)`,
        durationMs: latencyMs,
      };
    }
    return {
      id: 'ping-responsiveness',
      title: 'Ping Responsiveness',
      status: 'pass',
      summary: `Ping succeeded in ${latencyMs}ms`,
      durationMs: latencyMs,
    };
  } catch (err) {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    return {
      id: 'ping-responsiveness',
      title: 'Ping Responsiveness',
      status: 'fail',
      summary: `Ping failed: ${(err as Error).message}`,
      durationMs,
    };
  }
}

export async function checkToolSchemas(client: McpClient): Promise<CheckResult> {
  const start = performance.now();
  if (!client.serverCapabilities?.tools) {
    return {
      id: 'tool-schemas',
      title: 'Tool JSON Schemas',
      status: 'pass',
      summary: 'Server does not advertise tools capability (skipped)',
      durationMs: 0,
    };
  }

  try {
    const tools = await client.listAllTools();
    const errors: string[] = [];
    const warnings: string[] = [];

    for (const tool of tools) {
      if (!tool.description || tool.description.trim().length === 0) {
        warnings.push(`Tool "${tool.name}" is missing a description`);
      }
      const validation = validateToolSchema(tool.inputSchema);
      if (!validation.valid) {
        for (const issue of validation.issues) {
          errors.push(`Tool "${tool.name}" ${issue.path}: ${issue.message}`);
        }
      }
    }

    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    if (errors.length > 0) {
      return {
        id: 'tool-schemas',
        title: 'Tool JSON Schemas',
        status: 'fail',
        summary: `${errors.length} schema error(s) across ${tools.length} tool(s)`,
        durationMs,
        details: [...errors, ...warnings],
      };
    }

    if (warnings.length > 0) {
      return {
        id: 'tool-schemas',
        title: 'Tool JSON Schemas',
        status: 'warn',
        summary: `All ${tools.length} tool schema(s) valid, with ${warnings.length} warning(s)`,
        durationMs,
        details: warnings,
      };
    }

    return {
      id: 'tool-schemas',
      title: 'Tool JSON Schemas',
      status: 'pass',
      summary: `Validated ${tools.length} tool schema(s) with zero issues`,
      durationMs,
    };
  } catch (err) {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    return {
      id: 'tool-schemas',
      title: 'Tool JSON Schemas',
      status: 'fail',
      summary: `Failed to list tools: ${(err as Error).message}`,
      durationMs,
    };
  }
}

export async function checkErrorHandling(client: McpClient): Promise<CheckResult> {
  const start = performance.now();
  try {
    await client.request('mcpector/__nonexistent_probe__', {}, { timeoutMs: 3000 });
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    return {
      id: 'error-handling',
      title: 'JSON-RPC Error Handling',
      status: 'fail',
      summary: 'Server unexpectedly succeeded on unknown method probe',
      durationMs,
    };
  } catch (err) {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    if (err instanceof JsonRpcError) {
      if (err.code === JSON_RPC_ERROR_CODES.METHOD_NOT_FOUND) {
        return {
          id: 'error-handling',
          title: 'JSON-RPC Error Handling',
          status: 'pass',
          summary: `Returned standard -32601 Method Not Found (${durationMs}ms)`,
          durationMs,
        };
      }
      return {
        id: 'error-handling',
        title: 'JSON-RPC Error Handling',
        status: 'warn',
        summary: `Returned JSON-RPC error ${err.code} instead of -32601`,
        durationMs,
        details: [err.message],
      };
    }
    return {
      id: 'error-handling',
      title: 'JSON-RPC Error Handling',
      status: 'fail',
      summary: `Unexpected transport failure on unknown method: ${(err as Error).message}`,
      durationMs,
    };
  }
}

export function checkStderrCleanliness(stderrLines: string[]): CheckResult {
  const suspicious = stderrLines.filter((line) =>
    /\b(error|exception|traceback|unhandled|fatal|panic)\b/i.test(line),
  );

  if (suspicious.length > 0) {
    return {
      id: 'stderr-cleanliness',
      title: 'Stderr Cleanliness',
      status: 'warn',
      summary: `Detected ${suspicious.length} error-like line(s) on stderr`,
      durationMs: 0,
      details: suspicious.slice(0, 10),
    };
  }

  return {
    id: 'stderr-cleanliness',
    title: 'Stderr Cleanliness',
    status: 'pass',
    summary:
      stderrLines.length === 0
        ? 'No stderr output emitted during probes'
        : `${stderrLines.length} clean diagnostic line(s) on stderr`,
    durationMs: 0,
  };
}
