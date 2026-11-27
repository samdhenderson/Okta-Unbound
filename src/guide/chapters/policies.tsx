/**
 * @module guide/chapters/policies
 * @description The Policies chapter: what sign-in requires, and for whom.
 *
 * The show runs the tab's whole story in three poses: the count line states
 * how many policies loaded while the rows land, the first policy's rung opens
 * and its rules cascade in, then the list gives way to the refusal the tab
 * shows when your admin role cannot read policies at all. Every pose is the
 * same row, rung and empty state the reader scenes use, fed the same fixtures.
 *
 * Three reader scenes follow: the list of app authentication policies, the
 * rung a row opens with that policy's rules in the order Okta evaluates them,
 * and the state the tab shows when Okta refuses the read.
 *
 * The rows are the real `PolicyCard`, which fetches nothing: a click opens the
 * rung (ADR-0024). The rung reads its rules through the entity cache in the
 * panel, which the frame rule forbids, so the guide composes it from the same
 * identity builder and the real `PolicyRulesList`, fed fixtures.
 *
 * What the stage draws is what `PoliciesListPanel` draws, and nothing else:
 * the rows sit straight on the panel's canvas under a `ListCountRow`, and the
 * refusal is the bare `EmptyState` that rung hands to `ScrollableList`. The
 * only borders in the frame are ones the panel has of its own, so the guide
 * cannot promise chrome the tab does not draw.
 *
 * Below the show, motion is all response: a card presses and lifts under the
 * pointer, its rules rise in once the disclosure has opened, and a legend
 * line lights together with the element it explains when either is hovered
 * or the element takes focus. Nothing in a reader scene moves on its own, and
 * nothing a marker points at changes position. The shell owns the arrival
 * sequence.
 */
import React, { useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import {
  DetailSection,
  EmptyState,
  EntityIdentity,
  ListCountRow,
} from '../../sidepanel/components/shared';
import PolicyCard from '../../sidepanel/components/policies/PolicyCard';
import PolicyRulesList from '../../sidepanel/components/policies/PolicyRulesList';
import { policyIdentity } from '../../sidepanel/components/policies/policyIdentity';
import { useCountUp } from '../../sidepanel/hooks/useCountUp';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../shared/schemas/okta';

/** One policy and the rules Okta would list for it. */
interface PolicyFixture {
  policy: OktaPolicyListItem;
  rules: OktaPolicyRule[];
}

/** The policy most of the demo org's apps sit behind. */
const twoFactors: PolicyFixture = {
  policy: {
    id: 'rstFAKE000000000001',
    name: 'Any two factors',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 1,
    description: 'Requires two factors for high-risk applications',
    system: false,
  },
  rules: [
    { id: '0prFAKE000000000011', name: 'Trusted device, no prompt', status: 'ACTIVE', priority: 1 },
    {
      id: '0prFAKE000000000012',
      name: 'Contractors: prompt every time',
      status: 'ACTIVE',
      priority: 2,
    },
    {
      id: '0prFAKE000000000013',
      name: 'Catch-all Rule',
      status: 'ACTIVE',
      priority: 3,
      system: true,
    },
  ],
};

/** A policy someone switched off. It stays in the list so you can see it is off. */
const legacyVpn: PolicyFixture = {
  policy: {
    id: 'rstFAKE000000000002',
    name: 'Legacy VPN',
    status: 'INACTIVE',
    type: 'ACCESS_POLICY',
    priority: 2,
    description: 'Password only, for the appliance that is being retired',
    system: false,
  },
  rules: [
    {
      id: '0prFAKE000000000021',
      name: 'Catch-all Rule',
      status: 'ACTIVE',
      priority: 1,
      system: true,
    },
  ],
};

/** Okta's own default. Every app that names no other policy lands here. */
const defaultPolicy: PolicyFixture = {
  policy: {
    id: 'rstFAKE000000000003',
    name: 'Default Policy',
    status: 'ACTIVE',
    type: 'ACCESS_POLICY',
    priority: 99,
    system: true,
  },
  rules: [
    {
      id: '0prFAKE000000000031',
      name: 'Catch-all Rule',
      status: 'ACTIVE',
      priority: 1,
      system: true,
    },
  ],
};

const policies = [twoFactors, legacyVpn, defaultPolicy];

const noop = () => {};

/**
 * The gap between cards, the token `PoliciesListPanel` stacks its cards on.
 * Written here rather than guessed, so the frame's rhythm moves when the
 * panel's does.
 */
const CARD_STACK = 'flex flex-col gap-(--sp-rung)';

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
 * The reader's end of the tie between a marker and its legend line.
 *
 * Both sides read the same `hot` value and set it on hover; the marked element
 * also sets it on focus, so tabbing to a card's toggle lights its line. The
 * tint is a colour change only, over `--dur-instant`: the legend line's
 * padding is constant, so the text never shifts, and the element's ring is a
 * shadow, so the thing a marker points at stays exactly where it was.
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
   * Hover shadow for a target the reader can act on. A card that opens takes
   * it; a static state does not, since a lift promises a click.
   */
  lift?: boolean;
}

/**
 * The element a marker points at, wrapped so it can light its legend line.
 * The wrapper carries the lift rather than the card: `ListRow` clips its
 * body's disclosure with `overflow-hidden`, which would clip a shadow too.
 */
const HotTarget: React.FC<HotTargetProps> = ({ scene, n, hot, onHot, lift, children }) => {
  const spot: HotSpot = `${scene}:${n}`;
  const lit = hot === spot;
  return (
    <div
      className={`rounded-md ring-primary-highlight transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-lit:ring-2 ${lift ? 'lift' : ''}`}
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
      data-spot={spot}
      data-lit={lit || undefined}
      onPointerEnter={() => onHot(spot)}
      onPointerLeave={() => onHot(null)}
    >
      {children}
    </span>
  );
};

interface GuidePolicyRungProps {
  /** The policy and its rules, both static. */
  fixture: PolicyFixture;
  /**
   * On the show's stage the rules land one at a time; the reader scene leaves
   * this off.
   */
  cascade?: boolean;
}

/**
 * The policy rung as the panel draws it, minus the fetch: the header's facts
 * from the same `policyIdentity` builder the tab hands `PageHeader`, then the
 * real rules list in the rung's Rules section. The real `PolicyDetailView`
 * reads its rules through the entity cache, which the frame rule forbids, so
 * the rules are handed in as fixtures; everything else is the panel's own.
 */
const GuidePolicyRung: React.FC<GuidePolicyRungProps> = ({ fixture, cascade }) => {
  const { policy, rules } = fixture;
  const list = <PolicyRulesList rules={rules} isLoading={false} failure={null} />;
  return (
    <div className="space-y-(--sp-rung)">
      <EntityIdentity rows={policyIdentity(policy).rows} layout="facts" />
      {policy.description && (
        <DetailSection title="About">
          <p className="text-sm text-neutral-700">{policy.description}</p>
        </DetailSection>
      )}
      <DetailSection
        title="Rules"
        description="Okta evaluates these in priority order; the first that matches applies."
      >
        {cascade ? <Assemble selector="ul > li">{list}</Assemble> : list}
      </DetailSection>
    </div>
  );
};

/**
 * The tab when Okta refuses the read, as the panel draws it: the bare
 * `EmptyState` on the canvas, which is what `PoliciesListPanel` hands to
 * `ScrollableList` for this case. No card around it, because the tab puts none
 * there. The show's last pose and the second reader scene are this one
 * component, so the two cannot drift apart.
 */
const RefusedState: React.FC = () => (
  <EmptyState
    icon="shield"
    title="Policies are not readable by this admin role"
    description="Okta refused the read. An admin role with policy read access can list app authentication policies; this one cannot, so the panel has nothing to show."
    actions={[{ label: 'Check again', onClick: noop, variant: 'secondary' }]}
  />
);

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * The count line the tab states above its cards, counting to the number of
 * policies as they land. Both figures come from the same count, so the line
 * can never say it is showing more policies than it loaded. The row owns the
 * gap below it, which is why the card stack under it carries no top margin.
 */
const CountedPolicies: React.FC<{ total: number }> = ({ total }) => {
  const { value } = useCountUp(total);
  return <ListCountRow shown={value} of={value} />;
};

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
