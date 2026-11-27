/**
 * @module sidepanel/components/apps/detail/AccessHealthChecks
 * @description The Access pane's opening: what the health checks found in how
 * an app is assigned, or one quiet line saying they found nothing.
 *
 * Each finding is drawn from its reason code through
 * {@link module:sidepanel/components/apps/detail/appAccessText.findingText}, so
 * nothing here decides whether a check fired. A finding's mark pairs a shape
 * and a character (`!` for a warning, `i` for a note) with screen-reader text —
 * status is never colour alone.
 *
 * Before the assigned users are counted, an empty list narrows its claim to the
 * checks that ran rather than calling the app clean.
 *
 * The individual-assignment finding links into the Profiles pane, which finds
 * the individual assignments a group could hold instead — that link is the
 * feature's way in, so it reads as a link, not a hint.
 */
import React from 'react';
import Icon from '../../shared/Icon';
import { TextLink } from '../../shared';
import type { AccessFinding, IndividualCheckState } from './appAccess';
import { findingText, noFindingsText, type FindingTone } from './appAccessText';

/** Props for {@link AccessHealthChecks}. */
export interface AccessHealthChecksProps {
  /** The findings, in check order. */
  findings: AccessFinding[];
  /** The app's display label. */
  appLabel: string;
  /** How many groups are assigned — for the narrowed no-findings line. */
  groupCount: number;
  /** Where the read-dependent individual-assignment check stands. */
  individualCheck: IndividualCheckState;
  /** Open the Profiles pane; the individual-assignment finding links to it. */
  onOpenProfiles?: () => void;
}

/** Mark, screen-reader prefix and token classes per tone. */
const TONE: Record<FindingTone, { mark: string; srText: string; classes: string }> = {
  warning: { mark: '!', srText: 'Warning:', classes: 'bg-warning-light text-warning-text' },
  note: { mark: 'i', srText: 'Note:', classes: 'bg-primary-light text-primary-text' },
};

/** A stable key for a finding: its code plus what it names. */
function findingKey(finding: AccessFinding): string {
  switch (finding.code) {
    case 'individual-alongside-groups':
      return finding.code;
    case 'attribute-priority':
      return `${finding.code}:${finding.attribute}`;
    default:
      return `${finding.code}:${finding.groupId}`;
  }
}

/** The health checks' findings, or the line that says there are none. */
const AccessHealthChecks: React.FC<AccessHealthChecksProps> = ({
  findings,
  appLabel,
  groupCount,
  individualCheck,
  onOpenProfiles,
}) => {
  if (findings.length === 0) {
    return (
      <p
        className="flex items-start gap-(--sp-inline) text-sm text-neutral-700"
        data-testid="access-no-findings"
      >
        {/* A check mark asserts "clean"; while people are uncounted the claim is
            narrowed, so the mark is withheld with it. */}
        {individualCheck !== 'pending' && (
          <Icon type="check" size="sm" className="mt-0.5 shrink-0 text-success-text" />
        )}
        <span>{noFindingsText(appLabel, groupCount, individualCheck)}</span>
      </p>
    );
  }

  return (
    <ul
      aria-label="Health checks"
      className="divide-y divide-neutral-100 rounded-md border border-neutral-200 bg-white"
      data-testid="access-findings"
    >
      {findings.map((finding) => {
        const text = findingText(finding, appLabel);
        const tone = TONE[text.tone];
        return (
          <li
            key={findingKey(finding)}
            className="flex items-start gap-(--sp-inline) px-(--sp-row-x) py-(--sp-row-y)"
            data-finding={finding.code}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${tone.classes}`}
            >
              {tone.mark}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-neutral-900">
                <span className="sr-only">{tone.srText} </span>
                {text.headline}
              </p>
              <p className="text-xs text-neutral-600">{text.detail}</p>
              {finding.code === 'individual-alongside-groups' && onOpenProfiles && (
                <TextLink
                  size="sm"
                  onClick={onOpenProfiles}
                  className="mt-(--sp-field) inline-flex items-center gap-(--sp-inline)"
                >
                  Find the ones a group could hold in Profiles
                  <Icon type="chevron-right" size="xs" aria-hidden="true" />
                </TextLink>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
};

export default AccessHealthChecks;
