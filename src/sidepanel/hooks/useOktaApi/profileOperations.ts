/**
 * @module hooks/useOktaApi/profileOperations
 * @description User-profile reads and the extension's first profile **write**.
 *
 * A write to `/api/v1/users/{id}` is never retried on a dropped MV3 message port
 * (see `core.ts`), so a non-GET that loses its port throws with the write
 * possibly already performed. Hence {@link UpdateProfileResult}'s three states:
 *
 * - `'saved'`   — Okta accepted the write and returned a user that validated.
 * - `'failed'`  — Okta was reached and said no; the profile is unchanged.
 * - `'unknown'` — the call threw or came back unreadable, and the write may have
 *   applied. Surface it as "could not confirm — reload to check", never as an
 *   error implying no change.
 *
 * Profile attribute names and values are tenant PII: nothing here logs an
 * attribute name, a value, a patch, or a response body.
 */

import type { CoreApi } from './core';
import type { OktaUser } from '@/shared/types';
import {
  oktaUserSchema,
  oktaUserProfileSchemaSchema,
  type OktaUserProfileSchema,
} from '@/shared/schemas/okta';
import { isExcludedProfileField } from '@/shared/utils/profileFields';
import { createLogger } from '@/shared/utils/logger';
import { readFailureOf, type ReadFailure } from '@/shared/readFailure';

const log = createLogger('useOktaApi');

/**
 * The outcome of a profile write, three-state rather than boolean: `'failed'`
 * means Okta answered and rejected the write, `'unknown'` means no answer came
 * back and the write may have applied. See the module header.
 */
export type UpdateProfileResult =
  | { readonly kind: 'saved'; readonly user: OktaUser }
  | {
      readonly kind: 'failed';
      /** Log text; can be Okta's `errorSummary`, so no surface renders it. */
      readonly error: string;
      /** The rejecting response's HTTP status: what a surface states, as a reason code. */
      readonly status?: number;
    }
  | { readonly kind: 'unknown'; readonly error: string };

/**
 * Throw unless every key in `patch` is safe to write.
 *
 * @param patch - The sparse profile patch about to be sent.
 * @throws When any key is {@link isExcludedProfileField security-sensitive}
 * (`password`, `securityQuestion`, `credentials`, …).
 * @remarks Enforced at the **request boundary**, not in the editing UI, so no
 * caller — a bulk editor, an undo replay, a test harness — can reach the
 * endpoint with a credential field by forgetting to filter. The thrown message
 * carries a count, never the offending attribute names.
 */
export function assertNoExcludedKeys(patch: Record<string, unknown>): void {
  let excluded = 0;
  for (const key of Object.keys(patch)) {
    if (isExcludedProfileField(key)) {
      excluded += 1;
    }
  }

  if (excluded > 0) {
    throw new Error(
      `Refusing to write ${excluded} security-sensitive profile attribute${excluded === 1 ? '' : 's'}`,
    );
  }
}

/**
 * Build the user-profile read and write operations.
 *
 * @param coreApi - Shared transport surface (see {@link CoreApi}).
 * @returns The org profile-schema read, a raw single-user read, and the profile
 * write.
 */
export function createProfileOperations(coreApi: CoreApi) {
  /**
   * Read the org's user-profile schema — the definition of every base and
   * org-defined (custom) profile attribute.
   *
   * @returns The validated {@link OktaUserProfileSchema}, or `null` when the
   * request fails, returns no data, or returns a payload that does not validate.
   * Never throws.
   * @remarks One org-wide `GET /api/v1/meta/schemas/user/default`, the only way
   * to learn about an attribute that is **unset** on the user being viewed — such
   * an attribute is absent from that user's `profile` object. Cache under
   * `cacheKeys.userSchema(oktaOrigin)` (org-wide, `TTL_LONG`).
   *
   * `null` is a first-class answer: the caller falls back to
   * `BASE_PROFILE_ATTRIBUTES`, so a schema failure costs custom-attribute
   * discovery, never the view. Validation is lenient — a malformed property is
   * dropped and the rest kept. Nothing about the response body is logged.
   */
  const getUserProfileSchema = async (): Promise<OktaUserProfileSchema | null> => {
    try {
      const response = await coreApi.makeApiRequest('/api/v1/meta/schemas/user/default', {
        reason: 'Fetch user profile schema',
      });
      if (!response.success || !response.data) {
        // Outcome only — never the payload or the error body.
        log.error('Failed to fetch user profile schema', { success: response.success });
        return null;
      }

      const parsed = oktaUserProfileSchemaSchema.safeParse(response.data);
      if (!parsed.success) {
        // Issue paths/codes only: zod's messages echo received values.
        log.error('User profile schema failed validation', {
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            code: issue.code,
          })),
        });
        return null;
      }

      return parsed.data;
    } catch {
      // Throws: the request path through the scheduler; its message can be Okta's errorSummary and a zod parse. Fixed string only (D-187).
      log.error('getUserProfileSchema error');
      return null;
    }
  };

  /**
   * Fetch one user by id as a **whole, validated** {@link OktaUser}.
   *
   * @param userId - User id to look up.
   * @returns The validated user, or `null` when the request fails, returns no
   * data, or returns a payload that does not validate. Never throws.
   * @remarks Separate from `userOperations.getUserById`, which returns a flat
   * six-field projection; an editor needs the whole `profile` object plus
   * `credentials.provider` to decide what is editable.
   *
   * Validation is strict, not lenient: this value seeds an edit form whose diff
   * becomes a write, so `null` beats a half-understood profile.
   * `oktaUserSchema`'s `credentials` block is not `.passthrough()`, so
   * `credentials.password` / `recovery_question` never reach React state.
   * @param options - `planId` attributes the request to a declared plan;
   * `reason` overrides the default activity-bar label.
   */
  const getUserRaw = async (
    userId: string,
    options: { planId?: string; reason?: string; onFailure?: (failure: ReadFailure) => void } = {},
  ): Promise<OktaUser | null> => {
    try {
      const response = await coreApi.makeApiRequest(`/api/v1/users/${encodeURIComponent(userId)}`, {
        reason: options.reason ?? 'Fetch user profile for editing',
        planId: options.planId,
      });
      if (!response.success || !response.data) {
        // Identifier + outcome only.
        log.error('Failed to fetch user', { userId, success: response.success });
        options.onFailure?.(response.success ? { code: 'unreadable' } : readFailureOf(response));
        return null;
      }

      const parsed = oktaUserSchema.safeParse(response.data);
      if (!parsed.success) {
        // Issue paths/codes only: zod's messages echo received values (PII).
        log.error('User response failed validation', {
          userId,
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            code: issue.code,
          })),
        });
        options.onFailure?.({ code: 'unreadable' });
        return null;
      }

      return parsed.data;
    } catch (error) {
      // Identifier + outcome only: a transport error can carry the request body
      // in its message on some paths.
      log.error('getUserRaw error', { userId });
      options.onFailure?.(readFailureOf(error));
      return null;
    }
  };

  /**
   * Write a **sparse patch** of profile attributes onto a user.
   *
   * @param userId - User to update.
   * @param patch - Attribute name → new value, containing **only** the changed
   * attributes.
   * @returns An {@link UpdateProfileResult} — `'saved'`, `'failed'`, or
   * `'unknown'`. See the module header; `'unknown'` means the write may have
   * applied and must never be shown as a plain failure.
   * @throws Before issuing any request, when `patch` is empty or contains a
   * security-sensitive key (see {@link assertNoExcludedKeys}). Both rejections
   * are strictly pre-flight, so neither can be confused with `'unknown'`.
   *
   * @remarks **Merge semantics.** Okta documents `POST /api/v1/users/{id}` with
   * `{ profile: patch }` as a partial update: absent attributes are left
   * untouched. This repo has not exercised that against a live org. Were it to
   * replace instead, the fix is confined to this function body — send the full
   * profile merged with the patch, minus every attribute whose schema
   * `mutability !== 'READ_WRITE'`.
   *
   * The response is validated with `oktaUserSchema`; the returned user is what
   * the caller renders as the new truth.
   */
  const updateUserProfile = async (
    userId: string,
    patch: Record<string, unknown>,
  ): Promise<UpdateProfileResult> => {
    const attributeCount = Object.keys(patch).length;
    if (attributeCount === 0) {
      // A no-op write still costs a rate-limit slot and produces a history entry
      // claiming something changed.
      throw new Error('Refusing to write an empty profile patch');
    }
    assertNoExcludedKeys(patch);

    try {
      const response = await coreApi.makeApiRequest(`/api/v1/users/${encodeURIComponent(userId)}`, {
        method: 'POST',
        body: { profile: patch },
        reason: 'Update user profile attributes',
      });

      if (!response.success) {
        // Okta was reached and said no: the profile is unchanged.
        log.error('Profile update rejected', { userId, attributeCount });
        return {
          kind: 'failed',
          error: response.error || 'Okta rejected the profile update',
          status: response.status,
        };
      }

      const parsed = oktaUserSchema.safeParse(response.data);
      if (!parsed.success) {
        // The transport reported success but the resulting profile is
        // unreadable: `'unknown'`, never `'failed'`.
        log.error('Profile update response failed validation', {
          userId,
          attributeCount,
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            code: issue.code,
          })),
        });
        return {
          kind: 'unknown',
          error: 'Okta accepted the update but returned an unreadable response',
        };
      }

      log.info('Profile updated', { userId, attributeCount });
      return { kind: 'saved', user: parsed.data };
    } catch {
      // A throw from a non-GET is ambiguous by construction (core.ts never
      // retries a write). Never downgrade this to `'failed'`.
      log.error('Profile update outcome unknown', { userId, attributeCount });
      return {
        kind: 'unknown',
        error: 'The update could not be confirmed. Reload the user to check whether it applied.',
      };
    }
  };

  return {
    getUserProfileSchema,
    getUserRaw,
    updateUserProfile,
  };
}
