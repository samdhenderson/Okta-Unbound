/**
 * @module sidepanel/components/groups/detail/AttributeHealthCard
 * @description One card in the Insights tab's attribute grid: how one profile
 * attribute is actually populated across this group's members.
 *
 * Purely presentational — the precomputed distribution, the ranking signals and
 * the dependent-rule list all come from the caller
 * ({@link module:sidepanel/components/members/memberAnalytics.discoverAttributeBreakdowns},
 * {@link module:sidepanel/components/members/memberAnalytics.rankAttributes} and
 * {@link module:shared/rules/groupAttributeIndex.indexRulesByAttribute}).
 *
 * Every attribute gets the same {@link InsightCard} chrome, disclosure and badge
 * strip. Severity is carried by order and by badges, never by giving a flagged
 * attribute a different shape. Three stages: collapsed (badges, bar, value
 * count), expanded (values, blanks, dependent rules), then the caller's
 * `onShowOther` modal over the full distribution.
 *
 * **Outliers are marked, never corrected.** The value list flags what
 * {@link outlierValues} judges to be drift from a dominant house style, and
 * shows that dominant value alongside. The `drift` badge is a wider claim:
 * near-duplicate spellings anywhere in the attribute, including the tail this
 * card never names.
 */
import React from 'react';
import RuleLinkRow from './RuleLinkRow';
import AttributeSpreadBar from './AttributeSpreadBar';
import { spreadSegments } from './attributeSpread';
import { Badge, Button, InsightCard, ListRow, type BadgeVariant } from '../../shared';
import {
  attributeTailCount,
  outlierValues,
  NONE_VALUE,
  OTHER_VALUE,
  type BreakdownRow,
  type AttributeSignal,
  type AttributeSignalKind,
  type AttributeSummary,
} from '../../members/memberAnalytics';
import type { AttributeRuleRef } from '../../../../shared/rules/groupAttributeIndex';
import { pluralNoun } from '../../../../shared/utils/plural';

/**
 * Badge treatment per signal. `drift` is the only `warning`, because it is the
 * only signal that says something is wrong; a hidden tail is a fact about this
 * card's truncation, and rule coupling is a fact about the group.
 */
const SIGNAL_VARIANT: Record<AttributeSignalKind, BadgeVariant> = {
  drift: 'warning',
  tail: 'neutral',
  rule: 'primary',
};

/** Props for {@link AttributeHealthCard}. */
export interface AttributeHealthCardProps {
  /** The attribute's precomputed distribution (blank rate, distinct value count, top values). */
  summary: AttributeSummary;
  /**
   * Why this attribute ranks where it does, from
   * {@link module:sidepanel/components/members/memberAnalytics.attributeSignals}.
   * Rendered as badges in **every** stage, collapsed included. Empty is an
   * answer — nothing is flagged about this attribute.
   */
  signals?: readonly AttributeSignal[];
  /**
   * The feeding rules that reference this attribute. **Empty is an answer** — no
   * rule currently depends on it — and renders as no block rather than "0 rules".
   */
  rules: AttributeRuleRef[];
  /** Deep-links a dependent rule into the Rules tab. */
  onNavigateToRule?: (ruleId: string) => void;
  /**
   * Opens the full distribution, including every value folded into the
   * aggregated `Other` row. Omit and no "Show all" control is rendered — a
   * drill-in is only offered when something is wired to answer it.
   */
  onShowOther?: () => void;
  /**
   * Applies one value as a member filter and moves to the Members tab. Omit it
   * and the value rows stay plain text rather than offering a filter that goes
   * nowhere. The aggregated `Other` row is never offered either way — it stands
   * for a set of values, so there is no single filter it could apply.
   */
  onSelectValue?: (row: BreakdownRow) => void;
  /** Starts the card expanded. For stories and tests; the app opens cards on demand. */
  defaultExpanded?: boolean;
}

/**
 * One profile attribute's spread: its key, why it ranks where it does, a
 * segmented spread bar, and — one disclosure down — the values themselves, the
 * blank count, and any rule that depends on it.
 */
const AttributeHealthCard: React.FC<AttributeHealthCardProps> = ({
  summary,
  signals = [],
  rules,
  onNavigateToRule,
  onShowOther,
  onSelectValue,
  defaultExpanded = false,
}) => {
  const outliers = new Set(outlierValues(summary));
  const segments = spreadSegments(summary.rows);
  const blanks = summary.rows.find((row) => row.value === NONE_VALUE);
  const tailCount = attributeTailCount(summary);

  return (
    <InsightCard
      title={(titleId) => (
        <code
          id={titleId}
          className="truncate font-mono text-sm font-semibold text-neutral-900"
          title={summary.label}
        >
          {summary.key}
        </code>
      )}
      subject={summary.key}
      revealName="value breakdown"
      defaultExpanded={defaultExpanded}
      badges={
        signals.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {signals.map((signal) => (
              <li key={signal.kind}>
                <Badge variant={SIGNAL_VARIANT[signal.kind]} title={signal.description}>
                  {signal.label}
                </Badge>
              </li>
            ))}
          </ul>
        ) : undefined
      }
      headline={
        <>
          <AttributeSpreadBar rows={summary.rows} />
          <p className="text-xs text-neutral-600">
            {summary.distinct.toLocaleString()} {pluralNoun(summary.distinct, 'value')} ·{' '}
            {Math.round(summary.fillRate)}% populated
          </p>
        </>
      }
    >
      {segments.length > 0 && (
        <ul className="space-y-1">
          {segments.map(({ row, background }) => {
            const line = (
              <span className="flex w-full items-center justify-between gap-(--sp-inline) text-xs">
                <span className="flex min-w-0 items-center gap-(--sp-inline)">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-xs"
                    style={{ background }}
                  />
                  <span
                    className={`min-w-0 truncate font-mono ${
                      outliers.has(row.value) ? 'text-warning-text' : 'text-neutral-700'
                    }`}
                    title={outliers.has(row.value) ? 'Diverges from the dominant value' : row.label}
                  >
                    {outliers.has(row.value) && (
                      /* Text, not colour alone: colour is not an accessible
                       signal on its own. */
                      <span className="me-1 font-sans font-medium">Outlier:</span>
                    )}
                    {row.label}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-neutral-500">
                  {row.count.toLocaleString()} ({Math.round(row.pct)}%)
                </span>
              </span>
            );

            /* The tail stands for a set of values, not one, so there is no single
              filter it could apply — its drill-in is the "Show all" button below,
              which opens the full distribution instead. */
            const selectable = onSelectValue && row.value !== OTHER_VALUE;
            if (!selectable) {
              return (
                <li key={row.value} className="px-1 py-1">
                  {line}
                </li>
              );
            }

            return (
              <li key={row.value}>
                <ListRow
                  as="button"
                  density="compact"
                  onClick={() => onSelectValue(row)}
                  /* Names its destination and its filter before it is taken:
                    this list leaves the tab. */
                  ariaLabel={`Open Members filtered by ${summary.label}: ${row.label} — ${row.count.toLocaleString()} of ${summary.total.toLocaleString()} members`}
                >
                  {line}
                </ListRow>
              </li>
            );
          })}
        </ul>
      )}

      {/* A blank is the absence of a value, not a value people share, so it gets
        its own line rather than a row and a bar segment. */}
      {blanks && blanks.count > 0 && (
        <p className="border-t border-neutral-100 pt-2 text-xs text-neutral-500">
          Blank in {blanks.count.toLocaleString()} of {summary.total.toLocaleString()} members (
          {Math.round(blanks.pct)}%) — not a value.
        </p>
      )}

      {/* Stage three. Offered only when a caller can answer it, and only when
        there is genuinely something the card is not showing. */}
      {onShowOther && tailCount > 0 && (
        <Button
          variant="secondary"
          size="sm"
          fullWidth
          icon="chevron-right"
          iconPosition="right"
          onClick={onShowOther}
        >
          Show all {summary.distinct.toLocaleString()} values
        </Button>
      )}

      {/* Empty is an answer: no rule depends on this attribute today, and
        "0 rules" would read as a defect rather than a fact about coupling. */}
      {rules.length > 0 && (
        <div>
          <h3 className="text-xs font-medium text-neutral-600">
            Depended on by {rules.length} {pluralNoun(rules.length, 'rule')}
          </h3>
          <ul className="mt-1.5 space-y-1.5">
            {rules.map((rule) => (
              <li key={rule.ruleId}>
                <RuleLinkRow
                  name={rule.ruleName}
                  onSelect={onNavigateToRule ? () => onNavigateToRule(rule.ruleId) : undefined}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </InsightCard>
  );
};

export default AttributeHealthCard;
