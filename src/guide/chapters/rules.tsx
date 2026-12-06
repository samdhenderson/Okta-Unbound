/**
 * @module guide/chapters/rules
 * @description The Rules chapter: what a rule does, and what breaks if it changes.
 *
 * @remarks
 * - The show runs four poses: three rule rows land, the condition is read against Tomas clause
 *   by clause, the person flips to Amara and both ledgers turn, then Deactivate's finished
 *   preview cascades in over them. Every pose is the same leaf component the reader scenes use,
 *   fed the same demo rows; a beat only changes which props are live.
 * - Four scenes: scan the rule list, read one condition clause by clause against a person,
 *   preview what deactivating a rule leaves unattributed, and merge two rules that share a
 *   condition. Four more come from `parts/ruleBuilder`, because the rule builder is a rung on
 *   this tab rather than a tab of its own (`guide/chapters.ts`). Each is a real leaf component
 *   fed the demo org, under the frame rule (`docs/guide.md`): nothing here, or anything it
 *   imports, reaches the API, storage, or `chrome`.
 * - One fixture is the chapter's own: the condition the ledger reads (`LEDGER_EXPRESSION`). It
 *   is still real Okta Expression Language, read by the panel's own parser against real
 *   people, so every verdict on the page is worked out rather than written down.
 * - Every frame borrows the panel's own chrome and adds none. A `RuleCard` is a `ListRow`, so
 *   the rows sit straight on the stage's canvas; a ledger sits in a real `DetailSection`; the
 *   deactivate scene shows the rule's real `RuleActionBar`, with *Preview impact* in the row and
 *   *Deactivate rule* behind **More**, where the panel puts them. The rung's own `--sp-rung`
 *   gap separates them.
 * - The frames are poke-able: the ledger scene switches between two people, the strip's verbs
 *   open both modals, and the Duplicates rung's **Review merge** opens the merge confirm,
 *   carrying whichever rule the reader keeps and any name typed. The stage's `contain: layout`
 *   keeps each modal inside it, and the stage takes its floor only while a modal is open. Every
 *   write goes to a `noop`.
 * - Motion is scene-local and stays inside the frames. The list's rows land one at a time
 *   through `Assemble`, and the ledger rises in afresh when the person changes. A marked
 *   element and its legend line light together on hover (`useLinked`): colour only, over
 *   `--dur-instant`, so nothing a marker points at ever moves. Every delay scales with
 *   `--guide-motion`, which is zero under reduced motion, and the blanket freeze in
 *   `tailwind.css` handles the durations.
 *
 * @see docs/guide.md
 */
import React, { useCallback, useState } from 'react';
import ChapterPage from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import RuleImpactModal from '../../sidepanel/components/RuleImpactModal';
import RuleActionBar from '../../sidepanel/components/rules/RuleActionBar';
import DuplicatesRung from '../../sidepanel/components/rules/DuplicatesRung';
import VerbRunner from '../../sidepanel/components/selection/run/VerbRunner';
import type { MergeSetRequest } from '../../sidepanel/hooks/useRuleMerge';
import { EMPTY_BASKET } from '../../sidepanel/selection/selectionStore';
import type { RuleImpactMode } from '../../sidepanel/hooks/useRuleImpact';
import { LintScene, NewRuleScene, PreviewScene, VisualTextScene } from './parts/ruleBuilder';
import {
  VERDICT_LINE,
  demoGroupName,
  duplicateCount,
  duplicateSets,
  engineeringRule,
  formattedRules,
  githubRule,
  groupContextOf,
  impactSummary,
  noop,
  people,
  regionalRule,
  type PersonKey,
} from './rules/rulesFixtures';
import { LedgerCard, PersonPicker, RuleList } from './rules/rulesFrames';
import { Linked, Row } from './rules/rulesLinked';
import { useLinked } from './rules/rulesUseLinked';
import { mergeConfirm } from './rules/rulesMergeConfirm';
import { SHOW } from './rules/rulesShow';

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
