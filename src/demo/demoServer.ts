import {
  JSON_RPC_ERROR_CODES,
  createErrorResponse,
  createSuccessResponse,
  isJsonRpcRequest,
  type JsonRpcMessage,
  type JsonRpcRequest,
} from '../protocol/jsonrpc.js';
import { NdjsonFramer, serializeFrame } from '../protocol/framer.js';
import {
  MCP_PROTOCOL_VERSION,
  type GetPromptResult,
  type McpPrompt,
  type McpResource,
  type McpTool,
  type ReadResourceResult,
  type ToolCallResult,
} from '../protocol/types.js';
import type { McpTransport } from '../transports/types.js';

export const DEMO_TOOLS: McpTool[] = [
  {
    name: 'calculator',
    description: 'Perform basic arithmetic operations (add, subtract, multiply, divide, power).',
    inputSchema: {
      type: 'object',
      properties: {
        operation: {
          type: 'string',
          enum: ['add', 'subtract', 'multiply', 'divide', 'power'],
          description: 'Arithmetic operation to perform',
        },
        a: { type: 'number', description: 'First operand' },
        b: { type: 'number', description: 'Second operand' },
      },
      required: ['operation', 'a', 'b'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'weather',
    description: 'Fetch simulated current weather conditions and 3-day outlook for a city.',
    inputSchema: {
      type: 'object',
      properties: {
        city: { type: 'string', minLength: 1, description: 'City name (e.g. Denver, Tokyo)' },
        units: {
          type: 'string',
          enum: ['celsius', 'fahrenheit'],
          default: 'celsius',
          description: 'Temperature unit',
        },
      },
      required: ['city'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'echo',
    description: 'Echoes back a message with optional casing and repetition.',
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'Text to echo back' },
        uppercase: { type: 'boolean', default: false, description: 'Convert output to uppercase' },
        repeat: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          default: 1,
          description: 'Number of times to repeat the message',
        },
      },
      required: ['message'],
    },
    annotations: { readOnlyHint: true, idempotentHint: true },
  },
  {
    name: 'slow-task',
    description: 'Simulates an asynchronous workload with configurable delay for latency testing.',
    inputSchema: {
      type: 'object',
      properties: {
        delayMs: {
          type: 'integer',
          minimum: 0,
          maximum: 10000,
          default: 250,
          description: 'Delay in milliseconds before returning',
        },
        label: { type: 'string', description: 'Optional label echoed in result' },
      },
    },
  },
  {
    name: 'error-sim',
    description: 'Simulates either a JSON-RPC protocol error or an MCP tool-level isError result.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['tool-error', 'rpc-error'],
          default: 'tool-error',
          description: 'Error mode to trigger',
        },
        message: { type: 'string', description: 'Custom error message' },
      },
    },
  },
];

export const DEMO_RESOURCES: McpResource[] = [
  {
    uri: 'mcpector://demo/readme',
    name: 'Demo Server Guide',
    description: 'Overview of the built-in MCPector demo server capabilities',
    mimeType: 'text/markdown',
  },
  {
    uri: 'mcpector://demo/config.json',
    name: 'Sample Configuration',
    description: 'Example JSON server configuration document',
    mimeType: 'application/json',
  },
  {
    uri: 'mcpector://demo/metrics.csv',
    name: 'Sample Telemetry CSV',
    description: 'Synthetic tool latency metrics in CSV format',
    mimeType: 'text/csv',
  },
];

export const DEMO_PROMPTS: McpPrompt[] = [
  {
    name: 'summarize-text',
    description: 'Generates a concise summary prompt for arbitrary text.',
    arguments: [
      { name: 'text', description: 'Source text to summarize', required: true },
      { name: 'style', description: 'Summary style (bullets, executive, tweet)', required: false },
    ],
  },
  {
    name: 'code-review',
    description: 'Creates a structured code review prompt for a snippet.',
    arguments: [
      { name: 'language', description: 'Programming language', required: true },
      { name: 'code', description: 'Code snippet to review', required: true },
    ],
  },
];

const RESOURCE_CONTENTS: Record<string, { mimeType: string; text: string }> = {
  'mcpector://demo/readme': {
    mimeType: 'text/markdown',
    text: [
      '# MCPector Built-in Demo Server',
      '',
      'This server implements the Model Context Protocol over stdio so you can test',
      '`mcpector` immediately without configuring external credentials.',
      '',
      '## Included Tools',
      '- `calculator` — arithmetic operations',
      '- `weather` — deterministic simulated weather lookup',
      '- `echo` — echo text with formatting options',
      '- `slow-task` — artificial latency generator',
      '- `error-sim` — protocol & tool error simulator',
    ].join('\n'),
  },
  'mcpector://demo/config.json': {
    mimeType: 'application/json',
    text: JSON.stringify(
      {
        service: 'mcpector-demo-server',
        environment: 'local',
        features: {
          tools: true,
          resources: true,
          prompts: true,
        },
        limits: {
          maxConcurrentCalls: 16,
          defaultTimeoutMs: 30000,
        },
      },
      null,
      2,
    ),
  },
  'mcpector://demo/metrics.csv': {
    mimeType: 'text/csv',
    text: [
      'tool,calls,p50_ms,p95_ms,errors',
      'calculator,142,1.2,3.1,0',
      'weather,89,4.5,11.0,1',
      'echo,210,0.8,1.9,0',
      'slow-task,17,252.4,504.1,0',
    ].join('\n'),
  },
};

export class DemoMcpServer {
  private readonly logStderr: (line: string) => void;

  constructor(options: { logStderr?: (line: string) => void } = {}) {
    this.logStderr = options.logStderr ?? ((line) => process.stderr.write(`${line}\n`));
  }

  async handleMessage(message: JsonRpcMessage): Promise<JsonRpcMessage | null> {
    if (!isJsonRpcRequest(message)) {
      if ('method' in message && message.method === 'notifications/initialized') {
        this.logStderr('[demo-server] client initialized');
      }
      return null;
    }

    try {
      return await this.handleRequest(message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return createErrorResponse(message.id, JSON_RPC_ERROR_CODES.INTERNAL_ERROR, msg);
    }
  }

  attachToTransport(transport: McpTransport): () => void {
    return transport.on('message', (message) => {
      void this.handleMessage(message).then((response) => {
        if (response && transport.isOpen) {
          void transport.send(response);
        }
      });
    });
  }

  runStdio(): void {
    this.logStderr('[demo-server] starting stdio MCP server');

    const framer = new NdjsonFramer({
      onMessage: (message) => {
        void this.handleMessage(message).then((response) => {
          if (response) {
            process.stdout.write(serializeFrame(response));
          }
        });
      },
      onError: ({ error }) => {
        this.logStderr(`[demo-server] parse error: ${error.message}`);
        process.stdout.write(
          serializeFrame(
            createErrorResponse(null, JSON_RPC_ERROR_CODES.PARSE_ERROR, error.message),
          ),
        );
      },
    });

    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => {
      framer.push(chunk);
    });
    process.stdin.on('end', () => {
      framer.flush();
      this.logStderr('[demo-server] stdin closed, exiting');
    });
  }

  private async handleRequest(req: JsonRpcRequest): Promise<JsonRpcMessage> {
    const params = (req.params ?? {}) as Record<string, unknown>;

    switch (req.method) {
      case 'initialize': {
        const requestedVersion =
          typeof params.protocolVersion === 'string'
            ? params.protocolVersion
            : MCP_PROTOCOL_VERSION;
        return createSuccessResponse(req.id, {
          protocolVersion: requestedVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: {
            name: 'mcpector-demo-server',
            version: '1.1.0',
          },
          instructions: 'Built-in MCPector demo server with sample tools, resources, and prompts.',
        });
      }

      case 'ping':
        return createSuccessResponse(req.id, {});

      case 'tools/list':
        return createSuccessResponse(req.id, { tools: DEMO_TOOLS });

      case 'tools/call':
        return this.handleToolCall(req.id, params);

      case 'resources/list':
        return createSuccessResponse(req.id, { resources: DEMO_RESOURCES });

      case 'resources/read':
        return this.handleReadResource(req.id, params);

      case 'prompts/list':
        return createSuccessResponse(req.id, { prompts: DEMO_PROMPTS });

      case 'prompts/get':
        return this.handleGetPrompt(req.id, params);

      default:
        return createErrorResponse(
          req.id,
          JSON_RPC_ERROR_CODES.METHOD_NOT_FOUND,
          `Method not found: ${req.method}`,
        );
    }
  }

  private async handleToolCall(
    id: JsonRpcRequest['id'],
    params: Record<string, unknown>,
  ): Promise<JsonRpcMessage> {
    const name = params.name;
    const args = (params.arguments ?? {}) as Record<string, unknown>;

    if (typeof name !== 'string') {
      return createErrorResponse(id, JSON_RPC_ERROR_CODES.INVALID_PARAMS, 'Missing tool name');
    }

    switch (name) {
      case 'calculator': {
        const op = String(args.operation ?? '');
        const a = Number(args.a);
        const b = Number(args.b);
        if (Number.isNaN(a) || Number.isNaN(b)) {
          return createErrorResponse(
            id,
            JSON_RPC_ERROR_CODES.INVALID_PARAMS,
            'Operands "a" and "b" must be numbers',
          );
        }

        let value: number;
        switch (op) {
          case 'add':
            value = a + b;
            break;
          case 'subtract':
            value = a - b;
            break;
          case 'multiply':
            value = a * b;
            break;
          case 'divide':
            if (b === 0) {
              const errResult: ToolCallResult = {
                isError: true,
                content: [{ type: 'text', text: 'Division by zero is not allowed.' }],
              };
              return createSuccessResponse(id, errResult);
            }
            value = a / b;
            break;
          case 'power':
            value = Math.pow(a, b);
            break;
          default:
            return createErrorResponse(
              id,
              JSON_RPC_ERROR_CODES.INVALID_PARAMS,
              `Unsupported operation: ${op}`,
            );
        }

        const result: ToolCallResult = {
          content: [{ type: 'text', text: JSON.stringify({ operation: op, a, b, result: value }) }],
          structuredContent: { operation: op, a, b, result: value },
        };
        return createSuccessResponse(id, result);
      }

      case 'weather': {
        const city = String(args.city ?? '').trim();
        if (!city) {
          return createErrorResponse(id, JSON_RPC_ERROR_CODES.INVALID_PARAMS, 'Missing city');
        }
        const units = args.units === 'fahrenheit' ? 'fahrenheit' : 'celsius';
        // Deterministic temperature from city name hash
        const hash = Array.from(city.toLowerCase()).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        const tempC = 10 + (hash % 22);
        const temp = units === 'fahrenheit' ? Math.round((tempC * 9) / 5 + 32) : tempC;
        const conditions = ['Clear skies', 'Partly cloudy', 'Light breeze', 'Scattered showers'];
        const condition = conditions[hash % conditions.length];

        const payload = {
          city,
          temperature: temp,
          units,
          condition,
          humidityPct: 35 + (hash % 45),
        };

        const result: ToolCallResult = {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        };
        return createSuccessResponse(id, result);
      }

      case 'echo': {
        const message = String(args.message ?? '');
        const uppercase = Boolean(args.uppercase);
        const repeat = Math.min(10, Math.max(1, Number(args.repeat ?? 1)));
        const formatted = uppercase ? message.toUpperCase() : message;
        const text = Array.from({ length: repeat }, () => formatted).join('\n');
        const result: ToolCallResult = {
          content: [{ type: 'text', text }],
        };
        return createSuccessResponse(id, result);
      }

      case 'slow-task': {
        const delayMs = Math.min(10_000, Math.max(0, Number(args.delayMs ?? 250)));
        const label = typeof args.label === 'string' ? args.label : 'task';
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        const result: ToolCallResult = {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ label, delayMs, completedAt: new Date().toISOString() }),
            },
          ],
        };
        return createSuccessResponse(id, result);
      }

      case 'error-sim': {
        const mode = args.mode === 'rpc-error' ? 'rpc-error' : 'tool-error';
        const message =
          typeof args.message === 'string' && args.message.length > 0
            ? args.message
            : 'Simulated error from MCPector demo server';
        if (mode === 'rpc-error') {
          return createErrorResponse(id, JSON_RPC_ERROR_CODES.INTERNAL_ERROR, message, {
            simulated: true,
          });
        }
        const result: ToolCallResult = {
          isError: true,
          content: [{ type: 'text', text: message }],
        };
        return createSuccessResponse(id, result);
      }

      default:
        return createErrorResponse(
          id,
          JSON_RPC_ERROR_CODES.INVALID_PARAMS,
          `Unknown tool: ${name}`,
        );
    }
  }

  private handleReadResource(
    id: JsonRpcRequest['id'],
    params: Record<string, unknown>,
  ): JsonRpcMessage {
    const uri = params.uri;
    if (typeof uri !== 'string') {
      return createErrorResponse(id, JSON_RPC_ERROR_CODES.INVALID_PARAMS, 'Missing resource uri');
    }
    const found = RESOURCE_CONTENTS[uri];
    if (!found) {
      return createErrorResponse(
        id,
        JSON_RPC_ERROR_CODES.INVALID_PARAMS,
        `Resource not found: ${uri}`,
      );
    }

    const result: ReadResourceResult = {
      contents: [{ uri, mimeType: found.mimeType, text: found.text }],
    };
    return createSuccessResponse(id, result);
  }

  private handleGetPrompt(
    id: JsonRpcRequest['id'],
    params: Record<string, unknown>,
  ): JsonRpcMessage {
    const name = params.name;
    const args = (params.arguments ?? {}) as Record<string, string>;

    if (name === 'summarize-text') {
      const text = args.text ?? '';
      const style = args.style ?? 'bullets';
      const result: GetPromptResult = {
        description: `Summarize text in ${style} style`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Please summarize the following text using ${style} style:\n\n${text}`,
            },
          },
        ],
      };
      return createSuccessResponse(id, result);
    }

    if (name === 'code-review') {
      const language = args.language ?? 'typescript';
      const code = args.code ?? '';
      const result: GetPromptResult = {
        description: `Review ${language} code for correctness and maintainability`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Review the following ${language} code for bugs, security issues, and clarity:\n\n\`\`\`${language}\n${code}\n\`\`\``,
            },
          },
        ],
      };
      return createSuccessResponse(id, result);
    }

    return createErrorResponse(
      id,
      JSON_RPC_ERROR_CODES.INVALID_PARAMS,
      `Unknown prompt: ${String(name)}`,
    );
  }
}
