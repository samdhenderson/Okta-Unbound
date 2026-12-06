/**
 * @module guide/chapters/rules
 * @description The Rules chapter: what a rule does, and what breaks if it changes.
 *
 * The show runs the chapter's arc in four poses: three rule rows land, the
 * condition is read against Tomas clause by clause, the person flips to Amara
 * and both ledgers turn, then Deactivate's finished preview cascades in over
 * them. Every pose is the same leaf component the reader scenes use, fed the
 * same demo rows; a beat only changes which props are live.
 *
 * Four scenes: scan the rule list, read one condition clause by clause against a
 * person, preview what deactivating a rule leaves unattributed, and merge two
 * rules that share a condition. Four more follow from `parts/ruleBuilder`: the
 * rule builder, which is a rung on this tab rather than a tab of its own, so
 * its scenes live on this page (`guide/chapters.ts`). Each is a real leaf component fed the demo org,
 * under the frame rule (`docs/guide.md`): nothing here, or anything it imports,
 * reaches the API, storage, or `chrome`.
 *
 * One fixture is the chapter's own rather than the org's: the condition the
 * ledger reads ({@link LEDGER_EXPRESSION}). The org's rules are one or two
 * plain comparisons, which is honest about a real tenant and shows almost
 * nothing of what the ledger does. The expression is still real Okta
 * Expression Language read by the panel's own parser against real people, so
 * every verdict on the page is worked out rather than written down.
 *
 * **Every frame borrows the panel's own chrome and adds none.** A `RuleCard` is
 * a `ListRow`, so the rows sit straight on the stage's canvas with no second
 * card around them; a ledger sits in a real `DetailSection`, which is the
 * panel's card; the deactivate scene shows the rule's real `RuleActionBar`, so
 * *Preview impact* is in the row and *Deactivate rule* is behind **More**
 * exactly where the panel puts them. The rung's own `--sp-rung` gap separates
 * them, not an arbitrary one.
 *
 * Poke-able: the ledger scene switches between two people, the strip's verbs
 * open both modals, and the Duplicates rung's **Review merge** opens the merge
 * confirm, carrying whichever rule the reader keeps and any name typed; the stage's
 * `contain: layout` keeps each one inside it. The stage takes its floor only
 * while a modal is open, so the frame is not a blank box before the reader
 * presses anything. Every write goes to a `noop`.
 *
 * Motion is scene-local and stays inside the frames. The list's rows land one
 * at a time through `Assemble`, the show's own kit, so the chapter holds no
 * cascade arithmetic of its own; the ledger rises in afresh when the person
 * changes. A marked element and its legend line light together on hover
 * (`useLinked`): colour only, over `--dur-instant`, so nothing a marker points
 * at ever moves. Every delay scales with `--guide-motion`, which is zero under
 * reduced motion, and the blanket freeze in `tailwind.css` handles the
 * durations.
 */
import React, { useCallback, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import RuleCard from '../../sidepanel/components/RuleCard';
import RuleImpactModal from '../../sidepanel/components/RuleImpactModal';
import RuleActionBar from '../../sidepanel/components/rules/RuleActionBar';
import DuplicatesRung from '../../sidepanel/components/rules/DuplicatesRung';
import VerbRunner from '../../sidepanel/components/selection/run/VerbRunner';
import {
  mergePreflight,
  mergeVerbLabel,
  mergeVerbTitle,
} from '../../sidepanel/components/rules/ruleMergeCopy';
import { ClauseLedger, DetailSection, FilterPill } from '../../sidepanel/components/shared';
import { formatRuleForDisplay } from '../../shared/ruleUtils';
import { findDuplicateSets } from '../../shared/rules/duplicateSets';
import { planRuleMerge } from '../../shared/rules/ruleMerge';
import {
  summarizeRuleImpact,
  toImpactRule,
  type TargetGroupMembers,
} from '../../shared/membership/ruleImpact';
import type { MergeSetRequest } from '../../sidepanel/hooks/useRuleMerge';
import type { VerbRun } from '../../sidepanel/components/selection/run/useVerbRun';
import type { BasketVerb } from '../../sidepanel/selection/verbs/types';
import { EMPTY_BASKET } from '../../sidepanel/selection/selectionStore';
import type { RuleImpactMode } from '../../sidepanel/hooks/useRuleImpact';
import type { OktaGroupRule, OktaUser } from '../../shared/types';
import type { RuleGroupContext } from '../../shared/ruleEvaluator';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../sidepanel/demo/users';
import { currentGroupsById, demoRules } from '../../sidepanel/demo/snapshot';
import { demoGroupMembers } from '../../sidepanel/demo/memberships';
import { fakeId } from '../../sidepanel/demo/org';
import { LintScene, NewRuleScene, PreviewScene, VisualTextScene } from './parts/ruleBuilder';

const noop = () => {};

/** Find a demo rule by its ordinal. Every rule the chapter names is authored in the demo org. */
const demoRule = (n: number): OktaGroupRule => {
  const found = demoRules.find((r) => r.id === fakeId('0pr', n));
  if (!found) throw new Error(`Demo rule ${n} is missing`);
  return found;
};

/**
 * The rule the ledger reads.
 *
 * The org's own rules are one or two plain comparisons, which is honest about
 * a real tenant and shows almost nothing of what the ledger does. This one is
 * written for the chapter, out of the same parts a hard rule is made of: a
 * lowercased comparison, a negation, an either-or pair, a substring test, and
 * a group-membership call whose ids the ledger prints as the groups they name.
 * It is real Okta Expression Language against real people, read by the same
 * parser and evaluator the panel uses, so every verdict in this chapter is
 * worked out rather than written down. Its groups are the two regional
 * contractor groups, named here by id because that is how a rule cites a
 * group and the point is that a reader never has to.
 */
const LEDGER_EXPRESSION = [
  'String.toLowerCase(user.department) == "engineering"',
  'user.employeeType != "CONTRACTOR"',
  '(user.countryCode == "US" || user.countryCode == "CA")',
  'String.stringContains(user.title, "Engineer")',
  `!isMemberOfAnyGroup("${fakeId('00g', 15)}", "${fakeId('00g', 16)}")`,
].join(' && ');

const githubRule: OktaGroupRule = {
  ...demoRule(3),
  name: 'Engineering staff in North America → GitHub',
  conditions: { expression: { value: LEDGER_EXPRESSION, type: 'urn:okta:expression:1.0' } },
};
/** The inactive intern rule, so the list has a status other than Active to show. */
const internRule = demoRule(9);
/** The org's one group-membership rule: its answer needs the person's group list. */
const regionalRule = demoRule(22);
/** The department rule the impact scene deactivates, as the rung's verbs receive it. */
const engineeringRule = formatRuleForDisplay(demoRule(2));

/**
 * The rows the list scene shows, through the same formatter the Rules tab uses.
 * Row one carries marker one, the only row whose status is not ACTIVE; row two
 * carries marker two, the five-clause condition the next scene picks apart.
 * The regional rule follows so the list has a third row and so a second
 * group-membership clause is already on screen.
 */
const listRows = [internRule, githubRule, regionalRule].map((rule) => formatRuleForDisplay(rule));

/** Find a demo person by id. Both people the ledger checks are authored in the demo org. */
const demoPerson = (id: string): OktaUser => {
  const found = demoUsersById.get(id);
  if (!found) throw new Error(`Demo person ${id} is missing`);
  return found;
};

/** The two people the ledger can check. Both are engineers; only one is on staff. */
const people = {
  tomas: demoPerson(DEMO_COMPARISON_PAIR.right),
  amara: demoPerson(DEMO_COMPARISON_PAIR.left),
} as const satisfies Record<string, OktaUser>;

type PersonKey = keyof typeof people;

/** The first legend line of the ledger scene, said for the person on the frame. */
const VERDICT_LINE: Record<PersonKey, string> = {
  tomas:
    'Tomas passes two clauses: his department lowercases to engineering, and his title has Engineer in it. Three fail: he is a CONTRACTOR, he is in DE rather than US or CA, and he is in Contractors - EMEA, which the last clause excludes. One failed clause settles the rule: no match.',
  amara:
    'Amara passes all five: her department lowercases to engineering, her employee type is FULL_TIME, her country is US, her title has Engineer in it, and she is in neither contractor group. Every clause holds, so the rule matches her and GitHub is hers by rule.',
};

const expressionOf = (rule: OktaGroupRule): string => rule.conditions?.expression?.value ?? '';

/**
 * What deactivating the Engineering department rule leaves unattributed, computed
 * over the demo org's memberships with the same function the panel uses.
 */
function engineeringImpact() {
  const membersById = demoGroupMembers();
  const groupsById = currentGroupsById();
  const targets: TargetGroupMembers[] = engineeringRule.groupIds.map((groupId) => {
    const group = groupsById.get(groupId);
    return {
      groupId,
      groupName: group?.profile?.name ?? groupId,
      groupType: group?.type,
      members: (membersById.get(groupId) ?? [])
        .map((id) => demoUsersById.get(id))
        .filter((u): u is OktaUser => Boolean(u)),
    };
  });
  return summarizeRuleImpact(
    engineeringRule.id,
    engineeringRule.name,
    targets,
    demoRules.map(toImpactRule),
  );
}

const impactSummary = engineeringImpact();

/** The demo org's rules as the Rules tab lists them. */
const formattedRules = demoRules.map((rule) => formatRuleForDisplay(rule));

/** The Duplicates rung's sets, found the way the Rules tab finds them. */
const duplicateSets = findDuplicateSets(formattedRules);

/** The demo org's mergeable set. Authored in the demo org, so its absence is a fixture bug. */
const mergeableSet = (() => {
  const found = duplicateSets.find((set) => set.kind === 'mergeable');
  if (!found) throw new Error('The demo org has no mergeable set of rules');
  return found;
})();

/** How many rules the mergeable set holds, so the scene's copy states the number it shows. */
const duplicateCount = mergeableSet.rules.length;

const demoGroupsById = currentGroupsById();

/** A target group's name in the demo org. */
const demoGroupName = (groupId: string): string | undefined =>
  demoGroupsById.get(groupId)?.profile?.name;

/**
 * The merge confirm for what the reader set up on the rung: the kept rule they
 * chose and any name they typed, planned by the same planner the run uses, over
 * the demo org's raw rules. `null` when the planner refuses, so no confirm opens.
 */
function mergeConfirm(request: MergeSetRequest, close: () => void): VerbRun | null {
  const raws = request.ruleIds.flatMap((id) => demoRules.find((rule) => rule.id === id) ?? []);
  const planned = planRuleMerge({
    raws,
    keptRuleId: request.keptRuleId,
    nextName: request.nextName,
    takenNames: request.takenNames,
  });
  if (planned.refusal !== null) return null;
  const { plan } = planned;
  const verb: BasketVerb = {
    id: 'rule-merge',
    label: mergeVerbLabel(plan.retire.length),
    title: mergeVerbTitle(plan.kept.name, raws.length),
    path: 'write',
    needs: [],
    write: { effect: 'changes', records: 'CONSOLIDATE_RULE' },
    cost: () => plan.cost,
    run: async () => ({ status: 'done', summary: '' }),
  };
  return {
    verb,
    stage: 'confirm',
    preflight: mergePreflight(plan, demoGroupName),
    progress: '',
    steps: [],
    outcome: null,
    error: null,
    failedAt: null,
    minimised: false,
    fields: [],
    values: {},
    setValue: noop,
    isComposed: true,
    isRefreshing: false,
    submitFields: noop,
    start: noop,
    confirm: close,
    retry: noop,
    minimise: noop,
    reopen: noop,
    close,
  };
}

/*
 * The linked-hover surface. `data-hot` on the frame-side wrapper drives three
 * things: the wrapped element's outline, the legend line's tint (its own class,
 * below), and the marker dot, which `Marker` renders as the wrapper's next
 * sibling. The dot is reached with a sibling variant rather than a prop, so the
 * shell's contract stays as it is; if `Marker` ever moves its dot, the dot stops
 * lighting and nothing else breaks. The outline paints outside the box and the
 * ring is a shadow, so the element a marker points at stays exactly where it
 * was. All three settle over `--dur-instant`, the colour step, and collapse
 * under reduced motion with every other transition.
 */
const LINKED_FRAME =
  'rounded-md outline outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:outline-primary/40 ' +
  '[&+span]:transition-shadow [&+span]:duration-(--dur-instant) [&[data-hot=true]+span]:ring-4 [&[data-hot=true]+span]:ring-primary/25';

/* The legend side: constant padding, so the sentence never shifts when it lights. */
const LINKED_ROW =
  '-mx-2 -my-1 block rounded-md px-2 py-1 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:bg-primary-light/60';

/**
 * One hot number per scene, shared by the frame side and the legend side.
 * Pointer enter and leave on either side set it; keyboard focus inside a frame
 * counts too, so a reader tabbing through a row sees its line light.
 */
function useLinked() {
  const [hot, setHot] = useState<number | null>(null);
  return useCallback(
    (n: number) => ({
      'data-hot': hot === n ? 'true' : 'false',
      onPointerEnter: () => setHot(n),
      onPointerLeave: () => setHot((current) => (current === n ? null : current)),
      onFocusCapture: () => setHot(n),
      onBlurCapture: () => setHot((current) => (current === n ? null : current)),
    }),
    [hot],
  );
}

type Bind = ReturnType<typeof useLinked>;

interface LinkProps {
  /** The marker number this side belongs to. */
  n: number;
  bind: Bind;
  children: React.ReactNode;
}

/** The frame side of a link: wraps the marked element. */
const Linked: React.FC<LinkProps> = ({ n, bind, children }) => (
  <div {...bind(n)} className={LINKED_FRAME}>
    {children}
  </div>
);

/** The legend side of a link: wraps the sentence. */
const Row: React.FC<LinkProps> = ({ n, bind, children }) => (
  <span {...bind(n)} className={LINKED_ROW}>
    {children}
  </span>
);

/**
 * The list scene's frame: three rows on the stage's canvas, two of them marked.
 *
 * A `RuleCard` is a `ListRow`, which already owns its border, radius and white
 * fill, so there is nothing to wrap it in: the Rules tab stacks the same rows
 * straight on the canvas a rung apart, and so does this. `Assemble` lands them
 * one at a time, the same kit the show uses.
 */
const RuleList: React.FC<{ bind: Bind }> = ({ bind }) => (
  <Assemble className="flex flex-col gap-(--sp-rung)">
    {listRows.map((rule, index) =>
      index < 2 ? (
        <Marker key={rule.id} n={index + 1} align="top">
          <Linked n={index + 1} bind={bind}>
            <RuleCard rule={rule} onOpenRule={noop} selected={false} onToggleSelect={noop} />
          </Linked>
        </Marker>
      ) : (
        <RuleCard
          key={rule.id}
          rule={rule}
          onOpenRule={noop}
          selected={false}
          onToggleSelect={noop}
        />
      ),
    )}
  </Assemble>
);

/**
 * One rule's ledger inside the panel's own card.
 *
 * `DetailSection` is that card (`docs/component-primitives.md`), and it is what the rule
 * rung puts a ledger in, so the border, the radius and the padding are the
 * panel's rather than this chapter's. The rule's name leads the body on the
 * row-primary line from the typography contract.
 *
 * Keyed on the person by the caller, so a switch mounts it afresh and it rises
 * in with the new verdict. The show hands it the person's group list; the reader
 * scene withholds it, which is the case marker two explains. `resolveGroupName`
 * is passed either way: naming the groups a clause cites is a lookup in the
 * group inventory, not a fact about the person, and the panel resolves them the
 * same way. `rise` is the card's own entrance; the show turns it off because
 * `Assemble` times each piece's landing itself.
 */
const LedgerCard: React.FC<{
  rule: OktaGroupRule;
  user: OktaUser;
  groups?: RuleGroupContext;
  rise?: boolean;
}> = ({ rule, user, groups, rise = true }) => (
  <div
    className={rise ? 'animate-rise-in' : undefined}
    style={rise ? { animationFillMode: 'backwards' } : undefined}
  >
    <DetailSection>
      <p className="mb-2 text-sm font-semibold text-neutral-900">{rule.name}</p>
      <ClauseLedger
        expression={expressionOf(rule)}
        user={user}
        groupContext={groups}
        resolveGroupName={nameGroup}
      />
    </DetailSection>
  </div>
);

/** The person switch above the ledgers: two pills, one pressed. */
const PersonPicker: React.FC<{ person: PersonKey; onPick: (key: PersonKey) => void }> = ({
  person,
  onPick,
}) => (
  <div className="flex items-center gap-2" role="group" aria-label="Check against">
    <span className="text-xs font-medium text-neutral-600">Check against</span>
    {(Object.keys(people) as PersonKey[]).map((key) => (
      <FilterPill key={key} active={person === key} onClick={() => onPick(key)}>
        {people[key].profile.firstName}
      </FilterPill>
    ))}
  </div>
);

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/** The person each beat checks the rule against. Beat 1 is Tomas, beat 2 on is Amara. */
const personOnBeat = (beat: number): PersonKey => (beat >= 2 ? 'amara' : 'tomas');

/**
 * A person's complete group list, read off the demo org's memberships. With
 * it the group-membership rule gets a real verdict, so the flip turns both
 * ledgers: GitHub goes from no to yes, the regional rule from yes to no. The
 * reader scene below leaves the list out on purpose, to show the other case.
 */
function groupsOf(user: OktaUser): RuleGroupContext {
  const groupsById = currentGroupsById();
  return [...demoGroupMembers().entries()]
    .filter(([, memberIds]) => memberIds.includes(user.id))
    .map(([id]) => ({ id, name: groupsById.get(id)?.profile?.name ?? id }));
}

const groupContextOf: Record<PersonKey, RuleGroupContext> = {
  tomas: groupsOf(people.tomas),
  amara: groupsOf(people.amara),
};

/** Names the groups a clause cites, so a condition never reads as a raw id. */
const nameGroup = (id: string): string | undefined => currentGroupsById().get(id)?.profile?.name;

/** The preview's pieces: the two stat cards, then the eyebrow and each target row. */
const PREVIEW_PIECES =
  '[role="dialog"] .grid > *, [role="dialog"] [class*="space-y-(--sp-rung)"] > *';

/**
 * The stage for every beat. Beat 0 is the list, its rows landing one at a
 * time on the canvas. From beat 1 the frame is the rule's detail: the person
 * switch and both ledgers, keyed on the person so a flip mounts them afresh and
 * they rise in with the new verdict. Beat 3 opens Deactivate's finished preview,
 * and its pieces cascade in over the ledgers.
 */
const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  const person = personOnBeat(beat);
  return (
    <div className="flex flex-col gap-(--sp-rung)">
      {beat === 0 ? (
        <Assemble className="flex flex-col gap-(--sp-rung)">
          {listRows.map((rule) => (
            <RuleCard
              key={rule.id}
              rule={rule}
              onOpenRule={noop}
              selected={false}
              onToggleSelect={noop}
            />
          ))}
        </Assemble>
      ) : (
        <>
          <PersonPicker person={person} onPick={noop} />
          <Assemble key={person} className="flex flex-col gap-(--sp-rung)">
            <LedgerCard
              rule={githubRule}
              user={people[person]}
              groups={groupContextOf[person]}
              rise={false}
            />
            <LedgerCard
              rule={regionalRule}
              user={people[person]}
              groups={groupContextOf[person]}
              rise={false}
            />
          </Assemble>
        </>
      )}
      {beat >= 3 ? (
        <Assemble selector={PREVIEW_PIECES}>
          <RuleImpactModal
            isOpen
            ruleName={engineeringRule.name}
            mode="deactivate"
            status="done"
            summary={impactSummary}
            failure={null}
            progress={null}
            onClose={noop}
            onConfirmDeactivate={noop}
          />
        </Assemble>
      ) : null}
    </div>
  );
};

/** The still's line, said for the number the preview measured. */
const STILL_CAPTION = `Deactivate measures before it writes: ${impactSummary.totalHeldSolely} ${
  impactSummary.totalHeldSolely === 1 ? 'person is' : 'people are'
} held by this rule alone. Nobody is removed; they stay.`;

/**
 * The beats. Holds are multiples of `--dur-tell`: the list is read in two and
 * each ledger pose in three before the finished preview stays. The preview is
 * the still on purpose: the chapter's point is that a rule verb measures
 * before it writes.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Rules',
  minHeight: 740,
  beats: [
    {
      caption: 'Every rule is one row: its name, its status, and its condition in plain words.',
      hold: 2,
    },
    {
      caption:
        'Open one and check it against Tomas. Every clause gets a verdict, and so does the rule.',
      hold: 3,
    },
    {
      caption: 'Switch to Amara. GitHub turns to a match, and the contractor rule turns away.',
      hold: 3,
    },
    { caption: STILL_CAPTION },
  ],
  render: (beat) => <ShowStage beat={beat} />,
};

const RulesChapter: React.FC = () => {
  const [impactMode, setImpactMode] = useState<RuleImpactMode | null>(null);
  const [tierOpen, setTierOpen] = useState(false);
  const [mergeRequest, setMergeRequest] = useState<MergeSetRequest | null>(null);
  const closeMerge = useCallback(() => setMergeRequest(null), []);
  const mergeRun = mergeRequest ? mergeConfirm(mergeRequest, closeMerge) : null;
  const [person, setPerson] = useState<PersonKey>('tomas');
  const list = useLinked();
  const ledger = useLinked();
  const impact = useLinked();
  const merge = useLinked();

  return (
    <ChapterPage id="rules" show={SHOW}>
      <Scene
        title="The List"
        intro="A group rule is a sentence about people: whoever matches its condition goes into its target groups. The Rules tab shows you every rule in plain words, one row each, on the canvas the way the tab stacks them: the name, the status, and the condition with the syntax taken out. Press a row to open the rule's detail."
        legend={[
          {
            text: (
              <Row n={1} bind={list}>
                The status is a word, not a colour. The intern rule is deactivated, so it reads
                Inactive and places nobody; a rule Okta can no longer evaluate reads Broken.
              </Row>
            ),
          },
          {
            text: (
              <Row n={2} bind={list}>
                The condition drops the user. prefix, so the GitHub row opens{' '}
                <code className="font-mono text-xs">{'department == "Engineering"'}</code> where
                Okta stores <code className="font-mono text-xs">{'user.department'}</code>. Group
                functions are spelled out the same way.
              </Row>
            ),
          },
        ]}
      >
        <RuleList bind={list} />
      </Scene>

      <Scene
        title="Check a Person"
        intro="Open a rule and pick a person. The ledger walks the condition clause by clause, then states one verdict for the whole rule. This one is deliberately a hard read: a comparison made on a lowercased value, a negation, an either-or pair, a substring test, and a clause about group membership whose ids are printed as the groups they name. Press Tomas or Amara and watch both verdicts follow."
        legend={[
          {
            text: (
              <Row n={1} bind={ledger}>
                {VERDICT_LINE[person]}
              </Row>
            ),
          },
          {
            text: (
              <Row n={2} bind={ledger}>
                A clause that asks about group membership can only be answered from the
                person&apos;s group list. The ledger above is given it, so its last clause is a real
                pass or fail; this one is not, so its clause reads not evaluated, with the groups it
                cites still named rather than a guess either way.
              </Row>
            ),
          },
        ]}
      >
        <div className="flex flex-col gap-(--sp-rung)">
          <PersonPicker person={person} onPick={setPerson} />
          <Marker n={1} align="top">
            <Linked n={1} bind={ledger}>
              <LedgerCard
                key={person}
                rule={githubRule}
                user={people[person]}
                groups={groupContextOf[person]}
              />
            </Linked>
          </Marker>
          <Marker n={2} align="top">
            <Linked n={2} bind={ledger}>
              <LedgerCard key={person} rule={regionalRule} user={people[person]} />
            </Linked>
          </Marker>
        </div>
      </Scene>

      <Scene
        title="Impact"
        stageLabel="Rules, deactivate"
        intro={`This is the verb strip on ${engineeringRule.name}. Preview impact keeps the row because it writes nothing. Deactivate sits behind More, because deactivating a rule is not something a second press takes back. Press either one.`}
        legend={[
          {
            text: (
              <Row n={1} bind={impact}>
                Preview impact reads every target group and writes nothing, so it keeps the row.
                Press More and Deactivate appears with its cost printed beside it: it stops adding
                members, and everyone it already added stays where they are.
              </Row>
            ),
          },
          {
            text: 'Either press opens the same measurement. Its headline count is the people this rule holds alone, and deactivating removes none of them from a group: they stay, with no rule left to explain them.',
          },
        ]}
        minHeight={impactMode ? 720 : undefined}
      >
        <Marker n={1} align="top">
          <Linked n={1} bind={impact}>
            <RuleActionBar
              rule={engineeringRule}
              sticky={false}
              onPreviewImpact={() => setImpactMode('preview')}
              tierOpen={tierOpen}
              onTierOpenChange={setTierOpen}
              isConfirmingActivate={false}
              onRequestActivate={noop}
              onCancelActivate={noop}
              onConfirmActivate={noop}
              onRequestDeactivate={() => setImpactMode('deactivate')}
            />
          </Linked>
        </Marker>
        <RuleImpactModal
          isOpen={impactMode !== null}
          ruleName={engineeringRule.name}
          mode={impactMode ?? 'preview'}
          status="done"
          summary={impactSummary}
          failure={null}
          progress={null}
          onClose={() => setImpactMode(null)}
          onConfirmDeactivate={() => setImpactMode(null)}
        />
      </Scene>

      <Scene
        title="Duplicates"
        stageLabel="Rules, duplicates"
        intro={`${duplicateCount} rules in this org carry the same condition and the same exclusions, so the rules strip offers View duplicates. This is the rung it opens. Pick the rule to keep, rename it if you want, and press Review merge.`}
        legend={[
          {
            text: (
              <Row n={1} bind={merge}>
                The set counts its rules and the target groups they add up to, and prints the
                condition they share. The kept rule defaults to the active one, then the oldest, and
                its row says why. Rename opens its name; a name Okta would refuse takes Review merge
                away and says why.
              </Row>
            ),
          },
          {
            text: 'The confirm names the kept rule and any new name, lists every target group with the new ones marked, and names the rules it retires. The kept rule takes their groups in place, so it keeps its id. Nothing is written until you confirm.',
          },
        ]}
        outro="A merge is recorded in History with the kept rule's old and new name. It is not undone from there: a retired rule can only be recreated, and a recreated rule gets a new id."
        minHeight={mergeRun ? 720 : undefined}
      >
        <Marker n={1} align="top">
          <Linked n={1} bind={merge}>
            <DuplicatesRung
              sets={duplicateSets}
              allRules={formattedRules}
              merged={[]}
              groupName={demoGroupName}
              onViewRule={noop}
              onReviewMerge={setMergeRequest}
            />
          </Linked>
        </Marker>
        {mergeRun && <VerbRunner run={mergeRun} basket={EMPTY_BASKET} />}
      </Scene>

      <NewRuleScene />

      <VisualTextScene />

      <LintScene />

      <PreviewScene />
    </ChapterPage>
  );
};

export default RulesChapter;
