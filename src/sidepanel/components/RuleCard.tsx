/**
 * @module sidepanel/components/RuleCard
 * @description A single Okta group rule as a list row: name, status, the relations it has
 * to the group you arrived from, and its condition. Pressing it opens the rule's rung.
 *
 * The rule's detail lives in {@link sidepanel/components/rules/RuleDetailView} under a
 * real `ActionBar`; what is here is a row — the facts you scan a list for, and a way in.
 *
 * **Two consumers, two behaviours.** The Rules tab has a rule rung to push, so it wires
 * `onOpenRule`. The Group Detail rules section's stack is showing a *group*, so it wires
 * `onOpenInRulesTab` and the row deep-links across tabs. Exactly one is ever present,
 * and a row with neither is inert by design.
 *
 * **The status is stated in text, not hue**, from `ruleUtils.ruleStatusBadge` — an
 * exhaustive map over Okta's three-state `GroupRuleStatus`, so an `INVALID` rule reads
 * **Broken** in `danger` rather than as a second flavour of `INACTIVE` (D-085).
 *
 * **The row opens through a `StretchedButton`, not a click handler on its box** — a real
 * invisible `<button>` covering the row, so Enter/Space, focus and disabled semantics
 * come for free and the heading and badges stay plain content. The overlay carries its
 * own `:active` state layer, so the row needs no `.press` of its own.
 *
 * The row is {@link sidepanel/components/shared/ListRow}, and `affectsCurrentGroup` maps
 * onto its shared `selected` state. Since the row gained a checkbox that tint means two
 * things — this rule touches the group you are looking at, or you ticked it — and they are
 * deliberately not split apart by colour: a ticked row is told apart by its ticked
 * checkbox, which stays visible because selection exempts it from the hover fade.
 *
 * `selected`/`onToggleSelect` follow {@link sidepanel/components/groups/GroupListItem}'s
 * treatment: `REVEAL_ON_HOVER` unless the row is picked, a bare `Checkbox` with its own
 * `aria-label`, wrapped in `relative z-10` so it sits above the `StretchedButton` overlay —
 * without that the overlay wins every hit test and the checkbox never receives a click. A
 * caller wires this to the shared basket via `useRungSelection('rule', …)`, which is what
 * makes ticking a rule here and on another rung one basket entry rather than two.
 */
import React, { useState, useCallback, useEffect, useId, useRef, memo } from 'react';
import type { FormattedRule } from '../../shared/types';
import { ruleStatusBadge } from '../../shared/ruleUtils';
import { Badge, Checkbox, ListRow, StretchedButton } from './shared';
import { REVEAL_ON_HOVER } from './shared/revealOnHover';
import Icon from './shared/Icon';
import { pluralNoun } from '../../shared/utils/plural';

/**
 * Upper bound on the arrival-flash hold, in milliseconds. Mirrors `--dur-tell`, the
 * duration of the `animate-affirm-flash` keyframes in `tailwind.css` — keep the two
 * in step if that token moves. The class is removed on `animationend` or this
 * timeout, whichever lands first; the fallback matters because `animationend` never
 * fires in jsdom and lasts ~1ms under reduced motion.
 */
const FLASH_MS = 500;

interface RuleCardProps {
  /** The formatted rule to display. */
  rule: FormattedRule;
  /**
   * Open this rule's detail rung. Wired by the Rules tab, which has one to push.
   * Mutually exclusive in practice with {@link RuleCardProps.onOpenInRulesTab}.
   */
  onOpenRule?: (rule: FormattedRule) => void;
  /**
   * Jump to this rule on the Rules tab. Wired by surfaces whose own view stack is
   * showing a group and so have no rule rung to push.
   */
  onOpenInRulesTab?: (ruleId: string) => void;
  /** When true, the row flashes on arrival (deep-link target). */
  isHighlighted?: boolean;
  /**
   * Whether this rule is in the selection basket. A selected row shows its checkbox
   * unconditionally, matching {@link sidepanel/components/groups/GroupListItem}.
   */
  selected: boolean;
  /** Toggles this rule's id in the selection basket. */
  onToggleSelect: (ruleId: string) => void;
}

/**
 * Memoised row for a single group rule.
 *
 * **Default shallow compare — no custom comparator.** A hand-listed field comparator
 * drifts from what the render reads and goes stale when group names resolve after the
 * first paint (D-039). Being over-broad costs only a re-render.
 */
const RuleCard: React.FC<RuleCardProps> = memo(
  ({ rule, onOpenRule, onOpenInRulesTab, isHighlighted = false, selected, onToggleSelect }) => {
    // One-shot arrival flash, decoupled from `isHighlighted`: it decays on its own
    // `--dur-tell` beat rather than staying pinned while the caller holds the highlight.
    const [isFlashing, setIsFlashing] = useState(false);
    const cardRef = useRef<HTMLDivElement>(null);
    const nameId = useId();

    useEffect(() => {
      if (isHighlighted) setIsFlashing(true);
    }, [isHighlighted]);

    // Clear the flash on its own animation end, or the fallback timeout.
    useEffect(() => {
      if (!isFlashing) return;
      const card = cardRef.current;
      const finish = (event?: { target: unknown }) => {
        if (event && event.target !== card) return;
        setIsFlashing(false);
      };
      const timer = window.setTimeout(finish, FLASH_MS);
      card?.addEventListener('animationend', finish);
      return () => {
        window.clearTimeout(timer);
        card?.removeEventListener('animationend', finish);
      };
    }, [isFlashing]);

    const handleOpen = useCallback(() => {
      if (onOpenRule) {
        onOpenRule(rule);
        return;
      }
      onOpenInRulesTab?.(rule.id);
    }, [onOpenRule, onOpenInRulesTab, rule]);

    const handleToggleSelect = useCallback(() => {
      onToggleSelect(rule.id);
    }, [onToggleSelect, rule.id]);

    const canOpen = Boolean(onOpenRule || onOpenInRulesTab);
    // The two consumers open two different things, and the label says which: one pushes
    // a rung on the stack you are on, the other leaves this tab entirely.
    const opensInRulesTab = !onOpenRule && Boolean(onOpenInRulesTab);
    const hasConflicts = Boolean(rule.conflicts && rule.conflicts.length > 0);
    // A rule assigning into a group the org no longer has does nothing (D-061). The
    // producer decides whether the question could be asked at all — `missingGroupIds` is
    // `undefined` when the group walk had not finished — so an absent list is silence,
    // never a clean bill of health drawn from a half-read inventory.
    const missingTargets = rule.missingGroupIds?.length ?? 0;
    // `INVALID` is not a third shade of paused — Okta reports it when a rule has stopped
    // being evaluable. The exhaustive mapping lives in `ruleUtils.ruleStatusBadge` so the
    // header, the duplicates panel and this row cannot drift apart on it.
    const statusBadge = ruleStatusBadge(rule.status);

    return (
      <ListRow
        elementRef={cardRef}
        // A rule that touches the group you arrived from, or that the reader has ticked,
        // reads as the selected one.
        state={rule.affectsCurrentGroup || selected ? 'selected' : 'default'}
        flash={isFlashing}
        // `relative` is the `StretchedButton` contract: the overlay stretches to its
        // nearest positioned ancestor, so that ancestor has to be the clickable region.
        className="relative flex items-center justify-between gap-4"
      >
        {canOpen && (
          /* `label` is identical for every row, so `describedBy` points at the element
             naming *this* one — a reader hears "Open rule, Contractor intake" rather
             than fifty controls called the same thing. */
          <StretchedButton
            label={opensInRulesTab ? 'Open rule in the Rules tab' : 'Open rule'}
            describedBy={nameId}
            title={
              opensInRulesTab
                ? `Open rule ${rule.name} in the Rules tab`
                : `Open the detail view for ${rule.name}`
            }
            onClick={handleOpen}
          />
        )}

        {/*
          `relative z-10` is the escape hatch: the `StretchedButton` above stretches to
          this row's positioned ancestor, so a plain checkbox here would sit under the
          overlay and never receive a click. `GroupListItem` uses the identical treatment.
        */}
        <div className={`relative z-10 flex items-center ${selected ? '' : REVEAL_ON_HOVER}`}>
          <Checkbox
            checked={selected}
            onChange={handleToggleSelect}
            aria-label={`Select ${rule.name}`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-(--sp-inline)">
            <h3 id={nameId} className="text-sm font-semibold text-neutral-900">
              {rule.name}
            </h3>
            <Badge variant={statusBadge.variant} title={statusBadge.title}>
              {statusBadge.text}
            </Badge>
            {rule.affectsCurrentGroup && (
              <Badge variant="primary" solid>
                Current Group
              </Badge>
            )}
            {missingTargets > 0 && (
              <Badge variant="warning">
                {missingTargets === 1 ? 'Target missing' : `${missingTargets} targets missing`}
              </Badge>
            )}
            {hasConflicts && (
              <Badge variant="warning">
                {rule.conflicts!.length} {pluralNoun(rule.conflicts!.length, 'Conflict')}
              </Badge>
            )}
          </div>
          <p className="truncate text-sm text-neutral-600">{rule.condition}</p>
        </div>
        {/* A chevron, not a disclosure control: it points at a destination, so it is
            decorative and the row's own click target carries the affordance. */}
        {canOpen && <Icon type="chevron-right" size="sm" className="shrink-0 text-neutral-400" />}
      </ListRow>
    );
  },
);

RuleCard.displayName = 'RuleCard';

export default RuleCard;
