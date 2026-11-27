/**
 * @module sidepanel/entityFacts/entityFacts
 * @description What Home can state about one entity — a pin on the Pinned
 * card, the page the concierge greets — and the single read that establishes
 * it.
 *
 * **One request, of the entity itself.** A group is read with `expand=stats`
 * for its exact member count; a user, an app and a rule are read by id.
 * Nothing here walks a collection, so a read never costs more than one
 * scheduled request, and a fact that would need a walk (a user's groups, an
 * app's assigned users) is not stated from here at all.
 *
 * **Four outcomes, not a nullable record** — the same split as `getAppById`.
 * "Okta says this entity is gone" is a fact worth stating on the card; "Okta
 * could not be asked" is not a fact about the entity, so it is thrown and never
 * cached. An id that is not an id of its kind is refused before any request
 * path is built from it: a pin's id comes back from plaintext storage, and is
 * read back as untrusted.
 *
 * A field Okta did not report is `null` and the card omits it — absent is not
 * zero, and not "none".
 */
import { z } from 'zod';
import {
  groupRuleStatusSchema,
  groupTypeSchema,
  oktaAppListItemSchema,
  oktaGroupRuleSchema,
  oktaGroupSchema,
  oktaUserSchema,
  userStatusSchema,
} from '../../shared/schemas/okta';
import { isSessionExpired } from '../../shared/scheduler/requestResult';
import type { RequestResult } from '../../shared/scheduler/types';
import type { WorkingSetKind, WorkingSetRef } from '../../shared/storage/workingSetStore';
import { createLogger } from '../../shared/utils/logger';
import { oktaIdKind } from '../../shared/utils/oktaId';
import { isExcludedProfileField } from '../../shared/utils/profileFields';
import type { CoreApi } from '../hooks/useOktaApi/core';

const log = createLogger('EntityFacts');

/** Okta's answer for "no such entity in this org". */
const HTTP_NOT_FOUND = 404;

/** A user's last sign-in: a time, never, or not reported. */
export type LastSignIn = { kind: 'at'; at: string } | { kind: 'never' } | null;

/** The facts one read establishes, by kind. `null` is "Okta did not report it". */
export type EntityFacts =
  | {
      kind: 'group';
      name: string;
      type: z.infer<typeof groupTypeSchema> | null;
      memberCount: number | null;
      membershipChanged: string | null;
    }
  | {
      kind: 'user';
      name: string;
      status: z.infer<typeof userStatusSchema>;
      /** The profile's department, or `null` when the profile has none. */
      department: string | null;
      lastSignIn: LastSignIn;
      /**
       * Every profile attribute that holds text, by key — what "find users who
       * share this user's…" reads its value from. Never a field the panel
       * withholds as sensitive. Held in the in-memory cache only.
       */
      textAttributes: Readonly<Record<string, string>>;
    }
  | {
      kind: 'app';
      name: string | null;
      status: string | null;
      signOnMode: string | null;
    }
  | {
      kind: 'rule';
      name: string;
      status: z.infer<typeof groupRuleStatusSchema>;
      /** How many groups the rule adds its users to, or `null` when not reported. */
      targetGroupCount: number | null;
    };

/** What a read can settle on. A failed read throws instead. */
export type EntityLookup =
  /** Okta returned the entity and it validated. */
  | { kind: 'found'; facts: EntityFacts }
  /** Okta answered 404: the entity no longer exists in this org. */
  | { kind: 'missing' };

/** Why an entity could not be read. Carried on the thrown error, never in its message. */
type EntityReadFailure = 'not-an-id' | 'session-expired' | 'request-failed' | 'unreadable';

/** A read that settled on no fact about the entity. */
export class EntityReadError extends Error {
  /**
   * @param reason - Why the read settled on no fact.
   * @param status - The failed response's HTTP status, when Okta answered one.
   */
  constructor(
    readonly reason: EntityReadFailure,
    readonly status?: number,
  ) {
    super('The entity could not be read');
    this.name = 'EntityReadError';
  }
}

/** The scheduler-routed transport a read needs. */
export type EntityFactsApi = Pick<CoreApi, 'makeApiRequest'>;

/** Where each kind is read, from an id already proven to be of that kind. */
const ENDPOINT: Readonly<Record<WorkingSetKind, (id: string) => string>> = {
  group: (id) => `/api/v1/groups/${encodeURIComponent(id)}?expand=stats`,
  user: (id) => `/api/v1/users/${encodeURIComponent(id)}`,
  app: (id) => `/api/v1/apps/${encodeURIComponent(id)}`,
  rule: (id) => `/api/v1/groups/rules/${encodeURIComponent(id)}`,
};

/** `_embedded.stats.usersCount`, which only `expand=stats` carries. */
const embeddedStatsSchema = z.object({
  stats: z.object({ usersCount: z.number().int().nonnegative() }),
});

/** A profile's non-empty text attributes, minus the ones the panel withholds. */
function textAttributesOf(profile: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(profile)) {
    if (typeof value === 'string' && value !== '' && !isExcludedProfileField(key)) out[key] = value;
  }
  return out;
}

/** Validate one kind's response into its facts; throws a `ZodError` when it does not fit. */
function factsOf(kind: WorkingSetKind, data: unknown): EntityFacts {
  switch (kind) {
    case 'group': {
      const group = oktaGroupSchema.parse(data);
      const stats = embeddedStatsSchema.safeParse(group._embedded);
      return {
        kind,
        name: group.profile.name,
        type: group.type ?? null,
        memberCount: stats.success ? stats.data.stats.usersCount : null,
        membershipChanged: group.lastMembershipUpdated ?? null,
      };
    }
    case 'user': {
      const user = oktaUserSchema.parse(data);
      const { firstName, lastName, department } = user.profile;
      return {
        kind,
        name: `${firstName} ${lastName}`.trim() || user.profile.login,
        status: user.status,
        department: department?.trim() || null,
        // Okta sends `lastLogin: null` for a user who has never signed in; a
        // response without the field says nothing either way.
        lastSignIn:
          user.lastLogin === null
            ? { kind: 'never' }
            : user.lastLogin
              ? { kind: 'at', at: user.lastLogin }
              : null,
        textAttributes: textAttributesOf(user.profile),
      };
    }
    case 'app': {
      const app = oktaAppListItemSchema.parse(data);
      return {
        kind,
        name: app.label ?? null,
        status: app.status ?? null,
        signOnMode: app.signOnMode ?? null,
      };
    }
    case 'rule': {
      const rule = oktaGroupRuleSchema.parse(data);
      return {
        kind,
        name: rule.name,
        status: rule.status,
        targetGroupCount: rule.actions?.assignUserToGroups?.groupIds.length ?? null,
      };
    }
  }
}

/**
 * Read one entity.
 *
 * @param api - The scheduler-routed transport.
 * @param ref - Its kind and id — a pin as stored, or the page's entity.
 * @returns The facts, or `missing` when Okta says the entity is gone.
 * @throws {EntityReadError} When nothing about the entity could be established —
 * so a failure is never cached as an answer.
 */
export async function readEntityFacts(
  api: EntityFactsApi,
  ref: Pick<WorkingSetRef, 'kind' | 'id'>,
): Promise<EntityLookup> {
  const { kind, id } = ref;
  if (id !== id.trim() || oktaIdKind(id) !== kind) throw new EntityReadError('not-an-id');

  let response: RequestResult;
  try {
    response = await api.makeApiRequest(ENDPOINT[kind](id), { reason: `Read a ${kind} for Home` });
  } catch {
    // Identifiers and outcomes only — never a response body.
    log.error('Pin read failed', { code: 'entity_read_failed', kind, id });
    throw new EntityReadError('request-failed');
  }

  if (!response.success) {
    if (response.status === HTTP_NOT_FOUND) return { kind: 'missing' };
    if (isSessionExpired(response)) throw new EntityReadError('session-expired');
    log.error('Pin read failed', { code: 'entity_read_failed', kind, id, status: response.status });
    throw new EntityReadError('request-failed', response.status);
  }

  try {
    return { kind: 'found', facts: factsOf(kind, response.data) };
  } catch {
    log.error('Pin read invalid', { code: 'entity_read_invalid', kind, id });
    throw new EntityReadError('unreadable');
  }
}
