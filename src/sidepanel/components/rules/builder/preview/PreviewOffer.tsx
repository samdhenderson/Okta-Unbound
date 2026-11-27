/**
 * @module sidepanel/components/rules/builder/preview/PreviewOffer
 * @description A preview button beside the sentence stating what pressing it
 * spends (`costSentence`), so no read is offered without its quote.
 *
 * A read whose cost is not a request count — the Profiles scan's pages at a
 * pace — passes its own sentence instead of a {@link VerbCost}.
 */
import React from 'react';
import { Button } from '../../../shared';
import { costSentence } from '../../../../selection/verbs/costSentence';
import type { VerbCost } from '../../../../selection/verbs/types';

/** Props for {@link PreviewOffer}. */
export interface PreviewOfferProps {
  /** The button's label. */
  label: string;
  /** What pressing it spends: a cost for `costSentence`, or the sentence itself. */
  quote: VerbCost | string;
  /** Spend it. */
  onClick: () => void;
  /** The primary action of its state. */
  primary?: boolean;
}

/**
 * A button and its quote.
 *
 * @param props - See {@link PreviewOfferProps}.
 */
const PreviewOffer: React.FC<PreviewOfferProps> = ({ label, quote, onClick, primary = false }) => (
  <div className="flex flex-wrap items-center gap-(--sp-field)">
    <Button size="sm" variant={primary ? 'primary' : 'secondary'} onClick={onClick}>
      {label}
    </Button>
    <span className="text-xs text-neutral-600">
      {typeof quote === 'string' ? quote : costSentence(quote)}
    </span>
  </div>
);

export default PreviewOffer;
