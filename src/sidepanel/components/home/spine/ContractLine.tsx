/**
 * @module sidepanel/components/home/spine/ContractLine
 * @description The one sentence under Spine: what every task row does. It is the tablist's
 * description, so a screen reader hears it on entering the kinds.
 *
 * @remarks
 * - The sentence is exactly true: Home only navigates or asks, and every write happens behind a
 *   confirm on its own page.
 * - It follows the same truth the rows do. While they are plain text it promises nothing they
 *   cannot do.
 * - It does not say why the rows are plain text. The panel top states the connection once, for
 *   every section.
 *
 * @see docs/scheduler.md
 */
import React from 'react';

/**
 * Whether the rows are controls: `live`; an Okta tab is open but its session is
 * signed out or it does not answer: `unreachable`; no Okta tab: `no-tab`.
 */
export type ContractState = 'live' | 'unreachable' | 'no-tab';

/** Props for {@link ContractLine}. */
export interface ContractLineProps {
  /** The sentence's id: the tablist's `aria-describedby`. */
  id: string;
  /** What the rows can do now. */
  state: ContractState;
}

/** The sentence while an Okta tab is open. */
const CONTRACT_CONNECTED =
  'Each task leads to the page or check that answers it. Nothing changes in Okta until you confirm there.';

/** The sentence with no Okta tab, when the rows are plain text. */
const CONTRACT_NO_TAB =
  'Each task leads to the page or check that answers it, once an Okta admin page is open in this window.';

/** The sentence with an Okta tab the panel cannot use, when the rows are plain text. */
const CONTRACT_UNREACHABLE =
  'Each task leads to the page or check that answers it, once the panel can reach your Okta session.';

const SENTENCE: Readonly<Record<ContractState, string>> = {
  live: CONTRACT_CONNECTED,
  unreachable: CONTRACT_UNREACHABLE,
  'no-tab': CONTRACT_NO_TAB,
};

/**
 * Render the sentence.
 *
 * @param props - See {@link ContractLineProps}.
 */
const ContractLine: React.FC<ContractLineProps> = ({ id, state }) => (
  <p id={id} className="px-0.5 text-xs text-neutral-600">
    {SENTENCE[state]}
  </p>
);

export default ContractLine;
