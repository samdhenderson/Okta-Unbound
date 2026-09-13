/**
 * @module sidepanel/hooks/useOrgFigures
 * @description The Home tab's org snapshot card: the findings worth acting on,
 * the totals they came out of, their combined age, and the one control that
 * refreshes them.
 *
 * Reads nothing of its own. The collections are already mounted by
 * {@link module:sidepanel/hooks/useOrgEntityIndex} for the jump bar, so the card
 * costs **zero additional IndexedDB reads and zero additional broadcast
 * listeners** — it takes the same handles and derives numbers from them.
 *
 * The card carries **two** findings, and a new row must pass all four tests to
 * join them: it costs no walk of its own (groups and group rules are already on
 * disk for the jump bar; an apps walk is the org's tightest rate budget), it
 * names a subject the reader can open, a verb for it exists in this panel, and
 * it is not a superset of a sharper row.
 *
 * Row 2 ("empty groups no rule fills") is reached by subtraction, so an
 * incomplete rule walk would report every group those missing rules fed as
 * unfilled. `subCountStatus` therefore holds group rules as a gate and
 * suppresses the number rather than publishing a wrong one.
 *
 * A warm visit costs nothing. Past {@link ORG_FIGURES_MAX_AGE_MS} the tab asks
 * the background for a top-up on its first activation — `sync(false)`, 0–1
 * requests per collection, never a walk. `Refresh` ignores the age floor and
 * forces a real walk.
 *
 * Each collection settles independently, so one failure costs the reader that
 * figure alone. The honesty rules live in
 * {@link module:sidepanel/components/home/orgFigures}, which is pure.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildBox,
  buildFigure,
  buildSubCount,
  oldestWalkAt,
  type FigureSource,
  type OrgBox,
} from '../components/home/orgFigures';
import { countRulesByGroup } from '../../shared/rules/groupRuleIndex';
import type { OrgEntityIndex } from './useOrgEntityIndex';

/**
 * How old the figures may be before Home tops them up on activation. Decides
 * *whether to ask at all*, so passing through Home does not cost a drift check
 * every time.
 */
export const ORG_FIGURES_MAX_AGE_MS = 60 * 60 * 1000;

/** What {@link useOrgFigures} exposes. */
export interface UseOrgFiguresResult {
  /**
   * One entry per collection, in display order: its total, and the findings
   * drawn from it. The card lists the findings and demotes the totals to a
   * caption.
   */
  boxes: OrgBox[];
  /**
   * Epoch millis of the oldest finished walk behind the card, or `null` when
   * some collection has never finished one — in which case the card states no
   * age rather than a misleading one.
   */
  readAt: number | null;
  /** `true` while a refresh requested from here is in flight. */
  isRefreshing: boolean;
  /** Force a full walk of every collection behind the card. */
  refresh: () => void;
  /** Whether a refresh can be issued at all (needs a connected Okta tab). */
  canRefresh: boolean;
}

/** Options for {@link useOrgFigures}. */
export interface UseOrgFiguresOptions {
  /** The already-mounted snapshot handles. */
  index: OrgEntityIndex;
  /** Whether Home is the tab on screen; gates the top-up. */
  enabled: boolean;
  /** Whether a live Okta tab is connected; without one nothing can sync. */
  connected: boolean;
}

/** Project a snapshot handle onto the pure module's input shape. */
function toSource(snapshot: {
  isReading: boolean;
  complete: boolean;
  lastFullWalkAt: number | null;
  rows: unknown[];
  error: string | null;
  /**
   * HTTP status of the collection's last sync attempt, or `null`/`undefined`
   * when it succeeded. Threaded straight through to {@link FigureSource.status}
   * so `unavailableNote` can name a 401/403 specifically (D-068).
   */
  status?: number | null;
}): FigureSource {
  return {
    isReading: snapshot.isReading,
    complete: snapshot.complete,
    lastFullWalkAt: snapshot.lastFullWalkAt,
    count: snapshot.rows.length,
    error: snapshot.error,
    status: snapshot.status,
  };
}

/** Derive the org snapshot card's state. */
export function useOrgFigures({
  index,
  enabled,
  connected,
}: UseOrgFiguresOptions): UseOrgFiguresResult {
  // Two collections, not four: no row on this card may depend on an apps walk.
  const { groups, rules } = index;
  const [isRefreshing, setIsRefreshing] = useState(false);

  const groupSource = toSource(groups);
  const ruleSource = toSource(rules);

  const pausedRules = useMemo(
    () => rules.rows.filter((rule) => rule.status === 'INACTIVE').length,
    [rules.rows],
  );

  // Row 2: empty AND unfilled, in one pass. `?? 0` on the member count matches
  // `toGroupSummary`, and "no rules" reads the *assignment* index
  // (`assignUserToGroups`), not the reference one — a group merely named in a
  // condition still has nothing filling it. Both match what the Groups tab
  // filters on, so the card and the list it opens cannot disagree.
  const emptyUnfilledGroups = useMemo(() => {
    const assigned = countRulesByGroup(
      rules.rows.map((rule) => ({ groupIds: rule.actions?.assignUserToGroups?.groupIds ?? [] })),
    );
    return groups.rows.filter(
      (group) =>
        (group._embedded?.stats?.usersCount ?? 0) === 0 && (assigned.get(group.id) ?? 0) === 0,
    ).length;
  }, [groups.rows, rules.rows]);

  // Declared once so a finding and the caption under it name a collection the
  // same way.
  const groupsNamed = { source: groupSource, noun: 'groups' };
  const rulesNamed = { source: ruleSource, noun: 'group rules' };

  const boxes = useMemo(
    () => [
      // Box order is row order: an access freeze outranks an unfilled group.
      buildBox(buildFigure('rules', 'Group rules', 'bolt', ruleSource), 'rules', 'group rules', [
        // A filter over the rules collection, so it inherits that collection's
        // trustworthiness: 0 from an unwalked org is not "none are paused".
        buildSubCount({
          key: 'rules-paused',
          label: 'Group rules paused',
          icon: 'pause',
          counted: rulesNamed,
          count: pausedRules,
          request: { tab: 'rules', view: 'paused' },
        }),
      ]),
      buildBox(buildFigure('groups', 'Groups', 'users', groupSource), 'groups', 'groups', [
        // Group rules are a gate, not a floor: short of a complete rule walk
        // the number is suppressed rather than over-reported.
        buildSubCount({
          key: 'groups-empty-unfilled',
          label: 'Groups with no members that no rule fills',
          icon: 'users',
          counted: groupsNamed,
          gates: [rulesNamed],
          count: emptyUnfilledGroups,
          request: { tab: 'groups', view: 'empty-no-rules' },
        }),
      ]),
    ],
    // Rebuilt from the two sources, which are fresh objects each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      groupSource.isReading,
      groupSource.complete,
      groupSource.lastFullWalkAt,
      groupSource.count,
      groupSource.error,
      groupSource.status,
      ruleSource.isReading,
      ruleSource.complete,
      ruleSource.lastFullWalkAt,
      ruleSource.count,
      ruleSource.error,
      ruleSource.status,
      emptyUnfilledGroups,
      pausedRules,
    ],
  );

  // Exactly the two collections the card speaks about: dating it by one no row
  // is drawn from would age the card by something the reader cannot see.
  const readAt = oldestWalkAt([groupSource, ruleSource]);

  // One top-up per mount, on the first activation. Refs, not state: rendering on
  // either says nothing new, and a second activation must not re-arm it.
  const toppedUp = useRef(false);

  // `useOrgSnapshot` starts at `isReading: false` and flips it true in its own
  // mount effect, so on the first commit a warm org looks identical to a cold
  // one. The decision waits until a read has been observed to start.
  const sawReading = useRef(false);
  const anyReading = groups.isReading || rules.isReading;
  // One sync, not one per collection: `syncSnapshot` is org-wide and coalesces
  // concurrent callers per origin.
  const syncRef = useRef(groups.sync);
  syncRef.current = groups.sync;

  useEffect(() => {
    // Still reading: the age is not yet known.
    if (anyReading) {
      sawReading.current = true;
      return;
    }
    if (!sawReading.current) return;
    if (!enabled || !connected || toppedUp.current) return;
    toppedUp.current = true;
    // The clock is read here, not during render: it is not a render input.
    if (readAt !== null && Date.now() - readAt <= ORG_FIGURES_MAX_AGE_MS) return;
    void syncRef.current(false);
  }, [enabled, connected, readAt, anyReading]);

  const refresh = useCallback(() => {
    setIsRefreshing(true);
    void syncRef.current(true).finally(() => setIsRefreshing(false));
  }, []);

  return {
    boxes,
    readAt,
    isRefreshing: isRefreshing || groups.isSyncing || rules.isSyncing,
    refresh,
    canRefresh: connected,
  };
}
