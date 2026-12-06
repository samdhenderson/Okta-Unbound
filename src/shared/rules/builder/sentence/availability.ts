/**
 * @module shared/rules/builder/sentence/availability
 * @description What the sentence editor offers on a surface: which operators, steps and
 * membership kinds, and the operator a condition resets to when its subject changes type.
 *
 * @remarks
 * - Reading is never gated; offering is. A condition already written with a function the
 *   surface does not offer still reads as its operator (the lens shows what the text says),
 *   but the operator is not in the list a picker shows.
 * - A function is offered when the surface allows it (`SURFACES[surface].allowed`, not
 *   `refused`) and, if Okta's reference does not list it (`UNDOCUMENTED_FUNCTION_FACTS`), only
 *   once its fact is verified true.
 * - Those facts are about group rules, so on any other surface an undocumented function is
 *   never offered.
 */

import {
  SURFACES,
  type CatalogName,
  type RefusalReason,
  type Surface,
} from '../../dialect/catalog';
import {
  OIE_OPERATOR_FACTS,
  RULE_CONDITION_FACTS,
  UNDOCUMENTED_FUNCTION_FACTS,
  type RuleConditionFacts,
} from '../../ruleConditionFacts';
import { OPERATORS, OPERATORS_BY_TYPE } from './operators';
import { STEPS, STEP_IDS } from './steps';
import type { MembershipBy, OperandType, OperatorId, SentenceType, StepId } from './types';

/** What availability reads: the surface, and the Okta facts. */
export interface OfferContext {
  readonly surface: Surface;
  /** Defaults to {@link RULE_CONDITION_FACTS}. */
  readonly facts?: RuleConditionFacts;
}

/** The surfaces the undocumented-function facts are about. */
const FACT_SURFACES: ReadonlySet<Surface> = new Set(['groupRule']);

/**
 * Whether a surface offers a catalog function (see the module remarks).
 *
 * @param name - The function.
 * @param ctx - The surface and facts.
 * @returns Whether a picker may offer it.
 */
export function functionOffered(name: CatalogName, ctx: OfferContext): boolean {
  const spec = SURFACES[ctx.surface];
  const allowed: readonly CatalogName[] = spec.allowed;
  const refused: Readonly<Partial<Record<CatalogName, RefusalReason>>> = spec.refused;
  if (!allowed.includes(name) || refused[name]) return false;
  if (!Object.prototype.hasOwnProperty.call(UNDOCUMENTED_FUNCTION_FACTS, name)) return true;
  // The facts are about Okta accepting a Classic function; an Identity Engine
  // surface spells the same meaning another way (`isMemberOfAnyGroupName` is a
  // criteria map with several names), which its reference documents.
  if (spec.dialect === 'oie') return true;
  if (!FACT_SURFACES.has(ctx.surface)) return false;
  const key = UNDOCUMENTED_FUNCTION_FACTS[name as keyof typeof UNDOCUMENTED_FUNCTION_FACTS];
  const { state } = (ctx.facts ?? RULE_CONDITION_FACTS)[key];
  return state.status === 'verified' && state.value;
}

/** Every operator in display order across the types, each once. */
const ALL_OPERATORS: readonly OperatorId[] = [
  ...new Set(Object.values(OPERATORS_BY_TYPE).flat()),
] as OperatorId[];

/**
 * Whether an operator belongs to a type's list. Every operator fits `unknown`.
 *
 * @param operator - The operator.
 * @param type - The operand type.
 * @returns Whether it is valid for the type.
 */
export function operatorFits(operator: OperatorId, type: SentenceType): boolean {
  return type === 'unknown' || OPERATORS_BY_TYPE[type].includes(operator);
}

/**
 * Whether a surface offers an operator: its function, when it calls one, is
 * offered, and on an Identity Engine surface the fact it rests on
 * (`OIE_OPERATOR_FACTS`), if any, is verified true.
 *
 * @param operator - The operator.
 * @param ctx - The surface and facts.
 * @returns Whether a picker may offer it.
 */
export function operatorOffered(operator: OperatorId, ctx: OfferContext): boolean {
  const { calls } = OPERATORS[operator];
  if (calls !== undefined && !functionOffered(calls, ctx)) return false;
  if (SURFACES[ctx.surface].dialect !== 'oie') return true;
  if (!Object.prototype.hasOwnProperty.call(OIE_OPERATOR_FACTS, operator)) return true;
  const key = OIE_OPERATOR_FACTS[operator as keyof typeof OIE_OPERATOR_FACTS];
  const { state } = (ctx.facts ?? RULE_CONDITION_FACTS)[key];
  return state.status === 'verified' && state.value;
}

/**
 * The operators a condition's picker offers for its type, in display order:
 * the type's list (every operator for `unknown`), less those the surface does
 * not offer.
 *
 * @param type - The condition's operand type.
 * @param ctx - The surface and facts.
 * @returns The operators.
 */
export function offeredOperators(type: SentenceType, ctx: OfferContext): OperatorId[] {
  const list = type === 'unknown' ? ALL_OPERATORS : OPERATORS_BY_TYPE[type];
  return list.filter((operator) => operatorOffered(operator, ctx));
}

/**
 * The operator a condition resets to when its subject becomes a type its
 * operator does not fit: the type's first offered operator.
 *
 * @param type - The new operand type (never `unknown`: every operator fits it).
 * @param ctx - The surface and facts.
 * @returns The operator, or `undefined` when the surface offers none for the type.
 */
export function resetOperator(type: OperandType, ctx: OfferContext): OperatorId | undefined {
  return offeredOperators(type, ctx)[0];
}

/**
 * Whether a step is offered on a surface: its function is offered, or it is
 * `item` (`L[n]`) on a surface whose dialect documents indexing. Identity
 * Engine EL's reference does not, so there it is read and never offered.
 *
 * @param id - The step.
 * @param ctx - The surface and facts.
 * @returns Whether the step may be offered.
 */
export function stepOffered(id: StepId, ctx: OfferContext): boolean {
  const { fn } = STEPS[id];
  if (fn === 'index') return SURFACES[ctx.surface].dialect !== 'oie';
  return functionOffered(fn, ctx);
}

/**
 * The steps a value's picker offers: those whose subject is the value's type
 * (every step for `unknown`) and whose function the surface offers.
 *
 * @param type - The value's type.
 * @param ctx - The surface and facts.
 * @returns The step ids, in display order.
 */
export function offeredSteps(type: SentenceType, ctx: OfferContext): StepId[] {
  return STEP_IDS.filter((id) => {
    const spec = STEPS[id];
    if (type !== 'unknown' && spec.subject !== type) return false;
    return stepOffered(id, ctx);
  });
}

/** The functions each membership kind writes. */
export const MEMBERSHIP_FUNCTIONS: Readonly<Record<MembershipBy, readonly CatalogName[]>> = {
  ids: ['isMemberOfGroup', 'isMemberOfAnyGroup'],
  name: ['isMemberOfGroupName'],
  anyName: ['isMemberOfAnyGroupName'],
  nameStartsWith: ['isMemberOfGroupNameStartsWith'],
  nameContains: ['isMemberOfGroupNameContains'],
  nameRegex: ['isMemberOfGroupNameRegex'],
};

/**
 * The membership kinds a surface offers: each whose functions are all offered.
 *
 * @param ctx - The surface and facts.
 * @returns The kinds, in display order.
 */
export function offeredMemberships(ctx: OfferContext): MembershipBy[] {
  return (Object.keys(MEMBERSHIP_FUNCTIONS) as MembershipBy[]).filter((by) =>
    MEMBERSHIP_FUNCTIONS[by].every((name) => functionOffered(name, ctx)),
  );
}
