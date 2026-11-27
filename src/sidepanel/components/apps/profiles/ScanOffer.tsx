/**
 * @module sidepanel/components/apps/profiles/ScanOffer
 * @description The Profiles pane before a scan — the offer first: one sentence
 * of what the scan finds, *Scan assignments* beside its cost, and *What gets
 * compared* folded underneath.
 *
 * The cost is pages and pace, never a duration: how long the walk takes depends
 * on everyone else's traffic, which the panel does not know. After a scan
 * stopped or failed, the same offer returns under the sentence that says why
 * nothing is shown.
 */
import React from 'react';
import { DetailSection } from '../../shared';
import PreviewOffer from '../../rules/builder/preview/PreviewOffer';
import type { ComparableAttributeSet } from '@/shared/appProfiles/appUserSchema';
import type { AssignmentScanCost } from '@/shared/appProfiles/assignmentScan';
import ComparedAttributes from './ComparedAttributes';
import { offerSentence, scanCostText } from './profilesText';

/** Props for {@link ScanOffer}. */
export interface ScanOfferProps {
  /** The app's display label. */
  appLabel: string;
  /** What gets compared. */
  attributes: ComparableAttributeSet;
  /** The paced cost, or `null` when the assignment counts could not be read. */
  cost: AssignmentScanCost | null;
  /** Start the scan; omitted when no Okta tab is connected. */
  onScan?: () => void;
  /** Why an earlier scan shows nothing — stopped, or failed at a step. */
  notice?: string;
}

/**
 * The before-scan offer.
 *
 * @param props - See {@link ScanOfferProps}.
 */
const ScanOffer: React.FC<ScanOfferProps> = ({ appLabel, attributes, cost, onScan, notice }) => (
  <div className="space-y-(--sp-rung)">
    <DetailSection>
      <div className="space-y-(--sp-field)">
        {/* Present from mount, so a notice filled in later is announced. */}
        <div role="status">
          {notice && <p className="text-sm font-semibold text-neutral-900">{notice}</p>}
        </div>
        <p className="text-sm text-neutral-700">{offerSentence(appLabel)}</p>
        {onScan ? (
          <PreviewOffer
            label={notice ? 'Scan again' : 'Scan assignments'}
            quote={scanCostText(cost)}
            onClick={onScan}
            primary
          />
        ) : (
          <div className="space-y-(--sp-field)">
            <p className="text-xs text-neutral-600">{scanCostText(cost)}</p>
            <p className="text-xs text-neutral-700">
              {"No Okta tab is connected, so a scan can't run. Open the org in a tab to scan."}
            </p>
          </div>
        )}
      </div>
    </DetailSection>
    <ComparedAttributes attributes={attributes} />
  </div>
);

export default ScanOffer;
