/**
 * @module sidepanel/hooks/useExportProfileFields
 * @description The org's custom user attributes as Export filter fields. Use it in the Export tab
 * when the export filters on user profile attributes.
 *
 * @remarks
 * - Reads the default user-profile schema under `cacheKeys.userSchema`, the same cached call the
 *   rule builder and the user Profile pane make, so the Export tab never asks twice.
 * - Fetches only while the tab is on screen and the export asks for it
 *   (`filter.profileSchema === 'user'`).
 * - The state is three-valued: `reading`, `unreadable`, `ready`. A schema that could not be read
 *   is reported as unread, never as an org with no custom attributes.
 */
import { useMemo } from 'react';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';
import type { FilterField } from '../export/types';
import { customUserFields } from '../export/filter/profileFields';
import { useEntityQuery } from '../cache/useEntityQuery';
import { cacheKeys, TTL_LONG } from '../cache/keys';

/** Whether the custom attributes are listed, and how many were withheld. */
export type ProfileFieldsState =
  | { status: 'reading' }
  | { status: 'unreadable' }
  | { status: 'ready'; fields: FilterField[]; withheld: number };

/** Options for {@link useExportProfileFields}. */
export interface UseExportProfileFieldsOptions {
  /** Whether the active export lists the org's custom user attributes. */
  wanted: boolean;
  /** The export's declared fields; a custom attribute that clashes with one is withheld. */
  declared: readonly FilterField[];
  /** Fetch the schema; omitted when no Okta tab is connected. */
  getUserProfileSchema?: () => Promise<OktaUserProfileSchema | null>;
  /** The Okta org origin, which keys the shared schema cache. */
  oktaOrigin?: string | null;
  /** Whether the Export tab is on screen; gates the fetch. */
  isActive: boolean;
}

/** Thrown inside the fetcher so a failed read is an error, not a cached `null`. */
class SchemaUnreadable extends Error {}

/**
 * The org's custom user attributes, as builder fields.
 *
 * @returns `null` when the export does not list custom attributes.
 */
export function useExportProfileFields({
  wanted,
  declared,
  getUserProfileSchema,
  oktaOrigin,
  isActive,
}: UseExportProfileFieldsOptions): ProfileFieldsState | null {
  const query = useEntityQuery<OktaUserProfileSchema>(
    cacheKeys.userSchema(oktaOrigin),
    async () => {
      const schema = getUserProfileSchema ? await getUserProfileSchema() : null;
      if (!schema) throw new SchemaUnreadable('Profile schema unreadable');
      return schema;
    },
    { ttl: TTL_LONG, enabled: wanted && isActive && getUserProfileSchema !== undefined },
  );

  const { data, error } = query;
  return useMemo<ProfileFieldsState | null>(() => {
    if (!wanted) return null;
    if (data) return { status: 'ready', ...customUserFields(data, declared) };
    if (error !== null || getUserProfileSchema === undefined) return { status: 'unreadable' };
    return { status: 'reading' };
  }, [wanted, data, error, declared, getUserProfileSchema]);
}
