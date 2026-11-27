/**
 * @module sidepanel/selection/verbs/types
 * @description The declarative contract for a **basket verb** — one thing the
 * selection can be made to do.
 *
 * A verb is data, never children, for the same reason an `ActionDescriptor` is
 * (`docs/action-bars.md`): the panes render from the descriptor, the run surface
 * executes from the same descriptor, and neither has to know which verb it is
 * holding. Adding a verb is adding a definition module; nothing in the panes
 * changes.
 *
 * ## `needs` is the whole gating story
 *
 * A verb declares the basket partitions it acts on. A verb needing
 * `['user', 'group']` simply **does not appear** until both are non-empty —
 * which is how a combination verb falls out for free, with no dedicated
 * cross-kind section and no strip that recomposes itself as rows are ticked. A
 * verb with no object is omitted, never shipped disabled (`docs/claims.md`).
 *
 * ## `path` routes the verb to its pane
 *
 * - `convert` shapes the **selection** itself, so it renders in the Selection
 *   pane beside the roster it edits. A converter is always additive: it never
 *   unticks its own source.
 * - `write` changes Okta, so it renders in the Actions pane.
 * - `read` asks Okta a question and reports the answer, so it renders in the
 *   Reports pane.
 *
 * ## Cost is stated before it is spent
 *
 * {@link BasketVerb.cost} is arithmetic over the basket, not an estimate: a
 * count of requests this app can state, never a duration it would be guessing
 * at (`docs/claims.md`). `writes` is carried separately from `requests` because
 * the two are capped by different things — the scheduler budgets requests, and
 * the run cap budgets entities changed.
 */
import type { useOktaApi } from '../../hooks/useOktaApi';
import type { CellValue } from '../../export/types';
import type { BreakdownRow } from '../../components/members/memberAnalytics';
import type { IconType } from '../../components/shared/Icon';
import type { AddOutcome, SelectionBasket, SelectionKind, SelectionRef } from '../selectionStore';
import type { ReversibleAs, WriteEffect } from '../../../shared/reversibility';
import type { MissReasonCode } from '../../../shared/undoTypes';

/**
 * Which surface a verb belongs to, and what it is allowed to touch.
 *
 * This is a routing *code*, not a label: the panes branch on it, so copy can be
 * rewritten without moving a gate (`docs/claims.md`).
 */
export type VerbPath = 'convert' | 'write' | 'read';

/**
 * What a walk is a walk *of*.
 *
 * A **code**, not copy: `costSentence` owns the words. Two runs costing three
 * walks each are not the same proposition if one reads memberships and the other
 * reads app assignments, and a reader deciding whether to spend them is entitled
 * to know which.
 */
export type WalkKind =
  | 'membership'
  | 'app-assignment'
  | 'group-rule'
  /** One user's group list. Ask's Compare and Access read it. */
  | 'user-membership'
  /** One app's group assignments. Ask's Access reads it. */
  | 'app-group-assignment'
  /** The apps one group is assigned to. The Profiles pane's *Add N users* reads it. */
  | 'group-app'
  /** A user search across the org. Ask's Find and Build read it. */
  | 'user-search'
  /**
   * A group search by name, then the members of every group it finds. The rule
   * preview reads it for `isMemberOfGroupName…`; how many groups it finds is
   * Okta's answer, so the member walks are named with it, not counted.
   */
  | 'group-name-search';

/** One kind of paginated walk, and how many of them a run performs. */
export interface VerbWalk {
  /** How many walks of this kind. */
  readonly count: number;
  /** What is walked. See {@link WalkKind}. */
  readonly kind: WalkKind;
  /**
   * The most follow-on walks each one may fan out to, when the run caps it —
   * `group-name-search` reads at most this many groups' members per search,
   * and reads none above it. Absent when the walk has no fan-out.
   */
  readonly upTo?: number;
}

/**
 * What one run will spend, stated before the reader agrees to it.
 *
 * `requests` and `writes` are exact arithmetic over the basket. A verb that
 * cannot state its cost exactly has no business quoting one — it should narrow
 * the question until it can, or name the unknown part as a {@link VerbWalk}.
 */
export interface VerbCost {
  /**
   * Okta requests whose number is arithmetic over the basket — one per ticked
   * group, one per member to be removed, and so on.
   */
  requests: number;
  /**
   * Paginated walks this run performs, if any. Omitted or empty means none.
   *
   * A walk's length is a fact about Okta's data, not about this app's
   * arithmetic, so it is **named** rather than guessed at: "3 requests, and a
   * membership walk for each of 3 groups" is a complete true statement, where
   * folding an invented page count into `requests` would not be (ADR-0007). Each
   * walk declares its own estimate to the scheduler page by page, which is how
   * every other walk in this app is priced (`docs/scheduler.md`).
   *
   * A **list**, because one run can walk two different things: the bulk profile
   * verb reads an app-assignment list per ticked user *and* the org's group-rule
   * listing, and "5 walks" would name neither. One entry per kind.
   */
  walks?: readonly VerbWalk[];
  /**
   * Entities the run will change. `0` for every `read` and every `convert` — a
   * converter moves ticks around in memory and writes nothing to Okta.
   */
  writes: number;
}

/**
 * The most entities one run may change.
 *
 * A run over more than this **refuses whole** — it never truncates to fit.
 * Truncating would leave Okta holding a change nobody chose while every count
 * on screen still read as complete, which is the confidently-wrong claim
 * `docs/claims.md` forbids. The reader's answer is to narrow the selection,
 * which is a thing they can do; silently doing it for them is not.
 */
export const RUN_WRITE_CAP = 1000;

/** Why a run may not proceed. The **code**; the sentence beside it is copy. */
export type VerbRefusalCode =
  /** The run would change more than {@link RUN_WRITE_CAP} entities. */
  | 'over-write-cap'
  /**
   * The run is undoable, and its cohort is larger than the prior values that
   * can be captured for it. A distinct code from `over-write-cap` because the
   * two caps bound different things — one the writes, one what is kept so they
   * can be put back — and a surface that conflated them would tell the reader
   * to narrow for the wrong reason.
   */
  | 'over-capture-cohort'
  /** The preflight found nothing the run would do. */
  | 'nothing-to-do'
  /**
   * An answer the reader typed is not one the target accepts — a non-number for
   * a numeric attribute, a value outside an enumerated set. Distinct from
   * `nothing-to-do` because there *is* something to do; the input is what is
   * wrong, and the reader can fix it by going back and answering again.
   */
  | 'invalid-value'
  /**
   * The preflight's fresh read found the entity no longer as the reader saw it
   * when they composed the run — a rule whose target groups someone else edited.
   * Distinct from `nothing-to-do` because there may well be something to do; it
   * is the starting point that moved, and the remedy is to look again.
   */
  | 'changed-since'
  /** No Okta tab is connected, so nothing can be spent at all. */
  | 'not-connected'
  /**
   * What the run was set up against has changed in Okta since it was shown —
   * a rule's groups, name or condition. Re-measured rather than written over.
   */
  | 'changed-since'
  /**
   * Okta would refuse the run as stated: one of its limits (a rule's 100 target
   * groups, a 50-character name) or an entity's state (a Broken rule) forbids it.
   */
  | 'not-allowed';

/**
 * A stop a verb reaches **before** it could measure anything — thrown from
 * {@link BasketVerb.prepareFields}, where there is no {@link VerbPreflight} yet
 * to carry a refusal.
 *
 * The run surface renders it as the refusal it is rather than as a failure.
 * "This org has no attribute this app may write" and "the inputs could not be
 * loaded" are different facts with different remedies, and a reader told the
 * second when the first is true goes looking for a fault that is not there
 * (`docs/claims.md`).
 */
export class VerbRefusal extends Error {
  /** Which gate closed. The **code**; `message` is the sentence beside it. */
  readonly code: VerbRefusalCode;

  constructor(code: VerbRefusalCode, message: string) {
    super(message);
    this.name = 'VerbRefusal';
    this.code = code;
  }
}

/**
 * One choice of a {@link VerbField} that comes from a fixed set.
 *
 * An option may carry the **spread** of what the ticked entities hold for it
 * today. That is a measured fact about the selection, not decoration: choosing
 * which attribute to overwrite across a cohort is a decision about the values
 * already there, and a picker that hides them asks the reader to choose blind.
 */
export interface VerbFieldOption {
  /** The value the answer carries. */
  value: string;
  /** The visible text. */
  label: string;
  /**
   * How the ticked entities are distributed across this option's current values,
   * as `components/members/memberAnalytics` computes it for the Insights spread.
   * Omitted when the verb measured none — never rendered as an empty spread.
   */
  distribution?: readonly BreakdownRow[];
  /** One short measured phrase beside the label — `4 values · 1 empty`. */
  summary?: string;
}

/**
 * One input a verb needs from the reader before it can be measured.
 *
 * Declared as **data**, like the verb itself, so the run surface renders the
 * form without knowing which verb it is configuring — the same reason an
 * `ActionDescriptor` carries no JSX (`docs/action-bars.md`). A field that must
 * come from a fixed set carries its `options`; anything else is free text.
 */
export interface VerbField {
  /** Stable key. The reader's answer arrives under this key in {@link VerbContext.values}. */
  id: string;
  /** Visible label, and the control's accessible name. */
  label: string;
  /** Placeholder for a free-text field. Never a substitute for the label. */
  placeholder?: string;
  /** The allowed values, when there is a fixed set. Free text when omitted. */
  options?: readonly VerbFieldOption[];
  /**
   * How a fixed set is rendered. `select` — the default — is a dropdown, which
   * is right when the choice is only its label. `list` is a row per option, and
   * is what an option carrying a {@link VerbFieldOption.distribution} needs: a
   * dropdown can show a label and nothing else, so a spread inside one would be
   * data the reader cannot see at the moment of choosing. Ignored with no
   * `options`.
   */
  optionLayout?: 'select' | 'list';
  /**
   * The spread this field's own answer is being chosen against — what the ticked
   * entities hold now for the attribute already picked. Rendered above the
   * control, so the value is typed with the current values in view.
   */
  distribution?: readonly BreakdownRow[];
  /**
   * Which control the answer is typed into. Ignored when {@link options} is
   * present — a fixed set of values is always a picker. There is deliberately no
   * `checkbox`: a two-state control cannot say *unanswered*, so a boolean is
   * offered as a two-option picker instead.
   */
  control?: 'text' | 'number';
  /**
   * Whether answering this field re-resolves the whole field list.
   *
   * Some answers decide what the *next* question even is — picking a profile
   * attribute decides whether its value is free text, a number, or one of a
   * fixed set. A field that carries this flag re-runs
   * {@link BasketVerb.prepareFields} with the answers so far, so the dependent
   * fields are built knowing it. Answers to non-driving fields are dropped on a
   * refresh: the question they answered is no longer the question being asked.
   */
  refreshesFields?: boolean;
  /** Whether the run may proceed with this left blank. Defaults to `true`. */
  required?: boolean;
  /** One sentence under the control — the *why*, never a restatement of the label. */
  help?: string;
}

/**
 * What a preflight found: the exact shape of the run it authorises.
 *
 * A verb's {@link BasketVerb.cost} can only quote what is knowable from the
 * basket alone, which for a write is rarely the whole story — *how many of these
 * groups' members are deactivated* is not a fact the basket holds. So a write
 * verb reads first, and this is what that read produces: real counts, an exact
 * cost for the write, and the refusal if there is one. The confirm quotes this
 * and nothing else, so no confirm ever states a number the run did not measure.
 */
export interface VerbPreflight {
  /** Exactly what the run this authorises will spend. */
  cost: VerbCost;
  /**
   * How many entities the run will act on. `0` means there is nothing to do,
   * which is an outcome, not a failure.
   */
  items: number;
  /**
   * The findings, one stated fact per line, in reading order — e.g.
   * `Payments Team — 12 of 340 members are deactivated`. Each line is a
   * measured fact, never a projection.
   */
  lines: readonly string[];
  /**
   * Structured findings rendered under {@link VerbPreflight.lines} — a list of
   * named entities with the change each undergoes (`+ new` target group, a rule
   * to retire). For a confirm a flat sentence list cannot carry without turning
   * ids and names into prose. Omitted or empty renders nothing.
   */
  sections?: readonly PreflightSection[];
  /**
   * The confirm's title and its control's label, as the measurement scoped them
   * — *Remove 2 members from Engineering - All* / *Remove 2 members*. Counts
   * here are measured, never guessed; a verb that has not measured leaves this
   * absent and the confirm uses {@link BasketVerb.title} / {@link BasketVerb.label}.
   */
  confirm?: { title: string; label: string };
  /**
   * Set when the run may not proceed. The `code` is the gate; `message` is the
   * sentence shown beside it (`docs/claims.md`).
   */
  refusal?: { code: VerbRefusalCode; message: string };
  /**
   * Whatever the preflight measured that the run needs so it does not measure it
   * again. Opaque to every surface — only the verb that produced it reads it.
   */
  payload?: unknown;
}

/**
 * One entity in a {@link PreflightSection} — a target group, a rule.
 *
 * Data, like the verb: the run surface draws it as a `ListRow`, painting `tone`
 * and speaking `badge`, so a staged change is said in words as well as colour.
 */
export interface PreflightRow {
  /** The entity's id. Shown, in mono, only when {@link PreflightRow.label} is absent. */
  id: string;
  /** The entity's name. Absent when this view has no name for it — never the id restated. */
  label?: string;
  /** The staged change this row is part of, if any. */
  tone?: 'added' | 'removed';
  /** A short word naming the change or role — *New*, *Retired*. Spoken; the tone is paint. */
  badge?: string;
}

/** A titled group of {@link PreflightRow}s on a confirm, with an optional sentence after it. */
export interface PreflightSection {
  /** Stable key, unique within the preflight. */
  id: string;
  /** The section's eyebrow — *Target groups*, *Retiring 1 rule*. */
  heading: string;
  /** The entities, in reading order. */
  rows: readonly PreflightRow[];
  /** One measured sentence under the rows — the consequence of this section's change. */
  note?: string;
}

/** How a run ended. The **code** every surface branches on. */
export type VerbStatus =
  /** Every item the preflight named was done. */
  | 'done'
  /** Some items failed; the outcome says how many, and the detail names them. */
  | 'partly-done'
  /**
   * The run tried and nothing landed — every item is a miss. Distinct from
   * `refused`, which is a run that chose not to try.
   */
  | 'failed'
  /** Nothing was done, on purpose — the run refused whole rather than truncating. */
  | 'refused'
  /** Nothing was done because there was nothing to do. Not a failure. */
  | 'nothing-to-do';

/**
 * A table a run produced, offered as a CSV.
 *
 * Reports are CSVs rather than wide tables on screen: a 400px pane cannot hold
 * one honestly, and a truncated preview is a claim about a set the reader cannot
 * see. Where the answer is a handful of numbers, the pane states them and this
 * carries the detail.
 */
export interface VerbDetail {
  /** Filename stem for the CSV, without extension or timestamp. */
  filenameStem: string;
  /** Header row, in column order. */
  headers: readonly string[];
  /** Data rows, each the same length as `headers`. */
  rows: readonly (readonly CellValue[])[];
}

/**
 * Why one item a run set out to change was not changed. A **code**: the run
 * surface groups by it, and whether a retry is offered is decided from it
 * (`selection/verbs/misses`), never from Okta's error sentence.
 *
 * - `forbidden` — Okta answered 403. A retry gets the same answer.
 * - `not-found` — Okta answered 404/410.
 * - `session-expired` — Okta answered 401: refused before acting.
 * - `rate-limited` — Okta answered 429: refused before acting.
 * - `okta-error` — any other answer Okta gave.
 * - `no-answer` — no HTTP answer at all, so whether it landed is unknown.
 * - `signed-out` — never sent: the scheduler held it because the Okta session
 *   had ended (`wasNotSent`, ADR-0028). Offered again once the admin signs in.
 * - `stopped` — never sent: the reader stopped the run.
 * - `halted` — never sent: the run halted itself (at a permissions wall).
 */
export type MissReason = MissReasonCode;

/** One side of a {@link VerbMiss}: an entity's id, and its name when the run had one. */
export interface MissRef {
  /** The entity's id. Shown, in mono, only when {@link MissRef.label} is absent. */
  id: string;
  /** Its name, as the run read it. Absent rather than the id restated. */
  label?: string;
}

/** One item a run did not change, and why — *this user, in this group, 403*. */
export interface VerbMiss {
  /** What was to change — the user. */
  subject: MissRef;
  /** Where — the group — when the item is a pair. */
  target?: MissRef;
  /** Why it did not change. */
  reason: MissReason;
}

/**
 * What a run did, in terms a pane can render without knowing which verb ran.
 *
 * `status` is the gate and `summary` is the copy; nothing branches on the
 * sentence (`docs/claims.md`).
 */
export interface VerbOutcome {
  /** How the run ended. */
  status: VerbStatus;
  /** One past-tense sentence stating what happened, with real counts. */
  summary: string;
  /**
   * Further facts, one per line, listed under the summary — *1 group added:
   * Engineering Managers*. Each a past-tense statement of what happened.
   */
  lines?: readonly string[];
  /** Optional CSV-shaped detail — the rows behind the sentence. */
  detail?: VerbDetail;
  /**
   * Every item the run did not change, with its typed reason, in run order.
   * The results list them grouped by reason; the CSV carries one row per item,
   * so the two always agree. Omitted by a verb that does not itemise.
   */
  misses?: readonly VerbMiss[];
  /**
   * How many items the run set out to change, and how many Okta confirmed.
   * Kept with the History run alongside {@link VerbOutcome.misses}. Omitted by a
   * verb that does not itemise.
   */
  tally?: { total: number; done: number };
  /**
   * The History run its entries were recorded under (`shared/undoManager`'s
   * `newRunId`), so its outcome can be kept with that run's row. Absent for a
   * verb that records no membership entry.
   */
  runId?: string;
  /**
   * The run again over only the items it never sent — offered as **Retry N not
   * sent**, which goes through its own preflight and confirm. Absent when no
   * miss is retryable: a retry never re-sends a write Okta may have applied.
   */
  retryNotSent?: BasketVerb;
  /**
   * What the reader can do next from the results, in strip order. Omitted or
   * empty means nothing — the results offer `Close` and, with `detail`, the CSV.
   */
  followUps?: readonly VerbFollowUp[];
}

/**
 * Where one step of a multi-step run stands.
 *
 * A **code**, not copy: the run surface picks the glyph and the spoken status
 * from it. `unknown` is its own state, distinct from `rejected` — a write Okta
 * did not confirm is not a write Okta refused, and a reader told the second
 * when the first is true retries something that may already have landed.
 */
export type StepStatus = 'waiting' | 'active' | 'done' | 'unknown' | 'rejected';

/**
 * One line of a run's step list — *Paused 0prFAKE…*, *Saving 3 target groups…*.
 *
 * For a run whose work is a short fixed sequence the reader should see as a
 * sequence (pause, save, resume). A cohort walk reports a progress line instead.
 */
export interface StepLine {
  /** Stable key for the step, unique within the run. */
  id: string;
  /** What the step does, in the reader's words. Identifiers and counts only. */
  label: string;
  /** Where the step stands. See {@link StepStatus}. */
  status: StepStatus;
}

/**
 * The progress sink a verb is handed.
 *
 * `message` is the one-line progress readout. `steps`, when passed, replaces the
 * whole step list — a verb reports the list as it now stands rather than a
 * delta, so a late report can never leave two steps both `active`. Omitting it
 * leaves the list as it was.
 */
export type VerbReport = (message: string, steps?: readonly StepLine[]) => void;

/**
 * What a `write` verb declares about the write it performs, so the confirm's
 * colour and its reversibility sentence follow from codes rather than being
 * chosen per verb (`shared/reversibility`).
 *
 * - `effect` — what the write does to its object. {@link WriteEffect}.
 * - `records` — the History entry it writes, or the unrecorded write it is.
 *   The confirm states `reversibilityLine` of it — one sentence, once —
 *   and the confirm control takes `writeTone` of the pair.
 *
 * A verb's preflight lines never restate reversibility: the confirm already
 * does, from this, and two near-identical sentences in one dialog read as two
 * different promises.
 */
export interface WriteDeclaration {
  /** What the write does. */
  effect: WriteEffect;
  /** What it records. */
  records: ReversibleAs;
}

/**
 * One next step offered from the results — *Undo*, *Retry retiring X*,
 * *Resume rule*.
 *
 * Declared on the {@link VerbOutcome} because only the run knows whether there
 * is something to follow up: an outcome with nothing to undo or retry carries
 * none, and the control is absent rather than disabled (`docs/claims.md`).
 */
export interface VerbFollowUp {
  /** Stable key, unique within the outcome. */
  id: string;
  /** The control's text, and its accessible name. */
  label: string;
  /**
   * `primary` for the step the results are asking for (a retry after a partial
   * run); `secondary` for an offer (an undo after a clean one). A `primary`
   * follow-up drops `Close` to `secondary`, so the strip keeps one primary.
   */
  tone: 'primary' | 'secondary';
  /** Optional leading glyph from the `Icon` registry. */
  icon?: IconType;
  /**
   * Do it. The follow-up owns what happens next: an undo or a retry normally
   * calls the run's `start` with a new verb, which replaces this run in place
   * and goes through its own confirm.
   */
  run: () => void;
}

/**
 * The Okta client a verb runs against — the whole flat operations object the
 * side panel assembles, because a verb may reach any of it.
 *
 * Every call on it routes through the background scheduler, which is the only
 * way API traffic is allowed to leave this panel (`docs/scheduler.md`). A verb
 * therefore never fetches, and never hand-rolls a `Promise.all` over a cohort —
 * a multi-call operation goes through `runOperation`, which declares its request
 * budget before spending it.
 */
export type VerbApi = ReturnType<typeof useOktaApi>;

/**
 * Everything a verb is handed when it runs.
 *
 * The context is passed at call time rather than baked into the descriptor, so
 * the registry needs no dependency injection and a verb can be listed by a pane
 * that holds no API at all.
 */
export interface VerbContext {
  /** The basket as it stood when the run was confirmed. */
  basket: SelectionBasket;
  /** Entities ticked per kind. A kind with none is absent from the record. */
  counts: Partial<Record<SelectionKind, number>>;
  /**
   * Tick more entities.
   *
   * The one selection mutation a verb gets. Converters are additive by
   * construction because this is all they can reach — there is deliberately no
   * `clearKind` here, so no verb can silently discard what the reader ticked.
   */
  addMany: (refs: Omit<SelectionRef, 'pickedAt'>[]) => AddOutcome;
  /**
   * Post a progress line while a long run walks, and optionally the step list
   * as it now stands. Identifiers and counts only. See {@link VerbReport}.
   */
  report: VerbReport;
  /**
   * Scratch space belonging to **one run**, created when the run starts and
   * dropped when it closes.
   *
   * A verb's stages are separate calls over the same cohort: `prepareFields` may
   * read every ticked user, `preflight` needs those same values to measure
   * against, and `prepareFields` runs again on every `refreshesFields` answer.
   * Without somewhere to put the read, each of those spends the cohort again.
   *
   * Deliberately **not** the entity cache. What is parked here seeds an undo
   * capture and decides which users a write skips, so it must be what Okta said
   * during *this* run — not an entry another surface left minutes ago. Its
   * lifetime is the dialog's, which is the window over which that is true.
   *
   * Opaque: keys are the verb's own, and no surface reads it.
   */
  memo: Map<string, unknown>;
  /** The Okta client. See {@link VerbApi}. */
  api: VerbApi;
  /**
   * What the reader entered, keyed by {@link VerbField.id}.
   *
   * Empty for a verb that declares no {@link BasketVerb.prepareFields}. A verb
   * that does declare them may rely on every `required` field being present and
   * non-blank: the run surface will not offer the confirm until they are.
   */
  values: Readonly<Record<string, string>>;
  /**
   * The connected org's origin, or `null` when no Okta tab is connected.
   *
   * A verb that needs it to build a link or a cache key must handle `null` by
   * omitting the thing, never by inventing an origin.
   */
  oktaOrigin: string | null;
}

/**
 * One thing the selection can be made to do.
 *
 * @typeParam Nothing — a verb is monomorphic; its row shapes live inside `run`.
 */
export interface BasketVerb {
  /** Stable registry key, also the React key and the audit surrogate id. */
  id: string;
  /**
   * What fits on a control at 400px. Sentence case.
   *
   * Short, but never shortened into ambiguity: if the label cannot say which
   * object the verb acts on, the verb is misnamed rather than the panel narrow.
   */
  label: string;
  /**
   * The full sentence, object then effect, from the reader's side — *Add these
   * groups' members to the user selection*. Also the control's accessible name,
   * so the short label is never the only thing a screen reader gets.
   */
  title: string;
  /** Which pane the verb renders in, and what it is allowed to touch. */
  path: VerbPath;
  /**
   * What a `write` verb's write is, as codes — see {@link WriteDeclaration}.
   * Every `write` verb declares one (`registry.test.ts` fails the build
   * otherwise); `read` and `convert` verbs write nothing to Okta and omit it.
   */
  write?: WriteDeclaration;
  /**
   * Every partition that must be non-empty for this verb to appear at all.
   *
   * An empty list means the verb needs no object, which is almost never true —
   * prefer naming the kinds.
   */
  needs: readonly SelectionKind[];
  /**
   * Optional extra condition, checked **after** `needs`.
   *
   * For the rare verb whose availability is not just "these partitions have
   * something in them" — *an overlap of one group is not a question*. Most verbs
   * omit it. A verb that declares one must also declare
   * {@link BasketVerb.unavailableReason}.
   */
  isAvailable?(basket: SelectionBasket): boolean;
  /**
   * Why {@link BasketVerb.isAvailable} withholds this verb, in one sentence
   * naming the condition — *Needs at least two groups.*
   *
   * An empty partition explains itself: the pane can name the kind that is
   * missing. An extra condition cannot be inferred from the basket, so the verb
   * states it, and the pane reports the reason for the absence rather than the
   * bare absence (`docs/claims.md`).
   */
  unavailableReason?: string;
  /**
   * What reaching this verb's answer will spend, given this basket alone.
   *
   * Exact arithmetic, quoted to the reader before anything is spent. For a verb
   * with a {@link BasketVerb.preflight} this is the cost of the **preflight**,
   * not of the run — the run's cost is not knowable until the preflight has
   * measured it, and quoting a guess in its place is the thing this contract
   * exists to prevent.
   */
  cost(basket: SelectionBasket): VerbCost;
  /**
   * Resolve the inputs this verb needs from the reader, before anything is
   * measured.
   *
   * A function rather than a static list because the interesting cases are
   * org-specific — the profile attributes this org actually defines are a
   * schema read, not a constant. Omitted by every verb that needs no input,
   * which is most of them.
   */
  prepareFields?(context: VerbContext): Promise<readonly VerbField[]>;
  /**
   * Measure what the run would do, before offering to do it.
   *
   * Every `write` verb has one: a confirm may only quote numbers something
   * actually measured. A `read` or `convert` verb normally omits it, because its
   * `cost` already tells the whole story.
   */
  preflight?(context: VerbContext): Promise<VerbPreflight>;
  /**
   * Do it.
   *
   * @param context - The live basket, client and progress sink.
   * @param preflight - What {@link BasketVerb.preflight} measured, when there was
   *   one. A verb that declares a preflight may rely on this being present.
   * @returns What happened. Throwing is reserved for a broken client.
   */
  run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome>;
}
