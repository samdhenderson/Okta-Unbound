/**
 * @module sidepanel/components/home/FigureNumber
 * @description The number column shared by Home's findings and its reports, so
 * the two cards stacked on one tab cannot set a number differently.
 */
import React from 'react';

/** Props for {@link FigureNumber}. */
export interface FigureNumberProps {
  /** The count, or `null` when nothing behind it can support one. */
  value: number | null;
}

/**
 * A row's leading number.
 *
 * At least `2.6ch` of `tabular-nums`, so the sentences beside it share one left
 * edge and an em dash occupies the space a number would. A minimum rather than a
 * fixed width: a four-digit org widens the column instead of spilling out of it.
 * `self-stretch` takes the height from the text block, so the column stays
 * matched if a note wraps.
 *
 * A missing value dims to `text-neutral-400` and is hidden from assistive
 * technology — the sentence beside it already says what is missing.
 *
 * @param props - See {@link FigureNumberProps}.
 */
const FigureNumber: React.FC<FigureNumberProps> = ({ value }) => (
  <span
    aria-hidden={value === null ? 'true' : undefined}
    className="flex shrink-0 items-center self-stretch"
  >
    <span
      className={`min-w-[2.6ch] text-right text-3xl leading-none tabular-nums ${
        value === null ? 'font-normal text-neutral-400' : 'font-semibold text-neutral-900'
      }`}
    >
      {value === null ? '—' : value.toLocaleString()}
    </span>
  </span>
);

export default FigureNumber;
