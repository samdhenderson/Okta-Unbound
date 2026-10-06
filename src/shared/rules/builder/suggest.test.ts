import { describe, expect, it } from 'vitest';
import { GROUP_RULE_DIALECT, type DialectFunction } from '../dialect/groupRule';
import type { OktaUserProfileSchema } from '../../schemas/okta';
import { BASE_PROFILE_ATTRIBUTES } from '../../utils/profileFields';
import { attributesFromSchema, suggestAt, type SuggestContext } from './suggest';

const ctx: SuggestContext = {
  attributes: [
    { name: 'department', type: 'string', title: 'Department' },
    { name: 'deskLocation', type: 'string' },
    { name: 'email', type: 'string' },
    { name: 'groupsCsv', type: 'array' },
  ],
  functions: GROUP_RULE_DIALECT.functions,
};

/** Suggest with the caret at the `|` marker. */
function at(marked: string) {
  const caret = marked.indexOf('|');
  return suggestAt(marked.replace('|', ''), caret, ctx);
}

const labels = (marked: string) => at(marked)?.items.map((i) => i.label) ?? null;
const names = (marked: string) => at(marked)?.items.map((i) => i.insertText) ?? null;

describe('suggestAt — attributes', () => {
  it('offers every attribute right after `user.`, with its type', () => {
    const result = at('user.|');
    expect(result?.replace).toEqual({ start: 5, end: 5 });
    expect(result?.items.map((i) => [i.label, i.detail])).toEqual([
      ['department', 'string'],
      ['deskLocation', 'string'],
      ['email', 'string'],
      ['groupsCsv', 'array'],
    ]);
  });

  it('filters by the typed prefix, case-insensitively', () => {
    expect(labels('user.de|')).toEqual(['department', 'deskLocation']);
    expect(labels('user.DES|')).toEqual(['deskLocation']);
  });

  it('replaces the whole identifier the caret is in, not just its prefix', () => {
    const result = at('user.de|pt == "x"');
    expect(result?.replace).toEqual({ start: 5, end: 9 });
  });

  it('completes an attribute mid-expression', () => {
    expect(labels('user.department == "Eng" AND user.em|')).toEqual(['email']);
  });

  it('drops a fully typed attribute, and returns null when nothing else matches', () => {
    expect(at('user.email|')).toBeNull();
    expect(at('user.zz|')).toBeNull();
  });

  it('carries the schema title', () => {
    expect(at('user.dep|')?.items[0].title).toBe('Department');
  });
});

describe('suggestAt — functions', () => {
  it('offers String members after `String.`, labelled in plain English with the Okta name', () => {
    const items = at('String.toL|')?.items;
    expect(items?.map((i) => [i.label, i.detail])).toEqual([['lowercased', 'String.toLowerCase']]);
  });

  it('inserts the call with the caret inside the parentheses', () => {
    const item = at('String.toL|')?.items[0];
    expect(item?.insertText).toBe('String.toLowerCase()');
    expect(item?.caretOffset).toBe('String.toLowerCase('.length);
  });

  it('inserts the bare name when parentheses already follow', () => {
    const item = at('String.toL|(user.email)')?.items[0];
    expect(item?.insertText).toBe('String.toLowerCase');
    expect(item?.caretOffset).toBeUndefined();
  });

  it('offers Arrays members after `Arrays.`', () => {
    expect(names('Arrays.|')).toEqual([
      'Arrays.contains()',
      'Arrays.isEmpty()',
      'Arrays.size()',
      'Arrays.toCsvString()',
      'Arrays.get()',
    ]);
  });

  it('matches a bare identifier against full and member names', () => {
    expect(names('isMemberOfGroupN|')).toEqual([
      'isMemberOfGroupName()',
      'isMemberOfGroupNameStartsWith()',
      'isMemberOfGroupNameContains()',
      'isMemberOfGroupNameRegex()',
    ]);
    expect(names('toUp|')).toEqual(['String.toUpperCase()']);
  });

  it('labels an `other`-role function by its Okta name, with no detail', () => {
    const item = at('String.app|')?.items[0];
    expect(item?.label).toBe('String.append');
    expect(item?.detail).toBeUndefined();
  });

  it('never offers a refused function or namespace', () => {
    const refused = Object.entries(GROUP_RULE_DIALECT.functions as Record<string, DialectFunction>)
      .filter(([, fn]) => fn.role === 'refused')
      .map(([name]) => name);
    expect(refused.length).toBeGreaterThan(0);

    const offered = [
      ...(names('String.|') ?? []),
      ...(names('Arrays.|') ?? []),
      ...(names('replace|') ?? []),
    ];
    expect(offered).toContain('String.replace()');
    for (const name of refused) {
      expect(offered.some((text) => text.startsWith(name.replace('.*', '')))).toBe(false);
    }
    expect(at('Time.|')).toBeNull();
    expect(at('Instant|')).toBeNull();
    expect(at('String.replaceF|')).toBeNull();
    expect(at('Arrays.fl|')).toBeNull();
  });
});

describe('suggestAt — nothing suggestible', () => {
  it('returns null inside a string literal, of either quote', () => {
    expect(at('user.department == "user.de|')).toBeNull();
    expect(at("user.department == 'Str|'")).toBeNull();
  });

  it('treats a backslash as literal, as Okta does', () => {
    // The string closes at the second quote; the caret is back in code.
    expect(labels('"XDOMAIN\\" + user.em|')).toEqual(['email']);
  });

  it('returns null after whitespace, an operator, or on an empty text', () => {
    expect(at('|')).toBeNull();
    expect(at('user.department == |')).toBeNull();
    expect(at('user.department ==|')).toBeNull();
  });

  it('returns null on a number, a leading dot, or an unknown member chain', () => {
    expect(at('1.5|')).toBeNull();
    expect(at('(x).de|')).toBeNull();
    expect(at('profile.de|')).toBeNull();
    expect(at('user.manager.de|')).toBeNull();
  });

  it('works on text that does not parse', () => {
    expect(labels('user.department == "Eng" AND (user.de|')).toEqual([
      'department',
      'deskLocation',
    ]);
    expect(names('String.toLowerCase(user.email == ) OR isMemberOfAnyG|')).toEqual([
      'isMemberOfAnyGroup()',
      'isMemberOfAnyGroupName()',
    ]);
  });

  it('clamps a caret beyond the text', () => {
    expect(suggestAt('user.em', 99, ctx)?.items.map((i) => i.label)).toEqual(['email']);
  });
});

describe('attributesFromSchema', () => {
  it('falls back to the base set, untyped, when there is no schema', () => {
    const attributes = attributesFromSchema(null);
    expect(attributes.map((a) => a.name)).toEqual([...BASE_PROFILE_ATTRIBUTES]);
    expect(attributes.every((a) => a.type === undefined)).toBe(true);
  });

  it('reads base then custom, with types and titles, and drops sensitive fields', () => {
    const schema: OktaUserProfileSchema = {
      definitions: {
        base: { properties: { login: { type: 'string', title: 'Username' } } },
        custom: {
          properties: {
            costCode: { type: 'number' },
            securityQuestionAnswer: { type: 'string' },
          },
        },
      },
    };
    expect(attributesFromSchema(schema)).toEqual([
      { name: 'login', type: 'string', title: 'Username' },
      { name: 'costCode', type: 'number', title: undefined },
    ]);
  });
});
