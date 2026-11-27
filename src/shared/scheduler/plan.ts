/**
 * @module shared/scheduler/plan
 * @description The scheduler's ledger of work that has been *declared* but not
 * yet spent.
 *
 * A caller about to spend a lot of budget declares its {@link PlanLeg}s up
 * front — which bucket each spends against, and how many requests it expects —
 * and the scheduler attributes settled requests back to those legs. The
 * difference is what the bar shows as *planned*.
 *
 * Three properties make the ledger trustworthy:
 *
 * - **Estimates are typed by confidence.** `exact` is derivable
 *   (`items.length`, `ceil(total/200)`); `atLeast` is a walk mid-flight;
 *   `unknown` is a leg that cannot be sized. The bar renders all three
 *   differently, so a guess never reads as a fact.
 * - **Estimates are refined.** {@link PlanRegistry.refine} raises an `atLeast`
 *   as `Link` headers promise more pages, and settles it to `exact`.
 * - **Estimates are advisory.** No estimate gates a request. An undeclared
 *   request still runs and still counts in its bucket; it has no operation row.
 *   A wrong estimate degrades the display, never a feature.
 *
 * One declared field does gate: a leg's {@link PlanLeg.maxPerMinute} pace cap.
 * It only ever holds back the declaring plan's own requests, and only in the
 * leg's bucket — a courtesy an operation extends to everyone else sharing a
 * low org-wide budget (`/api/v1/apps`). The scheduler records each dispatch
 * ({@link PlanRegistry.recordDispatch}) and asks {@link PlanRegistry.pacedUntil}
 * before dispatching the next.
 *
 * @see `ApiScheduler` — owns the single registry instance and feeds it on settle.
 */

import { createLogger } from '../utils/logger';

const log = createLogger('PlanRegistry');

/**
 * How many requests a leg expects to make, and how much that number can be
 * trusted.
 *
 * A caller that knows `items.length` says `exact`; one walking pages says
 * `atLeast` and refines; one that cannot size the work says `unknown`. The bar
 * treats `unknown` as "some, unquantified" and never folds it into a total.
 */
export type PlanEstimate =
  { kind: 'exact'; requests: number } | { kind: 'atLeast'; requests: number } | { kind: 'unknown' };

/** One bucket's worth of a plan: the requests an operation will spend there. */
export interface PlanLeg {
  /** Unique within the owning plan. */
  id: string;
  /**
   * The Okta rate-limit bucket this leg spends against (`bucketOf`). Callers
   * pass an endpoint and let {@link PlanRegistry} bucket it.
   */
  bucket: string;
  /** HTTP method, for display only — a leg of DELETEs reads differently. */
  method: string;
  /** Expected size. */
  estimate: PlanEstimate;
  /** Settled requests attributed to this leg so far. */
  spent: number;
  /**
   * Most requests this plan may dispatch in the leg's bucket per rolling
   * {@link PACE_WINDOW_MS}, or `null` when the leg is unpaced. A leg appended
   * by {@link PlanRegistry.attribute} is never paced: nobody declared a cap.
   */
  maxPerMinute: number | null;
}

/** Lifecycle of a plan. Only `active` plans are published to the UI. */
export type PlanStatus = 'active' | 'done' | 'cancelled';

/** A named unit of work and the request budget it declared. */
export interface OperationPlan {
  /** Opaque id minted by the declaring side and echoed on every request. */
  id: string;
  /**
   * Human-readable name, the same vocabulary as a request's `reason` (e.g.
   * `'Export all users'`). Never an endpoint, never an identifier.
   */
  name: string;
  /** Tab whose content script executes this plan's requests. */
  tabId: number;
  legs: PlanLeg[];
  startedAt: number;
  status: PlanStatus;
}

/** A leg flattened for display: what is left is what was planned minus what was spent. */
export interface PlanLegSummary {
  id: string;
  bucket: string;
  method: string;
  /** `null` when the estimate is `unknown` — the bar shows "?" rather than a zero. */
  estimated: number | null;
  spent: number;
  /** `max(0, estimated - spent)`, or `null` for an unknown estimate. */
  remaining: number | null;
  /** Whether {@link estimated} is a floor rather than a final number. */
  approximate: boolean;
  /** The leg's declared pace cap, or `null` when unpaced. */
  maxPerMinute: number | null;
  /**
   * When the leg may next dispatch, while it is holding at its cap; `null`
   * when it is unpaced or has headroom.
   */
  pacedUntil: number | null;
}

/** An active plan, flattened for the Activity Bar. */
export interface PlanSummary {
  id: string;
  name: string;
  startedAt: number;
  legs: PlanLegSummary[];
  /** Σ of leg `spent`. */
  spent: number;
  /** Σ of leg `estimated`, ignoring unknown legs; `null` when every leg is unknown. */
  estimated: number | null;
  /** `max(0, estimated - spent)`, or `null` when {@link estimated} is null. */
  remaining: number | null;
  /** True when any leg is `atLeast` or `unknown`, i.e. the total is a floor. */
  approximate: boolean;
  /**
   * The soonest a held leg frees a slot, while any leg is holding at its pace
   * cap; `null` when nothing is held.
   */
  pacedUntil: number | null;
}

/**
 * How long a plan may sit `active` with no attribution before the registry
 * reaps it. A side panel that closes mid-operation never sends `complete`.
 */
export const PLAN_STALE_MS = 5 * 60 * 1000;

/** Upper bound on concurrently tracked plans; a runaway declarer cannot grow the map without limit. */
export const MAX_TRACKED_PLANS = 32;

/** Upper bound on legs in one plan. */
export const MAX_LEGS_PER_PLAN = 16;

/** The rolling window a leg's {@link PlanLeg.maxPerMinute} counts dispatches over. */
export const PACE_WINDOW_MS = 60 * 1000;

/**
 * Largest pace cap a leg may declare. Far above any Okta bucket, so it only
 * bounds the per-leg dispatch log, never a real cap.
 */
export const MAX_PACE_PER_MINUTE = 1_000;

/** A leg as declared by a caller, before the registry assigns it an id. */
export interface PlanLegInput {
  /**
   * An Okta endpoint (or a bare bucket key). Bucketed with `bucketOf` by the
   * registry, so callers never have to know the bucketing rule.
   */
  endpoint: string;
  method?: string;
  estimate: PlanEstimate;
  /**
   * Hold this plan to at most this many dispatches per rolling minute in the
   * leg's bucket. Omit for an unpaced leg.
   */
  maxPerMinute?: number;
}

/** Everything needed to open a plan. */
export interface PlanDeclaration {
  id: string;
  name: string;
  tabId: number;
  legs: PlanLegInput[];
}

/** Normalize an estimate: request counts are non-negative integers or the estimate is unknown. */
function normalizeEstimate(estimate: PlanEstimate): PlanEstimate {
  if (estimate.kind === 'unknown') return estimate;
  if (!Number.isFinite(estimate.requests) || estimate.requests < 0) {
    return { kind: 'unknown' };
  }
  return { kind: estimate.kind, requests: Math.floor(estimate.requests) };
}

/** Normalize a pace cap: a whole number in `[1, MAX_PACE_PER_MINUTE]`, or unpaced. */
function normalizePace(maxPerMinute: number | undefined): number | null {
  if (maxPerMinute === undefined || !Number.isFinite(maxPerMinute)) return null;
  const whole = Math.floor(maxPerMinute);
  if (whole < 1) return null;
  return Math.min(whole, MAX_PACE_PER_MINUTE);
}

/**
 * Give every leg in a bucket the strictest pace any of them declared.
 *
 * The ledger finds a leg by bucket and takes the first match (pacing, refine
 * and attribute alike), so a cap declared only on a later leg in the same
 * bucket would otherwise be ignored. Legs sharing a bucket share one cap: the
 * lowest declared, never a rejection.
 *
 * @param legs - A plan's freshly normalized legs; mutated in place.
 */
function shareStrictestPace(legs: PlanLeg[]): void {
  const strictest = new Map<string, number>();
  for (const leg of legs) {
    if (leg.maxPerMinute === null) continue;
    const current = strictest.get(leg.bucket);
    strictest.set(
      leg.bucket,
      current === undefined ? leg.maxPerMinute : Math.min(current, leg.maxPerMinute),
    );
  }
  for (const leg of legs) leg.maxPerMinute = strictest.get(leg.bucket) ?? null;
}

/**
 * The scheduler's plan ledger.
 *
 * Owned by a single `ApiScheduler`; not safe for concurrent mutation across
 * instances. Every mutator is total — an unknown plan id or leg id is a no-op
 * rather than a throw, because the declaring side is a separate process that
 * can always be one message behind (a `refine` arriving after a `cancel`, say).
 */
export class PlanRegistry {
  private plans: Map<string, OperationPlan> = new Map();
  /** Last time each plan saw any activity, for {@link reap}. */
  private touchedAt: Map<string, number> = new Map();
  /**
   * Dispatch times of each paced leg inside the current {@link PACE_WINDOW_MS},
   * oldest first, keyed by leg id. Never longer than the leg's cap.
   */
  private dispatches: Map<string, number[]> = new Map();
  private legSeq = 0;

  /**
   * @param bucketFor - Maps an endpoint to its rate-limit bucket. Injected so
   * the registry holds no opinion about Okta's bucketing.
   */
  constructor(private readonly bucketFor: (endpoint: string) => string) {}

  /**
   * Open a plan. Re-declaring an existing id is a no-op, so a retried message
   * cannot reset a plan's `spent` counters.
   *
   * @returns The stored plan, or `null` when the declaration was rejected
   * (no legs, or the registry is at {@link MAX_TRACKED_PLANS}).
   */
  declare(declaration: PlanDeclaration): OperationPlan | null {
    const existing = this.plans.get(declaration.id);
    if (existing) return existing;

    this.reap();

    if (this.plans.size >= MAX_TRACKED_PLANS) {
      log.warn('Refusing to track another plan; at capacity', { tracked: this.plans.size });
      return null;
    }

    const legs = declaration.legs.slice(0, MAX_LEGS_PER_PLAN).map((input) => ({
      id: `leg-${++this.legSeq}`,
      bucket: this.bucketFor(input.endpoint),
      method: (input.method ?? 'GET').toUpperCase(),
      estimate: normalizeEstimate(input.estimate),
      spent: 0,
      maxPerMinute: normalizePace(input.maxPerMinute),
    }));

    if (legs.length === 0) return null;
    shareStrictestPace(legs);

    const plan: OperationPlan = {
      id: declaration.id,
      name: declaration.name,
      tabId: declaration.tabId,
      legs,
      startedAt: Date.now(),
      status: 'active',
    };

    this.plans.set(plan.id, plan);
    this.touchedAt.set(plan.id, plan.startedAt);
    log.debug('Plan declared', { name: plan.name, legs: legs.length });
    return plan;
  }

  /**
   * Update a leg's estimate mid-flight — how an `atLeast` grows as pages land
   * and settles to `exact` when the walk ends.
   *
   * Only legs of an `active` plan can be refined. The leg is addressed by
   * bucket rather than id, because the pagination loop knows the URL it is
   * walking, not the id the registry minted in another process.
   *
   * @param planId - Plan to refine.
   * @param endpoint - Endpoint (or bucket key) identifying the leg.
   * @param estimate - The new estimate.
   */
  refine(planId: string, endpoint: string, estimate: PlanEstimate): void {
    const plan = this.plans.get(planId);
    if (!plan || plan.status !== 'active') return;

    const bucket = this.bucketFor(endpoint);
    const leg = plan.legs.find((candidate) => candidate.bucket === bucket);
    if (!leg) return;

    leg.estimate = normalizeEstimate(estimate);
    this.touchedAt.set(planId, Date.now());
  }

  /**
   * Charge one settled request against a plan.
   *
   * Called from the scheduler's single settle path, so `spent` counts real
   * traffic and nothing else. A coalesced GET is charged once — to the leader —
   * because that is how many requests Okta actually saw.
   *
   * The leg is chosen by bucket. A request whose bucket no leg declared is
   * still charged — an extra leg is appended with an `unknown` estimate, so an
   * under-declared operation shows up rather than losing requests. Bounded by
   * {@link MAX_LEGS_PER_PLAN}.
   *
   * @param planId - Plan the request declared itself part of.
   * @param endpoint - The endpoint that settled.
   */
  attribute(planId: string, endpoint: string): void {
    const plan = this.plans.get(planId);
    if (!plan || plan.status !== 'active') return;

    const bucket = this.bucketFor(endpoint);
    let leg = plan.legs.find((candidate) => candidate.bucket === bucket);

    if (!leg) {
      if (plan.legs.length >= MAX_LEGS_PER_PLAN) return;
      leg = {
        id: `leg-${++this.legSeq}`,
        bucket,
        method: 'GET',
        estimate: { kind: 'unknown' },
        spent: 0,
        maxPerMinute: null,
      };
      plan.legs.push(leg);
    }

    leg.spent++;
    this.touchedAt.set(planId, Date.now());
  }

  /**
   * When this request's plan may next dispatch in its bucket, if the plan's
   * leg there is holding at its pace cap.
   *
   * @param planId - Plan the request declared itself part of.
   * @param endpoint - The request's endpoint.
   * @param now - Clock reading, injectable for tests.
   * @returns The time the oldest dispatch in the window ages out, or `null`
   * when the request may go: no such plan, no paced leg, or headroom left.
   */
  pacedUntil(planId: string, endpoint: string, now: number = Date.now()): number | null {
    const leg = this.pacedLeg(planId, endpoint);
    if (!leg) return null;
    return this.holdUntil(leg, now);
  }

  /**
   * Record that one of this plan's requests has just been dispatched — at
   * dispatch rather than settle, so requests already in flight count against
   * the cap and cannot overshoot it. A retried request dispatches again and
   * counts again, as Okta counts it.
   *
   * @param planId - Plan the request declared itself part of.
   * @param endpoint - The dispatched endpoint.
   * @param now - Clock reading, injectable for tests.
   */
  recordDispatch(planId: string, endpoint: string, now: number = Date.now()): void {
    const leg = this.pacedLeg(planId, endpoint);
    if (!leg) return;
    this.windowFor(leg, now).push(now);
    this.touchedAt.set(planId, now);
  }

  /** The active plan's paced leg for this endpoint's bucket, if any. */
  private pacedLeg(planId: string, endpoint: string): PlanLeg | null {
    const plan = this.plans.get(planId);
    if (!plan || plan.status !== 'active') return null;
    const bucket = this.bucketFor(endpoint);
    const leg = plan.legs.find((candidate) => candidate.bucket === bucket);
    return leg && leg.maxPerMinute !== null ? leg : null;
  }

  /** A paced leg's dispatch log, pruned to the window ending at `now`. */
  private windowFor(leg: PlanLeg, now: number): number[] {
    let times = this.dispatches.get(leg.id);
    if (!times) {
      times = [];
      this.dispatches.set(leg.id, times);
    }
    while (times.length > 0 && times[0] <= now - PACE_WINDOW_MS) times.shift();
    return times;
  }

  /** When a paced leg frees a slot, or `null` while it has headroom. */
  private holdUntil(leg: PlanLeg, now: number): number | null {
    if (leg.maxPerMinute === null) return null;
    const times = this.windowFor(leg, now);
    if (times.length < leg.maxPerMinute) return null;
    return times[0] + PACE_WINDOW_MS;
  }

  /** Close a plan normally. Unknown ids are ignored. */
  complete(planId: string): void {
    this.settle(planId, 'done');
  }

  /** Close a plan because the user cancelled it. Unknown ids are ignored. */
  cancel(planId: string): void {
    this.settle(planId, 'cancelled');
  }

  private settle(planId: string, status: PlanStatus): void {
    const plan = this.plans.get(planId);
    if (!plan) return;
    plan.status = status;
    this.forget(plan);
    log.debug('Plan settled', { name: plan.name, status, spent: totalSpent(plan) });
  }

  /** Whether a plan is currently tracked and active. */
  has(planId: string): boolean {
    return this.plans.get(planId)?.status === 'active';
  }

  /**
   * Requests still expected against one bucket, summed across every active
   * plan — the "planned" segment the Activity Bar draws beyond the queued one.
   * Legs with an `unknown` estimate contribute nothing.
   */
  plannedForBucket(bucket: string): number {
    let planned = 0;
    for (const plan of this.plans.values()) {
      if (plan.status !== 'active') continue;
      for (const leg of plan.legs) {
        if (leg.bucket !== bucket) continue;
        planned += remainingFor(leg) ?? 0;
      }
    }
    return planned;
  }

  /** Every bucket any active plan intends to spend against. */
  plannedBuckets(): Set<string> {
    const buckets = new Set<string>();
    for (const plan of this.plans.values()) {
      if (plan.status !== 'active') continue;
      for (const leg of plan.legs) buckets.add(leg.bucket);
    }
    return buckets;
  }

  /**
   * Active plans, flattened for the UI. Oldest first, so the bar's row order is
   * stable as plans come and go rather than reshuffling on every push.
   */
  summarize(now: number = Date.now()): PlanSummary[] {
    this.reap(now);

    return [...this.plans.values()]
      .filter((plan) => plan.status === 'active')
      .sort((a, b) => a.startedAt - b.startedAt)
      .map((plan) => {
        const legs = plan.legs.map((leg) => summarizeLeg(leg, this.holdUntil(leg, now)));
        const held = legs.flatMap((leg) => (leg.pacedUntil === null ? [] : [leg.pacedUntil]));
        const sized = legs.filter((leg) => leg.estimated !== null);
        const estimated = sized.length > 0 ? sized.reduce((n, leg) => n + leg.estimated!, 0) : null;
        const spent = totalSpent(plan);

        return {
          id: plan.id,
          name: plan.name,
          startedAt: plan.startedAt,
          legs,
          spent,
          estimated,
          remaining: estimated === null ? null : Math.max(0, estimated - spent),
          approximate: legs.some((leg) => leg.approximate || leg.estimated === null),
          pacedUntil: held.length > 0 ? Math.min(...held) : null,
        };
      });
  }

  /**
   * Drop plans that have gone quiet for {@link PLAN_STALE_MS} — the ordinary
   * case being a side panel closed mid-operation, which never sends `complete`.
   */
  reap(now: number = Date.now()): void {
    for (const [planId, touched] of [...this.touchedAt.entries()]) {
      if (now - touched < PLAN_STALE_MS) continue;
      const plan = this.plans.get(planId);
      log.debug('Reaping stale plan', { name: plan?.name });
      if (plan) this.forget(plan);
      this.plans.delete(planId);
      this.touchedAt.delete(planId);
    }
  }

  /** Drop a plan and every record keyed off it. */
  private forget(plan: OperationPlan): void {
    for (const leg of plan.legs) this.dispatches.delete(leg.id);
    this.plans.delete(plan.id);
    this.touchedAt.delete(plan.id);
  }

  /** Forget everything. Used by the scheduler's own reset paths and by tests. */
  reset(): void {
    this.plans.clear();
    this.touchedAt.clear();
    this.dispatches.clear();
  }
}

/** Requests still expected from a leg, or `null` when it has no usable estimate. */
function remainingFor(leg: PlanLeg): number | null {
  if (leg.estimate.kind === 'unknown') return null;
  return Math.max(0, leg.estimate.requests - leg.spent);
}

function summarizeLeg(leg: PlanLeg, pacedUntil: number | null): PlanLegSummary {
  const estimated = leg.estimate.kind === 'unknown' ? null : leg.estimate.requests;
  return {
    id: leg.id,
    bucket: leg.bucket,
    method: leg.method,
    estimated,
    spent: leg.spent,
    remaining: remainingFor(leg),
    approximate: leg.estimate.kind !== 'exact',
    maxPerMinute: leg.maxPerMinute,
    pacedUntil,
  };
}

function totalSpent(plan: OperationPlan): number {
  return plan.legs.reduce((n, leg) => n + leg.spent, 0);
}
