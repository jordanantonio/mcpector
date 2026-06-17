import { describe, expect, it, vi } from 'vitest';
import { RequestCorrelator } from '../src/protocol/correlator.js';
import {
  JSON_RPC_ERROR_CODES,
  JsonRpcError,
  createErrorResponse,
  createSuccessResponse,
} from '../src/protocol/jsonrpc.js';

describe('RequestCorrelator', () => {
  it('correlates responses and computes latency', async () => {
    const correlator = new RequestCorrelator();
    const id = correlator.allocateId();
    const promise = correlator.track<{ ok: boolean }>(id, 'ping');

    const resolved = correlator.resolveResponse(createSuccessResponse(id, { ok: true }));
    expect(resolved.matched).toBe(true);
    expect(resolved.method).toBe('ping');

    const { result, latencyMs } = await promise;
    expect(result).toEqual({ ok: true });
    expect(latencyMs).toBeGreaterThanOrEqual(0);
    expect(correlator.pendingCount).toBe(0);
  });

  it('rejects with JsonRpcError on error response', async () => {
    const correlator = new RequestCorrelator();
    const id = correlator.allocateId();
    const promise = correlator.track(id, 'tools/call');

    correlator.resolveResponse(createErrorResponse(id, -32601, 'Not found'));

    await expect(promise).rejects.toMatchObject({
      name: 'JsonRpcError',
      code: -32601,
      message: 'Not found',
    });
  });

  it('rejects on timeout and invokes onTimeout callback', async () => {
    const onTimeout = vi.fn();
    const correlator = new RequestCorrelator({ defaultTimeoutMs: 25, onTimeout });
    const id = correlator.allocateId();

    await expect(correlator.track(id, 'slow/method')).rejects.toMatchObject({
      code: JSON_RPC_ERROR_CODES.REQUEST_TIMEOUT,
    });
    expect(onTimeout).toHaveBeenCalledWith(id, 'slow/method', 25);
  });

  it('supports cancellation via AbortSignal', async () => {
    const onCancel = vi.fn();
    const correlator = new RequestCorrelator({ onCancel });
    const controller = new AbortController();
    const id = correlator.allocateId();

    const promise = correlator.track(id, 'tools/call', 5000, controller.signal);
    controller.abort();

    await expect(promise).rejects.toBeInstanceOf(JsonRpcError);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(correlator.pendingCount).toBe(0);
  });

  it('rejects all pending requests on disconnect', async () => {
    const correlator = new RequestCorrelator();
    const p1 = correlator.track(correlator.allocateId(), 'a');
    const p2 = correlator.track(correlator.allocateId(), 'b');

    correlator.rejectAll(new Error('transport closed'));

    await expect(p1).rejects.toThrow('transport closed');
    await expect(p2).rejects.toThrow('transport closed');
    expect(correlator.pendingCount).toBe(0);
  });
});
