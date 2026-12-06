/**
 * @module guide/chapters/groups
 * @description The Groups chapter: who is in a group, and why.
 *
 * @remarks
 * - The show runs the chapter's arc in two poses: three rows land, and a row opens its group
 *   onto Members, where the source bar wipes in while its pills and the rule they are
 *   attributed to count one split together. Every pose is the same leaf component the reader
 *   scenes use, fed the same fixtures; a beat only changes which props are live.
 * - Six scenes: the list, where a group's members came from, the verbs on the detail rung, and
 *   the three that read the population's health (`parts/groupHealth`). Each scene is a real
 *   leaf component fed fixtures from the demo org, under the frame rule (`docs/guide.md`):
 *   nothing here, or anything it imports, reaches the API, storage, or `chrome`.
 * - One scene keeps a frame, Verbs, because Add opens a `Modal` and a modal needs a box to be
 *   centred in (`Stage`). The rest stand bare on the page. `Add` opens its dialog inside the
 *   frame, and handlers that would write go to a `noop`.
 * - Two of the panel's own wrappers cannot be framed, so their pure parts are composed here
 *   instead. `GroupListItem` subscribes to the member-source cache, so the list rows are its
 *   own pieces (`ListRow` and the signal line) fed a static breakdown. `GroupActionBar` reaches
 *   `chrome.storage` through the undo ledger, so the verbs are the same descriptors handed to
 *   the shared `ActionBar`.
 * - Every surface is the one the panel draws at that spot, down to its chrome. The list rows
 *   sit straight on the canvas, `--sp-rung` apart, as `GroupsListPanel` stacks them. The source
 *   readout is the Members tab's filter drawer card (`MemberFilterDrawer`): one white card, a
 *   `Source` heading, `MemberSourceFilterBar` for the split, and `MemberSourceNotes` for this
 *   group's commentary under it, both on the card itself.
 * - Each scene ties its markers to their legend rows: hovering (or tabbing into) a marked
 *   element tints its sentence and halos its dot, and hovering the sentence rings the element.
 *   The tie is local state in this file, so the shell's `Marker` and `Legend` contracts stay as
 *   they are. Nothing moves: a ring and a tint on the instant duration, and the dot keeps its
 *   place.
 *
 * @see docs/guide.md
 */
import React from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import { BulkFixScene, MfaCoverageScene, ProfileHealthScene } from './parts/groupHealth';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import MemberSourceNotes from '../../sidepanel/components/groups/detail/MemberSourceNotes';
import { engineeringSplit, listRows, noop } from './groups/fixtures';
import { HotScope, HotTarget, HotText } from './groups/hot';
import { GroupRow } from './groups/GroupRow';
import { CountedMembers, SOURCE_CARD_BLED, SourceBar } from './groups/SourceCard';
import { Verbs } from './groups/Verbs';

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * The stage for every beat. Beat 0 is the list: the rows land one at a time.
 * Beat 1 is the group opened onto Members, the pane a group lands on: its source card
 * lands, and the bar wipes in over a tell while its pills and the rule they
 * are attributed to count the same split together.
 */
const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  if (beat === 0) {
    return (
      <Assemble className="flex flex-col gap-(--sp-rung)">
        {listRows.map(({ group, breakdown }) => (
          <GroupRow key={group.id} group={group} breakdown={breakdown} />
        ))}
      </Assemble>
    );
  }
  return (
    <Assemble>
      <CountedMembers />
    </Assemble>
  );
};

/**
 * The beats. Holds are multiples of `--dur-tell`: the rows are read in three
 * before the source card lands and stays. The
 * floor clears the tallest pose, so the frame never moves between beats.
 *
 * Each caption names what this pose put on screen and nothing the fixtures do
 * not carry.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Groups',
  minHeight: 520,
  beats: [
    {
      caption: 'Three groups, one row each: the member count, where they came from, the rules.',
      hold: 3,
    },
    {
      caption:
        'Members draws the split as one pill per source, and names the rule those members are attributed to.',
    },
  ],
  render: (beat) => <ShowStage beat={beat} />,
};

/* ------------------------------------------------------------------------ */
/* The verbs scene                                                           */
/* ------------------------------------------------------------------------ */

const GroupsChapter: React.FC = () => {
  return (
    <ChapterPage id="groups" show={SHOW}>
      <HotScope>
        <Scene
          title="The List"
          intro="A group is a list of people and a reason for each of them. The Groups tab gives you the list first, then the reason. Every row carries the same line: the exact member count Okta returns with the list, where those members came from, and the rules involved. Click a row to open the group."
          legend={[
            {
              text: (
                <HotText n={1}>
                  Engineering - All is fed by a rule and has been analyzed, so the row keeps the
                  split: how many members the rule accounts for, and how many were added by hand.
                </HotText>
              ),
            },
            {
              text: (
                <HotText n={2}>
                  Salesforce - Sales Users is an app group. The chip names the app that owns the
                  roster, and Okta mirrors it.
                </HotText>
              ),
            },
            {
              text: (
                <HotText n={3}>
                  On-Call - Engineering has not been analyzed. The row says so rather than guessing
                  a split, because the answer costs one read of every member.
                </HotText>
              ),
            },
          ]}
        >
          <div className="flex flex-col gap-(--sp-rung)">
            {listRows.map(({ group, breakdown }, index) => (
              <Marker key={group.id} n={index + 1} align="top">
                <HotTarget n={index + 1}>
                  <GroupRow group={group} breakdown={breakdown} />
                </HotTarget>
              </Marker>
            ))}
          </div>
        </Scene>
      </HotScope>

      <HotScope>
        <Scene
          title="Member Sources"
          intro="Click a row to open the group: it lands on Members, which opens on its source card: the split as a bar, a pill for each source that narrows the roster to it, and the rule those members are attributed to."
          legend={[
            {
              text: (
                <HotText n={1}>
                  Every number the bar encodes is printed on a pill beside it, so nothing here is
                  only a colour. Press one in the panel and the roster below narrows to that source;
                  All puts everyone back.
                </HotText>
              ),
            },
            {
              text: (
                <HotText n={2}>
                  The rule those members are attributed to, how many it accounts for, and a chip
                  saying whether Okta reported the attribution or the panel worked it out. Click the
                  row to open that rule in the Rules tab.
                </HotText>
              ),
            },
          ]}
        >
          {/*
            One card, as the Members tab draws it: the filter bar and this
            group's notes sit on the card itself, each rule row carrying only
            the border it draws for itself. The card's side padding moves onto
            its blocks, so a marked block starts at the card's edge and its dot
            lands in the stage's gutter instead of on the card.
          */}
          <div className={SOURCE_CARD_BLED}>
            <div className="space-y-3">
              <h4 className="px-(--sp-card) text-xs font-medium text-neutral-600">Source</h4>
              <Marker n={1} align="top">
                <HotTarget n={1}>
                  <div className="px-(--sp-card)">
                    <SourceBar split={engineeringSplit} />
                  </div>
                </HotTarget>
              </Marker>
              <Marker n={2} align="top">
                <HotTarget n={2}>
                  <div className="px-(--sp-card)">
                    <MemberSourceNotes breakdown={engineeringSplit} onNavigateToRule={noop} />
                  </div>
                </HotTarget>
              </Marker>
            </div>
          </div>
        </Scene>
      </HotScope>

      <HotScope>
        <Scene
          title="Verbs"
          stageLabel="Groups, detail"
          intro="The strip under the header holds every verb whose object is the whole group. Click Add to open its dialog."
          legend={[
            {
              text: (
                <HotText n={1}>
                  Add is the primary verb: it writes, and removing the member undoes it, so it asks
                  nothing more than the dialog. Compare and Check user stay in the row because they
                  only read. More holds Export members, which hands the job to the Export tab, and
                  Create feeding rule, which states beside its button what a rule leaves behind when
                  you delete it, then opens the rule builder on a new rule for this group.
                </HotText>
              ),
            },
          ]}
          outro="Add searches your org for a person and writes the membership when you confirm. Compare picks a second group and opens the comparison: who is in both, who is in only one, and which rules explain the difference."
          minHeight={420}
        >
          <Verbs />
        </Scene>
      </HotScope>

      <MfaCoverageScene />

      <ProfileHealthScene />

      <BulkFixScene />
    </ChapterPage>
  );
};

export default GroupsChapter;
