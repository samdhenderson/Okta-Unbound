/**
 * @module guide/chapters/selection
 * @description The Selection chapter: gather people from anywhere, then act on all of them at
 * once.
 *
 * @remarks
 * - It opens as a show: the Selection rung with nothing ticked, then four people and a group
 *   tick in and the count climbs with them, then Actions prices the verbs, then the profile
 *   verb's confirm opens with what the preflight measured. Four scenes follow: the basket and
 *   the count that opens it, the verb list and how it prices what it offers, the bulk profile
 *   verb measured and then confirmed, and a saved collection to come back to. Show and scenes
 *   are the same real leaf components fed the same fixtures, under the frame rule
 *   (`docs/guide.md`): nothing here, or anything it imports, reaches the API, storage, or
 *   `chrome`.
 * - The stage is the panel's canvas (`Stage` paints `bg-canvas`), so a pane is mounted straight
 *   onto it exactly as `SelectionTab` mounts it: the roster's `DetailSection`s are the cards, a
 *   `VerbList`'s `ListRow`s carry their own borders, and an `EmptyState` is bare. Nothing here
 *   wraps a pane in a second card. The one card this file draws by hand is the
 *   saved-collections section, which is a `DetailSection` in the panel, and it copies that
 *   card's chrome exactly.
 * - The verbs are fixtures that copy the real definitions' names, titles, partitions and costs
 *   (`sidepanel/selection/verbs/definitions`). A verb is data to the list, and the real
 *   profile definition reaches the entity cache, which the frame rule forbids.
 * - The frames are poke-able, and the state for it lives here. The first basket is live: untick
 *   a row and the count in the strip above drops with it, Clear asks and then empties a section,
 *   and the count is absent once nothing is ticked. The confirm opens on click and closes on
 *   Cancel or Escape.
 * - Load ticks a saved collection's rows back into the basket, on top of whatever is already
 *   there, and the count above the card grows by what it held. Loading the same collection
 *   again leaves the count where it is, because the basket keys on the entity
 *   (`CollectionsPane`'s `runLoad`, which merges through `addMany`).
 * - Each marked element and its legend line light each other on hover: a ring on the element, a
 *   tint behind the sentence. Both are colour only, over `--dur-instant`, so nothing a marker
 *   points at moves while it is read.
 *
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import SelectionPane from '../../sidepanel/components/selection/panes/SelectionPane';
import VerbList from '../../sidepanel/components/selection/panes/VerbList';
import VerbRunner from '../../sidepanel/components/selection/run/VerbRunner';
import { Button, ListRow, SelectionSummaryButton } from '../../sidepanel/components/shared';
import type { SelectionBasket, SelectionRef } from '../../sidepanel/selection/selectionStore';
import { formatDateShort } from '../../shared/utils/dateFormat';
import {
  actions,
  collections,
  countsOf,
  groupOverlap,
  mergeCounts,
  noop,
  profileConfirm,
  sameRef,
  setProfileAttribute,
  summarise,
  turnRulesOff,
  usersAndGroup,
  usersAndGroupCounts,
  usersOnly,
  usersOnlyCounts,
} from './selection/fixtures';
import { PanelTopStrip, SavedCollections } from './selection/frames';
import { HotLine, HotTarget } from './selection/HotSpotParts';
import { ShowStage } from './selection/ShowStage';
import { useHotSpot } from './selection/useHotSpot';

/**
 * The beats. Holds are multiples of `--dur-tell`: the empty rung is read in
 * two, the basket filling and counting takes four, and the priced verbs three
 * before the confirm opens and stays. The confirm is the still on purpose: the
 * storyboard ends on what the preflight measured, which is the chapter's
 * point.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Selection',
  minHeight: 470,
  beats: [
    { caption: 'Nothing ticked, so there is no count beside Refresh and no verb to run.', hold: 2 },
    {
      caption: 'Tick four people in Marketing and the Sales group. One basket holds both.',
      hold: 4,
    },
    {
      caption:
        'Actions prices every verb from the basket: four users into one group, four requests.',
      hold: 3,
    },
    { caption: 'Set a profile attribute counts first, then the confirm quotes what it found.' },
  ],
  render: (beat) => <ShowStage beat={beat} />,
};

const SelectionChapter: React.FC = () => {
  const basketScene = useHotSpot();
  const verbScene = useHotSpot();
  const runScene = useHotSpot();
  const keepScene = useHotSpot();

  /** The first scene's basket, live: unticking and Clear both land here. */
  const [picked, setPicked] = useState<readonly SelectionRef[]>(usersAndGroup.picked);
  const basket: SelectionBasket = { picked: [...picked] };
  const counts = countsOf(basket);
  const total = picked.length;
  const thinned = total < usersAndGroup.picked.length;

  const [confirmOpen, setConfirmOpen] = useState(false);
  const run = profileConfirm(() => setConfirmOpen(false));

  /**
   * The collections loaded into the last scene's basket, by id. A set rather
   * than a running total: the panel's basket keys on `{kind, id}`, so loading
   * the same collection twice adds nothing, and this frame behaves the same.
   */
  const [loadedIds, setLoadedIds] = useState<readonly string[]>([]);
  const loadedCounts = mergeCounts(
    collections.filter((entry) => loadedIds.includes(entry.id)).map((entry) => entry.counts),
  );
  const loadedTotal = Object.values(loadedCounts).reduce((sum, n) => sum + n, 0);

  return (
    <ChapterPage id="selection" show={SHOW}>
      <Scene
        title="The Basket"
        intro="Some changes are about a cohort, not a person. Press Select above any list and tap the rows you want: in Select mode a tap ticks a row instead of opening it, and Done puts the list back. Every tick, in Users results, in a group's members, in a rule's list, lands in one basket. Select all shown adds the rows the list is showing, and Deselect shown takes only those away. The count sits beside Refresh at the top of the panel. Click it and the Selection pane lists what you ticked. This frame is live: untick a row and the count drops with it."
        outro="The basket keeps users, groups, apps, rules and policies apart, because a verb acts on a kind. Ticking a group does not tick its members; the Selection pane offers to add them when you want that."
        legend={[
          {
            text: (
              <HotLine scene="basket" n={1} {...basketScene}>
                The count is the whole basket. Hover it and the per-kind breakdown grows leftward
                over the address, never pushing Refresh out of its pixel. Untick everything and the
                control goes, rather than sitting there reading zero.
              </HotLine>
            ),
          },
          {
            text: (
              <HotLine scene="basket" n={2} {...basketScene}>
                One card per kind, titled with that kind's real count. The cross unticks one row.
                Clear empties the whole section and asks first, because nothing re-ticks it for you.
              </HotLine>
            ),
          },
        ]}
        minHeight={360}
      >
        <div className="flex flex-col gap-(--sp-gutter)">
          <Marker n={1}>
            <HotTarget scene="basket" n={1} {...basketScene}>
              <PanelTopStrip scene="building a basket">
                <SelectionSummaryButton counts={counts} total={total} onOpen={noop} />
              </PanelTopStrip>
            </HotTarget>
          </Marker>
          <Marker n={2} align="top">
            <HotTarget scene="basket" n={2} {...basketScene}>
              <SelectionPane
                basket={basket}
                counts={counts}
                query=""
                onRemove={(target) =>
                  setPicked((current) => current.filter((ref) => !sameRef(ref, target)))
                }
                onClearKind={(kind) =>
                  setPicked((current) => current.filter((ref) => ref.kind !== kind))
                }
              />
            </HotTarget>
          </Marker>
          {/* The one control here that is not the panel's, so it sits below the
              frame's own surfaces rather than inside the panel top. The row
              keeps its height whether or not the button is in it, so putting a
              person back never moves the pane above. */}
          <div className="flex min-h-7 items-center justify-end">
            {thinned ? (
              <Button variant="ghost" size="xs" onClick={() => setPicked(usersAndGroup.picked)}>
                Put them back
              </Button>
            ) : null}
          </div>
        </div>
      </Scene>

      <Scene
        title="Verbs"
        intro="The Actions pane lists the verbs that can run against this basket, each one priced from what you ticked before you start it."
        outro="The verbs come in families. Membership adds ticked users to ticked groups or takes them out. Cleanup removes deactivated, suspended and locked-out members from ticked groups. Rules turn ticked group rules on or off. Reports, on their own pane, read and never write: which members ticked groups share, MFA enrolment across them, what ticked rules hold up."
        legend={[
          {
            text: (
              <HotLine scene="verb" n={1} {...verbScene}>
                A verb names what it does to the basket and prices itself from it: four users into
                one group is four requests and four changed entities. Only the verbs that write get
                the red control.
              </HotLine>
            ),
          },
          {
            text: (
              <HotLine scene="verb" n={2} {...verbScene}>
                The same basket with the group unticked. A verb whose object is missing is never
                offered, so the pane names the kinds it is waiting for instead of showing a control
                that cannot run.
              </HotLine>
            ),
          },
        ]}
      >
        <div className="flex flex-col gap-(--sp-rung)">
          <Marker n={1} align="top">
            <HotTarget scene="verb" n={1} {...verbScene}>
              <VerbList
                verbs={[...actions, groupOverlap]}
                basket={usersAndGroup}
                counts={usersAndGroupCounts}
                onRun={noop}
                emptyIcon="bolt"
                emptyTitle="No actions yet"
                emptyDescription="None are wired yet."
              />
            </HotTarget>
          </Marker>
          <Marker n={2} align="top">
            <HotTarget scene="verb" n={2} {...verbScene}>
              <VerbList
                verbs={[turnRulesOff, groupOverlap]}
                basket={usersOnly}
                counts={usersOnlyCounts}
                onRun={noop}
                emptyIcon="bolt"
                emptyTitle="No actions yet"
                emptyDescription="None are wired yet."
              />
            </HotTarget>
          </Marker>
        </div>
      </Scene>

      <Scene
        title="Preflight"
        stageLabel="Selection, Actions"
        intro="Every run counts before it changes anything. Click Set a profile attribute and the confirm opens on what the counting found, four ticked users in, three of them changing."
        legend={[
          {
            text: (
              <HotLine scene="run" n={1} {...runScene}>
                The profile verb sets one attribute to one value on every ticked user. Press it and
                nothing is written yet: the run measures the four users first, and the confirm
                quotes those counts back to you before the button that spends them.
              </HotLine>
            ),
          },
        ]}
        outro="The confirm quotes what was measured, never a projection: how many users will change, what values get overwritten, who already holds the value and costs no write, and which group rule reads that attribute and would move people out of a group. Then the exact cost, and one sentence on whether the change can be undone: here, from History. Once confirmed, the dialog stays with the run: Run in background sends it to the activity bar, which offers Open to bring it back and Stop to end it. The outcome lists everything that did not change, grouped by why, and offers Retry only for what a stop left unsent."
        minHeight={440}
      >
        <Marker n={1} align="top">
          <HotTarget scene="run" n={1} {...runScene}>
            <VerbList
              verbs={[setProfileAttribute]}
              basket={usersOnly}
              counts={usersOnlyCounts}
              onRun={() => setConfirmOpen(true)}
              emptyIcon="bolt"
              emptyTitle="No actions yet"
              emptyDescription="None are wired yet."
            />
          </HotTarget>
        </Marker>
        {confirmOpen && <VerbRunner run={run} basket={usersOnly} />}
      </Scene>

      <Scene
        title="Saved Cohorts"
        intro="Save as collection names the basket and keeps it for this org. The Collections pane lists what you saved, newest first."
        legend={[
          {
            text: (
              <HotLine scene="keep" n={1} {...keepScene}>
                The count above is the basket, and Load is what grows it. Load the same collection
                twice and the count stays where it is, because the basket keys on the entity, not on
                the click.
              </HotLine>
            ),
          },
          {
            text: (
              <HotLine scene="keep" n={2} {...keepScene}>
                A row says what the collection holds by kind and the day you saved it. Load ticks
                all of it again, on top of whatever is already in the basket.
              </HotLine>
            ),
          },
        ]}
        outro="Collections live in this browser, for this org. A row is an id, so loading one later finds those same entities again. A user saved without a name costs one request to name again, and the pane says how many before it spends them."
      >
        {/* TODO(frame): CollectionsSection and SaveCollectionModal both import
            selection/collectionStore, which reads chrome.storage, so the rows are
            handed to the same shared primitives the section uses. */}
        <div className="flex flex-col gap-(--sp-gutter)">
          <Marker n={1}>
            <HotTarget scene="keep" n={1} {...keepScene}>
              <PanelTopStrip scene="keeping a collection">
                <SelectionSummaryButton counts={loadedCounts} total={loadedTotal} onOpen={noop} />
              </PanelTopStrip>
            </HotTarget>
          </Marker>
          <Marker n={2} align="top">
            <HotTarget scene="keep" n={2} {...keepScene}>
              <SavedCollections count={collections.length}>
                <div className="space-y-(--sp-inline)">
                  {collections.map((collection) => (
                    <div key={collection.id} data-testid="guide-collection">
                      <ListRow density="compact">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-sm font-semibold text-neutral-900">
                              {collection.name}
                            </span>
                            <span className="text-xs text-neutral-500">
                              {summarise(collection.counts)} · Saved{' '}
                              {formatDateShort(collection.savedAt)}
                            </span>
                          </span>
                          <Button
                            variant="secondary"
                            size="xs"
                            ariaLabel={`Load ${collection.name}`}
                            onClick={() =>
                              setLoadedIds((current) =>
                                current.includes(collection.id)
                                  ? current
                                  : [...current, collection.id],
                              )
                            }
                          >
                            Load
                          </Button>
                        </div>
                      </ListRow>
                    </div>
                  ))}
                </div>
              </SavedCollections>
            </HotTarget>
          </Marker>
        </div>
      </Scene>
    </ChapterPage>
  );
};

export default SelectionChapter;
