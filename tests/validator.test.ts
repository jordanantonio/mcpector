import { describe, expect, it } from 'vitest';
import { validateArguments, validateToolSchema } from '../src/protocol/validator.js';

describe('JSON Schema validator', () => {
  it('validates well-formed tool inputSchema', () => {
    const result = validateToolSchema({
      type: 'object',
      properties: {
        expression: { type: 'string', minLength: 1 },
        precision: { type: 'integer', minimum: 0, maximum: 10 },
      },
      required: ['expression'],
    });
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('catches invalid schema root type and missing required properties', () => {
    const result = validateToolSchema({
      type: 'array',
      properties: { a: { type: 'bogus' } },
      required: ['missing_field'],
    });
    expect(result.valid).toBe(false);
    expect(result.issues.length).toBeGreaterThanOrEqual(3);
  });

  it('validates tool call arguments against schema constraints', () => {
    const schema = {
      type: 'object',
      properties: {
        city: { type: 'string', minLength: 2 },
        units: { type: 'string', enum: ['celsius', 'fahrenheit'] },
        days: { type: 'integer', minimum: 1, maximum: 7 },
      },
      required: ['city'],
      additionalProperties: false,
    };

    expect(validateArguments({ city: 'Denver', units: 'celsius', days: 3 }, schema).valid).toBe(true);

    const invalid = validateArguments({ city: 'X', units: 'kelvin', days: 2.5, extra: true }, schema);
    expect(invalid.valid).toBe(false);
    expect(invalid.issues.length).toBe(4);
  });
});
