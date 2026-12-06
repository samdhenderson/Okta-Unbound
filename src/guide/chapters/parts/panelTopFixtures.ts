/**
 * @module guide/chapters/parts/panelTopFixtures
 * @description The demo org's fixtures and the pure helpers behind the guide's
 * panel top frames (`parts/panelTop`): the entities, the search hits, the panel
 * commands, the open entity's verbs, and the stand-in search's grouping.
 *
 * @remarks
 * - Every id is the demo org's, so the guide and the stories show the same rows.
 * - Under the frame rule (`docs/guide.md`): nothing here reaches the API, storage, or `chrome`.
 *
 * @see docs/guide.md
 */
import { buildResultGroups } from '../../../sidepanel/components/panelTop/launchpadSearch';
import type {
  LaunchpadEntity,
  LaunchpadResultGroup,
  LaunchpadSearchStatus,
  LaunchpadVerb,
} from '../../../sidepanel/components/panelTop/launchpadModel';
import type { PanelTopMarkInput } from '../../../sidepanel/components/panelTop/usePanelTopMark';
import type { OktaContextInput } from '../../../sidepanel/components/panelTop/resolveOktaContext';
import type { JumpKind, JumpResult } from '../../../sidepanel/hooks/useJumpResolver';
import { TAB_DEFS, type TabType } from '../../../sidepanel/tabs';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../../sidepanel/demo/users';
import {
  DEMO_HERO_GROUP_ID,
  currentGroupsById,
  demoApps,
  demoRules,
} from '../../../sidepanel/demo/snapshot';
import { DEMO_ORIGIN } from '../../../sidepanel/demo/org';

const noop = () => {};

/** The org's host, as the launchpad's head names it. */
export const GUIDE_ORG = new URL(DEMO_ORIGIN).host;

/** The launchpad's own floor for an org search. Mirrors `JUMP_SEARCH_MIN_CHARS`. */
export const SEARCH_MIN_CHARS = 3;

/* ------------------------------------------------------------------------ */
/* Fixtures                                                                  */
/* ------------------------------------------------------------------------ */

/** A fixture the demo org is built to hold; its absence is a broken fixture, said loudly. */
function present<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`The demo org has no ${what}`);
  return value;
}

/** The demo org's hero group: Engineering. */
const engineering = present(currentGroupsById().get(DEMO_HERO_GROUP_ID), 'hero group');
/** The rule that feeds it. */
const engineeringRule = present(
  demoRules.find((rule) => rule.actions?.assignUserToGroups?.groupIds.includes(DEMO_HERO_GROUP_ID)),
  'rule feeding the hero group',
);
/** The org's first app. */
const salesforce = present(demoApps[0], 'app');
/** The demo org's hero engineer. */
const amara = present(demoUsersById.get(DEMO_COMPARISON_PAIR.left), 'hero engineer');

/** Engineering as an entity the panel can have open. */
export const ENGINEERING: LaunchpadEntity = {
  kind: 'group',
  id: engineering.id,
  name: engineering.profile?.name ?? engineering.id,
  secondary: engineering.profile?.description,
};

const AMARA: LaunchpadEntity = {
  kind: 'user',
  id: amara.id,
  name: `${amara.profile.firstName} ${amara.profile.lastName}`,
  secondary: amara.profile.email,
};

const SALESFORCE: LaunchpadEntity = {
  kind: 'app',
  id: salesforce.id,
  name: salesforce.label ?? salesforce.id,
};

const ENGINEERING_RULE: LaunchpadEntity = {
  kind: 'rule',
  id: engineeringRule.id,
  name: engineeringRule.name,
};

/** Jump back: what the reader opened last, newest first. */
export const RECENTS: ReadonlyArray<LaunchpadEntity> = [AMARA, ENGINEERING, SALESFORCE];

/**
 * What typing "eng" turns up: one row of each kind the org has a match for.
 * Every id is the demo org's, so the guide and the stories show the same rows.
 */
export const SEARCH_HITS: ReadonlyArray<JumpResult> = [
  { kind: 'group', id: ENGINEERING.id, name: ENGINEERING.name, secondary: ENGINEERING.secondary },
  { kind: 'user', id: AMARA.id, name: AMARA.name, secondary: AMARA.secondary },
  { kind: 'app', id: SALESFORCE.id, name: SALESFORCE.name, appName: salesforce.name },
  { kind: 'rule', id: ENGINEERING_RULE.id, name: ENGINEERING_RULE.name, secondary: 'Active' },
];

/**
 * The two panel commands, with the labels and glyphs `useLaunchpadChrome`
 * gives them. Both go nowhere here: a frame is read, not run.
 */
export const COMMANDS: ReadonlyArray<LaunchpadVerb> = [
  { id: 'open-guide', label: 'Open the user guide', icon: 'book', run: noop },
  { id: 'replay-welcome', label: 'Replay the welcome', icon: 'sparkles', run: noop },
];

/** The section each kind of entity opens in. */
export const SECTION_OF: Readonly<Record<JumpKind, TabType>> = {
  group: 'groups',
  user: 'users',
  app: 'apps',
  rule: 'rules',
  policy: 'policies',
};

/** A section's visible label, from the tab registry. */
export const sectionLabel = (id: TabType): string =>
  TAB_DEFS.find((def) => def.id === id)?.label ?? id;

/**
 * The verbs `useLaunchpadChrome` builds for an open entity: the two Admin
 * Console verbs where the entity has a console page (a rule has none), then Pin.
 */
export function actionsFor(entity: LaunchpadEntity | undefined): LaunchpadVerb[] {
  if (!entity) return [];
  const verbs: LaunchpadVerb[] = [];
  if (entity.kind !== 'rule') {
    verbs.push(
      {
        id: 'open-in-okta',
        label: 'Open in new tab',
        icon: 'okta-ring',
        opensOkta: true,
        run: noop,
      },
      {
        id: 'copy-link',
        label: 'Copy console link',
        icon: 'okta-ring',
        opensOkta: true,
        run: noop,
      },
    );
  }
  verbs.push({ id: 'pin', label: 'Pin to working set', icon: 'pin', run: noop });
  return verbs;
}

/** The Menu glyph at rest; only `menuOpen` changes in a frame. */
export const MARK_AT_REST: PanelTopMarkInput = { menuOpen: false, introPhase: 'done' };

/** The Okta tab live and quiet, as every guide frame shows it. */
export const OKTA_LIVE: OktaContextInput = {
  session: 'live',
  traffic: 'idle',
  syncing: false,
  syncFailed: false,
  introRunning: false,
  pointingAtOkta: false,
};

/** Where the panel is: a section, and the entity open in it, if any. */
export interface GuidePlace {
  /** The section on screen. */
  section: TabType;
  /** The entity open in that section. Omitted at the section's root. */
  entity?: LaunchpadEntity;
}

/**
 * How long the stand-in search holds its "searching" status: `--dur-tell`,
 * read from the page's motion scale. Nothing when the scale is absent (jsdom),
 * when Storybook has motion off, or when the reader asked for less motion, so
 * every no settles at once.
 */
export function searchBeatMs(reduced: boolean): number {
  if (reduced || typeof document === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return 0;
  }
  if (document.querySelector('[data-motion="off"]')) return 0;
  const raw = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--dur-tell')
    .trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 0;
  return raw.endsWith('ms') ? value : value * 1000;
}

/** Group fixed rows for `query` the way the panel groups the resolver's. */
export function groupsFor(
  query: string,
  status: LaunchpadSearchStatus,
  results: ReadonlyArray<JumpResult>,
): LaunchpadResultGroup[] {
  const held = status === 'below-floor' || status === 'id-ready' ? [] : results;
  return buildResultGroups({
    trimmed: query.trim(),
    results: held,
    recents: [],
    commands: COMMANDS,
  });
}
