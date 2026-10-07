/**
 * Tests for the sentence lens's steps: the rule that makes a catalog function
 * a step, every step's writing reading back as itself, and `item` read from
 * both index syntax and `Arrays.get`.
 */
import { describe, expect, it } from 'vitest';
import { CATALOG_NAMES } from '../../dialect/catalog';
import { createDoc } from '../document';
import { unwrapImplicit, type DraftNode } from '../tree/draft';
import { printNode } from '../tree/print';
import { projectTree } from '../tree/project';
import { isStepFunction, readStep, STEP_IDS, STEPS, stepOfFunction, writeStep } from './steps';
import type { StepId } from './types';

const TEXT: DraftNode = { kind: 'attribute', source: 'user', path: 'email' };
const LIST: DraftNode = { kind: 'attribute', source: 'user', path: 'roles' };

/** A step written around its subject, printed. */
function written(id: StepId, args: readonly DraftNode[] = []): string {
  const draft = writeStep('classic', id, STEPS[id].subject === 'list' ? LIST : TEXT, args);
  if (!draft) throw new Error('no classic writer');
  const printed = printNode(draft, 'profileMapping');
  if (!printed.ok) throw new Error(printed.reason);
  return printed.text;
}

const readOf = (text: string) =>
  readStep(unwrapImplicit(projectTree(createDoc(text), 'profileMapping')));

describe('steps', () => {
  it('makes a step of exactly the functions whose first parameter is their subject and that return a value', () => {
    const steps = CATALOG_NAMES.filter(isStepFunction);
    expect(steps).toEqual([
      'String.toLowerCase',
      'String.toUpperCase',
      'String.removeSpaces',
      'String.substringAfter',
      'String.substringBefore',
      'String.len',
      'String.stringSwitch',
      'String.substring',
      'String.replace',
      'String.append',
      'Arrays.size',
      'Arrays.toCsvString',
      'Arrays.get',
      'Arrays.add',
      'Arrays.remove',
      'Arrays.clear',
    ]);
    expect(steps.filter((name) => stepOfFunction(name) === undefined)).toEqual([]);
  });

  it('writes every step around its subject, empty arguments filled', () => {
    expect(Object.fromEntries(STEP_IDS.map((id) => [id, written(id)]))).toEqual({
      lowerCase: 'String.toLowerCase(user.email)',
      upperCase: 'String.toUpperCase(user.email)',
      removeSpaces: 'String.removeSpaces(user.email)',
      partBefore: 'String.substringBefore(user.email, "")',
      partAfter: 'String.substringAfter(user.email, "")',
      length: 'String.len(user.email)',
      size: 'Arrays.size(user.roles)',
      csv: 'Arrays.toCsvString(user.roles)',
      item: 'user.roles[0]',
      replace: 'String.replace(user.email, "", "")',
      substring: 'String.substring(user.email, 0, 0)',
      append: 'String.append(user.email, "")',
      stringSwitch: 'String.stringSwitch(user.email, "")',
      add: 'Arrays.add(user.roles, "")',
      remove: 'Arrays.remove(user.roles, "")',
      clear: 'Arrays.clear(user.roles)',
    });
  });

  it('reads every step’s writing back as that step', () => {
    for (const id of STEP_IDS) expect(readOf(written(id))?.id, id).toBe(id);
  });

  it('reads item from index syntax and Arrays.get, its position as written', () => {
    const index = readOf('user.roles[2]');
    expect(index?.id).toBe('item');
    expect(index?.args[0].node).toMatchObject({ kind: 'literal', value: 2 });
    const get = readOf('Arrays.get(user.roles, 2)');
    expect(get?.id).toBe('item');
    expect(get?.args[0].node).toMatchObject({ kind: 'literal', value: 2 });
    expect(written('item', [{ kind: 'literal', value: 1 }])).toBe('user.roles[1]');
  });

  it('keeps the given arguments', () => {
    expect(written('partAfter', [{ kind: 'literal', value: '@' }])).toBe(
      'String.substringAfter(user.email, "@")',
    );
  });

  it('does not read a step with an argument count its signature refuses', () => {
    expect(readOf('String.substringAfter(user.email)')).toBeUndefined();
    expect(readOf('String.join(",", user.a)')).toBeUndefined();
  });

  it('writes the same meaning for the Identity Engine dialect, which the printer spells', () => {
    const oie = writeStep('oie', 'lowerCase', TEXT);
    expect(oie).toBeDefined();
    expect(oie).toEqual(writeStep('classic', 'lowerCase', TEXT));
  });
});
