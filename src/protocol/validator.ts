import type { JsonSchema } from './types.js';

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

const VALID_JSON_SCHEMA_TYPES = new Set([
  'object',
  'array',
  'string',
  'number',
  'integer',
  'boolean',
  'null',
]);

export function validateToolSchema(schema: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) {
    return {
      valid: false,
      issues: [{ path: '$', message: 'inputSchema must be a JSON object' }],
    };
  }

  const s = schema as JsonSchema;
  if (s.type !== undefined && s.type !== 'object') {
    issues.push({
      path: '$.type',
      message: `MCP tool inputSchema root type should be "object", got ${JSON.stringify(s.type)}`,
    });
  }

  validateSchemaNode(s, '$', issues);

  return { valid: issues.length === 0, issues };
}

function validateSchemaNode(node: JsonSchema, path: string, issues: ValidationIssue[]): void {
  if (node.type !== undefined) {
    const types = Array.isArray(node.type) ? node.type : [node.type];
    for (const t of types) {
      if (typeof t !== 'string' || !VALID_JSON_SCHEMA_TYPES.has(t)) {
        issues.push({
          path: `${path}.type`,
          message: `Invalid JSON Schema type: ${String(t)}`,
        });
      }
    }
  }

  if (node.required !== undefined) {
    if (!Array.isArray(node.required) || !node.required.every((r) => typeof r === 'string')) {
      issues.push({
        path: `${path}.required`,
        message: 'required must be an array of property name strings',
      });
    } else if (node.properties) {
      for (const reqKey of node.required) {
        if (!(reqKey in node.properties)) {
          issues.push({
            path: `${path}.required`,
            message: `Required property "${reqKey}" is not defined in properties`,
          });
        }
      }
    }
  }

  if (node.properties !== undefined) {
    if (typeof node.properties !== 'object' || node.properties === null || Array.isArray(node.properties)) {
      issues.push({
        path: `${path}.properties`,
        message: 'properties must be an object mapping field names to schemas',
      });
    } else {
      for (const [key, propSchema] of Object.entries(node.properties)) {
        if (typeof propSchema !== 'object' || propSchema === null || Array.isArray(propSchema)) {
          issues.push({
            path: `${path}.properties.${key}`,
            message: 'Property schema must be an object',
          });
        } else {
          validateSchemaNode(propSchema, `${path}.properties.${key}`, issues);
        }
      }
    }
  }

  if (node.items !== undefined) {
    if (typeof node.items !== 'object' || node.items === null || Array.isArray(node.items)) {
      issues.push({
        path: `${path}.items`,
        message: 'items must be a schema object',
      });
    } else {
      validateSchemaNode(node.items, `${path}.items`, issues);
    }
  }

  if (node.enum !== undefined && !Array.isArray(node.enum)) {
    issues.push({ path: `${path}.enum`, message: 'enum must be an array' });
  }
}

export function validateArguments(
  args: Record<string, unknown>,
  schema: JsonSchema,
): ValidationResult {
  const issues: ValidationIssue[] = [];
  validateValue(args, schema, '$', issues);
  return { valid: issues.length === 0, issues };
}

function validateValue(
  value: unknown,
  schema: JsonSchema,
  path: string,
  issues: ValidationIssue[],
): void {
  if (schema.enum !== undefined) {
    const matched = schema.enum.some((v) => Object.is(v, value));
    if (!matched) {
      issues.push({
        path,
        message: `Value ${JSON.stringify(value)} is not one of allowed enum values: ${JSON.stringify(schema.enum)}`,
      });
      return;
    }
  }

  if (schema.const !== undefined && !Object.is(schema.const, value)) {
    issues.push({
      path,
      message: `Value must equal ${JSON.stringify(schema.const)}`,
    });
    return;
  }

  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.some((t) => matchesType(value, t))) {
      issues.push({
        path,
        message: `Expected type ${allowed.join(' | ')}, got ${describeType(value)}`,
      });
      return;
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      issues.push({ path, message: `Value ${value} is less than minimum ${schema.minimum}` });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      issues.push({ path, message: `Value ${value} exceeds maximum ${schema.maximum}` });
    }
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      issues.push({ path, message: `String length ${value.length} is less than minLength ${schema.minLength}` });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      issues.push({ path, message: `String length ${value.length} exceeds maxLength ${schema.maxLength}` });
    }
    if (schema.pattern !== undefined) {
      try {
        const regex = new RegExp(schema.pattern);
        if (!regex.test(value)) {
          issues.push({ path, message: `String does not match pattern /${schema.pattern}/` });
        }
      } catch {
        // Ignore invalid regex in server schema during runtime arg check
      }
    }
  }

  if (Array.isArray(value) && schema.items) {
    value.forEach((item, idx) => {
      validateValue(item, schema.items!, `${path}[${idx}]`, issues);
    });
  }

  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (schema.required) {
      for (const reqKey of schema.required) {
        if (!(reqKey in obj) || obj[reqKey] === undefined) {
          issues.push({
            path: `${path}.${reqKey}`,
            message: `Missing required property "${reqKey}"`,
          });
        }
      }
    }
    if (schema.properties) {
      for (const [key, propSchema] of Object.entries(schema.properties)) {
        if (key in obj && obj[key] !== undefined) {
          validateValue(obj[key], propSchema, `${path}.${key}`, issues);
        }
      }
    }
    if (schema.additionalProperties === false && schema.properties) {
      for (const key of Object.keys(obj)) {
        if (!(key in schema.properties)) {
          issues.push({
            path: `${path}.${key}`,
            message: `Unexpected additional property "${key}"`,
          });
        }
      }
    }
  }
}

function matchesType(value: unknown, type: string): boolean {
  switch (type) {
    case 'null':
      return value === null;
    case 'boolean':
      return typeof value === 'boolean';
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && !Number.isNaN(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'array':
      return Array.isArray(value);
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    default:
      return true;
  }
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}
