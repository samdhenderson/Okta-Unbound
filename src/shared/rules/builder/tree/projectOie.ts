/**
 * @module shared/rules/builder/tree/projectOie
 * @description Projection of Identity Engine EL's member reads and calls into
 * the dialect-neutral tree, for `projectTree` on an `oie` surface.
 *
 * Identity Engine EL spells the meanings Classic EL spells differently:
 *
 * - a profile attribute is `user.profile.department` (an attribute `user` ·
 *   `department`); a top-level property is `user.status` (the surface's
 *   member-form internal property);
 * - a context object is read along a dotted path, `security.risk.level`, typed
 *   from `dialect/oie`'s table;
 * - a function is a method on its first argument, `s.toLowerCase()`;
 * - membership is `user.isMemberOf({…})` with a criteria map.
 *
 * Each is read into the node Classic text of the same meaning produces, so
 * nothing downstream branches on the dialect. Recognition is exact or an
 * island with a reason code; nothing is approximated.
 */

import type jsep from 'jsep';
import { asCallExpression, asIdentifier, asLiteral, asMemberExpression } from '../../clauseShape';
import { FUNCTION_CATALOG, type CatalogName, type RefusalReason } from '../../dialect/catalog';
import {
  isOieContextSource,
  OIE_METHODS,
  OIE_PROFILE_SEGMENT,
  type OieMethod,
  oieContextAttributeType,
} from '../../dialect/oie';
import { isBraceList, isMapExpression, type SpannedExpression } from '../../ruleParser';
import { islandOf, spansOf, type ProjectChild, type ProjectionContext } from './projectLeaf';
import type {
  AttributeNode,
  CallCriterion,
  CallNode,
  CriterionKey,
  TreeNode,
  TreeType,
} from './types';

/** One segment of a member chain: a name, and whether it was written as `["key"]`. */
interface Segment {
  readonly name: string;
  readonly computed: boolean;
}

/**
 * A member chain as its root identifier and segments (`user.profile.x` is
 * `user` · [`profile`, `x`]), or `undefined` for anything else: optional
 * chaining, a non-string computed key, or a root that is not an identifier.
 */
function chainOf(node: jsep.Expression): { root: string; segments: Segment[] } | undefined {
  const segments: Segment[] = [];
  let current: jsep.Expression = node;
  for (;;) {
    const member = asMemberExpression(current);
    if (!member) break;
    if (member.optional === true) return undefined;
    if (member.computed) {
      const key = asLiteral(member.property)?.value;
      if (typeof key !== 'string') return undefined;
      segments.unshift({ name: key, computed: true });
    } else {
      const name = asIdentifier(member.property)?.name;
      if (name === undefined) return undefined;
      segments.unshift({ name, computed: false });
    }
    current = member.object;
  }
  const root = asIdentifier(current)?.name;
  return root === undefined || segments.length === 0 ? undefined : { root, segments };
}

/** Whether a node reads one of the user's date-time properties (`user.created`, `user.lastLogin`, …). */
function isUserTimeProperty(node: TreeNode, ctx: ProjectionContext): boolean {
  if (node.kind !== 'attribute' || node.internal === undefined) return false;
  return ctx.surface.internalProperties.some(
    (property) =>
      property.source === node.source &&
      property.name === node.internal &&
      property.category === 'time',
  );
}

/** Whether a member chain uses SpEL's safe navigation (`a?.b`) anywhere along it. */
function hasSafeNavigation(node: jsep.Expression): boolean {
  let current: jsep.Expression = node;
  for (;;) {
    const member = asMemberExpression(current);
    if (!member) return false;
    if (member.optional === true) return true;
    current = member.object;
  }
}

/** An attribute type from the schema lookup or the context table. */
function typeOf(type: string | undefined): TreeType {
  return (type as TreeType | undefined) ?? 'unknown';
}

/**
 * An Identity Engine member read: a profile attribute, a top-level user
 * property, or a context attribute — or an island saying why it is none.
 *
 * @param node - A `MemberExpression`.
 * @param ctx - The projection context (an `oie` surface).
 * @returns The attribute node, or an island.
 */
export function projectOieMember(node: SpannedExpression, ctx: ProjectionContext): TreeNode {
  if (hasSafeNavigation(node)) return islandOf(node, 'safe-navigation');
  const chain = chainOf(node);
  if (!chain) return islandOf(node, 'unsupported-member');
  const { root, segments } = chain;
  const offered = (ctx.surface.sources as readonly string[]).includes(root);
  if (root === 'user' && offered) return userMember(node, segments, ctx);
  if (isOieContextSource(root) && offered) {
    if (segments.some((segment) => segment.computed)) {
      return islandOf(node, 'unsupported-member');
    }
    const path = segments.map((segment) => segment.name).join('.');
    const type = oieContextAttributeType(root, path);
    if (type === undefined) return islandOf(node, 'unknown-context-attribute');
    const attribute: AttributeNode = {
      kind: 'attribute',
      source: root,
      path,
      type: typeOf(type),
      ...spansOf(node),
    };
    return attribute;
  }
  return islandOf(node, 'outside-sources');
}

/** `user.profile.<attr>` or `user.<top-level property>`. */
function userMember(
  node: SpannedExpression,
  segments: readonly Segment[],
  ctx: ProjectionContext,
): TreeNode {
  const [first, second] = segments;
  if (segments.length === 2 && first.name === OIE_PROFILE_SEGMENT && !first.computed) {
    const attribute: AttributeNode = {
      kind: 'attribute',
      source: 'user',
      path: second.name,
      ...(second.computed ? { computed: true as const } : {}),
      type: typeOf(ctx.types?.('user', second.name)),
      ...spansOf(node),
    };
    return attribute;
  }
  if (segments.length === 1 && !first.computed) {
    const property = ctx.surface.internalProperties.find(
      (candidate) =>
        candidate.form === 'member' && candidate.source === 'user' && candidate.name === first.name,
    );
    if (property) {
      return {
        kind: 'attribute',
        source: 'user',
        internal: property.name,
        type: 'unknown',
        ...spansOf(node),
      };
    }
  }
  return islandOf(node, 'unsupported-member');
}

/** The refusal reason a surface gives a catalog entry, if any. */
function refusalOf(name: CatalogName, ctx: ProjectionContext): RefusalReason | undefined {
  const refused: Readonly<Partial<Record<CatalogName, RefusalReason>>> = ctx.surface.refused;
  return refused[name];
}

/** A catalog entry's result type: a namespace pins none. */
function returnTypeOf(name: CatalogName): TreeType {
  const entry = FUNCTION_CATALOG[name];
  if (entry.kind === 'namespace') return 'unknown';
  return entry.returns === 'any' ? 'unknown' : entry.returns;
}

/** A call node in an Identity Engine spelling. Its callee is the catalog name. */
function callNode(
  node: SpannedExpression,
  name: CatalogName,
  args: readonly TreeNode[],
  form: 'method' | 'criteria',
  ctx: ProjectionContext,
): CallNode {
  const type = returnTypeOf(name);
  const refused = refusalOf(name, ctx);
  return {
    kind: 'call',
    name,
    callee: name,
    args,
    role: type === 'boolean' ? 'test' : 'value',
    type,
    form,
    ...spansOf(node),
    ...(refused ? { refused } : {}),
  };
}

/**
 * An Identity Engine call: a method on a receiver, or `user.isMemberOf({…})`.
 * A Classic spelling (`String.toLowerCase(x)`, `isMemberOfGroup("…")`) is not
 * Identity Engine EL and stays an island.
 *
 * @param node - A `CallExpression`.
 * @param ctx - The projection context (an `oie` surface).
 * @param project - Projects the receiver and each argument.
 * @returns The node.
 */
export function projectOieCall(
  node: SpannedExpression,
  ctx: ProjectionContext,
  project: ProjectChild,
): TreeNode {
  const call = asCallExpression(node);
  if (!call) return islandOf(node, 'unknown-function');
  if (call.optional === true || hasSafeNavigation(call.callee)) {
    return islandOf(node, 'safe-navigation');
  }
  const callee = asMemberExpression(call.callee);
  if (!callee || callee.computed || callee.optional === true) {
    return islandOf(node, 'unknown-function');
  }
  const method = asIdentifier(callee.property)?.name;
  if (method === undefined) return islandOf(node, 'unknown-function');
  const receiverIsUser = asIdentifier(callee.object)?.name === 'user';
  if (receiverIsUser && (method === 'isMemberOf' || method === 'getGroups')) {
    return projectCriteria(node, call, ctx, project, method);
  }
  if (asIdentifier(callee.object)) return islandOf(node, 'unknown-function');
  const meanings = Object.prototype.hasOwnProperty.call(OIE_METHODS, method)
    ? OIE_METHODS[method]
    : undefined;
  if (!meanings) return islandOf(node, 'unknown-function');
  const receiver = project(callee.object as SpannedExpression);
  // Okta documents the date-time methods (`withinDays`, …) only on a date-time,
  // which here is one of the user's time properties (`user.created`, …).
  if (meanings.any && !isUserTimeProperty(receiver, ctx)) return islandOf(node, 'unknown-function');
  const name = meaningFor(meanings, receiver.type);
  // A receiver kept as written is why the method cannot be read: say that.
  if (name === 'ambiguous' && receiver.kind === 'island') return islandOf(node, receiver.reason);
  if (name === 'ambiguous') return islandOf(node, 'receiver-type-unknown');
  if (name === undefined) return islandOf(node, 'unknown-function');
  const args = call.arguments.map((argument) => project(argument as SpannedExpression));
  return callNode(node, name, [receiver, ...args], 'method', ctx);
}

/** The meaning a method takes on a receiver of a type. */
function meaningFor(
  meanings: OieMethod,
  receiver: TreeType,
): CatalogName | 'ambiguous' | undefined {
  if (meanings.any) return meanings.any;
  if (receiver === 'string') return meanings.text;
  if (receiver === 'array') return meanings.list;
  if (receiver !== 'unknown') return undefined;
  if (meanings.text && meanings.list) return 'ambiguous';
  return meanings.text ?? meanings.list;
}

/** A string literal's value, or `undefined`. */
function stringOf(node: jsep.Expression): string | undefined {
  const value = asLiteral(node)?.value;
  return typeof value === 'string' ? value : undefined;
}

/** The string-literal items of a criterion value: one literal, or a brace list of them. */
function itemsOf(value: jsep.Expression): SpannedExpression[] | undefined {
  if (stringOf(value) !== undefined) return [value as SpannedExpression];
  if (!isBraceList(value)) return undefined;
  const items = value.elements as SpannedExpression[];
  return items.length > 0 && items.every((item) => item && stringOf(item) !== undefined)
    ? items
    : undefined;
}

/** The criterion keys Okta's Identity Engine reference documents. */
const CRITERION_KEYS: ReadonlySet<string> = new Set([
  'group.id',
  'group.source.id',
  'group.type',
  'group.profile.name',
]);

/**
 * Characters that make a `STARTS_WITH` name value read as a pattern. Okta's own
 * reference describes `{'group.profile.name': 'Engineering.*'}` as "a group name
 * that starts with Engineering", which contradicts a literal prefix, so such a
 * value is withheld rather than stated either way. Only quantifiers, classes and
 * anchors count: a `.` or `(` alone is common in real group names
 * (`Dept.Finance`, `Sales (EMEA)`), which read as the literal prefix they are.
 */
const PATTERN_LIKE = /[*+?[\]^$]/;

/** One criterion map read: its shape and its value nodes. */
interface ReadCriterion {
  readonly criterion: CallCriterion;
  readonly values: SpannedExpression[];
}

/** Read one criterion map, or `undefined` when it states no documented criterion. */
function readCriterion(map: jsep.Expression): ReadCriterion | undefined {
  if (!isMapExpression(map)) return undefined;
  const entries = new Map<string, jsep.Expression>();
  map.keys.forEach((key, i) => {
    const name = stringOf(key) ?? asIdentifier(key)?.name;
    if (name !== undefined) entries.set(name, map.values[i]);
  });
  if (entries.size !== map.keys.length) return undefined;
  const keys = [...entries.keys()].filter((key) => key !== 'operator');
  if (keys.length !== 1 || !CRITERION_KEYS.has(keys[0])) return undefined;
  const key = keys[0] as CriterionKey;
  const raw = entries.get(key) as jsep.Expression;
  const values = itemsOf(raw);
  if (!values) return undefined;
  const operatorNode = entries.get('operator');
  let operator: 'EXACT' | 'STARTS_WITH' | undefined;
  if (operatorNode) {
    if (key !== 'group.profile.name') return undefined;
    const written = stringOf(operatorNode);
    if (written !== 'EXACT' && written !== 'STARTS_WITH') return undefined;
    operator = written;
  }
  if (key === 'group.profile.name' && operator !== 'EXACT') {
    if (values.some((value) => PATTERN_LIKE.test(stringOf(value) ?? ''))) return undefined;
  }
  return {
    criterion: {
      key,
      ...(operator ? { operator } : {}),
      list: isBraceList(raw),
      count: values.length,
    },
    values,
  };
}

/**
 * The one Classic membership meaning a single criterion states exactly, if any:
 * `group.id` → `isMemberOfGroup` / `isMemberOfAnyGroup`; an `EXACT` name →
 * `isMemberOfGroupName` / `isMemberOfAnyGroupName`; one starts-with name →
 * `isMemberOfGroupNameStartsWith`. Okta's default operator is starts-with, so a
 * name with no operator is never read as exact.
 */
function simpleMeaning({ criterion }: ReadCriterion): CatalogName | undefined {
  if (criterion.key === 'group.id') {
    return criterion.list ? 'isMemberOfAnyGroup' : 'isMemberOfGroup';
  }
  if (criterion.key !== 'group.profile.name') return undefined;
  if (criterion.operator === 'EXACT') {
    return criterion.list ? 'isMemberOfAnyGroupName' : 'isMemberOfGroupName';
  }
  return criterion.list ? undefined : 'isMemberOfGroupNameStartsWith';
}

/**
 * `user.isMemberOf(…)` or `user.getGroups(…)`, read from its criterion maps.
 * Okta: an array of values for one attribute matches if any does (OR); several
 * criteria match "only if all conditions are true" (AND) — for one group, as its
 * examples state ("a group whose source ID is … and the group name starts with …").
 *
 * - A single criterion with a Classic meaning reads as that meaning.
 * - Any other documented shape — `group.type`, `group.source.id`, several
 *   criteria, several prefixes — reads as `isMemberOfCriteria` (or, for
 *   `getGroups`, `getGroupsCriteria`, a list) carrying its criteria.
 * - Anything else is a `membership-criteria` island.
 */
function projectCriteria(
  node: SpannedExpression,
  call: jsep.CallExpression,
  ctx: ProjectionContext,
  project: ProjectChild,
  method: 'isMemberOf' | 'getGroups',
): TreeNode {
  if (call.arguments.length === 0) return islandOf(node, 'membership-criteria');
  const read: ReadCriterion[] = [];
  for (const argument of call.arguments) {
    const criterion = readCriterion(argument);
    if (!criterion) return islandOf(node, 'membership-criteria');
    read.push(criterion);
  }
  const simple = method === 'isMemberOf' && read.length === 1 ? simpleMeaning(read[0]) : undefined;
  if (simple) return callNode(node, simple, read[0].values.map(project), 'criteria', ctx);
  const name = method === 'isMemberOf' ? 'isMemberOfCriteria' : 'getGroupsCriteria';
  const args = read.flatMap(({ values }) => values.map(project));
  return {
    ...callNode(node, name, args, 'criteria', ctx),
    criteria: read.map(({ criterion }) => criterion),
  };
}
