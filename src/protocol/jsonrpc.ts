export type JsonRpcId = string | number;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: JsonRpcId;
  method: string;
  params?: Record<string, unknown> | unknown[];
}

export interface JsonRpcNotification {
  jsonrpc: '2.0';
  id?: never;
  method: string;
  params?: Record<string, unknown> | unknown[];
}

export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcSuccessResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result: unknown;
}

export interface JsonRpcErrorResponse {
  jsonrpc: '2.0';
  id: JsonRpcId | null;
  error: JsonRpcErrorObject;
}

export type JsonRpcResponse = JsonRpcSuccessResponse | JsonRpcErrorResponse;

export type JsonRpcMessage =
  | JsonRpcRequest
  | JsonRpcNotification
  | JsonRpcSuccessResponse
  | JsonRpcErrorResponse;

export const JSON_RPC_ERROR_CODES = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  REQUEST_CANCELLED: -32800,
  REQUEST_TIMEOUT: -32801,
} as const;

export class JsonRpcError extends Error {
  public readonly code: number;
  public readonly data?: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.name = 'JsonRpcError';
    this.code = code;
    this.data = data;
  }

  toJSON(): JsonRpcErrorObject {
    const obj: JsonRpcErrorObject = {
      code: this.code,
      message: this.message,
    };
    if (this.data !== undefined) {
      obj.data = this.data;
    }
    return obj;
  }
}

export function createRequest(
  id: JsonRpcId,
  method: string,
  params?: Record<string, unknown> | unknown[],
): JsonRpcRequest {
  const req: JsonRpcRequest = {
    jsonrpc: '2.0',
    id,
    method,
  };
  if (params !== undefined) {
    req.params = params;
  }
  return req;
}

export function createNotification(
  method: string,
  params?: Record<string, unknown> | unknown[],
): JsonRpcNotification {
  const notif: JsonRpcNotification = {
    jsonrpc: '2.0',
    method,
  };
  if (params !== undefined) {
    notif.params = params;
  }
  return notif;
}

export function createSuccessResponse(
  id: JsonRpcId,
  result: unknown,
): JsonRpcSuccessResponse {
  return {
    jsonrpc: '2.0',
    id,
    result,
  };
}

export function createErrorResponse(
  id: JsonRpcId | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcErrorResponse {
  const error: JsonRpcErrorObject = { code, message };
  if (data !== undefined) {
    error.data = data;
  }
  return {
    jsonrpc: '2.0',
    id,
    error,
  };
}

export function isJsonRpcMessage(value: unknown): value is JsonRpcMessage {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (obj.jsonrpc !== '2.0') return false;
  return (
    isJsonRpcRequest(obj) ||
    isJsonRpcNotification(obj) ||
    isJsonRpcSuccessResponse(obj) ||
    isJsonRpcErrorResponse(obj)
  );
}

export function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.jsonrpc === '2.0' &&
    typeof obj.method === 'string' &&
    (typeof obj.id === 'string' || typeof obj.id === 'number')
  );
}

export function isJsonRpcNotification(value: unknown): value is JsonRpcNotification {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.jsonrpc === '2.0' &&
    typeof obj.method === 'string' &&
    !('id' in obj)
  );
}

export function isJsonRpcSuccessResponse(value: unknown): value is JsonRpcSuccessResponse {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.jsonrpc === '2.0' &&
    (typeof obj.id === 'string' || typeof obj.id === 'number') &&
    'result' in obj &&
    !('error' in obj) &&
    !('method' in obj)
  );
}

export function isJsonRpcErrorResponse(value: unknown): value is JsonRpcErrorResponse {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (
    obj.jsonrpc !== '2.0' ||
    !('error' in obj) ||
    typeof obj.error !== 'object' ||
    obj.error === null
  ) {
    return false;
  }
  const err = obj.error as Record<string, unknown>;
  return (
    typeof err.code === 'number' &&
    typeof err.message === 'string' &&
    (obj.id === null || typeof obj.id === 'string' || typeof obj.id === 'number')
  );
}

export function isJsonRpcResponse(value: unknown): value is JsonRpcResponse {
  return isJsonRpcSuccessResponse(value) || isJsonRpcErrorResponse(value);
}
