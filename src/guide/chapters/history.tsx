/**
 * @module guide/chapters/history
 * @description The History chapter: what this panel changed, and the way back.
 *
 * @remarks
 * - The show runs first: the count band and three entries land, the profile write opens on its
 *   previous values, Undo's confirmation rises over it, then the activity bar arrives at the
 *   foot with a run a third of the way through and counts it home. Every figure in the bar (the
 *   counter, the percentage, the elapsed clock, the time left, the ledger, the bucket) derives
 *   from one counted number, so nothing lands before anything else.
 * - Three scenes follow: three entries in History (an add, a remove, a profile write), the undo
 *   confirmation opened over the one entry that offers it, and the activity bar while a bulk run
 *   is in flight. Each scene is real product fed fixtures, under the frame rule
 *   (`docs/guide.md`): nothing here, or anything it imports, reaches the API, storage, or
 *   `chrome`.
 * - Surfaces match the tab they frame: rows stand straight on the stage's canvas at `--sp-rung`,
 *   the way `AuditLogViewer` stacks them, and the activity bar sits on its own top border with no
 *   card around it, because in the panel it is fixed over the canvas rather than floating in
 *   one. The one box drawn here is the count band, which the panel does draw.
 * - The rows and the dialog are poke-able: disclosure and dialog state live here, so a reader
 *   can open an entry and the confirmation the way they would in the panel. Restore goes to a
 *   noop; nothing is written.
 * - Motion is local to this file: the three entries arrive in marker order once their stage has
 *   settled, an opened entry cascades its ids and values in under the header, and a marked
 *   element and its legend line light each other on hover or focus. Every duration is a token
 *   and every delay is a multiple of the guide's `--guide-motion` switch, so reduced motion
 *   collapses the lot. Nothing moves a marked element once it has landed: the tie is a ring and
 *   a tint, both paint only.
 *
 * @see docs/guide.md
 */
import React, { useId, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import AuditLogUndoModal from '../../sidepanel/components/AuditLogUndoModal';
import ActivityBarView from '../../sidepanel/components/ActivityBarView';
import { Badge, Button, IconButton, ListRow } from '../../sidepanel/components/shared';
import Icon from '../../sidepanel/components/shared/Icon';
import type {
  ActionType,
  CapturedAttribute,
  UndoAction,
  UndoActionMetadata,
} from '../../shared/undoTypes';
import type { ActivityView } from '../../sidepanel/hooks/useActivityBar';
import { clock, estimateEta } from '../../sidepanel/hooks/activityEta';
import { useCountUp } from '../../sidepanel/hooks/useCountUp';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../sidepanel/demo/users';
import { DEMO_HERO_GROUP_ID, currentGroupsById } from '../../sidepanel/demo/snapshot';
import { pluralNoun } from '../../shared/utils/plural';

/** The person every entry is about: the demo org's hero engineer. */
const amara = demoUsersById.get(DEMO_COMPARISON_PAIR.left)!;
const amaraName = `${amara.profile.firstName} ${amara.profile.lastName}`;

/** The hero group, the one the demo org is built around. */
const heroGroup = currentGroupsById().get(DEMO_HERO_GROUP_ID)!;
const heroGroupName = heroGroup.profile?.name ?? 'Engineering - All';

/** Minutes back from load, so the list reads newest first on every visit. */
const minutesAgo = (minutes: number): number => Date.now() - minutes * 60 * 1000;

/**
 * How long ago an entry happened, worded the way the panel words it
 * (`formatActionTime`, which the frame rule keeps this file from importing
 * because that module also reads `chrome.storage`). Every branch is carried
 * over, singulars included, so a fixture moved to a different age still reads
 * the way the panel would read it.
 */
function ageOf(action: UndoAction): string {
  const seconds = Math.floor((Date.now() - action.timestamp) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return 'just now';
  if (minutes < 60) return `${minutes} ${pluralNoun(minutes, 'minute')} ago`;
  if (hours < 24) return `${hours} ${pluralNoun(hours, 'hour')} ago`;
  return `${days} ${pluralNoun(days, 'day')} ago`;
}

const entry = (
  id: string,
  minutes: number,
  description: string,
  metadata: UndoActionMetadata,
): UndoAction => ({
  id,
  type: metadata.type,
  timestamp: minutesAgo(minutes),
  description,
  status: 'completed',
  metadata,
});

const captured = (name: string, before: string, after: string): CapturedAttribute => ({
  name,
  label: name,
  beforeDisplay: before,
  beforeRaw: before,
  afterDisplay: after,
  restorable: true,
});

/** Two minutes ago you added her to the hero group by hand. */
const addition = entry('action_add', 2, `Added ${amaraName} to ${heroGroupName}`, {
  type: 'ADD_USER_TO_GROUP',
  userId: amara.id,
  userEmail: amara.profile.email,
  userName: amaraName,
  groupId: heroGroup.id,
  groupName: heroGroupName,
});

/** Nine minutes ago you took her out of a second group. */
const removal = entry('action_remove', 9, `Removed ${amaraName} from Incident Commanders`, {
  type: 'REMOVE_USER_FROM_GROUP',
  userId: amara.id,
  userEmail: amara.profile.email,
  userName: amaraName,
  groupId: '00gFAKE00000000000102',
  groupName: 'Incident Commanders',
});

/** A profile write with both prior values captured: the one entry that can be undone. */
const profileWrite = entry('action_profile', 14, `Updated department, title on ${amaraName}`, {
  type: 'UPDATE_USER_PROFILE',
  userId: amara.id,
  userLogin: amara.profile.login,
  userName: amaraName,
  changes: [
    captured('department', 'Platform', 'Engineering'),
    captured('title', 'Senior Engineer', 'Staff Engineer'),
  ],
});

const entries = [addition, removal, profileWrite];

/** The panel's name for each kind of write, as `AuditLogRow` labels it. */
const TYPE_LABEL: Partial<Record<ActionType, string>> = {
  ADD_USER_TO_GROUP: 'User Addition',
  REMOVE_USER_FROM_GROUP: 'User Removal',
  UPDATE_USER_PROFILE: 'Profile Updated',
};

/**
 * Why an entry offers no Undo, in the panel's own sentences (`useUndoAction`'s
 * `NOT_UNDOABLE`, which the frame rule keeps this file from importing: that
 * module reaches the API facade). Each reason names what re-doing the write
 * would actually cost, rather than repeating the rule.
 */
const NO_UNDO_REASON: Partial<Record<ActionType, string>> = {
  ADD_USER_TO_GROUP:
    'Group additions cannot be undone here. Removing the user again could strip access a rule has ' +
    'since granted independently.',
  REMOVE_USER_FROM_GROUP:
    'Group removals cannot be undone here. Re-adding the user would record a direct membership, ' +
    'which is not necessarily how they held the group before.',
};

/** The eligibility rule, in the panel's words: only a captured profile write can be restored. */
function whyNoUndo(action: UndoAction): string | null {
  if (action.metadata.type === 'UPDATE_USER_PROFILE') return null;
  return (
    NO_UNDO_REASON[action.type] ??
    'This write cannot be undone here. Putting it back would be a new operation of its own rather than a restore.'
  );
}

/** The label/value rows behind an entry, in the order the panel shows them. */
function detailRows(action: UndoAction): Array<[string, string]> {
  const metadata = action.metadata;
  if (metadata.type === 'ADD_USER_TO_GROUP' || metadata.type === 'REMOVE_USER_FROM_GROUP') {
    return [
      ['User', `${metadata.userName} (${metadata.userEmail})`],
      ['Group', metadata.groupName],
      ['User ID', metadata.userId],
      ['Group ID', metadata.groupId],
    ];
  }
  if (metadata.type === 'UPDATE_USER_PROFILE') {
    return [
      ['User', `${metadata.userName} (${metadata.userLogin})`],
      ['User ID', metadata.userId],
    ];
  }
  return [];
}

interface HistoryRowProps {
  action: UndoAction;
  isExpanded: boolean;
  onToggle: (actionId: string) => void;
  onUndo?: (action: UndoAction) => void;
}

/**
 * One History entry, composed from shared primitives with the same data the
 * panel's row takes.
 *
 * TODO(frame): this should be `sidepanel/components/AuditLogRow`. It cannot
 * be yet: the row imports `formatActionTime` from `shared/undoManager`, and
 * that module also reads `chrome.storage`, so the frame rule refuses the chain.
 * Moving `formatActionTime` to a pure module frees the real row for this frame.
 */
const HistoryRow: React.FC<HistoryRowProps> = ({ action, isExpanded, onToggle, onUndo }) => {
  const disclosureId = useId();
  const reason = whyNoUndo(action);
  const metadata = action.metadata;

  return (
    <ListRow
      density="compact"
      body={
        <div
          id={disclosureId}
          className="disclose"
          data-open={isExpanded}
          inert={!isExpanded || undefined}
        >
          <div>
            {/* The cascade class comes and goes with the disclosure, so the
                rows rise in each time the entry opens and reset when it closes.
                Under reduced motion the shared freeze shortens each rise to
                a frame. */}
            <div
              className={`space-y-2 border-t border-neutral-200 px-(--sp-row-x) pb-(--sp-row-y) pt-2 ${isExpanded ? 'rise-in-stagger' : ''}`}
            >
              {detailRows(action).map(([label, value]) => (
                <div key={label} className="flex gap-2 text-sm">
                  <span className="min-w-25 font-medium text-neutral-600">{label}:</span>
                  <span className="break-words text-neutral-900">{value}</span>
                </div>
              ))}
              {metadata.type === 'UPDATE_USER_PROFILE' && (
                <ul className="space-y-1">
                  {metadata.changes.map((change) => (
                    <li key={change.name} className="text-sm">
                      <span className="font-medium text-neutral-600">{change.label}:</span>{' '}
                      <span className="break-words text-neutral-900">
                        {change.beforeDisplay}
                        <span aria-hidden="true"> {'→'} </span>
                        <span className="sr-only"> changed to </span>
                        {change.afterDisplay}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {reason !== null && <p className="text-xs text-pretty text-neutral-600">{reason}</p>}
            </div>
          </div>
        </div>
      }
    >
      <div className="flex items-center gap-(--sp-inline)">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-neutral-900">{action.description}</p>
          <div className="mt-1 flex flex-wrap items-center gap-(--sp-inline)">
            <Badge>{TYPE_LABEL[action.type]}</Badge>
            <span className="text-xs text-neutral-500">{ageOf(action)}</span>
          </div>
        </div>
        {reason === null && onUndo && (
          <Button size="sm" className="shrink-0" onClick={() => onUndo(action)}>
            Undo
          </Button>
        )}
        <IconButton
          label={`${isExpanded ? 'Hide' : 'Show'} details for ${action.description}`}
          variant="ghost"
          size="sm"
          expanded={isExpanded}
          controls={disclosureId}
          className="shrink-0"
          onClick={() => onToggle(action.id)}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-quick) ease-(--ease-standard) ${isExpanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
  );
};

/** A frozen clock: the bar's countdowns derive from `now`, so a live one would drift. */
const FIXED_NOW = 1_760_000_000_000;

/** The run's shape: how many items, how many failed, and where the bar first sees it. */
const RUN_TOTAL = 120;
const RUN_FAILED = 1;
/** Items settled when the bar first shows the run: a third of the way through. */
const RUN_SEEN_AT = 42;
/** Wall clock at that point, and how long the rest took. */
const RUN_ELAPSED_AT_SEEN_MS = 18_000;
const RUN_REST_MS = 34_000;
/** The bucket's limit, and its headroom before the run started spending it. */
const BUCKET_LIMIT = 600;
const BUCKET_REMAINING_AT_START = 330;

/**
 * The bar's view of a bulk removal with `done` items settled, every figure
 * derived from that one number so they can be counted together: the counter,
 * the percentage, the elapsed clock, the time left (through the panel's own
 * estimator), the ledger's spent and remaining, and the bucket's headroom.
 * At the last item the estimate is gone rather than a guess, and Cancel has
 * nothing left to stop.
 */
function runAt(done: number): ActivityView {
  const total = RUN_TOTAL;
  const left = total - done;
  const finished = left === 0;
  const elapsedMs = Math.round(
    RUN_ELAPSED_AT_SEEN_MS + (RUN_REST_MS * (done - RUN_SEEN_AT)) / (total - RUN_SEEN_AT),
  );
  const inFlight = finished ? 0 : 2;
  const queued = Math.min(6, left);
  const remaining = BUCKET_REMAINING_AT_START - done;
  return {
    statusLabel: 'Processing',
    statusColorVar: 'var(--color-info)',
    busy: true,
    operationActive: true,
    operationName: 'Removing members',
    current: done,
    total,
    percentage: Math.round((done / total) * 100),
    elapsedLabel: clock(Math.floor(elapsedMs / 1000)),
    eta: finished ? null : estimateEta({ done, total, elapsedMs, longestGateMs: 0 }),
    opCompleted: done - RUN_FAILED,
    opActive: inFlight,
    opFailed: RUN_FAILED,
    queueLength: queued,
    activeRequests: inFlight,
    rateLimit: { remaining, limit: BUCKET_LIMIT, low: false },
    processed: 0,
    failed: 0,
    isCancelling: false,
    canCancel: !finished,
    buckets: [
      {
        bucket: '/api/v1/groups',
        limit: BUCKET_LIMIT,
        remaining,
        resetAt: FIXED_NOW + 60_000,
        queued,
        active: inFlight,
        planned: left,
        gatedUntil: null,
        lastActiveAt: FIXED_NOW - 1_000,
      },
    ],
    lowThresholdPercent: 10,
    operations: [
      {
        id: 'remove',
        name: 'Removing members',
        startedAt: FIXED_NOW - elapsedMs,
        legs: [
          {
            id: 'groups-leg',
            bucket: '/api/v1/groups',
            method: 'DELETE',
            estimated: total,
            spent: done,
            remaining: left,
            approximate: false,
            maxPerMinute: null,
            pacedUntil: null,
          },
        ],
        spent: done,
        estimated: total,
        remaining: left,
        approximate: false,
        pacedUntil: null,
      },
    ],
    now: FIXED_NOW,
  };
}

/** A bulk removal a third of the way through, with one item already failed. */
const runInProgress: ActivityView = runAt(RUN_SEEN_AT);

const noop = () => {};

/**
 * A marker number qualified by its scene, so the two scenes' number ones do
 * not light each other. `null` when nothing is lit.
 */
type HotSpot = `${string}:${number}` | null;

/** Which marked element and legend line are lit right now, and how to change it. */
interface HotProps {
  hot: HotSpot;
  onHot: (spot: HotSpot) => void;
}

/**
 * The reader's end of the tie between a marker and its legend line. Both sides
 * read the same `hot` value and set it on hover; the marked element also sets
 * it on focus, so tabbing to a row's chevron lights its line. The tint is a
 * colour change over `--dur-instant` and the ring is a shadow, so neither side
 * shifts by a pixel while it lights.
 */
function useHotSpot(): HotProps {
  const [hot, setHot] = useState<HotSpot>(null);
  return { hot, onHot: setHot };
}

interface HotLineProps extends HotProps {
  /** The scene this element belongs to. */
  scene: string;
  /** The marker number. */
  n: number;
  children: React.ReactNode;
}

interface HotTargetProps extends HotLineProps {
  /**
   * Hover shadow for a target the reader can act on. A row that opens takes
   * it; a static frame does not, since a lift promises a click.
   */
  lift?: boolean;
  /**
   * Arrival order inside the frame. Set, the target rises in this many steps
   * after its stage has settled, so the entries land in marker order and the
   * legend follows. Unset, it renders in place with its stage.
   */
  arrive?: number;
}

/**
 * The element a marker points at, wrapped so it can light its legend line.
 * The wrapper carries the lift rather than the row: `ListRow` clips its
 * body's disclosure with `overflow-hidden`, which would clip a shadow too.
 *
 * The arrival delay is measured from the same clock as the stage's own lead
 * (`guide.css`), so a row never rises before the frame it sits in. It fills
 * `backwards` only: `rise-in` ends at the row's resting values, and a forwards
 * fill would keep the wrapper a stacking context for nothing.
 */
const HotTarget: React.FC<HotTargetProps> = ({ scene, n, hot, onHot, lift, arrive, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  const lit = hot === spot;
  const arrival =
    arrive === undefined
      ? undefined
      : ({
          animation: 'var(--animate-rise-in)',
          animationFillMode: 'backwards',
          animationDelay: `calc(var(--guide-t0) + var(--guide-lead-stage) + var(--guide-cascade-step) * ${arrive})`,
        } as React.CSSProperties);
  return (
    <div
      className={`rounded-md ring-primary-highlight transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-lit:ring-2 ${lift ? 'lift' : ''}`}
      style={arrival}
      data-spot={spot}
      data-lit={lit || undefined}
      onPointerEnter={() => onHot(spot)}
      onPointerLeave={() => onHot(null)}
      onFocus={() => onHot(spot)}
      onBlur={() => onHot(null)}
    >
      {children}
    </div>
  );
};

/** A legend sentence that lights with the element its number marks. */
const HotLine: React.FC<HotLineProps> = ({ scene, n, hot, onHot, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  const lit = hot === spot;
  return (
    <span
      className="-mx-1.5 -my-0.5 box-decoration-clone rounded-sm px-1.5 py-0.5 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-lit:bg-primary-light"
      data-lit={lit || undefined}
      onPointerEnter={() => onHot(spot)}
      onPointerLeave={() => onHot(null)}
    >
      {children}
    </span>
  );
};

/**
 * The band the panel puts above the list: how many entries are held, and the
 * one control that empties them. Same box as `AuditLogViewer` builds, down to
 * the neutral fill, so the stage shows the top of the tab rather than a
 * cropped list.
 */
const CountBand: React.FC = () => (
  <div className="flex items-center justify-between gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-(--sp-card)">
    <span className="text-sm font-medium text-neutral-700">{entries.length} actions logged</span>
    <Button variant="secondary" size="sm" onClick={noop}>
      Clear History
    </Button>
  </div>
);

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/** The change rows inside the confirmation, so they land one at a time. */
const CONFIRM_PIECES = '[role="dialog"] li';

/**
 * The activity bar at the foot of the stage, counting the run home. It is
 * mounted with the run a third through and the count switched off, so the
 * first frame is already 42 of 120; the next beat turns the count on with the
 * whole run as the target, and every figure the bar shows follows the one
 * number through `runAt`. The box carries `contain-paint`, so the bar's
 * `position: fixed` lands at the foot of the box, which sits at the foot of
 * the frame.
 */
const CountedRun: React.FC<{ home: boolean }> = ({ home }) => {
  const done = useCountUp(home ? RUN_TOTAL : RUN_SEEN_AT, { enabled: home }).value;
  return (
    <div className="contain-paint absolute inset-x-0 bottom-0 h-48 animate-rise-in [animation-fill-mode:backwards]">
      <ActivityBarView view={runAt(done)} onCancel={noop} onCancelOperation={noop} />
    </div>
  );
};

/**
 * The stage for every beat. The three entries land on beat 0; beat 1 opens
 * the profile write on its previous values; beat 2 raises Undo's confirmation
 * over it; beat 3 closes both and the bar arrives at the foot with the run a
 * third through; beat 4 counts it to the last item, which is the still.
 */
const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  const opened = beat === 1 || beat === 2;
  return (
    // `--sp-rung` between rows, the gap the panel's own list uses.
    <div className="flex flex-col gap-(--sp-rung)">
      <CountBand />
      <Assemble className="flex flex-col gap-(--sp-rung)">
        {entries.map((action) => (
          <HistoryRow
            key={action.id}
            action={action}
            isExpanded={opened && action.id === profileWrite.id}
            onToggle={noop}
            onUndo={noop}
          />
        ))}
      </Assemble>
      {/* Mounted throughout, so the confirmation gets its exit when beat 3
          closes it rather than vanishing with its wrapper. */}
      <Assemble selector={CONFIRM_PIECES}>
        <AuditLogUndoModal
          action={beat === 2 ? profileWrite : null}
          onClose={noop}
          onConfirm={noop}
          isUndoing={false}
        />
      </Assemble>
      {beat >= 3 ? <CountedRun home={beat >= 4} /> : null}
    </div>
  );
};

/**
 * The beats. Holds are multiples of `--dur-tell`: the entries are read in
 * three, the opened row and the confirmation each in three, and the run
 * arrives for three before it counts home and stays. The still is the last
 * item settling: the counter at the total, the track full, and the one
 * failure named, the frame before the bar goes quiet.
 */
const SHOW: ShowSpec = {
  stageLabel: 'History',
  minHeight: 500,
  beats: [
    { caption: 'Three writes, newest first: a group add, a removal, a profile edit.', hold: 3 },
    { caption: 'Open the edit: department was Platform, title was Senior Engineer.', hold: 3 },
    { caption: 'Undo quotes both previous values before a single one is written.', hold: 3 },
    { caption: 'A bulk run reports at the foot: how far, how long, what failed.', hold: 3 },
    { caption: '120 of 120 settled, and the one that failed is still named.' },
  ],
  render: (beat) => <ShowStage beat={beat} />,
};

/** The legend copy for the first scene, one line per entry, in marker order. */
const CHANGED_LINES: ReadonlyArray<string> = [
  'An add, two minutes old. Open it for the user id and the group id, as Okta stores them.',
  'A removal. It offers no Undo, and the open row says why: re-adding would record a direct membership.',
  'A profile edit. It captured department and title before the write, so this is the row that offers Undo.',
];

const HistoryChapter: React.FC = () => {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (actionId: string) =>
    setOpen((current) => (current === actionId ? null : actionId));
  // Open on arrival, so the dialog is what the scene shows; Cancel closes it
  // and Undo on the row brings it back.
  const [undoing, setUndoing] = useState<UndoAction | null>(profileWrite);
  const changed = useHotSpot();
  const putBack = useHotSpot();
  const running = useHotSpot();

  return (
    <ChapterPage id="history" show={SHOW}>
      <Scene
        title="The Log"
        intro="Every write this panel makes gets an entry in History: who, what, and when. The entries live in this browser only, up to the 50 most recent runs with the oldest run dropped first, and are never sent anywhere. Open it from Go to in the launchpad. Newest first, with the kind of write on a badge and the age beside it, and each row ends in Undo or says why it has none. A verb that wrote to several groups is one row with its groups inside, and a run that kept its outcome offers Outcome to reopen what it did and what it did not. The chevron opens the ids and the values that went with it."
        legend={CHANGED_LINES.map((line, index) => ({
          text: (
            <HotLine scene="changed" n={index + 1} {...changed}>
              {line}
            </HotLine>
          ),
        }))}
      >
        {/* Rows sit straight on the stage's canvas at the panel's own rung
            spacing: `AuditLogViewer` stacks them with no container of its own. */}
        <div className="flex flex-col gap-(--sp-rung)">
          {entries.map((action, index) => (
            <Marker key={action.id} n={index + 1} align="top">
              <HotTarget scene="changed" n={index + 1} arrive={index} lift {...changed}>
                <HistoryRow
                  action={action}
                  isExpanded={open === action.id}
                  onToggle={toggle}
                  onUndo={setUndoing}
                />
              </HotTarget>
            </Marker>
          ))}
        </div>
      </Scene>

      <Scene
        title="Undo"
        stageLabel="History, undo"
        intro="Undo is offered only where the reverse write exists and the panel captured what to write. Everywhere else the button is absent, and the open row says why. It opens a confirmation over the panel before anything is sent. Cancel closes it, and Undo on the row brings it back."
        legend={[
          {
            text: (
              <HotLine scene="put-back" n={1} {...putBack}>
                Undo, on the one row that captured what it overwrote. The dialog strikes through the
                value Okta holds now and puts the value it goes back to beside it, department and
                title both. Restore is a new write, so it gets its own entry in History, linked to
                this one.
              </HotLine>
            ),
          },
        ]}
        outro="If someone else changed one of those attributes since, the dialog refuses instead of overwriting them, and names the attribute. Nothing is written in that case."
        minHeight={440}
      >
        <Marker n={1} align="top">
          <HotTarget scene="put-back" n={1} lift {...putBack}>
            <HistoryRow
              action={profileWrite}
              isExpanded={false}
              onToggle={noop}
              onUndo={setUndoing}
            />
          </HotTarget>
        </Marker>
        <AuditLogUndoModal
          action={undoing}
          onClose={() => setUndoing(null)}
          onConfirm={noop}
          isUndoing={false}
        />
      </Scene>

      <Scene
        title="Progress"
        intro="A bulk write reports from the bar at the foot of the panel. It sits on a top border over whatever tab you are on, and Stop asks before it ends what has not been sent."
        legend={[
          {
            text: (
              <HotLine scene="running" n={1} {...running}>
                The run by name, 42 of 120 done, how long is left, and the one item that failed.
                Under it the ledger: what this run has spent of your Okta rate limit, and what it
                still owes, per bucket.
              </HotLine>
            ),
          },
        ]}
        outro="Stop asks first, then drops what has not been sent yet; the writes already made stay made, and each one is in History with the rest. A run sent to the background from its dialog waits in the bar with Open until you read its outcome."
      >
        <Marker n={1} align="top">
          <HotTarget scene="running" n={1} {...running}>
            {/* `contain-paint` makes this box the bar's containing block, so its
                `position: fixed` lands at the foot of the box rather than the
                stage. The box itself is bare: in the panel the bar is a top
                border over the canvas, with no card around it, so a border here
                would be chrome the product does not have. */}
            <div className="contain-paint h-64">
              <ActivityBarView view={runInProgress} onCancel={noop} onCancelOperation={noop} />
            </div>
          </HotTarget>
        </Marker>
      </Scene>
    </ChapterPage>
  );
};

export default HistoryChapter;
