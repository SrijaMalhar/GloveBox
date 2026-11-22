import { CATEGORIES, type ExtractKind } from '../core/plan/ir';
import { EXTRACT_FIELDS, REQUEST_KINDS } from '../core/reader/port';

/**
 * JSON Schemas for the Reader. The same object is used as the on-device
 * `responseConstraint` (Chrome Prompt API) and as the cloud
 * `responseJsonSchema`, so both locations are held to identical output shapes.
 * Strings are length-capped: a Reader has no business writing essays.
 */
const quoted = (maxValue = 120) => ({
  type: ['object', 'null'],
  properties: {
    value: { type: 'string', maxLength: maxValue },
    quote: { type: 'string', maxLength: 300 },
  },
  required: ['value', 'quote'],
  additionalProperties: false,
});

export type JsonSchema = Record<string, unknown>;

export function extractSchema(kind: ExtractKind): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  for (const field of Object.keys(EXTRACT_FIELDS[kind])) properties[field] = quoted();
  if (kind === 'request') {
    properties.requestKind = {
      type: ['object', 'null'],
      properties: { value: { type: 'string', enum: [...REQUEST_KINDS] }, quote: { type: 'string', maxLength: 300 } },
      required: ['value', 'quote'],
      additionalProperties: false,
    };
  }
  return { type: 'object', properties, additionalProperties: false };
}

export const CLASSIFY_SCHEMA: JsonSchema = {
  type: 'object',
  properties: { category: { type: 'string', enum: [...CATEGORIES] } },
  required: ['category'],
  additionalProperties: false,
};

export function summarySchema(maxChars: number): JsonSchema {
  return {
    type: 'object',
    properties: { summary: { type: 'string', maxLength: maxChars } },
    required: ['summary'],
    additionalProperties: false,
  };
}
