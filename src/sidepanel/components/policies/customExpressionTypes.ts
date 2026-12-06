/**
 * @module sidepanel/components/policies/customExpressionTypes
 * @description The schema shape the Policies tab's custom-expression view and draft take.
 *
 * @remarks
 * - Type-only, so the presentational components that take it, and the user guide that
 *   renders them, reach no cache or API.
 */

import type { SuggestAttribute } from '../../../shared/rules/builder/suggest';
import type { AttributeTypeLookup } from '../../../shared/rules/builder/tree/types';

/** The user-profile schema as the read view and the draft editor take it. */
export interface CustomExpressionSchema {
  /** Attribute types, once the schema has loaded. */
  readonly types?: AttributeTypeLookup;
  /** The profile attributes the draft editor's pickers list. */
  readonly userAttributes: readonly SuggestAttribute[];
}

/** No schema: attributes untyped, none listed. */
export const NO_EXPRESSION_SCHEMA: CustomExpressionSchema = { userAttributes: [] };
