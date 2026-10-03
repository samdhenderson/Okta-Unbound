/**
 * @module sidepanel/components/home/ask/AskTray
 * @description The band under the sentence, in exactly one mode at a time:
 * the picker for the open slot, the running line, the answer, a failure, or
 * the questions asked earlier.
 *
 * The picker wins over a shown answer: opening a slot to edit the question is
 * the reader moving on, and the answer is retired once the slot changes.
 */
import React from 'react';
import SlotPicker from './SlotPicker';
import AttributePicker from './AttributePicker';
import GrantingGroupPicker from './GrantingGroupPicker';
import HeldValuePicker from './HeldValuePicker';
import RunningLine from './RunningLine';
import CompareAnswerView from './CompareAnswerView';
import AccessAnswerView from './AccessAnswerView';
import BuildAnswerView from './BuildAnswerView';
import ComposeAnswerView from './ComposeAnswerView';
import FindAnswerView from './FindAnswerView';
import ThenChips from './ThenChips';
import EarlierList from './EarlierList';
import Button from '../../shared/Button';
import { failureText } from '../../../ask/copy';
import { fullViewOf } from '../../../ask/fullView';
import { isAttrPredicate, SLOT_KIND, type SlotValue } from '../../../ask/slots';
import type { AskAnswer } from '../../../ask/answers';
import type { UseHomeAsk } from '../../../hooks/useHomeAsk';
import type { JumpKind, JumpResult } from '../../../hooks/useJumpResolver';
import { useEntityNavigation } from '../../../contexts/NavigationContext';

/** Props for {@link AskTray}. */
export interface AskTrayProps {
  /** The Ask card's state and verbs. */
  ask: UseHomeAsk;
  /** Name searches, by kind. */
  searchers: Partial<Record<JumpKind, (query: string) => Promise<JumpResult[]>>>;
  /** Id of the picker region, which the pills' `aria-controls` names. */
  pickerId: string;
  /** Whether Home is on screen; gates the picker's search. */
  isActive: boolean;
}

/** The view for one answer, by verb. */
function AnswerView({
  answer,
  tapped,
  onTap,
}: {
  answer: AskAnswer;
  tapped: SlotValue | undefined;
  onTap: (value: SlotValue | null) => void;
}) {
  switch (answer.verb) {
    case 'compare':
      return <CompareAnswerView answer={answer} />;
    case 'access':
      return <AccessAnswerView answer={answer} />;
    case 'compose':
      return (
        <ComposeAnswerView
          answer={answer}
          tapped={tapped && isAttrPredicate(tapped) ? tapped : null}
          onTap={onTap}
        />
      );
    case 'find':
      return <FindAnswerView answer={answer} />;
    case 'build':
      return <BuildAnswerView answer={answer} />;
  }
}

/**
 * Render the tray; nothing when there is nothing to show.
 *
 * @param props - See {@link AskTrayProps}.
 */
const AskTray: React.FC<AskTrayProps> = ({ ask, searchers, pickerId, isActive }) => {
  const nav = useEntityNavigation();
  const { state } = ask;
  const { run, activeSlot } = state;

  let body: React.ReactNode = null;
  const slotKind = activeSlot ? SLOT_KIND[activeSlot] : null;
  const { scoped } = ask;
  if (activeSlot && scoped.kind === 'held-values' && run.status !== 'running') {
    body = (
      <HeldValuePicker
        id={pickerId}
        user={scoped.user}
        values={scoped.values}
        onPick={(predicate) => ask.fill(activeSlot, predicate)}
        onRetry={scoped.retry}
        onUnscope={ask.unscope}
      />
    );
  } else if (activeSlot && scoped.kind === 'granting-groups' && run.status !== 'running') {
    body = (
      <GrantingGroupPicker
        id={pickerId}
        app={scoped.app}
        groups={scoped.groups}
        onPick={(group) => ask.fill(activeSlot, group)}
        onRetry={scoped.retry}
        onUnscope={ask.unscope}
      />
    );
  } else if (activeSlot && slotKind === 'attrPredicate' && run.status !== 'running') {
    const current = state.slots[activeSlot];
    body = (
      <AttributePicker
        key={activeSlot}
        id={pickerId}
        list={ask.attributes}
        current={current && isAttrPredicate(current) ? current : undefined}
        onPick={(predicate) => ask.fill(activeSlot, predicate)}
        onClear={() => ask.clear(activeSlot)}
        onRetry={ask.retryAttributes}
      />
    );
  } else if (activeSlot && slotKind && slotKind !== 'attrPredicate' && run.status !== 'running') {
    body = (
      <SlotPicker
        key={activeSlot}
        id={pickerId}
        kind={slotKind}
        suggestions={ask.suggestions}
        search={searchers[slotKind]}
        enabled={isActive}
        autoFocus={state.pickerFocus}
        filled={state.slots[activeSlot] !== undefined}
        onPick={(ref) => ask.fill(activeSlot, ref)}
        onClear={() => ask.clear(activeSlot)}
      />
    );
  } else if (run.status === 'running') {
    body = <RunningLine progress={run.progress} />;
  } else if (run.status === 'failed') {
    body = (
      <p role="alert" className="text-sm text-danger-text">
        {failureText(run.reason)}
      </p>
    );
  } else if (run.status === 'done') {
    const intent = fullViewOf(run.answer, run.tapped);
    const reachable = intent !== null && nav.canNavigateTo(intent.type);
    body = (
      <div className="space-y-3">
        {/* Announced once it settles: the answer replaces the running line's status. */}
        <div role="status">
          {/* Keyed by run: a new answer starts with nothing opened or expanded. */}
          <AnswerView key={state.runId} answer={run.answer} tapped={run.tapped} onTap={ask.tap} />
        </div>
        <ThenChips chips={ask.chips} onAsk={ask.ask} />
        {reachable && (
          <Button
            variant="link"
            size="xs"
            icon="chevron-right"
            iconPosition="right"
            onClick={() => nav.navigateTo(intent)}
          >
            Full view
          </Button>
        )}
      </div>
    );
  } else if (ask.history.length > 0) {
    body = (
      <EarlierList
        entries={ask.history}
        onAsk={(entry) => ask.ask({ verb: entry.verb, slots: entry.slots, activeSlot: null })}
      />
    );
  }

  if (!body) return null;
  return (
    <div className="border-t border-neutral-200 bg-neutral-50 px-(--sp-card) py-3 rounded-b-md">
      {body}
    </div>
  );
};

export default AskTray;
