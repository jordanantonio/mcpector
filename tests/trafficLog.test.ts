import { describe, expect, it } from 'vitest';
import { TrafficRecorder } from '../src/traffic/trafficLog.js';
import { exportAsHar, exportAsJsonTrace } from '../src/traffic/exporter.js';
import {
  createErrorResponse,
  createRequest,
  createSuccessResponse,
} from '../src/protocol/jsonrpc.js';

describe('TrafficRecorder and exporters', () => {
  it('records frames, computes stats, and filters entries', () => {
    const recorder = new TrafficRecorder();
    recorder.record('out', createRequest(1, 'tools/list'), { method: 'tools/list' });
    recorder.record('in', createSuccessResponse(1, { tools: [] }), {
      method: 'tools/list',
      latencyMs: 12.5,
    });
    recorder.record('out', createRequest(2, 'tools/call', { name: 'broken' }), {
      method: 'tools/call',
    });
    recorder.record('in', createErrorResponse(2, -32602, 'Invalid args'), {
      method: 'tools/call',
      latencyMs: 5.5,
    });

    const stats = recorder.getStats();
    expect(stats.totalFrames).toBe(4);
    expect(stats.outboundFrames).toBe(2);
    expect(stats.inboundFrames).toBe(2);
    expect(stats.errorCount).toBe(1);
    expect(stats.avgLatencyMs).toBe(9);
    expect(stats.maxLatencyMs).toBe(12.5);

    expect(recorder.list({ errorsOnly: true })).toHaveLength(1);
    expect(recorder.list({ method: 'tools/list' })).toHaveLength(2);
    expect(recorder.list({ direction: 'out' })).toHaveLength(2);
    expect(recorder.list({ search: 'Invalid args' })).toHaveLength(1);
  });

  it('exports JSON trace and HAR 1.2 formats', () => {
    const recorder = new TrafficRecorder();
    recorder.record('out', createRequest(1, 'ping'), { method: 'ping' });
    recorder.record('in', createSuccessResponse(1, {}), { method: 'ping', latencyMs: 3 });

    const jsonTrace = exportAsJsonTrace(recorder.list(), recorder.getStats(), 'demo');
    expect(jsonTrace.format).toBe('mcpector-trace/v1');
    expect(jsonTrace.entries).toHaveLength(2);

    const har = exportAsHar(recorder.list(), 'demo');
    expect(har.log.version).toBe('1.2');
    expect(har.log.entries).toHaveLength(1);
    expect(har.log.entries[0].response.status).toBe(200);
    expect(har.log.entries[0].time).toBe(3);
  });
});
