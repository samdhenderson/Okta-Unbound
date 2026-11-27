/**
 * @module sidepanel/components/apps/profiles/useAssignmentProfiles
 * @description The Profiles pane's state: the before-scan preflight, the paced
 * scan, and the analysed result.
 *
 * Held by the app rung rather than the pane, so a scan started on Profiles keeps
 * reporting — and its result stays — while the reader looks at Access. The
 * preflight (schema, mappings, assignment counts; no `/api/v1/apps` request)
 * runs only once Profiles is the pane on screen and the Apps tab is visible.
 * The scan runs only when asked.
 *
 * **A partial scan shows nothing.** A stopped or failed scan lands in a state
 * that carries no data at all, because a fit claim needs every membership read.
 *
 * **A write makes the result stale.** After *Add N users* lands, the scan's
 * memberships no longer describe Okta, so the result is kept on screen but
 * marked stale, and the pane withholds every verb until a rescan.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GroupType } from '@/shared/types';
import type { ComparableAttributeSet } from '@/shared/appProfiles/appUserSchema';
import type {
  AssignmentScanCost,
  AssignmentScanData,
  AssignmentScanProgress,
  AssignmentScanStep,
} from '@/shared/appProfiles/assignmentScan';
import { invalidate, peek } from '../../../cache/entityCache';
import { cacheKeys } from '../../../cache/keys';
import type { useOktaApi } from '../../../hooks/useOktaApi';
import type { AppAssignmentCounts } from '../../../hooks/useOktaApi/appOperations';
import type { AssignmentScanPreflightRead } from '../../../hooks/useOktaApi/appProfileOperations';
import { analyzeAssignmentProfiles, type AssignmentProfileAnalysis } from './assignmentProfiles';
import { profileResults, type ProfileResults } from './profilesModel';

/** The reads this hook issues — a slice of the `useOktaApi` facade. */
export type AssignmentProfilesApi = Pick<
  ReturnType<typeof useOktaApi>,
  'prepareAssignmentScan' | 'scanAssignmentProfiles'
>;

/** What the offer knows: what is compared, and what the scan costs. */
interface Offered {
  readonly attributes: ComparableAttributeSet;
  readonly counts: AppAssignmentCounts | null;
  readonly cost: AssignmentScanCost | null;
}

/** Where the Profiles pane stands. */
export type ProfilesState =
  /** Not yet looked at: the pane has not been on screen. */
  | { readonly kind: 'idle' }
  | { readonly kind: 'preparing' }
  | {
      readonly kind: 'prepare-failed';
      readonly read: AssignmentScanPreflightRead;
      readonly status: number;
    }
  /** The preflight was stopped from the activity bar. */
  | { readonly kind: 'prepare-stopped' }
  | { readonly kind: 'nothing-comparable'; readonly attributes: ComparableAttributeSet }
  | ({ readonly kind: 'offer' } & Offered)
  | ({
      readonly kind: 'scanning';
      readonly progress: AssignmentScanProgress | null;
      /** Epoch millis the scan started — the elapsed clock counts from here. */
      readonly startedAt: number;
    } & Offered)
  /** Stopped from the activity bar. Carries no data. */
  | ({ readonly kind: 'stopped' } & Offered)
  /** Failed partway. Carries no data. */
  | ({
      readonly kind: 'scan-failed';
      readonly step: AssignmentScanStep;
      readonly status: number;
    } & Offered)
  | ({
      readonly kind: 'results';
      readonly data: AssignmentScanData;
      readonly analysis: AssignmentProfileAnalysis;
      /** A write landed since this scan: verbs are withheld until a rescan. */
      readonly stale: boolean;
    } & Offered);

/** Options for {@link useAssignmentProfiles}. */
export interface UseAssignmentProfilesOptions {
  /** The app on the rung. */
  readonly appId: string;
  readonly api: AssignmentProfilesApi;
  /** Profiles is on screen, the Apps tab is visible and a tab is connected. */
  readonly ready: boolean;
  /** A group's type from the snapshot. */
  readonly typeOf: (groupId: string) => GroupType | null;
}

/** What {@link useAssignmentProfiles} exposes. */
export interface UseAssignmentProfilesResult {
  readonly state: ProfilesState;
  /**
   * The result arranged by the group that fits — `null` until a scan completes.
   * Re-arranged when the snapshot learns a group's type, never re-scanned.
   */
  readonly results: ProfileResults | null;
  /** Start the scan from the offer, a stopped or a failed scan. */
  readonly scan: () => void;
  /** Re-read everything, bypassing the cached scan. */
  readonly rescan: () => void;
  /** Read the preflight again after it failed or was stopped. */
  readonly retryPrepare: () => void;
  /** Mark the result stale after a write landed. */
  readonly markStale: () => void;
}

/** The offer's fields, from any state that carries them. */
function offeredOf(state: ProfilesState): Offered | null {
  return 'attributes' in state && 'cost' in state
    ? { attributes: state.attributes, counts: state.counts, cost: state.cost }
    : null;
}

/**
 * Own the Profiles pane's preflight, scan and result.
 *
 * @param options - See {@link UseAssignmentProfilesOptions}.
 */
export function useAssignmentProfiles({
  appId,
  api,
  ready,
  typeOf,
}: UseAssignmentProfilesOptions): UseAssignmentProfilesResult {
  const [state, setState] = useState<ProfilesState>({ kind: 'idle' });
  // Every async step checks it is still the current run for the current app, so
  // a scan finishing after the reader moved on cannot land on another app.
  const generation = useRef(0);
  const [prevAppId, setPrevAppId] = useState(appId);
  if (prevAppId !== appId) {
    setPrevAppId(appId);
    setState({ kind: 'idle' });
  }
  useEffect(() => {
    generation.current += 1;
  }, [appId]);

  const latest = useRef(api);
  useEffect(() => {
    latest.current = api;
  });

  const settle = useCallback(
    (offered: Offered, data: AssignmentScanData): ProfilesState => ({
      kind: 'results',
      ...offered,
      data,
      analysis: analyzeAssignmentProfiles(data),
      stale: false,
    }),
    [],
  );

  // Issues the preflight; the state stays where it is until Okta answers.
  const read = useCallback(() => {
    const run = ++generation.current;
    void latest.current.prepareAssignmentScan(appId).then((answer) => {
      if (run !== generation.current) return;
      switch (answer.kind) {
        case 'failed':
          setState({ kind: 'prepare-failed', read: answer.read, status: answer.status });
          return;
        case 'cancelled':
          setState({ kind: 'prepare-stopped' });
          return;
        case 'nothing-comparable':
          setState({ kind: 'nothing-comparable', attributes: answer.attributes });
          return;
        case 'ready': {
          const offered = {
            attributes: answer.attributes,
            counts: answer.counts,
            cost: answer.cost,
          };
          // A scan this session already finished is still the answer: show it
          // rather than offering to spend the walk again.
          const cached = peek<AssignmentScanData>(cacheKeys.assignmentProfileScan(appId));
          setState(cached ? settle(offered, cached) : { kind: 'offer', ...offered });
        }
      }
    });
  }, [appId, settle]);

  /** Read the preflight again, from a failed or stopped one. */
  const prepare = useCallback(() => {
    setState({ kind: 'preparing' });
    read();
  }, [read]);

  // The preflight waits for the pane to be looked at, once per app. `idle`
  // renders as the loading state, so nothing is set until Okta answers.
  const requestedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || state.kind !== 'idle' || requestedFor.current === appId) return;
    requestedFor.current = appId;
    read();
  }, [ready, state.kind, appId, read]);

  const start = useCallback(
    (force: boolean) => {
      const offered = offeredOf(state);
      if (!offered) return;
      const run = ++generation.current;
      setState({ kind: 'scanning', ...offered, progress: null, startedAt: Date.now() });
      void latest.current
        .scanAssignmentProfiles(appId, offered.attributes, {
          counts: offered.counts,
          force,
          onProgress: (progress) => {
            if (run !== generation.current) return;
            setState((prev) => (prev.kind === 'scanning' ? { ...prev, progress } : prev));
          },
        })
        .then((outcome) => {
          if (run !== generation.current) return;
          if (outcome.kind === 'complete') setState(settle(offered, outcome.data));
          else if (outcome.kind === 'cancelled') setState({ kind: 'stopped', ...offered });
          else
            setState({
              kind: 'scan-failed',
              ...offered,
              step: outcome.step,
              status: outcome.status,
            });
        });
    },
    [state, appId, settle],
  );

  const scan = useCallback(() => start(false), [start]);
  const rescan = useCallback(() => start(true), [start]);
  const markStale = useCallback(() => {
    // The cached scan no longer describes Okta either: dropping it means a
    // remount offers a fresh scan instead of showing this one as current.
    invalidate(cacheKeys.assignmentProfileScan(appId));
    setState((prev) => (prev.kind === 'results' ? { ...prev, stale: true } : prev));
  }, [appId]);

  const results = useMemo(
    () => (state.kind === 'results' ? profileResults(state.analysis, state.data, typeOf) : null),
    [state, typeOf],
  );

  return { state, results, scan, rescan, retryPrepare: prepare, markStale };
}
