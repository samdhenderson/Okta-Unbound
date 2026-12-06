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
import React, { useCallback, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import AuditLogUndoModal from '../../sidepanel/components/AuditLogUndoModal';
import ActivityBarView from '../../sidepanel/components/ActivityBarView';
import type { UndoAction } from '../../shared/undoTypes';
import { entries, profileWrite } from './history/entries';
import HistoryRow from './history/HistoryRow';
import { HotLine, HotTarget } from './history/hot';
import { useHotSpot } from './history/hotSpot';
import { runInProgress } from './history/run';
import ShowStage from './history/ShowStage';

const noop = () => {};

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
  // Open when the reader reaches the scene, so the dialog is what the scene
  // shows; Cancel closes it and Undo on the row brings it back. Not on page
  // load: an open dialog takes focus, and focus a few screens down scrolls the
  // page to it.
  const [undoing, setUndoing] = useState<UndoAction | null>(null);
  const opensOnArrival = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    if (typeof IntersectionObserver !== 'function') {
      setUndoing(profileWrite);
      return;
    }
    const observer = new IntersectionObserver(
      (seen) => {
        if (!seen.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setUndoing(profileWrite);
      },
      { threshold: 0.6 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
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
            <Marker key={action.id} n={index + 1}>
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
        <Marker n={1}>
          <div ref={opensOnArrival} />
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
        <Marker n={1}>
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
