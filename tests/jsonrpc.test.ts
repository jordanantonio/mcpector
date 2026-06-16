import { describe, expect, it } from 'vitest';
import {
  JSON_RPC_ERROR_CODES,
  JsonRpcError,
  createErrorResponse,
  createNotification,
  createRequest,
  createSuccessResponse,
  isJsonRpcErrorResponse,
  isJsonRpcMessage,
  isJsonRpcNotification,
  isJsonRpcRequest,
  isJsonRpcSuccessResponse,
} from '../src/protocol/jsonrpc.js';

describe('JSON-RPC 2.0 helpers', () => {
  it('creates and identifies requests', () => {
    const req = createRequest(1, 'tools/list', { cursor: 'abc' });
    expect(req).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: { cursor: 'abc' },
    });
    expect(isJsonRpcRequest(req)).toBe(true);
    expect(isJsonRpcNotification(req)).toBe(false);
    expect(isJsonRpcMessage(req)).toBe(true);
  });

  it('creates and identifies notifications', () => {
    const notif = createNotification('notifications/initialized');
    expect(notif).toEqual({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    expect(isJsonRpcNotification(notif)).toBe(true);
    expect(isJsonRpcRequest(notif)).toBe(false);
  });

  it('creates and identifies success and error responses', () => {
    const ok = createSuccessResponse('req-1', { tools: [] });
    expect(isJsonRpcSuccessResponse(ok)).toBe(true);
    expect(isJsonRpcErrorResponse(ok)).toBe(false);

    const err = createErrorResponse('req-1', JSON_RPC_ERROR_CODES.METHOD_NOT_FOUND, 'Unknown method');
    expect(isJsonRpcErrorResponse(err)).toBe(true);
    expect(isJsonRpcSuccessResponse(err)).toBe(false);
  });

  it('rejects malformed objects', () => {
    expect(isJsonRpcMessage(null)).toBe(false);
    expect(isJsonRpcMessage({ jsonrpc: '1.0', id: 1, method: 'ping' })).toBe(false);
    expect(isJsonRpcMessage({ jsonrpc: '2.0' })).toBe(false);
  });

  it('serializes JsonRpcError', () => {
    const err = new JsonRpcError(-32602, 'Invalid params', { field: 'x' });
    expect(err.toJSON()).toEqual({
      code: -32602,
      message: 'Invalid params',
      data: { field: 'x' },
    });
  });
});
