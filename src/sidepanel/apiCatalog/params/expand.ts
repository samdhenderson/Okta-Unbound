/**
 * @module sidepanel/apiCatalog/params/expand
 * @description The `expand` values that turn one-call-per-item into no extra calls at all.
 *
 * @remarks
 * - Transcribed from `.claude/skills/okta-api/references/request-optimization.md`. A change
 *   to that reference updates this file in the same commit.
 * - Every entry is named `expand`, scoped to the endpoints whose values it lists. The values
 *   differ per endpoint, and one merged enum would offer `stats` on a member listing that has
 *   never heard of it.
 * - The parameter does not survive pagination uniformly. Okta echoes `expand=stats` into the
 *   `rel="next"` link and drops `expand=group-rules`, so a walk that trusts the link loses the
 *   attribution embed after the first page and degrades silently. Each note says which
 *   behaviour applies.
 *
 * @see docs/api-explorer.md
 */
import type { CatalogParam } from '../types';

const EXPAND_PARAMS: readonly CatalogParam[] = [
  {
    name: 'expand',
    kind: 'enum',
    values: ['stats', 'app'],
    description: 'Embed a group’s exact member count, or the app that sources it.',
    group: 'Embedding',
    appliesTo: { kind: 'endpoints', ids: ['groups.list'] },
    note: 'stats carries an authoritative member count, not a page-length estimate, and survives into the rel="next" link. Its hasAdminPrivlege field is misspelled in Okta’s own schema and has a known accuracy defect — do not report admin status from it.',
  },
  {
    name: 'expand',
    kind: 'enum',
    values: ['group-rules'],
    description: 'Embed which rules feed each member, ending one lookup per member.',
    group: 'Embedding',
    appliesTo: { kind: 'endpoints', ids: ['groups.members.list'] },
    note: 'Three states, not two: an array with entries means rule-fed, an empty array means Okta says no rule feeds them, and an absent key means Okta said nothing at all. Okta drops this parameter from the rel="next" link, so re-append it on every page or attribution degrades after the first 200 rows.',
  },
  {
    name: 'expand',
    kind: 'string',
    description: 'Embed one user’s assignment on each app — write it as user/{userId}.',
    group: 'Embedding',
    appliesTo: { kind: 'endpoints', ids: ['apps.list'] },
    note: 'Pairs with filter=user.id eq "{userId}". The embedded assignment carries its scope, which is otherwise one call per app. A scope of USER means a direct assignment exists — not that a group path does not.',
  },
  {
    name: 'expand',
    kind: 'enum',
    values: ['group'],
    description: 'Embed the whole group object on each assignment row.',
    group: 'Embedding',
    appliesTo: { kind: 'endpoints', ids: ['apps.groups'] },
  },
  {
    name: 'expand',
    kind: 'enum',
    values: ['user'],
    description: 'Embed the users associated with each device.',
    group: 'Embedding',
    appliesTo: { kind: 'endpoints', ids: ['org.devices'] },
  },
] as const;

export default EXPAND_PARAMS;
