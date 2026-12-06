/**
 * @module guide/chapters/rules/rulesFrames
 * @description The Rules chapter's frame components: the rule list, a rule's ledger card and the
 * person switch, shared by the reader scenes and the show.
 * @see docs/guide.md
 */
import React from 'react';
import { Marker } from '../../shell/Callout';
import Assemble from '../../show/Assemble';
import RuleCard from '../../../sidepanel/components/RuleCard';
import RuleImpactModal from '../../../sidepanel/components/RuleImpactModal';
import { ClauseLedger, DetailSection, FilterPill } from '../../../sidepanel/components/shared';
import type { OktaGroupRule, OktaUser } from '../../../shared/types';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import {
  engineeringRule,
  githubRule,
  groupContextOf,
  impactSummary,
  listRows,
  nameGroup,
  noop,
  people,
  regionalRule,
  type PersonKey,
} from './rulesFixtures';
import { Linked } from './rulesLinked';
import type { Bind } from './rulesUseLinked';

const expressionOf = (rule: OktaGroupRule): string => rule.conditions?.expression?.value ?? '';

/**
 * The list scene's frame: three rows on the stage's canvas, two of them marked.
 *
 * A `RuleCard` is a `ListRow`, which already owns its border, radius and white
 * fill, so there is nothing to wrap it in: the Rules tab stacks the same rows
 * straight on the canvas a rung apart, and so does this. `Assemble` lands them
 * one at a time, the same kit the show uses.
 */
export const RuleList: React.FC<{ bind: Bind }> = ({ bind }) => (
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
export const LedgerCard: React.FC<{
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
export const PersonPicker: React.FC<{ person: PersonKey; onPick: (key: PersonKey) => void }> = ({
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

/** The person each beat checks the rule against. Beat 1 is Tomas, beat 2 on is Amara. */
const personOnBeat = (beat: number): PersonKey => (beat >= 2 ? 'amara' : 'tomas');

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
export const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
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
