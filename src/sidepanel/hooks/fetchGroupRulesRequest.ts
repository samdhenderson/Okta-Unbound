/**
 * @module sidepanel/hooks/fetchGroupRulesRequest
 * @description The panel's one source of the org's group rules, plus the
 * scheduler-routed walk it falls back to.
 *
 * {@link loadOrgRules} is the read every rules consumer goes through: the org
 * snapshot's `rules` collection when its walk is complete and no rule write has
 * landed since, otherwise one paginated walk shared under
 * `cacheKeys.orgRules(origin)`. {@link noteRuleWrite} is what a rule write calls
 * so the next read cannot be served from before it.
 *
 * The walk, {@link fetchGroupRulesRequest}, has four stages: paginate `/api/v1/groups/rules?limit=200` validating each page;
 * label referenced group ids from the org snapshot (no API calls, unknown ids
 * fall back to the id); detect attribute/target conflicts between active rules
 * (O(n²)); format each rule for display. The result shape is top-level
 * `{ success, rules, stats, conflicts }`, not nested under `data`.
 */

import type { OktaGroupRule, FormattedRule, RuleConflict, RuleStats } from '../../shared/types';
import type { CoreApi } from './useOktaApi/core';
import { nextPageUrl } from './useOktaApi/utilities';
import { orgSnapshotStore } from '../../shared/snapshot/orgSnapshotStore';
import type { SyncMeta } from '../../shared/snapshot/types';
import type { RawOktaGroup } from '../components/groups/groupSummary';
import { createLogger } from '../../shared/utils/logger';
import { oktaOriginOf } from '../../shared/utils/oktaUrl';
import { oktaGroupRuleSchema, parseOktaList } from '../../shared/schemas/okta';
import {
  formatSnapshotRules,
  type CachedGroupIndex,
  type OrgRulesPayload,
} from '../../shared/rules/snapshotRules';
import { getOrFetch, invalidate, peek } from '../cache/entityCache';
import { failedRequestError } from '../../shared/readFailure';
import { cacheKeys, TTL_SHORT } from '../cache/keys';

const log = createLogger('fetchGroupRulesRequest');

/** The scheduler-routed request function (`useOktaApi().makeApiRequest`). */
type MakeApiRequest = CoreApi['makeApiRequest'];

/** Result of {@link fetchGroupRulesRequest}, mirroring the old content-script response. */
export interface FetchGroupRulesResult {
  success: boolean;
  rules?: FormattedRule[];
  /**
   * The same rules exactly as Okta returned them, carried in the org-rules
   * payload so raw-rule consumers never re-paginate data already in memory.
   */
  rawRules?: OktaGroupRule[];
  stats?: RuleStats;
  conflicts?: RuleConflict[];
  error?: string;
  /**
   * HTTP status of the failed rules page, carried through from the scheduler's
   * result; absent on success and on a failure that never reached a request.
   */
  status?: number;
}

/**
 * Build an id→name map for the org's groups from the org snapshot.
 *
 * Reuses names the background already walked instead of issuing a
 * `GET /api/v1/groups/{id}` per referenced group — one local read, no API
 * traffic. The Rules tab, the blast-radius report and the user comparison all
 * label group ids from here.
 *
 * @param origin - The connected org's origin, which the snapshot is scoped by.
 * A missing origin returns an empty map rather than another org's names; callers
 * then fall back to showing the raw group id.
 * @returns Group id → display name for every group the snapshot holds.
 * @remarks {@link orgSnapshotStore.getCollection} logs and swallows its own
 * failures, so there is nothing to catch here: an unreadable store yields no
 * names, the same degrade as an org with none.
 */
export async function loadCachedGroupNames(
  origin: string | null | undefined,
): Promise<Map<string, string>> {
  return (await loadCachedGroupIndex(origin)).nameById;
}

/**
 * The group snapshot read as both a naming source and an inventory.
 *
 * {@link loadCachedGroupNames} answers "what is this id called?" and needs only
 * named rows. Deciding an id has *no* group behind it is a negative read, and it
 * needs what that map cannot supply: every id held, named or not, and whether the
 * walk that produced them finished.
 *
 * @param origin - The connected org's origin. A missing one yields an empty,
 * incomplete index rather than another org's rows.
 * @returns See {@link CachedGroupIndex}.
 */
export async function loadCachedGroupIndex(
  origin: string | null | undefined,
): Promise<CachedGroupIndex> {
  const nameById = new Map<string, string>();
  const idsHeld = new Set<string>();
  if (!origin) return { nameById, idsHeld, complete: false };
  const groups = await orgSnapshotStore.getCollection<RawOktaGroup>('groups', origin);
  for (const group of groups) {
    if (!group.id) continue;
    idsHeld.add(group.id);
    const name = group.profile?.name;
    if (name) nameById.set(group.id, name);
  }
  const meta = await orgSnapshotStore.getMeta('groups', origin);
  return { nameById, idsHeld, complete: meta.complete };
}

/**
 * Fetch every group rule through the scheduler, resolve referenced group names,
 * detect conflicts, and return display-formatted rules plus aggregate stats.
 *
 * @param makeApiRequest - `useOktaApi().makeApiRequest`, routing via the background scheduler.
 * @param currentGroupId - When provided, flags rules that target this group
 *   (`affectsCurrentGroup`); the caller supplies the panel's current group, which
 *   mirrors the page-URL group the content script used to derive.
 * @param options - `resolveGroupNames` (default `true`) controls step 2. Set it to
 *   `false` for callers that only need raw rule ids/expressions (e.g. membership
 *   analysis, which never reads a resolved name): it skips the snapshot read and
 *   leaves `groupNames`/`allGroupNamesMap` falling back to ids. `origin` is the
 *   connected org, required for step 2 to resolve anything at all.
 * @returns `{ success: true, rules, stats, conflicts }`; a failed rules page is
 *   returned verbatim, and a thrown error becomes `{ success: false, error }`.
 * @remarks Every page is validated with `oktaGroupRuleSchema` through
 *   `parseOktaList`. Validation is lenient: a malformed row is dropped rather
 *   than failing the load, so `rules`, `rawRules` and `stats` describe only the
 *   rows Okta returned in a shape this extension understands.
 */
export async function fetchGroupRulesRequest(
  makeApiRequest: MakeApiRequest,
  currentGroupId?: string,
  options: { resolveGroupNames?: boolean; origin?: string | null } = {},
): Promise<FetchGroupRulesResult> {
  const { resolveGroupNames = true, origin } = options;
  try {
    // 1. Fetch all rules with pagination.
    let rules: OktaGroupRule[] = [];
    let nextUrl: string | null = '/api/v1/groups/rules?limit=200';

    while (nextUrl) {
      const response = await makeApiRequest(nextUrl, { reason: 'Load group rules' });
      if (!response.success) {
        return response;
      }
      // Validated at the response boundary: rule expressions and target group
      // ids are end-user-controllable. `parseOktaList` is lenient, so a failing
      // row is dropped and counted in a single warning (counts only, never the
      // row) while the rest of the page survives.
      const page = parseOktaList(oktaGroupRuleSchema, response.data, 'GET /api/v1/groups/rules');
      // The lenient schema passes through fields it does not declare
      // (`created`, `lastUpdated`, `type`, …), so validated rows still carry the
      // domain type's required audit fields at runtime — hence the widen.
      rules = rules.concat(page as unknown as OktaGroupRule[]);
      // The empty-page loop guard reads what Okta *returned*, not what survived
      // validation: a page whose rows were all dropped is not the last page.
      const rowsReturned = Array.isArray(response.data) ? response.data.length : 0;
      nextUrl = nextPageUrl(nextUrl, response.headers?.link, rowsReturned);
    }

    log.debug('Fetched rules (total across all pages)', { count: rules.length });

    // 2. Label referenced group ids from the org snapshot — no API calls. Ids
    //    absent from it fall back to the id in the display. Skipped when the
    //    caller only needs ids/expressions.
    const groupIndex = resolveGroupNames
      ? await loadCachedGroupIndex(origin)
      : { nameById: new Map<string, string>(), idsHeld: new Set<string>(), complete: false };

    // 3+4. Detect conflicts, then format each rule against the snapshot's index —
    //      the same join the snapshot path uses, so the two sources of the org's
    //      rules cannot produce different shapes.
    const {
      rules: formattedRules,
      stats,
      conflicts,
    } = formatSnapshotRules(rules, groupIndex, currentGroupId);

    log.debug('Rule stats', stats);
    return { success: true, rules: formattedRules, rawRules: rules, stats, conflicts };
  } catch (error) {
    // A narrowed message, never the caught object (D-051): the walk is now on
    // every rules read's path, and `logger.error` emits in production.
    // The try can throw the org walk's errors, which may carry Okta's
    // errorSummary (D-106): log a fixed string; the message stays UI-only.
    log.error('fetchGroupRules failed');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch rules',
    };
  }
}

/**
 * The org-rules entry as held under `cacheKeys.orgRules(origin)`, tagged with
 * where it came from so a read can tell when a better or newer source exists.
 */
interface HeldOrgRules {
  read: OrgRulesRead;
  /**
   * The snapshot meta the payload was joined from, as {@link snapshotSignature}
   * renders it; `null` for a payload from the panel's own walk.
   */
  snapshotSignature: string | null;
  /** {@link ruleWriteGeneration} when the read started. */
  generation: number;
}

/** What {@link loadOrgRules} answers: the payload plus where and when it came from. */
export interface OrgRulesRead extends OrgRulesPayload {
  /** `snapshot` when the org snapshot answered; `walk` for the panel's own listing. */
  source: 'snapshot' | 'walk';
  /**
   * Epoch millis the rules were obtained from Okta: the start of the snapshot's
   * last full walk, or when the panel's walk finished.
   */
  obtainedAt: number;
}

/**
 * Epoch millis of the last rule write this panel session saw land in Okta, or
 * `null` when there has been none. A snapshot walk that started before it may
 * not contain it.
 */
let lastRuleWriteAt: number | null = null;

/**
 * Bumped by every {@link noteRuleWrite}. A walk already in flight when a write
 * lands still settles into the entity cache, so a held entry from an older
 * generation is refused on read rather than trusted.
 */
let ruleWriteGeneration = 0;

/**
 * Whether the snapshot's `rules` collection can answer for the org right now.
 *
 * Two gates. The walk must be `complete` — a partial walk is a prefix of the
 * org, and a rule missing from it makes its target groups look untargeted
 * (D-038). And no rule write this session may postdate the walk's start:
 * `lastFullWalkAt` is stamped with the walk's start, so a walk that began
 * before a write is not evidence of it.
 *
 * @param meta - The `rules` collection's sync meta for the org.
 * @returns `true` when the stored rows are the org's rules as of now.
 */
export function snapshotRulesCurrent(meta: Pick<SyncMeta, 'complete' | 'lastFullWalkAt'>): boolean {
  if (!meta.complete) return false;
  if (lastRuleWriteAt === null) return true;
  return meta.lastFullWalkAt !== null && meta.lastFullWalkAt > lastRuleWriteAt;
}

/** Everything about the stored rules that moves when the background rewrites them. */
function snapshotSignature(meta: SyncMeta): string {
  return [meta.lastFullWalkAt, meta.lastDeltaAt, meta.watermark, meta.itemCount].join('|');
}

/** One walk of the org's rules, as a payload; throws when the walk fails. */
async function walkOrgRules(
  makeApiRequest: MakeApiRequest,
  origin: string | null | undefined,
): Promise<OrgRulesPayload> {
  const result = await fetchGroupRulesRequest(makeApiRequest, undefined, { origin });
  if (!result.success || !result.rules || !result.rawRules || !result.stats) {
    // The status rides on the error, so a surface can say why (`shared/readFailure`).
    throw failedRequestError(result, 'Failed to fetch rules');
  }
  return {
    rules: result.rules,
    rawRules: result.rawRules,
    stats: result.stats,
    conflicts: result.conflicts ?? [],
  };
}

/**
 * The org's group rules, from the one source the panel reads them through.
 *
 * Read order: the org snapshot when {@link snapshotRulesCurrent} says it can
 * answer (no request); otherwise one paginated walk. Either way the joined
 * payload is held under `cacheKeys.orgRules(origin)`, so concurrent callers —
 * the two reads a group open issues — share one flight, and the quadratic
 * conflict pass runs once per change rather than once per caller.
 *
 * A held payload is dropped and re-read when it no longer matches the source
 * that should answer: the snapshot moved on, it became usable after a walk was
 * held, or a rule write landed after the read started.
 *
 * @param makeApiRequest - Scheduler-routed transport for the fallback walk.
 * @param origin - The connected org. Absent, nothing is shared: the walk runs
 *   uncached, since an origin-less entry could be read back under another org.
 * @param options - `force` skips a held payload and re-reads its source.
 * @returns The org-wide payload, formatted without a current group, with its
 *   source and when it was obtained.
 * @throws When the walk fails. Never resolves to an empty payload for a read
 *   that did not happen — "no rules" must not stand in for "could not read the
 *   rules".
 */
export async function loadOrgRules(
  makeApiRequest: MakeApiRequest,
  origin: string | null | undefined,
  options: { force?: boolean } = {},
): Promise<OrgRulesRead> {
  if (!origin) {
    return {
      ...(await walkOrgRules(makeApiRequest, origin)),
      source: 'walk',
      obtainedAt: Date.now(),
    };
  }

  const key = cacheKeys.orgRules(origin);
  const meta = await orgSnapshotStore.getMeta('rules', origin);
  const signature = snapshotRulesCurrent(meta) ? snapshotSignature(meta) : null;
  const generation = ruleWriteGeneration;

  const held = peek<HeldOrgRules>(key);
  if (held && (held.snapshotSignature !== signature || held.generation !== generation)) {
    invalidate(key);
  }

  const entry = await getOrFetch<HeldOrgRules>(
    key,
    async () => {
      if (signature !== null) {
        // Rows were zod-parsed against `oktaGroupRuleSchema` on write by the
        // background walk, so this is a read of already-validated data.
        const [rows, groupIndex] = await Promise.all([
          orgSnapshotStore.getCollection<OktaGroupRule>('rules', origin),
          loadCachedGroupIndex(origin),
        ]);
        log.debug('Org rules served from the snapshot', { count: rows.length });
        return {
          read: {
            ...formatSnapshotRules(rows, groupIndex),
            source: 'snapshot',
            obtainedAt: meta.lastFullWalkAt ?? Date.now(),
          },
          snapshotSignature: signature,
          generation,
        };
      }
      log.debug('Snapshot cannot answer for the org rules - walking them once');
      const payload = await walkOrgRules(makeApiRequest, origin);
      return {
        read: { ...payload, source: 'walk', obtainedAt: Date.now() },
        snapshotSignature: null,
        generation,
      };
    },
    { ttl: TTL_SHORT, force: options.force },
  );
  return entry.read;
}

/**
 * Record that a rule write may have landed in Okta, so no read can be served
 * from before it.
 *
 * Every held org-rules payload is dropped (any org — the write's org is not
 * always known here, and a re-read is cheap), along with every held membership
 * rule inventory (`cacheKeys.ruleInventory`), which is filled from the same
 * rules under its own family; and this session refuses any
 * snapshot walk that started before now. When the org is known, the
 * snapshot's `rules` collection is also marked incomplete, which outlives a
 * panel restart, and a sync is requested through the existing `syncSnapshot`
 * path without waiting on it. An incomplete collection is walked in full by the
 * next sync while every other collection keeps its cheap mode, so the request
 * costs one rules listing rather than an org-wide walk.
 *
 * @param target - The org and the tab the write went through, when known.
 */
export async function noteRuleWrite(
  target: { origin: string | null; tabId: number | null } = { origin: null, tabId: null },
): Promise<void> {
  lastRuleWriteAt = Date.now();
  ruleWriteGeneration += 1;
  invalidate(['orgRules']);
  invalidate(['groupRuleInventory']);

  const { origin, tabId } = target;
  if (!origin) return;
  await orgSnapshotStore.patchMeta('rules', origin, { complete: false });
  if (tabId === null) return;
  // Not awaited: the response arrives only when the whole sync settles, and the
  // write must not wait on it. The mark above already keeps every read honest.
  void Promise.resolve()
    .then(() => chrome.runtime.sendMessage({ action: 'syncSnapshot', origin, tabId, force: false }))
    .catch(() => {
      // Identifiers and outcomes only.
      log.warn('Could not request a rules snapshot sync after a write', {
        code: 'rules_resync_request_failed',
      });
    });
}

/**
 * The org a rules read or write is about: the caller's origin when it has one,
 * otherwise the origin of the tab its requests are routed through. Several
 * `useOktaApi` callers pass no origin, and the tab is where every one of their
 * requests lands, so it names the same org.
 *
 * @param origin - The caller's connected org, when it knows it.
 * @param tabId - The tab the caller's requests go through.
 * @returns The org origin, or `null` when neither names an Okta org.
 */
export async function resolveRulesOrigin(
  origin: string | null | undefined,
  tabId: number | null,
): Promise<string | null> {
  if (origin) return origin;
  if (tabId === null || typeof chrome?.tabs?.get !== 'function') return null;
  try {
    const tab = await chrome.tabs.get(tabId);
    return oktaOriginOf(tab?.url);
  } catch {
    // A closed tab has no org; the read then walks uncached.
    return null;
  }
}

/** Reset the module's write bookkeeping. Test isolation only. */
export function resetRuleWriteState(): void {
  lastRuleWriteAt = null;
  ruleWriteGeneration = 0;
}
