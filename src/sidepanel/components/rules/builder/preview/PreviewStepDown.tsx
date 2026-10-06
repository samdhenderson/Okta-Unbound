/**
 * @module sidepanel/components/rules/builder/preview/PreviewStepDown
 * @description The preview's step-down: who the condition matches, minus who the
 * rule's status scope does not reach, minus who it excludes, equals who it would
 * place. Each row states its number or names why there is none; the user-type
 * row is information beside the arithmetic, never a subtraction.
 */
import React from 'react';
import type { CountWithheldReason, PreviewOutcome, Shown } from './previewOutcome';
import { checkedLine, COUNT_WITHHELD_TEXT, matchSummary, notEvaluatedLine } from './previewCopy';

/** Props for {@link PreviewStepDown}. */
export interface PreviewStepDownProps {
  /** The finished preview. */
  outcome: PreviewOutcome;
}

/** A count, or its named absence in the non-answer register (`docs/design-system.md`). */
export const CountValue: React.FC<{ count: Shown<string>; text: Record<string, string> }> = ({
  count,
  text,
}) =>
  count.state === 'known' ? (
    <span className="text-sm font-semibold text-neutral-900 tabular-nums">
      {count.n.toLocaleString()}
    </span>
  ) : (
    <span className="text-xs italic text-neutral-600">{text[count.reason]}</span>
  );

/** How a screen reader says each sign. */
const SIGN_WORD = { '−': 'minus', '=': 'equals' } as const;

/** One labelled row of the step-down. */
const StepRow: React.FC<{
  label: string;
  /** The arithmetic sign: drawn as a glyph, spoken as a word. */
  sign?: '−' | '=';
  count: Shown<CountWithheldReason>;
  emphasis?: boolean;
  children?: React.ReactNode;
}> = ({ label, sign, count, emphasis = false, children }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-(--sp-field) px-(--sp-row-x) py-(--sp-row-y)">
    <dt className={`text-sm text-neutral-700 ${emphasis ? 'font-semibold text-neutral-900' : ''}`}>
      {sign && (
        <>
          <span aria-hidden="true">{sign} </span>
          <span className="sr-only">{SIGN_WORD[sign]} </span>
        </>
      )}
      {label}
    </dt>
    <dd className="min-w-0 text-right">
      <CountValue count={count} text={COUNT_WITHHELD_TEXT} />
    </dd>
    {children && <dd className="basis-full">{children}</dd>}
  </div>
);

/**
 * The step-down from matches to would-be members.
 *
 * @param props - See {@link PreviewStepDownProps}.
 */
const PreviewStepDown: React.FC<PreviewStepDownProps> = ({ outcome }) => {
  const { stepDown: steps, coverage } = outcome;
  const unevaluable = steps.unevaluable;
  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-700">
        {checkedLine(coverage, steps.matches.state === 'known' ? steps.matches.n : null)}
      </p>
      <dl className="divide-y divide-neutral-100 rounded-md border border-neutral-200">
        <StepRow label="Match the condition" count={steps.matches}>
          {unevaluable.state === 'known' && unevaluable.n > 0 && (
            <ul className="mt-1 space-y-0.5">
              {steps.matches.state === 'known' && (
                <li className="text-xs font-medium text-neutral-700">
                  {matchSummary(steps.matches.n, unevaluable.n)}
                </li>
              )}
              {unevaluable.reasons.map((tally) => (
                <li key={tally.reason} className="text-xs text-neutral-600">
                  {notEvaluatedLine(tally.n, tally.reason)}
                </li>
              ))}
            </ul>
          )}
        </StepRow>
        <StepRow sign="−" label="Not in status scope" count={steps.notInStatusScope} />
        <StepRow sign="−" label="Excluded by the rule" count={steps.excluded} />
        <StepRow sign="=" label="Would be members" count={steps.wouldBe} emphasis />
      </dl>
      <dl className="rounded-md bg-canvas px-(--sp-row-x) py-(--sp-row-y)">
        <div className="flex items-baseline justify-between gap-(--sp-field)">
          <dt className="text-xs text-neutral-600">
            Matches of a non-default user type (information, not subtracted)
          </dt>
          <dd className="min-w-0 text-right">
            <CountValue count={steps.customType} text={COUNT_WITHHELD_TEXT} />
          </dd>
        </div>
      </dl>
    </div>
  );
};

export default PreviewStepDown;
