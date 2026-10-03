/**
 * @module sidepanel/components/home/ask/ComposeAnswerView
 * @description A settled Compose: the attributes that stand out, each with its
 * reasons, then every other attribute — and nothing charted until the reader
 * opens one.
 */
import React, { useId, useState } from 'react';
import AnswerHeadline from './AnswerHeadline';
import ComposeAttributeRow from './ComposeAttributeRow';
import Button from '../../shared/Button';
import Eyebrow from '../../shared/Eyebrow';
import { composeText } from '../../../ask/copy';
import type { ComposeAnswer } from '../../../ask/answers';
import type { AttrPredicate } from '../../../ask/slots';
import type { RankedAttribute } from '../../members/memberAnalytics';

/** Props for {@link ComposeAnswerView}. */
export interface ComposeAnswerViewProps {
  /** The answer. */
  answer: ComposeAnswer;
  /** The value the reader tapped, if any. */
  tapped: AttrPredicate | null;
  /** Tap a value, or `null` to take the tap back. */
  onTap: (predicate: AttrPredicate | null) => void;
}

/** How many quiet attributes show before the rest are asked for. */
const QUIET_PREVIEW = 6;

/**
 * Render a Compose answer.
 *
 * @param props - See {@link ComposeAnswerViewProps}.
 */
const ComposeAnswerView: React.FC<ComposeAnswerViewProps> = ({ answer, tapped, onTap }) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [allQuiet, setAllQuiet] = useState(false);
  const quietId = useId();
  const { headline, lines } = composeText(answer);

  if (answer.completeness !== 'complete') return <AnswerHeadline headline={headline} />;

  const list = (attributes: RankedAttribute[], id?: string) => (
    <ul id={id} className="space-y-1.5">
      {attributes.map((attribute) => {
        const { key } = attribute.summary;
        return (
          <ComposeAttributeRow
            key={key}
            attribute={attribute}
            open={openKey === key}
            onToggle={() => setOpenKey(openKey === key ? null : key)}
            tapped={tapped?.attr === key ? tapped : null}
            onTap={onTap}
          />
        );
      })}
    </ul>
  );

  const { signals, quiet } = answer;
  const shownQuiet = allQuiet ? quiet : quiet.slice(0, QUIET_PREVIEW);
  return (
    <div className="space-y-3">
      <AnswerHeadline headline={headline} lines={lines} />
      {signals.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow as="h3">Stands out</Eyebrow>
          {list(signals)}
        </div>
      )}
      {quiet.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow as="h3">{signals.length > 0 ? 'Other attributes' : 'Attributes'}</Eyebrow>
          {list(shownQuiet, quietId)}
          {/* A toggle, not a one-way link, so the focused control never unmounts. */}
          {quiet.length > QUIET_PREVIEW && (
            <Button
              variant="link"
              size="xs"
              expanded={allQuiet}
              controls={quietId}
              onClick={() => setAllQuiet(!allQuiet)}
            >
              {allQuiet ? 'Show fewer' : `Show all ${quiet.length.toLocaleString()}`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

export default ComposeAnswerView;
