/**
 * @module guide/chapters/parts/userProfilePieces
 * @description The pieces both the show and the scenes frame: the cards, the
 * Profile pane's category blocks, and a checked rule with its Clear verb.
 *
 * @see docs/guide.md
 */
import React, { useId, useState } from 'react';
import { Badge, Button, Eyebrow } from '../../../sidepanel/components/shared';
import RuleUserReport from '../../../sidepanel/components/qualification/RuleUserReport';
import UserProfileAttributeList from '../../../sidepanel/components/users/UserProfileAttributeList';
import type { AttributeEditCell } from '../../../sidepanel/hooks/useProfileEdit';
import type { assessRuleForUser } from '../../../shared/membership/qualification';
import type { MembershipRule, OktaUser } from '../../../shared/types';
import {
  amara,
  blocksWith,
  displayConfig,
  groupContext,
  resolveGroupName,
  ruleReads,
} from './userProfileFixtures';

/**
 * The rung's card. `UserDetailPanel` draws this box around the Profile pane and
 * `DetailSection` draws it around a checked rule, so both frames use it and
 * neither adds a second one inside.
 */
const CARD = 'rounded-md border border-neutral-200 bg-white';

/**
 * The Profile pane's card. `UserDetailPanel` clips it, so the rule between two
 * category blocks stops at the corner instead of crossing it. Nothing else is
 * added: the blocks sit straight on the card, as they do on the rung.
 */
export const PANE_CARD = `${CARD} overflow-hidden`;

/** The gap between two cards on a rung, as the rung sets it. */
export const RUNG = 'flex flex-col gap-(--sp-rung)';

/* ------------------------------------------------------------------------ */
/* The pieces both the show and the scenes frame                             */
/* ------------------------------------------------------------------------ */

/** `1 field` / `3 fields`, the count the pane puts beside a block's name. */
const fieldCount = (count: number) => (count === 1 ? '1 field' : `${count} fields`);

/**
 * The category blocks of the Profile pane, exactly as `UserProfilePane` stacks
 * them: one section per block, the admin's name for it beside the number of
 * fields it holds, and a rule between blocks rather than a card around each.
 */
export const ProfileBlocks: React.FC<{
  department: string;
  cells?: Readonly<Record<string, AttributeEditCell>>;
}> = ({ department, cells }) => (
  <div>
    {blocksWith(department).map((block) => (
      <section
        key={block.key}
        aria-label={block.name}
        className="border-t border-neutral-200 p-(--sp-card) first:border-t-0"
      >
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <Eyebrow>{block.name}</Eyebrow>
          <Badge variant="neutral">{fieldCount(block.attributes.length)}</Badge>
        </div>
        <UserProfileAttributeList
          attributes={block.attributes}
          layout={displayConfig.layout}
          showApiNames={displayConfig.showApiNames}
          showRuleChips={displayConfig.showRuleChips}
          ruleReads={ruleReads}
          cells={cells}
        />
      </section>
    ))}
  </div>
);

/**
 * One checked rule, in the card the rung's own qualification surface puts it
 * in: the rule's name over the report, with Clear in the header slot.
 *
 * The heading is drawn here rather than through the shared `DetailSection`,
 * whose heading is fixed at `<h2>`: inside a scene the rule name sits under the
 * scene's `<h3>`, so it takes the next rank down and the chapter's outline stays
 * in order. In the show, where there is no scene heading above it, the same
 * title renders as a plain label and the card carries its name for the
 * accessible tree instead. The styling is the section eyebrow either way.
 */
const CheckedRule: React.FC<{
  rule: MembershipRule;
  verdict: ReturnType<typeof assessRuleForUser>;
  user: OktaUser;
  /** A scene titles the card with a heading; the show labels it. */
  titled?: boolean;
  /** The header verb. Omitted, the card renders without one. */
  actions?: React.ReactNode;
  /** Whether the report is showing. Defaults to true. */
  open?: boolean;
}> = ({ rule, verdict, user, titled = false, actions, open = true }) => {
  const headingId = useId();
  const title = `Check rule: ${rule.name}`;
  return (
    <section
      className={`${CARD} px-4 py-3`}
      aria-labelledby={titled ? headingId : undefined}
      aria-label={titled ? undefined : title}
    >
      <div className="flex items-start justify-between gap-3">
        {titled ? (
          <h4
            id={headingId}
            className="min-w-0 text-xs font-semibold uppercase tracking-wide text-neutral-600"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            {title}
          </h4>
        ) : (
          <Eyebrow className="min-w-0">{title}</Eyebrow>
        )}
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      <div className="disclose mt-3" data-open={open ? 'true' : 'false'}>
        <div inert={!open || undefined}>
          <RuleUserReport
            verdict={verdict}
            user={user}
            groupContext={groupContext}
            resolveGroupName={resolveGroupName}
          />
        </div>
      </div>
    </section>
  );
};

/**
 * A checked rule the reader can put away. Clear folds the report and swaps the
 * verb for Check again, so the strip's own Clear can be tried without losing
 * the frame.
 */
export const PokeableRule: React.FC<{
  rule: MembershipRule;
  verdict: ReturnType<typeof assessRuleForUser>;
}> = ({ rule, verdict }) => {
  const [open, setOpen] = useState(true);
  return (
    <CheckedRule
      rule={rule}
      verdict={verdict}
      user={amara}
      titled
      open={open}
      actions={
        <Button variant="ghost" size="sm" onClick={() => setOpen((value) => !value)}>
          {open ? 'Clear' : 'Check again'}
        </Button>
      }
    />
  );
};
