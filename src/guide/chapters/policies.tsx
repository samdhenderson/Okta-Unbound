/**
 * @module guide/chapters/policies
 * @description The Policies chapter: what sign-in requires, and for whom.
 *
 * @remarks
 * - The show runs the tab's whole story in three poses: the count line states how many policies
 *   loaded while the rows land, the first policy's rung opens and its rules cascade in, then the
 *   list gives way to the refusal the tab shows when your admin role cannot read policies at
 *   all. Every pose is the same row, rung and empty state the reader scenes use, fed the same
 *   fixtures.
 * - Three reader scenes follow: the list of app authentication policies, the rung a row opens
 *   with that policy's rules in the order Okta evaluates them, and the state the tab shows when
 *   Okta refuses the read.
 * - The rows are the real `PolicyCard`, which fetches nothing: a click opens the rung. The rung
 *   reads its rules through the entity cache in the panel, which the frame rule forbids, so the
 *   guide composes it from the same identity builder and the real `PolicyRulesList`, fed
 *   fixtures.
 * - What the stage draws is what `PoliciesListPanel` draws, and nothing else: the rows sit
 *   straight on the panel's canvas under a `ListCountRow`, and the refusal is the bare
 *   `EmptyState` that rung hands to `ScrollableList`. The only borders in the frame are ones the
 *   panel has of its own.
 * - Below the show, motion is all response: a card presses and lifts under the pointer, its
 *   rules rise in once the disclosure has opened, and a legend line lights together with the
 *   element it explains when either is hovered or the element takes focus. Nothing in a reader
 *   scene moves on its own, and nothing a marker points at changes position. The shell owns the
 *   arrival sequence.
 *
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import { ListCountRow } from '../../sidepanel/components/shared';
import PolicyCard from '../../sidepanel/components/policies/PolicyCard';
import { CARD_STACK, noop, policies, twoFactors } from './policies/fixtures';
import { CountedPolicies, GuidePolicyRung, RefusedState } from './policies/frames';
import { HotLine, HotTarget } from './policies/hot';
import { useHotSpot } from './policies/useHotSpot';

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Three poses: the count line counts up while the rows land one at a
 * time, the first policy's rung opens and its rules cascade in, then the list
 * gives way to the refusal. The floor is fixed so the frame never moves
 * between poses; the last pose is the still.
 *
 * The stage is `inert`, so the rows go nowhere: the beat decides which pose
 * is on stage.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Policies',
  minHeight: 560,
  beats: [
    {
      caption: 'Every app authentication policy in your org, in the order Okta reads them.',
      hold: 4,
    },
    {
      caption: 'Open Any two factors and its rung lists its three rules, top one tried first.',
      hold: 5,
    },
    {
      caption:
        'When your role cannot read policies, the tab says Okta refused, not that the org is empty.',
    },
  ],
  render: (beat) =>
    beat === 0 ? (
      <div key="list">
        <CountedPolicies total={policies.length} />
        <Assemble className={CARD_STACK}>
          {policies.map((fixture) => (
            <PolicyCard key={fixture.policy.id} policy={fixture.policy} onOpen={noop} />
          ))}
        </Assemble>
      </div>
    ) : beat === 1 ? (
      <Assemble key="rung">
        <GuidePolicyRung fixture={twoFactors} cascade />
      </Assemble>
    ) : (
      <Assemble key="refused">
        <RefusedState />
      </Assemble>
    ),
};

/* ------------------------------------------------------------------------ */
/* The chapter                                                               */
/* ------------------------------------------------------------------------ */

const PoliciesChapter: React.FC = () => {
  // The rung scene shows whichever row the reader last opened.
  const [open, setOpen] = useState<string>(twoFactors.policy.id);
  const opened = policies.find((fixture) => fixture.policy.id === open) ?? twoFactors;
  const list = useHotSpot();
  const rung = useHotSpot();
  const refused = useHotSpot();

  return (
    <ChapterPage id="policies" show={SHOW}>
      <Scene
        title="Policy List"
        intro="An app authentication policy decides what a sign-in to an app has to pass, and its rules decide who gets which requirement. The Policies tab lists every one in your org and lets you open each to read its rules. It reads; it does not edit. Each policy is a row: its name, whether it is active, and the priority Okta reads it at. The line above the rows says how many loaded. Click a row to open that policy's page, below."
        legend={[
          {
            text: (
              <HotLine scene="list" n={1} {...list}>
                Any two factors is the policy most apps here sit behind. Click it, or any row, and
                its page opens with its rules.
              </HotLine>
            ),
          },
          {
            text: (
              <HotLine scene="list" n={2} {...list}>
                Legacy VPN is switched off and keeps its place in the list with a grey Inactive
                badge, so a policy someone turned off is never mistaken for one that was deleted.
              </HotLine>
            ),
          },
          {
            text: (
              <HotLine scene="list" n={3} {...list}>
                Default Policy carries a System badge because Okta manages it, and the last priority
                because every app that names no other policy signs in under it.
              </HotLine>
            ),
          },
        ]}
        minHeight={320}
      >
        <div>
          <ListCountRow shown={policies.length} of={policies.length} />
          <div className={CARD_STACK}>
            {policies.map((fixture, index) => (
              <Marker key={fixture.policy.id} n={index + 1} align="top">
                <HotTarget scene="list" n={index + 1} lift {...list}>
                  <PolicyCard policy={fixture.policy} onOpen={setOpen} />
                </HotTarget>
              </Marker>
            ))}
          </div>
        </div>
      </Scene>

      <Scene
        title="A Policy's Page"
        intro={`This is the page a row opens, here for ${opened.policy.name ?? opened.policy.id}. The header states the policy: whether it is active, what kind it is, its priority and when it was made. The body is its rules.`}
        legend={[
          {
            text: (
              <HotLine scene="rung" n={1} {...rung}>
                The rules read in the order Okta tries them. The first rule that matches a person
                wins, which leaves Catch-all Rule at the bottom taking whoever is left.
              </HotLine>
            ),
          },
        ]}
        outro="A rule row shows its priority, its name, and whether it is on. What the rule checks and what it then demands (the device, the factors, how long the session lasts) is not on the page yet."
      >
        <Marker n={1} align="top">
          <HotTarget scene="rung" n={1} {...rung}>
            <GuidePolicyRung fixture={opened} />
          </HotTarget>
        </Marker>
      </Scene>

      <Scene
        title="Refused Reads"
        intro="Reading policies takes an admin role that can read them. When yours cannot, the tab says so instead of showing you an empty list."
        legend={[
          {
            text: (
              <HotLine scene="refused" n={1} {...refused}>
                Okta answered the read with a refusal, so the panel reports that rather than
                claiming your org has no policies. Check again reruns the read, which is the only
                way to find out that your role has widened.
              </HotLine>
            ),
          },
        ]}
      >
        <Marker n={1}>
          <HotTarget scene="refused" n={1} {...refused}>
            <RefusedState />
          </HotTarget>
        </Marker>
      </Scene>
    </ChapterPage>
  );
};

export default PoliciesChapter;
