/**
 * @module sidepanel/components/export/ExportFooter
 * @description The Export configure view's sticky footer: the count, or the one
 * reason Download is off, beside Preview and Download CSV.
 *
 * @remarks
 * - A band at the scroller's bottom edge, in flow: `sticky` above the docked activity bar,
 *   so it consumes `--activity-h` for its offset.
 * - It measures itself and publishes `--export-footer-h` on its `TabPanel`
 *   (`[data-header-scope]`), which the configure view consumes as a scroll margin so a
 *   focused control is never scrolled underneath it. Nothing hard-codes its height.
 * - The message is one sentence derived from a typed code: an {@link ExportBlock} when
 *   Preview and Download are off, else the {@link ExportCountState}. Its copy lives in
 *   `exportCopy.ts`; nothing here reads it back.
 *
 * @see docs/page-shell.md
 */
import React, { useRef } from 'react';
import { Button } from '../shared';
import { usePublishedHeight } from '../../hooks/usePublishedHeight';
import type { ExportBlock } from '../../export/exportBlock';
import type { ExportCountState } from '../../export/exportCount';
import { blockSentence, countSentence } from './exportCopy';

/** Props for {@link ExportFooter}. */
export interface ExportFooterProps {
  /** The one reason Preview and Download are off, or `null` when they are on. */
  block: ExportBlock | null;
  /** What the footer can state about the row count while nothing blocks. */
  count: ExportCountState;
  /** Whether a fetch or export is in flight. */
  busy: boolean;
  /** Read the rows into the preview table. */
  onPreview: () => void;
  /** Download the CSV. */
  onDownload: () => void;
  /** Whether the Export tab is the visible one; a hidden tab publishes no height. */
  isActive: boolean;
  /** Keep the band in flow rather than sticky, for a frame that does not scroll. */
  sticky?: boolean;
}

/** The sticky footer for the Export configure view. */
const ExportFooter: React.FC<ExportFooterProps> = ({
  block,
  count,
  busy,
  onPreview,
  onDownload,
  isActive,
  sticky = true,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  usePublishedHeight(ref, '--export-footer-h', {
    scopeSelector: '[data-header-scope]',
    enabled: isActive && sticky,
  });

  const message = block ? blockSentence(block) : countSentence(count);
  const disabled = block !== null;

  return (
    <div
      ref={ref}
      data-testid="export-footer"
      className={`${
        sticky
          ? 'sticky bottom-[var(--activity-h,36px)] z-10 -mx-(--sp-gutter) px-(--sp-gutter)'
          : 'px-3 rounded-md border'
      } py-3 bg-white border-t border-neutral-200 flex flex-wrap items-center gap-x-3 gap-y-2`}
    >
      <p
        role="status"
        className={`flex-1 min-w-48 text-sm ${
          disabled ? 'text-neutral-900 font-medium' : 'text-neutral-700'
        }`}
        data-testid="export-footer-message"
      >
        {message}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" onClick={onPreview} disabled={disabled || busy} loading={busy}>
          Preview
        </Button>
        <Button
          variant="primary"
          icon="download"
          onClick={onDownload}
          disabled={disabled || busy}
          loading={busy}
        >
          Download CSV
        </Button>
      </div>
    </div>
  );
};

export default ExportFooter;
