/**
 * @module sidepanel/components/shared/InsightCard
 * @description The anatomy every card on an insights surface shares: a name, the
 * badges saying why it ranks where it does, a headline that reads without a click,
 * and one disclosure holding the detail.
 *
 * Severity is carried by order and by badges, never by giving a flagged card a
 * different shape. Badges render in both stages, so a collapsed card still shows
 * why it ranks where it does.
 *
 * The header is covered by a {@link StretchedButton} carrying `aria-expanded` and
 * `aria-controls`; the overlay is scoped to the header, not the whole card, so a
 * click inside the opened body does not collapse it. The body stays mounted and
 * `inert` while collapsed, so folding a card resets nothing. The control's name
 * carries its subject, since a surface renders a grid of these.
 */
import React, { useId, useState } from 'react';
import ListRow from './ListRow';
import StretchedButton from './StretchedButton';
import Icon from './Icon';

/** Props for {@link InsightCard}. */
export interface InsightCardProps {
  /**
   * The card's name, as a node — a `<code>` for an attribute key, plain text for
   * a report. Given the `titleId` so the disclosure can point at it.
   */
  title: (titleId: string) => React.ReactNode;
  /**
   * Plain-text subject for the disclosure's accessible name, e.g. `department`.
   * Required because a grid of these otherwise names every control identically.
   */
  subject: string;
  /**
   * What the disclosure reveals, as a noun phrase — `"value breakdown"`,
   * `"factor list"`. Composed into "Show the {revealName} for {subject}".
   */
  revealName: string;
  /**
   * Why this card ranks where it does. Rendered in every stage, collapsed included.
   * Omit when nothing is flagged — that renders as no strip, not an empty one.
   */
  badges?: React.ReactNode;
  /**
   * The always-visible summary under the badges — a spread bar, a count line, or
   * both. This is what a collapsed card is read for.
   */
  headline?: React.ReactNode;
  /** The disclosed body. */
  children: React.ReactNode;
  /** Starts the card expanded. For stories and tests; surfaces open cards on demand. */
  defaultExpanded?: boolean;
}

/**
 * One insight: its name, why it is worth reading, a headline that needs no click,
 * and the detail one disclosure down.
 *
 * @example
 * ```tsx
 * <InsightCard
 *   title={(id) => <code id={id}>{summary.key}</code>}
 *   subject={summary.key}
 *   revealName="value breakdown"
 *   badges={<SignalBadges signals={signals} />}
 *   headline={<AttributeSpreadBar rows={summary.rows} />}
 * >
 *   <ValueList rows={summary.rows} />
 * </InsightCard>
 * ```
 *
 * @param props - See {@link InsightCardProps}.
 */
const InsightCard: React.FC<InsightCardProps> = ({
  title,
  subject,
  revealName,
  badges,
  headline,
  children,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const bodyId = useId();
  const titleId = useId();

  return (
    <ListRow
      headerClassName="relative"
      body={
        // `.disclose` animates `grid-template-rows` 0fr → 1fr with no JS
        // measurement; `inert` keeps the closed body out of the tab order and the
        // accessibility tree.
        <div id={bodyId} className="disclose" data-open={expanded} inert={!expanded || undefined}>
          <div>
            <div className="space-y-3 border-t border-neutral-100 px-(--sp-card) pb-(--sp-card) pt-3">
              {children}
            </div>
          </div>
        </div>
      }
    >
      <StretchedButton
        label={`${expanded ? 'Hide' : 'Show'} the ${revealName} for ${subject}`}
        describedBy={titleId}
        expanded={expanded}
        controls={bodyId}
        onClick={() => setExpanded((open) => !open)}
      />

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-(--sp-inline)">
          {title(titleId)}
          <Icon
            type="chevron-right"
            size="sm"
            aria-hidden="true"
            className={`shrink-0 text-neutral-400 transition-transform duration-(--dur-quick) ${
              expanded ? 'rotate-90' : ''
            }`}
          />
        </div>

        {/* Kept when collapsed: without them the surface's ordering has no
            visible cause. */}
        {badges}

        {headline}
      </div>
    </ListRow>
  );
};

export default InsightCard;
