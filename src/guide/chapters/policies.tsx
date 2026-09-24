/**
 * @module guide/chapters/policies
 * @description The Policies chapter: what sign-in requires, and for whom.
 *
 * The show runs the tab's whole story in three poses: the count line states
 * how many policies loaded while the cards land closed, the first card opens
 * and its rules cascade in, then the list gives way to the refusal the tab
 * shows when your admin role cannot read policies at all. Every pose is the
 * same card, the same count row and the same empty state the reader scenes
 * use, fed the same fixtures.
 *
 * Two reader scenes follow. The first is the list of app authentication
 * policies with one card open, so a reader can see a policy's rules in the
 * order Okta evaluates them. The second is the state the tab shows when Okta
 * refuses the read, because whether you can see policies at all depends on
 * your admin role.
 *
 * The real `PolicyCard` fetches its rules through the entity cache, which the
 * frame rule forbids, so the card here is the same header rebuilt from the
 * shared primitives the real one uses, with the real `PolicyRulesList` inside
 * it and the rules handed in as fixtures. The disclosure state lives here, so
 * the cards open and close the way they do in the panel.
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
import React, { useId, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import {
  CopyableId,
  EmptyState,
  Eyebrow,
  IconButton,
  ListCountRow,
  ListRow,
  StretchedButton,
} from '../../sidepanel/components/shared';
import Icon from '../../sidepanel/components/shared/Icon';
import PolicyRulesList from '../../sidepanel/components/policies/PolicyRulesList';
import {
  policyStatusClasses,
  policyStatusLabel,
} from '../../sidepanel/components/policies/policyStatus';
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

interface GuidePolicyCardProps {
  /** The policy and its rules, both static. */
  fixture: PolicyFixture;
  /** Whether the rules are showing. */
  expanded: boolean;
  /** Open or close the card. */
  onToggle: (policyId: string) => void;
  /**
   * On the show's stage the rules land one at a time as the disclosure opens,
   * instead of the block rising as one; the reader scene leaves this off.
   */
  cascade?: boolean;
}

/**
 * The policy card as the panel draws it, minus the fetch: the same header, the
 * same disclosure, the real rules list underneath, and the policy id on the
 * line below them with its copy control.
 *
 * The header carries the depress (`.press-subtle`), on the header rather than
 * the card so an open card's rules stay still while its header is pressed; the
 * hover lift sits on the wrapper outside (`HotTarget`). The rules block
 * is keyed on `expanded`, so each opening mounts it afresh and it rises in a
 * beat after the disclosure has started to open; closing leaves it in place
 * for the disclosure to clip. Both delays scale with `--guide-motion`, which
 * `guide.css` zeroes under reduced motion. With `cascade` the block does not
 * rise; each rule row lands on its own instead.
 *
 * The one thing the panel's card has that this one does not is the selection
 * checkbox, and the panel drops it the same way: no `onToggleSelect` means no
 * checkbox, so the guide shows a tick target it cannot run a verb on.
 */
const GuidePolicyCard: React.FC<GuidePolicyCardProps> = ({
  fixture,
  expanded,
  onToggle,
  cascade,
}) => {
  const { policy, rules } = fixture;
  const rulesId = useId();
  const nameId = useId();
  const name = policy.name ?? policy.id;
  const badge = 'rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs';

  return (
    <ListRow
      density="comfortable"
      headerClassName="press-subtle"
      body={
        <div id={rulesId} className="disclose" data-open={expanded} inert={!expanded || undefined}>
          <div>
            <div
              key={String(expanded)}
              className={`space-y-3 border-t border-neutral-100 bg-neutral-50 px-4 pb-4 pt-3 ${expanded && !cascade ? 'animate-rise-in' : ''}`}
              style={
                expanded && !cascade
                  ? { animationDelay: 'calc(var(--dur-quick) * var(--guide-motion, 1))' }
                  : undefined
              }
            >
              <Eyebrow as="div">Rules</Eyebrow>
              {cascade && expanded ? (
                <Assemble selector="ul > li">
                  <PolicyRulesList rules={rules} isLoading={false} error={null} />
                </Assemble>
              ) : (
                <PolicyRulesList rules={rules} isLoading={false} error={null} />
              )}
              {/*
                The id line the real card closes its disclosure with: several
                cards can be open at once and two policies can share a display
                name, so the copy control names the id it takes.
              */}
              <div className="flex min-w-0 items-center gap-1 border-t border-neutral-200 pt-2 text-xs text-neutral-600">
                <span className="shrink-0 font-semibold">Policy ID:</span>
                <CopyableId value={policy.id} label={`Copy policy id for ${name} (${policy.id})`} />
              </div>
            </div>
          </div>
        </div>
      }
    >
      {/*
        The header is the click target, as in the real card: a sibling overlay
        rather than a handler on the wrapper, so the trailing button's click does
        not bubble into a second toggle. `relative` scopes the overlay to the
        header; the button sits above it with `z-10`.
      */}
      <div className="relative flex items-start justify-between gap-4">
        <StretchedButton
          label={expanded ? 'Hide rules' : 'Show rules'}
          describedBy={nameId}
          onClick={() => onToggle(policy.id)}
        />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-(--sp-inline)">
            <h3 id={nameId} className="text-sm font-semibold text-neutral-900">
              {name}
            </h3>
            <span
              className={`rounded-md border px-2 py-0.5 text-xs font-medium ${policyStatusClasses(policy.status)}`}
            >
              {policyStatusLabel(policy.status)}
            </span>
            {policy.system && (
              <span className={`${badge} font-medium text-neutral-600`}>System</span>
            )}
            {policy.priority != null && (
              <span className={`${badge} font-mono text-neutral-600`}>
                Priority {policy.priority}
              </span>
            )}
          </div>
          {policy.description && (
            <p className="truncate text-xs text-neutral-600">{policy.description}</p>
          )}
        </div>
        <IconButton
          label={expanded ? `Hide rules for ${name}` : `Show rules for ${name}`}
          variant="ghost"
          size="md"
          expanded={expanded}
          controls={rulesId}
          className="relative z-10 shrink-0"
          onClick={() => onToggle(policy.id)}
        >
          <Icon
            type="chevron-right"
            size="sm"
            className={`transition-transform duration-(--dur-instant) ${expanded ? 'rotate-90' : ''}`}
          />
        </IconButton>
      </div>
    </ListRow>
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
 * Three poses: the count line counts up while the closed cards land one at a
 * time, the first card opens and its rules cascade in behind the disclosure,
 * then the list gives way to the refusal. The floor is the measured height of
 * the open list, 552px in the reader's frame and no taller on the wider lit
 * stage, so the frame never moves between poses; the last pose is the still.
 *
 * The stage is `inert`, so the cards' toggles go nowhere: the beat decides
 * which card is open.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Policies',
  minHeight: 560,
  beats: [
    {
      caption: 'Every app authentication policy in your org, in the order Okta reads them.',
      hold: 4,
    },
    { caption: 'Open Any two factors and its three rules appear, top one tried first.', hold: 5 },
    {
      caption:
        'When your role cannot read policies, the tab says Okta refused, not that the org is empty.',
    },
  ],
  render: (beat) =>
    beat < 2 ? (
      <div key="list">
        <CountedPolicies total={policies.length} />
        <Assemble className={CARD_STACK}>
          {policies.map((fixture) => (
            <GuidePolicyCard
              key={fixture.policy.id}
              fixture={fixture}
              expanded={beat >= 1 && fixture.policy.id === twoFactors.policy.id}
              onToggle={noop}
              cascade
            />
          ))}
        </Assemble>
      </div>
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
  const [open, setOpen] = useState<string | null>(twoFactors.policy.id);
  const toggle = (policyId: string) =>
    setOpen((current) => (current === policyId ? null : policyId));
  const list = useHotSpot();
  const refused = useHotSpot();

  return (
    <ChapterPage id="policies" show={SHOW}>
      <Scene
        title="Policy Cards"
        intro="An app authentication policy decides what a sign-in to an app has to pass, and its rules decide who gets which requirement. The Policies tab lists every one in your org and lets you open each to read its rules. It reads; it does not edit. Each policy is a card: its name, whether it is active, and the priority Okta reads it at. The line above the cards says how many loaded. Click a card to open its rules, and click it again to close them."
        legend={[
          {
            text: (
              <HotLine scene="list" n={1} {...list}>
                Any two factors is open, so you can read its three rules in the order Okta tries
                them. The first rule that matches a person wins, which leaves Catch-all Rule at the
                bottom taking whoever is left.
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
        outro="A rule row shows its priority, its name, and whether it is on. What the rule checks and what it then demands (the device, the factors, how long the session lasts) is not on the card yet. That is what a deeper Policies tab would add, if it is built."
        minHeight={320}
      >
        <div>
          <ListCountRow shown={policies.length} of={policies.length} />
          <div className={CARD_STACK}>
            {policies.map((fixture, index) => (
              <Marker key={fixture.policy.id} n={index + 1} align="top">
                <HotTarget scene="list" n={index + 1} lift {...list}>
                  <GuidePolicyCard
                    fixture={fixture}
                    expanded={open === fixture.policy.id}
                    onToggle={toggle}
                  />
                </HotTarget>
              </Marker>
            ))}
          </div>
        </div>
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
