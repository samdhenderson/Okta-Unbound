/**
 * @module guide/chapters/groups
 * @description The Groups chapter: who is in a group, and why.
 *
 * The show runs the chapter's arc in four poses: three rows land, Engineering
 * opens its preview, the Overview tiles rise in its place one at a time, and
 * the source bar wipes in while its pills and the rule they are attributed to
 * count one split together. Every pose is the same leaf component the reader
 * scenes below use, fed the same fixtures; a beat only changes which props are
 * live.
 *
 * Seven scenes: the list, a group's Overview tiles, where its members came
 * from, the verbs on the detail rung, and then the three that read the
 * population's health (`parts/groupHealth`), which were a chapter of their own
 * until the contents went flat. Each scene is a real leaf component fed
 * fixtures from the demo org, under the frame rule (`docs/guide.md`): nothing
 * here, or anything it imports, reaches the API, storage, or `chrome`.
 *
 * One scene keeps a frame, Verbs, because Add opens a `Modal` and a modal
 * needs a box to be centred in (`Stage`). The rest stand bare on the page.
 *
 * Two of the panel's own wrappers cannot be framed, so their pure parts are
 * composed here instead. `GroupListItem` subscribes to the member-source
 * cache, so the list rows are its own pieces (`ListRow`, the signal line, the
 * preview) fed a static breakdown. `GroupActionBar` reaches `chrome.storage`
 * through the undo ledger, so the verbs are the same descriptors handed to
 * the shared `ActionBar`.
 *
 * Every surface here is the one the panel draws at that spot, down to its
 * chrome. The list rows sit straight on the canvas, `--sp-rung` apart, as
 * `GroupsListPanel` stacks them. The source readout is the Members tab's
 * filter drawer card (`MemberFilterDrawer`): one white card, a `Source`
 * heading, `MemberSourceFilterBar` for the split, and `MemberSourceNotes` for
 * this group's commentary under it, both on the card itself. Nothing here adds
 * a box the panel does not have, and nothing here draws a readout the panel
 * draws somewhere else.
 *
 * Poke-able: the chevron opens a row's preview and `Add` opens its dialog
 * inside the frame. Handlers that would write go to a `noop`.
 *
 * Each scene ties its markers to their legend rows: hovering (or tabbing into)
 * a marked element tints its sentence and halos its dot, and hovering the
 * sentence rings the element. The tie is local state in this file, so the
 * shell's `Marker` and `Legend` contracts stay as they are. Nothing in it
 * moves: a ring and a tint on the instant duration, and the dot keeps its
 * place.
 */
import React, { createContext, useContext, useMemo, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import { BulkFixScene, MfaCoverageScene, ProfileHealthScene } from './parts/groupHealth';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import {
  ActionBar,
  Button,
  Eyebrow,
  IconButton,
  ListRow,
  type ActionDescriptor,
} from '../../sidepanel/components/shared';
import Icon from '../../sidepanel/components/shared/Icon';
import GroupListItemSignal from '../../sidepanel/components/groups/GroupListItemSignal';
import GroupListItemDetails from '../../sidepanel/components/groups/GroupListItemDetails';
import GroupOverviewPane from '../../sidepanel/components/groups/detail/GroupOverviewPane';
import MemberSourceNotes from '../../sidepanel/components/groups/detail/MemberSourceNotes';
import MemberSourceFilterBar from '../../sidepanel/components/members/MemberSourceFilterBar';
import {
  toMemberSourceSegments,
  type MemberSourceBucket,
} from '../../sidepanel/components/groups/memberSourceBuckets';
import AddGroupMemberModal from '../../sidepanel/components/groups/detail/AddGroupMemberModal';
import { summarizeGroupRow } from '../../sidepanel/components/groups/groupSourceSummary';
import { toGroupSummary } from '../../sidepanel/components/groups/groupSummary';
import { annotateGroupsWithRuleCounts } from '../../shared/rules/groupRuleIndex';
import type { GroupSummary, OktaUser } from '../../shared/types';
import type { MemberSourceBreakdown } from '../../shared/membership/groupSource';
import {
  DEMO_HERO_GROUP_ID,
  currentGroups,
  demoAppGroups,
  demoRules,
} from '../../sidepanel/demo/snapshot';
import { GROUP } from '../../sidepanel/demo/memberships';
import { fakeId } from '../../sidepanel/demo/org';
import { demoUsers } from '../../sidepanel/demo/users';
import { userDisplayName } from '../../shared/utils/userDisplay';
import { useCountUp } from '../../sidepanel/hooks/useCountUp';

/** The demo org's groups, with each one's feeding and referencing rule counts. */
const groups: GroupSummary[] = annotateGroupsWithRuleCounts(
  currentGroups().map(toGroupSummary),
  demoRules.map((r) => ({
    groupIds: r.actions?.assignUserToGroups?.groupIds ?? [],
    conditionExpression: r.conditions?.expression?.value,
  })),
);

const groupById = (id: string): GroupSummary => groups.find((g) => g.id === id)!;

/** The group every scene follows: Engineering - All, fed by one rule. */
const engineering = groupById(DEMO_HERO_GROUP_ID);
/** An app-mastered group: Salesforce owns the roster, Okta mirrors it. */
const salesforce = groupById(fakeId('00g', GROUP.salesforceSalesUsers));
/** A hand-managed rotation. No rule feeds it. */
const onCall = groupById(fakeId('00g', GROUP.onCallEngineering));

/** The rule that feeds Engineering - All. */
const feedingRule = demoRules.find((r) =>
  r.actions?.assignUserToGroups?.groupIds.includes(DEMO_HERO_GROUP_ID),
)!;
/** Apps the group is assigned to, counted from the demo org's assignments. */
const appsGranted = demoAppGroups.filter((a) => a.assignment.id === DEMO_HERO_GROUP_ID).length;

/** Four members added by hand; the rule accounts for everyone else. */
const HAND_ADDED = 4;

/**
 * Engineering - All's member count. The demo org always carries `expand=stats`, so an
 * unread count here is a broken fixture, not a state to paper over with `0`.
 */
const engineeringMembers = ((): number => {
  if (engineering.memberCount === null) {
    throw new Error('Demo fixture: Engineering - All has no member count');
  }
  return engineering.memberCount;
})();

/**
 * Engineering - All's split for a given pair of shares, shaped as the Members
 * pane banks it. The reader scenes pass the settled figures; the show passes
 * the pair mid-count, so the source bar and the notes beneath it read the same
 * numbers on every frame.
 */
const splitOf = (ruleBased: number, direct: number): MemberSourceBreakdown => ({
  total: ruleBased + direct,
  direct,
  ruleBased,
  unattributed: 0,
  byRule: [{ ruleId: feedingRule.id, ruleName: feedingRule.name, count: ruleBased }],
  byRuleMembers: [
    {
      ruleId: feedingRule.id,
      ruleName: feedingRule.name,
      soleCount: ruleBased,
      oktaAttributedCount: ruleBased,
      clientAttributedCount: 0,
    },
  ],
  multiRuleMembers: 0,
});

/** Engineering - All's analyzed split, as the Members pane banks it. */
const engineeringSplit: MemberSourceBreakdown = splitOf(
  engineeringMembers - HAND_ADDED,
  HAND_ADDED,
);

const noop = () => {};

/* ------------------------------------------------------------------------ */
/* The marker-to-legend tie                                                  */
/* ------------------------------------------------------------------------ */

interface HotState {
  hot: number | null;
  setHot: React.Dispatch<React.SetStateAction<number | null>>;
}

const HotContext = createContext<HotState>({ hot: null, setHot: noop });

/** Holds which marker (by number) the reader is on, for one scene. */
const HotScope: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hot, setHot] = useState<number | null>(null);
  const value = useMemo(() => ({ hot, setHot }), [hot]);
  return <HotContext.Provider value={value}>{children}</HotContext.Provider>;
};

/** Pointer and focus handlers that mark `n` hot while the reader is on it. */
function useHot(n: number) {
  const { hot, setHot } = useContext(HotContext);
  return {
    isHot: hot === n,
    handlers: {
      onPointerEnter: () => setHot(n),
      onPointerLeave: () => setHot((current) => (current === n ? null : current)),
      onFocus: () => setHot(n),
      onBlur: (event: React.FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setHot((current) => (current === n ? null : current));
        }
      },
    },
  };
}

/**
 * The framed side of the tie. Goes directly inside a `Marker`, so the shell's
 * dot is its next sibling: when hot, the wrapper rings itself and the dot grows
 * a halo, both on the instant duration. The dot's place never changes.
 */
const HotTarget: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => {
  const { isHot, handlers } = useHot(n);
  return (
    <div
      data-guide-target={n}
      data-hot={isHot || undefined}
      className="rounded-md ring-primary-highlight ring-offset-1 ring-offset-canvas transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-hot:ring-2 [&+span]:transition-shadow [&+span]:duration-(--dur-instant) [&[data-hot]+span]:ring-4 [&[data-hot]+span]:ring-primary-highlight"
      {...handlers}
    >
      {children}
    </div>
  );
};

/** The legend side of the tie: the sentence tints when its marker is hot. */
const HotText: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => {
  const { isHot, handlers } = useHot(n);
  return (
    <span
      data-guide-legend={n}
      data-hot={isHot || undefined}
      className="-mx-1.5 -my-0.5 block rounded px-1.5 py-0.5 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-hot:bg-primary-light"
      {...handlers}
    >
      {children}
    </span>
  );
};

/* ------------------------------------------------------------------------ */
/* The list scene                                                            */
/* ------------------------------------------------------------------------ */

/** Props for the list scene's row. */
interface GroupRowProps {
  /** The group on the row. */
  group: GroupSummary;
  /** The banked member-source split, or `null` when none has been analyzed. */
  breakdown: MemberSourceBreakdown | null;
  /** Whether the preview under the row is open. */
  expanded: boolean;
  /** Opens or closes the preview. */
  onToggle: () => void;
  /**
   * Prefix for the preview's id, which the chevron's `aria-controls` names.
   * The show and the list scene frame the same rows, so each passes its own.
   */
  idPrefix?: string;
}

/**
 * One list row, composed from the pieces `GroupListItem` renders: the shared
 * card, the type badge, the signal line and the disclosed preview.
 *
 * The preview stays mounted once it has been opened, as the panel's own row
 * keeps it, so closing lets the disclosure clip it over `--dur-move` instead
 * of snapping shut. Each opening keys the preview afresh, so it rises in a
 * beat after the disclosure has started to open; the wait scales with
 * `--guide-motion`, which `guide.css` zeroes under reduced motion.
 */
const GroupRow: React.FC<GroupRowProps> = ({
  group,
  breakdown,
  expanded,
  onToggle,
  idPrefix = 'guide-group-row',
}) => {
  const model = useMemo(() => summarizeGroupRow(group, breakdown), [group, breakdown]);
  const detailsId = `${idPrefix}-${group.id}`;
  const [everExpanded, setEverExpanded] = useState(false);
  if (expanded && !everExpanded) setEverExpanded(true);
  return (
    <ListRow
      density="compact"
      headerClassName="flex items-start gap-(--sp-field)"
      body={
        <div
          id={detailsId}
          className="disclose"
          data-open={expanded}
          inert={!expanded || undefined}
        >
          <div>
            {everExpanded && (
              <div
                key={String(expanded)}
                className={expanded ? 'animate-rise-in' : undefined}
                style={
                  expanded
                    ? { animationDelay: 'calc(var(--dur-quick) * var(--guide-motion, 1))' }
                    : undefined
                }
              >
                <GroupListItemDetails group={group} breakdown={breakdown} />
              </div>
            )}
          </div>
        </div>
      }
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-(--sp-inline)">
          <h3 className="min-w-0 truncate text-sm font-semibold text-neutral-900">{group.name}</h3>
          <span
            className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${model.typeBadge.className}`}
          >
            {model.typeBadge.label}
          </span>
          {model.sourceApp && (
            <span className="shrink-0 truncate rounded-md border border-primary-highlight bg-primary-light px-2 py-0.5 text-xs font-medium text-primary-text">
              {model.sourceApp}
            </span>
          )}
          <div className="ml-auto flex shrink-0 items-center">
            <IconButton
              label={expanded ? `Collapse ${group.name}` : `Expand ${group.name}`}
              onClick={onToggle}
              expanded={expanded}
              controls={detailsId}
              size="sm"
            >
              <Icon
                type="chevron-right"
                size="sm"
                className={`transition-transform duration-(--dur-instant) ease-(--ease-standard) ${expanded ? 'rotate-90' : ''}`}
              />
            </IconButton>
          </div>
        </div>
        {/* The row's two interior lines, as `docs/surfaces.md` sets them: the
            description in secondary text, and the id fallback in the
            identifier treatment the panel gives it. */}
        <p
          className={`mt-0.5 truncate text-xs ${
            model.identity.kind === 'id' ? 'font-mono text-neutral-500' : 'text-neutral-600'
          }`}
          title={model.identity.title}
        >
          {model.identity.text}
        </p>
        <GroupListItemSignal model={model} />
      </div>
    </ListRow>
  );
};

const listRows: ReadonlyArray<{ group: GroupSummary; breakdown: MemberSourceBreakdown | null }> = [
  { group: engineering, breakdown: engineeringSplit },
  { group: salesforce, breakdown: null },
  { group: onCall, breakdown: null },
];

/** Nothing is filtered in the guide, so every pill reads its own share of the whole. */
const NO_SOURCE_FILTER: ReadonlySet<string> = new Set();

/**
 * The segments the Members tab's source bar draws for a split, with each
 * share's percentage rounded the way `MemberSourceMeter` rounds it.
 *
 * `MemberSourceFilterBar` prints `segment.percent` exactly as it is handed it,
 * so the demo org's 90-of-94 share would otherwise reach the page as
 * `95.744680851063829%`. The rounding sits here, in the fixture the chapter
 * owns, because nothing under `src/sidepanel` changes for the guide.
 */
const sourceSegments = (split: MemberSourceBreakdown): MemberSourceBucket[] =>
  toMemberSourceSegments(split).map((segment) => ({
    ...segment,
    percent: Math.round(segment.percent),
  }));

/**
 * The source bar itself, as the Members tab's filter drawer draws it: a
 * proportion bar the screen reader skips, and one pill per source carrying
 * that source's label, count and share. The pills filter the roster in the
 * panel; here they are inert, so `All` stays the active one.
 */
const SourceBar: React.FC<{ split: MemberSourceBreakdown }> = ({ split }) => (
  <MemberSourceFilterBar
    segments={sourceSegments(split)}
    activeKeys={NO_SOURCE_FILTER}
    onToggle={noop}
    onClearAll={noop}
    total={split.total}
  />
);

/**
 * The card the Members tab draws its source readout in, copied class for class
 * from `MemberFilterDrawer`: one white card, everything inside it on the card
 * itself.
 */
const SOURCE_CARD =
  'space-y-(--sp-rung) rounded-md border border-neutral-200 bg-white p-(--sp-card)';

/**
 * The same card with its side padding devolved to its blocks, for the reader
 * scene: a marked block then starts at the card's edge, which puts its dot in
 * the stage's marker gutter rather than on the card.
 */
const SOURCE_CARD_BLED =
  'space-y-(--sp-rung) rounded-md border border-neutral-200 bg-white py-(--sp-card)';

/**
 * The source card for the show: the filter bar and this group's notes, fed one
 * split that counts. The two shares climb from nothing together and the total
 * is their sum on every frame, so every pill's count and share, and the member
 * count on the rule they are attributed to, are true mid-count and settle at
 * once. The bar's proportions hold throughout; only the wipe reveals it.
 *
 * No `Source` heading, unlike the reader scene's: the show's own headline is
 * the page's `h2` and a scene heading does not stand between them, so a fourth
 * rank here would skip one.
 */
const CountedMembers: React.FC = () => {
  const ruleBased = useCountUp(engineeringSplit.ruleBased).value;
  const direct = useCountUp(engineeringSplit.direct).value;
  const split = useMemo(() => splitOf(ruleBased, direct), [ruleBased, direct]);
  return (
    <div className={SOURCE_CARD}>
      <div className="space-y-3">
        <div className="guide-wipe">
          <SourceBar split={split} />
        </div>
        <MemberSourceNotes breakdown={split} onNavigateToRule={noop} />
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/** The Overview pane, as the detail rung shows it once every read has landed. */
const Overview: React.FC = () => (
  <GroupOverviewPane
    group={engineering}
    breakdown={engineeringSplit}
    memberStatus="done"
    feedingRulesCount={engineering.ruleCount}
    rulesStatus="done"
    appsCount={appsGranted}
    appsStatus="done"
    rolesCount={0}
    rolesStatus="available"
    referencingRulesCount={engineering.usedInRuleCount ?? 0}
    referencingStatus="done"
    onNavigate={noop}
  />
);

/**
 * The stage for every beat. Beats 0 and 1 are the list: the rows land one at
 * a time, then Engineering's chevron turns and its preview rises. Beat 2 is
 * the group opened: the list gives way to the Overview pane, its tiles landing
 * one at a time. Beat 3 keeps the pane and lands the Members card under it:
 * the bar wipes in over a tell while its pills and the rule they are
 * attributed to count the same split together.
 */
const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  if (beat <= 1) {
    return (
      <Assemble className="flex flex-col gap-(--sp-rung)">
        {listRows.map(({ group, breakdown }) => (
          <GroupRow
            key={group.id}
            group={group}
            breakdown={breakdown}
            expanded={beat === 1 && group.id === engineering.id}
            onToggle={noop}
            idPrefix="guide-show-group-row"
          />
        ))}
      </Assemble>
    );
  }
  return (
    <div className="flex flex-col gap-(--sp-rung)">
      {/* Every tile, not the grid that holds two of them: the caption says
          three tiles, so three pieces land, one at a time. */}
      <Assemble selector='[role="tabpanel"] button'>
        <Overview />
      </Assemble>
      {beat >= 3 ? (
        <Assemble>
          <CountedMembers />
        </Assemble>
      ) : null}
    </div>
  );
};

/**
 * The beats. Holds are multiples of `--dur-tell`: the rows are read in three,
 * the open preview in three, and the tiles in two before the source card lands
 * and stays. The floor clears the last pose, the tallest, so the frame never
 * moves between beats.
 *
 * Each caption names what this pose put on screen and nothing the fixtures do
 * not carry: the demo org's groups have no push mappings, so the preview's
 * beat names the fields it does show.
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
        'The chevron opens the record in place: the description, where the members came from, the id, both dates.',
      hold: 3,
    },
    {
      caption: 'Open the group and Overview answers in three tiles, each one a claim.',
      hold: 2,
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

/** The verbs scene: the strip, and the add-member dialog it opens inside the frame. */
const Verbs: React.FC = () => {
  const [adding, setAdding] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [addPick, setAddPick] = useState<OktaUser | null>(null);
  const close = () => setAdding(false);

  const addResults = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return [];
    return demoUsers
      .filter((u) => `${userDisplayName(u)} ${u.profile.email}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [addQuery]);

  const actions: ActionDescriptor[] = [
    {
      id: 'add-member',
      label: 'Add',
      icon: 'plus',
      variant: 'primary',
      onClick: () => setAdding(true),
      title: 'Add a member to this group',
    },
    {
      id: 'compare',
      label: 'Compare',
      icon: 'users',
      priority: 'flex',
      onClick: noop,
      title: 'Compare this group with another group',
    },
    {
      id: 'why-not-member',
      label: 'Check membership',
      icon: 'search',
      priority: 'flex',
      onClick: noop,
      title: 'Pick a user and see whether the rules feeding this group qualify them',
    },
    {
      id: 'export-members',
      label: 'Export members',
      icon: 'download',
      priority: 'tier',
      onClick: noop,
      title: "Export this group's members from the Export tab",
    },
  ];

  return (
    <>
      <Marker n={1} align="top">
        <HotTarget n={1}>
          <ActionBar
            ariaLabel={`Actions for ${engineering.name}`}
            sticky={false}
            actions={actions}
            expansion={
              /* The tier's own two levels of spacing, as `GroupActionBar`
                 nests them: `--sp-rung` between blocks, `--sp-field` inside
                 one. */
              <div className="space-y-(--sp-rung)">
                <div className="space-y-(--sp-field)">
                  <div className="flex items-center justify-between gap-2">
                    <Eyebrow>Automated intake</Eyebrow>
                    <span className="text-xs text-neutral-600">Asks to confirm</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
                    <span className="text-xs text-danger-text">
                      Memberships a rule grants outlive the rule
                    </span>
                    <Button variant="secondary" size="sm" icon="plus" onClick={noop}>
                      Create feeding rule
                    </Button>
                  </div>
                </div>
              </div>
            }
          />
        </HotTarget>
      </Marker>
      <AddGroupMemberModal
        isOpen={adding}
        groupName={engineering.name}
        addQuery={addQuery}
        onAddQueryChange={setAddQuery}
        addResults={addResults}
        isSearchingToAdd={false}
        selectedUser={addPick}
        onSelectUser={setAddPick}
        onClearSelectedUser={() => setAddPick(null)}
        isAddingMember={false}
        onClose={close}
        onConfirm={close}
      />
    </>
  );
};

const GroupsChapter: React.FC = () => {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (groupId: string) => setOpen((current) => (current === groupId ? null : groupId));

  return (
    <ChapterPage id="groups" show={SHOW}>
      <HotScope>
        <Scene
          title="The List"
          intro="A group is a list of people and a reason for each of them. The Groups tab gives you the list first, then the reason. Every row carries the same line: the exact member count Okta returns with the list, where those members came from, and the rules involved. Click a chevron to open a row's preview."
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
                  <GroupRow
                    group={group}
                    breakdown={breakdown}
                    expanded={open === group.id}
                    onToggle={() => toggle(group.id)}
                  />
                </HotTarget>
              </Marker>
            ))}
          </div>
        </Scene>
      </HotScope>

      <HotScope>
        <Scene
          title="Overview"
          intro="The preview costs nothing: every field in it arrived with the list, including the day the profile was last edited and the day the roster last changed, which is the pair that tells a reviewed group from a forgotten one. Click the row itself to open the group. Overview answers in tiles. Each one is a claim worked out from what has loaded, and each is a button into the pane that backs it."
          legend={[
            {
              text: (
                <HotText n={1}>
                  Three tiles here: where membership comes from, what the group grants, and which
                  rules assign into it or read it. Press one and the pane behind it opens. A tile
                  whose read has not finished is left out rather than shown as zero, so a figure on
                  screen is a figure the panel has.
                </HotText>
              ),
            },
          ]}
        >
          <Marker n={1} align="top">
            <HotTarget n={1}>
              <Overview />
            </HotTarget>
          </Marker>
        </Scene>
      </HotScope>

      <HotScope>
        <Scene
          title="Member Sources"
          intro="Members opens on its source card: the split as a bar, a pill for each source that narrows the roster to it, and the rule those members are attributed to."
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
                  nothing more than the dialog. Compare and Check membership stay in the row because
                  they only read. More holds Export members, which hands the job to the Export tab,
                  and Create feeding rule, which states beside its button what a rule leaves behind
                  when you delete it, then opens the rule builder on a new rule for this group.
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
