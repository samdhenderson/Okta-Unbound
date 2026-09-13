/**
 * @module sidepanel/components/users/BlastRadiusRuleRow
 * @description One rule in the blast-radius report: whether this profile edit
 * moves its verdict about the user, which groups that would touch, and the
 * condition it was judged on.
 *
 * The rule-centric mirror of
 * {@link module:sidepanel/components/users/BlastRadiusGroupRow}: the groups view
 * answers "what access changes", this one "what is driving it".
 *
 * `undetermined` means at least one of the two evaluations produced no answer, so
 * the pair cannot be compared. Its sentence is read from the shared
 * `unevaluableReasonText` table, and it renders **neutral** — nothing failed.
 *
 * "Not in force" is not one thing: `effect.active` is `false` for both a
 * deactivated rule and one Okta reports as `INVALID` (`D-085`). `effect.status`,
 * when present, resolves that — `INVALID` gets the shared `ruleStatusBadge` mark.
 *
 * The expression wraps and never truncates: the clause that decided the verdict is
 * routinely the one past an ellipsis.
 */
import React, { useId } from 'react';
import {
  Badge,
  Button,
  ClauseLedger,
  ListRow,
  RuleExpressionText,
  type BadgeVariant,
  type GroupNameResolver,
} from '../shared';
import BlastRadiusCascade, { type CascadeGroupBlock } from './BlastRadiusCascade';
import Icon, { type IconType } from '../shared/Icon';
import { unevaluableReasonText } from '../../../shared/rules/unevaluableReasonText';
import { ruleStatusBadge } from '../../../shared/ruleUtils';
import type { RuleEffect, RuleTransition } from '../../../shared/membership/blastRadiusTypes';
import type { OktaUser } from '../../../shared/types';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';

/** Props for {@link BlastRadiusRuleRow}. */
export interface BlastRadiusRuleRowProps {
  /**
   * One rule's before/after verdict, straight from `BlastRadiusReport.rules`. Its
   * `ruleName`, `expression` and `targetGroupNames` are untrusted — render only.
   */
  effect: RuleEffect;
  /**
   * Names the group ids inside {@link effect.expression}. Omitted, the condition
   * renders verbatim, in mono.
   */
  resolveGroupName?: GroupNameResolver;
  /**
   * The cascades for the affected groups this rule assigns into — one block per
   * group, scoped by the caller to groups the report actually moves. Empty renders
   * **no disclosure and no trigger**, never an absence claim.
   */
  cascadeBlocks?: readonly CascadeGroupBlock[];
  /**
   * Whether the cascade panel is open. Owned by the report rather than this row:
   * the groups/rules pill switch unmounts every row.
   */
  expanded?: boolean;
  /** Toggle the panel. Absent, no trigger renders — a verb with no handler is omitted. */
  onToggle?: (ruleId: string) => void;
  /**
   * The **post-draft** user, so the condition can be broken down clause by clause
   * against the state this edit would create — the same side the badge and
   * {@link RuleEffect.afterReason} describe.
   *
   * Supplied, the row renders a {@link ClauseLedger} in place of the flat condition
   * text; omitted, the condition renders as flat text.
   */
  drafted?: OktaUser;
  /**
   * The user's **complete** group list, so `isMemberOf*` clauses reach a verdict
   * instead of a neutral "not evaluated". **Omit it rather than pass a subset**:
   * membership is two-valued over the list it is given.
   */
  groupContext?: RuleGroupContext;
}

/** How one {@link RuleTransition} is presented: badge wording, treatment, glyph. */
interface TransitionPresentation {
  /** The badge's visible text. The verdict is never carried by colour alone. */
  readonly label: string;
  /** Badge treatment. `undetermined` is `neutral` — see the module header. */
  readonly variant: BadgeVariant;
  /** Decorative glyph beside the name, or `null` where no direction is claimed. */
  readonly icon: IconType | null;
  /** Glyph colour token. */
  readonly iconClass: string;
}

/** Transition → presentation. */
const transitionPresentation: Record<RuleTransition, TransitionPresentation> = {
  'starts-matching': {
    label: 'Starts matching',
    variant: 'success',
    icon: 'plus',
    iconClass: 'text-success',
  },
  'stops-matching': {
    label: 'Stops matching',
    variant: 'warning',
    icon: 'minus',
    iconClass: 'text-warning',
  },
  'unchanged-match': {
    label: 'Still matches',
    variant: 'neutral',
    icon: null,
    iconClass: 'text-neutral-500',
  },
  'unchanged-no-match': {
    label: 'Still does not match',
    variant: 'neutral',
    icon: null,
    iconClass: 'text-neutral-500',
  },
  undetermined: {
    label: 'Could not be evaluated',
    variant: 'neutral',
    icon: null,
    iconClass: 'text-neutral-500',
  },
  // Says what it is about — the edit, not the rule.
  'unchanged-unevaluable': {
    label: 'Unaffected by this edit',
    variant: 'neutral',
    icon: null,
    iconClass: 'text-neutral-500',
  },
};

/** A labelled, wrapping metadata line — "Targets", "Reads". */
const MetaLine: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <p className="text-xs break-words text-neutral-600">
    <span className="font-medium">{label}: </span>
    {value}
  </p>
);

/**
 * One rule's effect, as a bordered `<li>`. It sits in a `space-y-(--sp-rung)`
 * list, so it owns its border and adds no divider.
 */
const BlastRadiusRuleRow: React.FC<BlastRadiusRuleRowProps> = ({
  effect,
  resolveGroupName,
  cascadeBlocks,
  expanded = false,
  onToggle,
  drafted,
  groupContext,
}) => {
  const presentation = transitionPresentation[effect.transition];
  // Absorbed from either side, so report whichever side gave up — after first,
  // since that is the state the admin is about to create.
  const undeterminedReason =
    effect.transition === 'undetermined'
      ? unevaluableReasonText(effect.afterReason ?? effect.beforeReason)
      : null;
  const broken = effect.status === 'INVALID' ? ruleStatusBadge('INVALID') : null;
  // The ledger needs a user to evaluate against; without one the row falls back
  // to flat text.
  const ledgerUser = drafted;

  // Never the rule id: a DOM id built from untrusted Okta data is a hazard.
  const disclosureId = useId();
  const blocks = cascadeBlocks ?? [];
  const discloses = blocks.length > 0 && onToggle !== undefined;
  // One disclosure per row, not one per target group: the panel captions its
  // blocks instead when there is more than one.
  const triggerLabel =
    blocks.length === 1 ? `Rules that use ${blocks[0].groupName}` : 'Rules that use these groups';

  return (
    <ListRow
      as="li"
      density="compact"
      body={
        discloses ? (
          <div
            id={disclosureId}
            className="disclose"
            data-open={expanded}
            inert={!expanded || undefined}
          >
            <div>
              <div className="border-t border-neutral-200 px-(--sp-row-x) pt-2 pb-3">
                <BlastRadiusCascade groups={blocks} />
              </div>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-(--sp-inline)">
          {presentation.icon && (
            // The badge beside it already says the direction in words.
            <Icon
              type={presentation.icon}
              size="xs"
              className={`shrink-0 ${presentation.iconClass}`}
            />
          )}
          <span className="min-w-0 text-sm font-semibold break-words text-neutral-900">
            {effect.ruleName}
          </span>
          <Badge variant={presentation.variant}>{presentation.label}</Badge>
          {/* `INVALID` reuses the shared `ruleStatusBadge` mark; a deactivated
              rule, or a fixture with no `status`, keeps the neutral pill. */}
          {broken ? (
            <Badge variant={broken.variant} title={broken.title}>
              {broken.text}
            </Badge>
          ) : (
            !effect.active && (
              <Badge
                variant="neutral"
                title="Okta is not applying this rule — it is deactivated — so it places nobody."
              >
                Not in force
              </Badge>
            )
          )}
        </div>

        {effect.targetGroupNames.length > 0 && (
          <MetaLine label="Targets" value={effect.targetGroupNames.join(', ')} />
        )}
        {effect.touchedAttributes.length > 0 && (
          <MetaLine label="Reads" value={effect.touchedAttributes.join(', ')} />
        )}
        {/* Suppressed once the ledger renders: it says the same thing per clause. */}
        {undeterminedReason && !ledgerUser && (
          <p className="text-xs text-neutral-600">{undeterminedReason}</p>
        )}

        {effect.expression !== '' &&
          (ledgerUser ? (
            <ClauseLedger
              expression={effect.expression}
              user={ledgerUser}
              groupContext={groupContext}
              resolveGroupName={resolveGroupName}
            />
          ) : (
            <div className="rounded-md bg-neutral-50 px-2 py-1">
              <RuleExpressionText
                text={effect.expression}
                tone="subdued"
                resolveGroupName={resolveGroupName}
              />
            </div>
          ))}
        {discloses && (
          <Button
            variant="ghost"
            size="xs"
            expanded={expanded}
            controls={disclosureId}
            onClick={() => onToggle?.(effect.ruleId)}
            className="self-start"
          >
            {triggerLabel}
            <Icon
              type="chevron-right"
              size="sm"
              className={`transition-transform duration-(--dur-quick) ${expanded ? 'rotate-90' : ''}`}
            />
          </Button>
        )}
      </div>
    </ListRow>
  );
};

export default BlastRadiusRuleRow;
