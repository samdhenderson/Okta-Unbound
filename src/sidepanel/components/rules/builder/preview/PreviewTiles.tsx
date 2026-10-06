/**
 * @module sidepanel/components/rules/builder/preview/PreviewTiles
 * @description Per target group: how many people the rule would place there, how
 * many would join, and how many would leave. A tile without an answer names why,
 * in place of the number — never a dash and never a zero.
 */
import React from 'react';
import { EntityLink, type GroupNameResolver } from '../../../shared';
import type { Shown, TargetTiles } from './previewOutcome';
import {
  COUNT_WITHHELD_TEXT,
  NO_TARGETS_TEXT,
  TILE_WITHHELD_TEXT,
  undecidedLossLine,
} from './previewCopy';
import { CountValue } from './PreviewStepDown';

/** Props for {@link PreviewTiles}. */
export interface PreviewTilesProps {
  /** One entry per target group, in the rule's order. */
  targets: readonly TargetTiles[];
  /** Names the group ids. */
  resolveGroupName?: GroupNameResolver;
}

/** One tile: a label over a number, or over the reason there is none. */
const Tile: React.FC<{
  label: string;
  count: Shown<string>;
  text: Record<string, string>;
  sign?: '+' | '−';
  children?: React.ReactNode;
}> = ({ label, count, text, sign, children }) => (
  <div className="min-w-0 rounded-md border border-neutral-200 bg-white px-(--sp-row-x) py-(--sp-row-y)">
    <dt className="text-xs font-medium text-neutral-600">{label}</dt>
    <dd className="mt-0.5">
      {count.state === 'known' && sign && (
        <span aria-hidden="true" className="text-sm font-semibold text-neutral-900">
          {sign}
        </span>
      )}
      <CountValue count={count} text={text} />
      {children}
    </dd>
  </div>
);

/**
 * The would-match, join and leave tiles for each target group.
 *
 * @param props - See {@link PreviewTilesProps}.
 */
const PreviewTiles: React.FC<PreviewTilesProps> = ({ targets, resolveGroupName }) => {
  if (targets.length === 0) {
    return <p className="text-sm italic text-neutral-600">{NO_TARGETS_TEXT}</p>;
  }
  return (
    <ul className="space-y-3">
      {targets.map((target) => (
        <li key={target.groupId} className="space-y-1">
          <EntityLink type="group" id={target.groupId} name={resolveGroupName?.(target.groupId)} />
          <dl
            className={`grid gap-(--sp-inline) ${
              [target.wouldBe, target.gain, target.lose].some((t) => t.state === 'withheld')
                ? 'grid-cols-1'
                : 'grid-cols-3'
            }`}
          >
            <Tile label="Would be members" count={target.wouldBe} text={COUNT_WITHHELD_TEXT} />
            <Tile label="Would join" count={target.gain} text={TILE_WITHHELD_TEXT} sign="+" />
            <Tile label="Would leave" count={target.lose} text={TILE_WITHHELD_TEXT} sign="−">
              {target.lose.state === 'known' && target.lose.undetermined.length > 0 && (
                <p className="mt-0.5 text-xs text-neutral-600">
                  {undecidedLossLine(target.lose.undetermined)}
                </p>
              )}
            </Tile>
          </dl>
        </li>
      ))}
    </ul>
  );
};

export default PreviewTiles;
