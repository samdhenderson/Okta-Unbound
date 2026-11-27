/**
 * @module sidepanel/components/shared/BulkTargetList
 * @description Paste a list of people, see exactly what looking them up costs,
 * and get back chips: who resolved, who is already there, and every entry that
 * did not resolve, flagged with why.
 *
 * The view over {@link module:sidepanel/hooks/useBulkTargetList}; it owns no
 * state and issues no request. Three rules it keeps on screen:
 *
 * - **Every quoted cost is exact.** The login lookup is one request per distinct
 *   sendable entry, stated before anything is sent; the email search is a
 *   separate offer with its own count, only for misses shaped like an email.
 * - **Nothing is dropped silently.** Each outcome is its own titled group of
 *   chips — not found, two people share this email, cannot be looked up as
 *   typed, Okta did not answer, not looked up — and an ambiguous email is never
 *   picked for the reader.
 * - **Absent is not zero.** "Already in the group" appears only when the roster
 *   is loaded; otherwise nobody is claimed to be a member.
 *
 * Chips are pasted values and Okta names — untrusted, rendered as React text.
 * The actions that move between phases (Look up, Edit list, Add) belong to the
 * dialog's footer, so this stays a body a modal can host.
 */
import React, { useId } from 'react';
import Button from './Button';
import Eyebrow from './Eyebrow';
import Icon from './Icon';
import IconButton from './IconButton';
import LoadingSpinner from './LoadingSpinner';
import Textarea from './Textarea';
import AlertMessage from './AlertMessage';
import { pluralize } from '../../../shared/utils/plural';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import { MAX_PASTED_TARGETS, type TargetEntry } from '../../hooks/bulkTargets';
import type { BulkTargetList as BulkTargetListState } from '../../hooks/useBulkTargetList';

/** Props for {@link BulkTargetList}. */
export interface BulkTargetListProps {
  /** The paste's state, from `useBulkTargetList`. */
  list: BulkTargetListState;
}

type Tone = 'neutral' | 'danger' | 'default';

const CHIP_TONES: Record<Tone, string> = {
  default: 'border-neutral-300 bg-white text-neutral-900',
  neutral: 'border-neutral-200 bg-neutral-50 text-neutral-600',
  danger: 'border-danger bg-danger-light text-danger-text',
};

/** One entry as a chip: its label, and a remove control when the reader may drop it. */
const Chip: React.FC<{
  label: string;
  title?: string;
  tone: Tone;
  onRemove?: () => void;
}> = ({ label, title, tone, onRemove }) => (
  <li
    className={`inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 ps-2.5 text-xs ${
      onRemove ? 'pe-0.5' : 'pe-2.5'
    } ${CHIP_TONES[tone]}`}
    title={title}
  >
    <span className="min-w-0 truncate">{label}</span>
    {onRemove && (
      <IconButton label={`Remove ${label}`} variant="ghost" size="sm" onClick={onRemove}>
        <Icon type="close" size="xs" />
      </IconButton>
    )}
  </li>
);

/** A titled group of chips, absent when it holds none. */
const ChipGroup: React.FC<{
  heading: string;
  note?: React.ReactNode;
  items: { index: number; entry: TargetEntry }[];
  chip: (entry: TargetEntry, index: number) => React.ReactNode;
}> = ({ heading, note, items, chip }) => {
  const headingId = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="space-y-1.5">
      <Eyebrow as="h3">
        <span id={headingId}>
          {heading} · {items.length.toLocaleString()}
        </span>
      </Eyebrow>
      {note && <p className="text-xs text-neutral-600">{note}</p>}
      <ul className="flex flex-wrap gap-1.5">
        {items.map(({ entry, index }) => chip(entry, index))}
      </ul>
    </section>
  );
};

/** The edit phase's statement of what the list is and what looking it up costs. */
const Quote: React.FC<{ list: BulkTargetListState }> = ({ list }) => {
  if (list.distinct === 0)
    return <p className="text-xs text-neutral-600">Nothing to look up yet.</p>;
  if (list.overCap) {
    return (
      <AlertMessage
        message={{
          type: 'danger',
          text: `This list has ${list.distinct.toLocaleString()} entries; one paste looks up at most ${MAX_PASTED_TARGETS.toLocaleString()}. Split it and paste the rest after.`,
        }}
      />
    );
  }
  return (
    <div className="space-y-1 text-xs text-neutral-600">
      <p>
        {pluralize(list.distinct, { one: 'distinct entry', other: 'distinct entries' })}
        {list.repeated > 0 && ` (${list.repeated.toLocaleString()} repeated, counted once)`}.{' '}
        {list.loginCost > 0 &&
          `Looking them up by login takes ${pluralize(list.loginCost, 'request')}.`}
      </p>
      {list.unsendable > 0 && (
        <p>
          {pluralize(list.unsendable, { one: 'entry', other: 'entries' })} cannot be looked up as
          typed — a space, a quote or another character no login carries — and will be flagged, not
          sent.
        </p>
      )}
    </div>
  );
};

/** The paste view: the field and its quote, the lookup's progress, or the chips. */
const BulkTargetList: React.FC<BulkTargetListProps> = ({ list }) => {
  if (list.phase === 'edit') {
    return (
      <div className="space-y-(--sp-field)">
        <Textarea
          label="Logins or emails, one per line"
          value={list.text}
          onChange={list.setText}
          rows={6}
          mono
          placeholder={'ada.lovelace@example.com\ngrace.hopper@example.com'}
        />
        <Quote list={list} />
      </div>
    );
  }

  if (list.phase === 'looking-up') {
    return (
      <LoadingSpinner
        size="md"
        message={
          list.running === 'email'
            ? `Searching ${pluralize(list.emailCost, 'email')}…`
            : `Looking up ${pluralize(list.loginCost, 'login')}…`
        }
        centered
      />
    );
  }

  const indexed = list.entries.map((entry, index) => ({ entry, index }));
  const of = (...kinds: TargetEntry['outcome']['kind'][]) =>
    indexed.filter(({ entry }) => kinds.includes(entry.outcome.kind));
  const notFound = of('not-found');
  const loginOnlyMisses = notFound.filter(
    ({ entry }) => entry.outcome.kind === 'not-found' && !entry.outcome.emailTried,
  ).length;
  const removable = (entry: TargetEntry, index: number, tone: Tone) => (
    <Chip key={index} label={entry.text} tone={tone} onRemove={() => list.remove(index)} />
  );
  const person = (entry: TargetEntry, index: number, tone: Tone, canRemove: boolean) => {
    const { outcome } = entry;
    if (!('user' in outcome)) return null;
    return (
      <Chip
        key={index}
        label={userDisplayName(outcome.user)}
        title={outcome.user.profile.login}
        tone={tone}
        {...(canRemove ? { onRemove: () => list.remove(index) } : {})}
      />
    );
  };

  return (
    <div className="space-y-(--sp-rung)">
      <ChipGroup
        heading="To add"
        items={of('resolved')}
        chip={(e, i) => person(e, i, 'default', true)}
      />
      <ChipGroup
        heading="Already in the group"
        note="Shown, not added again."
        items={of('member')}
        chip={(e, i) => person(e, i, 'neutral', false)}
      />
      <ChipGroup
        heading="Same person as an entry above"
        note="Counted once."
        items={of('same-person')}
        chip={(e, i) => removable(e, i, 'neutral')}
      />
      <ChipGroup
        heading="Not found"
        note={
          list.emailCost > 0 ? (
            <>
              No user has {loginOnlyMisses === 1 ? 'this login' : 'these logins'}.{' '}
              <Button variant="link" size="xs" onClick={() => void list.searchEmails()}>
                Search {pluralize(list.emailCost, 'email')}
              </Button>{' '}
              takes {pluralize(list.emailCost, 'more request')}.
            </>
          ) : (
            'No user has these as a login, or as an email where one was searched.'
          )
        }
        items={notFound}
        chip={(e, i) => removable(e, i, 'danger')}
      />
      <ChipGroup
        heading="Email shared by more than one person"
        note="Never picked for you. Paste the person’s login instead."
        items={of('ambiguous')}
        chip={(e, i) => removable(e, i, 'danger')}
      />
      <ChipGroup
        heading="Cannot be looked up as typed"
        items={of('unsendable')}
        chip={(e, i) => removable(e, i, 'danger')}
      />
      <ChipGroup
        heading="Okta did not answer"
        note="This says nothing about whether the user exists. Edit the list and look up again."
        items={of('failed')}
        chip={(e, i) => removable(e, i, 'danger')}
      />
      <ChipGroup
        heading="Not looked up"
        note="The lookup was stopped before it reached these."
        items={of('not-checked')}
        chip={(e, i) => removable(e, i, 'danger')}
      />
    </div>
  );
};

export default BulkTargetList;
