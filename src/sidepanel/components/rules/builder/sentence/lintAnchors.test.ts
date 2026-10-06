/** Tests for placing lint findings under the rows that hold them. */
import { describe, expect, it } from 'vitest';
import type { Finding } from '../../../../../shared/rules/builder/lint';
import { anchorFindings, NO_FINDINGS } from './lintAnchors';

const SOURCE = 'user.department == "Sales" && user.title == "VP"';
const finding = (span: [number, number] | null): Finding =>
  ({ code: 'list-square-brackets', severity: 'warning', span }) as Finding;

describe('anchorFindings', () => {
  it('returns the shared empty answer for no findings', () => {
    expect(anchorFindings([], SOURCE, 'groupRule')).toBe(NO_FINDINGS);
  });

  it('puts a finding under the row whose text holds its span', () => {
    const second = finding([30, 40]);
    const { byRow, unanchored } = anchorFindings([second], SOURCE, 'groupRule');
    expect(byRow.get('1')).toEqual([second]);
    expect(unanchored).toEqual([]);
  });

  it('puts a finding about the whole rule, or across rows, in the list', () => {
    const whole = finding(null);
    const across = finding([5, 45]);
    const { byRow, unanchored } = anchorFindings([whole, across], SOURCE, 'groupRule');
    expect(byRow.size).toBe(0);
    expect(unanchored).toEqual([whole, across]);
  });

  it('anchors to the innermost row when a group holds it too', () => {
    const nested = 'user.a == "x" && (user.b == "y" || user.c == "z")';
    const at = nested.indexOf('user.c');
    const inner = finding([at, at + 5]);
    const { byRow } = anchorFindings([inner], nested, 'groupRule');
    expect([...byRow.keys()]).toEqual(['1.1']);
  });
});
