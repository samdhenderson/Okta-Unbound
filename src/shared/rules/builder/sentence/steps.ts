/**
 * @module shared/rules/builder/sentence/steps
 * @description The sentence lens's function steps: a function applied to a value and drawn
 * after it as a chip, as in `email ▸ part after “@” ▸ lower case`.
 *
 * @remarks
 * - A pinned catalog function is a step when its first parameter is its subject (labelled
 *   `text`, `list` or `input`, and not variadic) and it returns a value rather than a
 *   boolean. Its other parameters are the step's own arguments.
 * - That takes in `String.toLowerCase`, `substringAfter`, `len`, `replace`, `stringSwitch`,
 *   `Arrays.size`, `Arrays.get`, `Arrays.add` and the rest. It leaves out the tests
 *   (`String.startsWith`, `Arrays.contains`: they return booleans and are operators),
 *   membership, and `String.join` / `Arrays.flatten`, whose first parameter is a separator or
 *   one item among many.
 * - A test pins the rule against the catalog, so a new catalog function becomes a step by
 *   meeting it.
 * - `item` is read from both `L[n]` and `Arrays.get(L, n)` and written as `L[n]`. Its argument
 *   is the position as written, counting from 0.
 */

import {
  FUNCTION_CATALOG,
  acceptsArgCount,
  type CatalogName,
  type CatalogParam,
  type CatalogValueType,
  type Dialect,
  type ParamLabel,
} from '../../dialect/catalog';
import type { DraftNode } from '../tree/draft';
import type { NodePath, TreeNode, TreeType } from '../tree/types';
import type { OperandType, SentenceType, StepId } from './types';

/** One step's meaning. */
export interface StepSpec {
  /** The catalog function it writes, or `index` for `L[n]`. */
  readonly fn: CatalogName | 'index';
  /** What it applies to. */
  readonly subject: 'text' | 'list';
  /** What it produces. */
  readonly result: SentenceType;
  /** Its own parameters, after the subject. */
  readonly params: readonly CatalogParam[];
}

/** The parameter labels that mark a first parameter as the subject. */
const SUBJECT_LABELS: ReadonlySet<ParamLabel> = new Set(['text', 'list', 'input']);

/**
 * Whether a catalog function is a step (see the module remarks).
 *
 * @param name - A catalog name.
 * @returns Whether its first parameter is its subject and it returns a value.
 */
export function isStepFunction(name: CatalogName): boolean {
  const entry = FUNCTION_CATALOG[name];
  if (entry.kind !== 'function') return false;
  const first: CatalogParam | undefined = entry.params[0];
  return (
    first !== undefined &&
    !first.variadic &&
    SUBJECT_LABELS.has(first.label) &&
    entry.returns !== 'boolean'
  );
}

/** A catalog value type as a sentence type. */
export function sentenceTypeOf(type: CatalogValueType | TreeType): SentenceType {
  switch (type) {
    case 'string':
      return 'text';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'list';
    default:
      return 'unknown';
  }
}

/** A step over a catalog function: its subject, result and own parameters from the catalog. */
function catalogStep(fn: CatalogName): StepSpec {
  const entry = FUNCTION_CATALOG[fn];
  if (entry.kind !== 'function') throw new Error('steps: not a pinned function');
  const subject = entry.params[0].type === 'array' ? 'list' : 'text';
  return { fn, subject, result: sentenceTypeOf(entry.returns), params: entry.params.slice(1) };
}

/** Every step, by id. */
export const STEPS: Readonly<Record<StepId, StepSpec>> = {
  lowerCase: catalogStep('String.toLowerCase'),
  upperCase: catalogStep('String.toUpperCase'),
  removeSpaces: catalogStep('String.removeSpaces'),
  partBefore: catalogStep('String.substringBefore'),
  partAfter: catalogStep('String.substringAfter'),
  length: catalogStep('String.len'),
  size: catalogStep('Arrays.size'),
  csv: catalogStep('Arrays.toCsvString'),
  item: {
    fn: 'index',
    subject: 'list',
    result: 'unknown',
    params: [{ type: 'number', label: 'position' }],
  },
  replace: catalogStep('String.replace'),
  substring: catalogStep('String.substring'),
  append: catalogStep('String.append'),
  stringSwitch: catalogStep('String.stringSwitch'),
  add: catalogStep('Arrays.add'),
  remove: catalogStep('Arrays.remove'),
  clear: catalogStep('Arrays.clear'),
};

/** Every step id, in display order. */
export const STEP_IDS = Object.keys(STEPS) as readonly StepId[];

/** The step a catalog function is read as (`Arrays.get` is `item`). */
const STEP_OF: ReadonlyMap<CatalogName, StepId> = new Map<CatalogName, StepId>([
  ...STEP_IDS.flatMap((id): [CatalogName, StepId][] => {
    const { fn } = STEPS[id];
    return fn === 'index' ? [] : [[fn, id]];
  }),
  ['Arrays.get', 'item'],
]);

/**
 * The step a catalog function is read as, or `undefined` when it is not one.
 *
 * @param name - A catalog name.
 * @returns The step id.
 */
export function stepOfFunction(name: CatalogName): StepId | undefined {
  return STEP_OF.get(name);
}

/** A node read as one step: its id, its subject, and its own arguments, with paths relative to it. */
export interface StepReading {
  readonly id: StepId;
  readonly fn: CatalogName | 'index';
  readonly subject: TreeNode;
  readonly args: readonly { readonly node: TreeNode; readonly path: NodePath }[];
}

/**
 * A node read as a step: a call to a step function with an argument count its
 * signature accepts, or an index.
 *
 * @param node - Any node.
 * @returns The reading, or `undefined` when the node is not a step.
 */
export function readStep(node: TreeNode): StepReading | undefined {
  if (node.kind === 'index') {
    return {
      id: 'item',
      fn: 'index',
      subject: node.target,
      args: [{ node: node.position, path: [1] }],
    };
  }
  if (node.kind !== 'call' || node.args.length === 0) return undefined;
  const id = stepOfFunction(node.name);
  const entry = FUNCTION_CATALOG[node.name];
  if (!id || entry.kind !== 'function' || !acceptsArgCount(entry.params, node.args.length)) {
    return undefined;
  }
  return {
    id,
    fn: node.name,
    subject: node.args[0],
    args: node.args.slice(1).map((arg, i) => ({ node: arg, path: [i + 1] })),
  };
}

/** The value an empty argument slot of a type is written as. */
export function emptyOf(type: CatalogValueType | OperandType | 'unknown'): DraftNode {
  switch (type) {
    case 'number':
      return { kind: 'literal', value: 0 };
    case 'boolean':
      return { kind: 'literal', value: true };
    case 'array':
    case 'list':
      return { kind: 'list', items: [] };
    default:
      return { kind: 'literal', value: '' };
  }
}

/** A step's own arguments: those given, then an empty value for each other required one. */
function argumentsOf(spec: StepSpec, given: readonly DraftNode[]): DraftNode[] {
  const required = spec.params.filter((param) => !param.variadic && !param.optional);
  const args = [...given];
  for (let i = args.length; i < required.length; i++) args.push(emptyOf(required[i].type));
  return args;
}

/** Writes a step around its subject. */
export type StepWriter = (subject: DraftNode, args: readonly DraftNode[]) => DraftNode;

/** Classic EL's writing of a step: the call, or `L[n]` for `item`. */
function classicStep(id: StepId): StepWriter {
  const spec = STEPS[id];
  return (subject, given) => {
    const args = argumentsOf(spec, given);
    if (spec.fn === 'index') return { kind: 'index', target: subject, position: args[0] };
    return { kind: 'call', callee: spec.fn, args: [subject, ...args] };
  };
}

/** The step writers over meanings, which the printer spells per dialect. */
const MEANING_STEPS = Object.fromEntries(STEP_IDS.map((id) => [id, classicStep(id)])) as Record<
  StepId,
  StepWriter
>;

/**
 * Every step's writer, per dialect. Drafts name meanings, so both dialects
 * share one table; the printer spells a step as a call (`String.len(s)`) or a
 * method (`s.length()`). `item` is never offered on an Identity Engine surface
 * (`stepOffered`), since its reference does not document `[i]`.
 */
export const STEP_WRITERS: {
  readonly [D in Dialect]: Readonly<Record<StepId, StepWriter>> | undefined;
} = { classic: MEANING_STEPS, oie: MEANING_STEPS };

/**
 * Write a step around a subject in a dialect.
 *
 * @param dialect - The surface's dialect.
 * @param id - The step.
 * @param subject - What it applies to.
 * @param args - Its own arguments; missing required ones are written empty.
 * @returns The draft, or `undefined` when the dialect has no writers.
 */
export function writeStep(
  dialect: Dialect,
  id: StepId,
  subject: DraftNode,
  args: readonly DraftNode[] = [],
): DraftNode | undefined {
  return STEP_WRITERS[dialect]?.[id](subject, args);
}
