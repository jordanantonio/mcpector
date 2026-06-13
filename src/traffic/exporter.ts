import type { TrafficEntry, TrafficStats } from './trafficLog.js';

export interface McpectorTraceFile {
  format: 'mcpector-trace/v1';
  exportedAt: string;
  target: string;
  stats: TrafficStats;
  entries: TrafficEntry[];
}

export interface HarLikeTrace {
  log: {
    version: '1.2';
    creator: {
      name: 'mcpector';
      version: string;
    };
    entries: Array<{
      startedDateTime: string;
      time: number;
      request: {
        method: string;
        url: string;
        httpVersion: string;
        headers: Array<{ name: string; value: string }>;
        queryString: never[];
        headersSize: number;
        bodySize: number;
        postData?: {
          mimeType: string;
          text: string;
        };
      };
      response: {
        status: number;
        statusText: string;
        httpVersion: string;
        headers: Array<{ name: string; value: string }>;
        content: {
          size: number;
          mimeType: string;
          text: string;
        };
        headersSize: number;
        bodySize: number;
      };
      timings: {
        send: number;
        wait: number;
        receive: number;
      };
    }>;
  };
}

export function exportAsJsonTrace(
  entries: TrafficEntry[],
  stats: TrafficStats,
  target: string,
): McpectorTraceFile {
  return {
    format: 'mcpector-trace/v1',
    exportedAt: new Date().toISOString(),
    target,
    stats,
    entries,
  };
}

export function exportAsHar(
  entries: TrafficEntry[],
  target: string,
  version = '1.1.0',
): HarLikeTrace {
  const requestsById = new Map<string, TrafficEntry>();
  const harEntries: HarLikeTrace['log']['entries'] = [];

  for (const entry of entries) {
    if (entry.direction === 'out' && entry.id !== undefined && entry.id !== null) {
      requestsById.set(String(entry.id), entry);
    } else if (entry.direction === 'in' && entry.id !== undefined && entry.id !== null) {
      const req = requestsById.get(String(entry.id));
      const reqBody = req ? JSON.stringify(req.payload) : '';
      const resBody = JSON.stringify(entry.payload);
      const method = req?.method ?? entry.method ?? 'jsonrpc';
      const time = entry.latencyMs ?? 0;

      harEntries.push({
        startedDateTime: req?.timestamp ?? entry.timestamp,
        time,
        request: {
          method: 'POST',
          url: `mcp://${encodeURIComponent(target)}/${method}`,
          httpVersion: 'JSON-RPC/2.0',
          headers: [{ name: 'X-MCP-Method', value: method }],
          queryString: [],
          headersSize: -1,
          bodySize: req?.sizeBytes ?? 0,
          postData: {
            mimeType: 'application/json',
            text: reqBody,
          },
        },
        response: {
          status: entry.isError ? 500 : 200,
          statusText: entry.isError ? (entry.errorMessage ?? 'Error') : 'OK',
          httpVersion: 'JSON-RPC/2.0',
          headers: [{ name: 'Content-Type', value: 'application/json' }],
          content: {
            size: entry.sizeBytes,
            mimeType: 'application/json',
            text: resBody,
          },
          headersSize: -1,
          bodySize: entry.sizeBytes,
        },
        timings: {
          send: 0,
          wait: time,
          receive: 0,
        },
      });
    }
  }

  return {
    log: {
      version: '1.2',
      creator: {
        name: 'mcpector',
        version,
      },
      entries: harEntries,
    },
  };
}
