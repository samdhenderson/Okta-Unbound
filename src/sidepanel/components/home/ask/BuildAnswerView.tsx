/**
 * @module sidepanel/components/home/ask/BuildAnswerView
 * @description A settled Build: what the rule would do, the expression it
 * would carry, the rules that already do the same, and the hand-off that
 * drafts it in the rule builder.
 *
 * Nothing here writes. "Draft the rule" opens the Rules tab's builder on a new
 * rule targeting the group, with the expression as its condition; the reader
 * names the rule and confirms the create there. Without a builder route the
 * hand-off is omitted, never shown disabled.
 */
import React from 'react';
import AnswerHeadline from './AnswerHeadline';
import Button from '../../shared/Button';
import EntityLink from '../../shared/EntityLink';
import Eyebrow from '../../shared/Eyebrow';
import RawExpressionWell from '../../shared/RawExpressionWell';
import { buildText } from '../../../ask/copy';
import type { BuildAnswer } from '../../../ask/answers';
import { useEntityNavigation } from '../../../contexts/NavigationContext';

/** Props for {@link BuildAnswerView}. */
export interface BuildAnswerViewProps {
  /** The answer. */
  answer: BuildAnswer;
}

/**
 * Render a Build answer.
 *
 * @param props - See {@link BuildAnswerViewProps}.
 */
const BuildAnswerView: React.FC<BuildAnswerViewProps> = ({ answer }) => {
  const nav = useEntityNavigation();
  const { headline, lines } = buildText(answer);
  const { outcome, group } = answer;
  if (outcome.kind !== 'preview') return <AnswerHeadline headline={headline} />;

  return (
    <div className="space-y-3">
      <AnswerHeadline headline={headline} lines={lines} />
      <div className="space-y-1">
        <Eyebrow as="h3">Expression</Eyebrow>
        <RawExpressionWell expression={outcome.expression} />
      </div>
      {outcome.overlaps && outcome.overlaps.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow as="h3">Already feeding {group.name}</Eyebrow>
          <ul aria-label="Rules with this exact condition" className="flex flex-wrap gap-1.5">
            {outcome.overlaps.map((rule) => (
              <li key={rule.id} className="max-w-full">
                <EntityLink type="rule" id={rule.id} name={rule.name} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {nav.canDraftRule() && (
        <Button
          size="sm"
          icon="chevron-right"
          iconPosition="right"
          onClick={() =>
            nav.navigateTo({
              type: 'rule',
              draft: { groupId: group.id, expression: outcome.expression },
            })
          }
        >
          Draft the rule for {group.name}
        </Button>
      )}
    </div>
  );
};

export default BuildAnswerView;
