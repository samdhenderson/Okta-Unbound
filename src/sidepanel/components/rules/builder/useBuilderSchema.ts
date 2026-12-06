/**
 * @module sidepanel/components/rules/builder/useBuilderSchema
 * @description The org's default user-profile schema, as the builder rung reads it. It is
 * fetched once per org (`cacheKeys.userSchema`, shared with the user Profile pane), and only
 * while the tab is on screen.
 *
 * @remarks
 * - One query serves the whole rung. The completions ({@link useExpressionSuggestions}) and
 *   the lint ({@link useRuleLint}) both read what this returns, so the schema is never
 *   fetched twice.
 */
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import { useEntityQuery } from '../../../cache/useEntityQuery';
import { cacheKeys, TTL_LONG } from '../../../cache/keys';

/** Options for {@link useBuilderSchema}. */
export interface UseBuilderSchemaOptions {
  /** Fetch the org's profile schema; omitted when no Okta tab is connected. */
  getUserProfileSchema?: () => Promise<OktaUserProfileSchema | null>;
  /** The Okta org origin, which keys the schema cache. */
  oktaOrigin?: string | null;
  /** Whether the tab is on screen; gates the fetch. */
  isActive: boolean;
}

/**
 * Read the org's default user-profile schema.
 *
 * @param options - See {@link UseBuilderSchemaOptions}.
 * @returns The schema, or `null` while it has not loaded or cannot be fetched.
 */
export function useBuilderSchema({
  getUserProfileSchema,
  oktaOrigin,
  isActive,
}: UseBuilderSchemaOptions): OktaUserProfileSchema | null {
  const query = useEntityQuery<OktaUserProfileSchema | null>(
    cacheKeys.userSchema(oktaOrigin),
    () => getUserProfileSchema?.() ?? Promise.resolve(null),
    { ttl: TTL_LONG, enabled: isActive && getUserProfileSchema !== undefined },
  );
  return query.data ?? null;
}
