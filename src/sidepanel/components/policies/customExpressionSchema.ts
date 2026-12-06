/**
 * @module sidepanel/components/policies/customExpressionSchema
 * @description The org's user-profile schema for the Policies tab's custom expressions. The tab
 * provides it once, and it is read where an expression shows.
 *
 * @remarks
 * - Identity Engine EL's `x.contains(y)` means text-contains on text and list-includes on a
 *   list, so a profile attribute's type decides how it reads.
 * - The schema is the one the rule builder already reads (`cacheKeys.userSchema`,
 *   {@link TTL_LONG}). It is one cached request, made the first time a custom expression is on
 *   screen, and only while the tab is active.
 */

import { createContext, useContext, useMemo } from 'react';
import { attributesFromSchema } from '../../../shared/rules/builder/suggest';
import { userProfileTypes } from '../../../shared/rules/builder/tree/schema';
import type { OktaUserProfileSchema } from '../../../shared/schemas/okta';
import { useBuilderSchema } from '../rules/builder/useBuilderSchema';
import type { CustomExpressionSchema } from './customExpressionTypes';

/** Where the Policies tab's custom expressions read the schema from. */
export interface CustomExpressionSchemaSource {
  /** Fetches the org's profile schema; absent when no Okta tab is connected. */
  readonly getUserProfileSchema?: () => Promise<OktaUserProfileSchema | null>;
  /** The Okta org origin, which keys the schema cache. */
  readonly oktaOrigin?: string | null;
  /** Whether the Policies tab is on screen; gates the fetch. */
  readonly isActive: boolean;
}

/** The schema source; absent, nothing is fetched and attributes stay untyped. */
export const CustomExpressionSchemaContext = createContext<CustomExpressionSchemaSource>({
  isActive: false,
});

/**
 * Read the schema for the custom expressions on screen.
 *
 * @param needed - Whether a custom expression is on screen; the fetch waits
 *   for it, so a policy with none spends nothing.
 * @returns The types (once loaded) and the profile attributes.
 */
export function useCustomExpressionSchema(needed: boolean): CustomExpressionSchema {
  const source = useContext(CustomExpressionSchemaContext);
  const schema = useBuilderSchema({ ...source, isActive: source.isActive && needed });
  return useMemo(
    () => ({
      ...(schema ? { types: userProfileTypes(schema) } : {}),
      userAttributes: attributesFromSchema(schema),
    }),
    [schema],
  );
}
