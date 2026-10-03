/**
 * Tests for the attributes a predicate may name: the org's string attributes,
 * never a sensitive field, never a key that could break out of an expression.
 */
import { describe, expect, it } from 'vitest';
import { searchableAttributes } from './attributes';

describe('searchableAttributes', () => {
  it('lists string attributes only, base and custom, by label', () => {
    expect(
      searchableAttributes({
        definitions: {
          base: {
            properties: {
              login: { title: 'Username', type: 'string' },
              recoveryQuestion: { title: 'Recovery question', type: 'string' },
            },
          },
          custom: {
            properties: {
              department: { title: 'Department', type: 'string' },
              costCenter: { type: 'string' },
              headcount: { title: 'Headcount', type: 'integer' },
              'dept") or (status': { title: 'Shaped', type: 'string' },
            },
          },
        },
      }),
    ).toEqual([
      { key: 'costCenter', label: 'costCenter' },
      { key: 'department', label: 'Department' },
      { key: 'login', label: 'Username' },
    ]);
  });

  it('is empty for a schema that defines nothing', () => {
    expect(searchableAttributes({})).toEqual([]);
  });
});
