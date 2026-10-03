/**
 * @module sidepanel/components/home/ask/ComposeAttributeRow
 * @description One attribute in a Compose answer: its name and why it stands
 * out, and — only once the reader opens it — how its values split.
 *
 * Nothing is charted until the reader picks: the split bar and value list live
 * in the row's body, which exists only while the row is open. A named value is
 * a toggle: pressed, it is what the follow-up questions may carry; pressed
 * again, it is taken back. The folded tail and blanks are stated as lines, never
 * offered as values: neither is one value anyone holds.
 */
import React, { useId } from 'react';
import ListRow from '../../shared/ListRow';
import StretchedButton from '../../shared/StretchedButton';
import AttributeSpreadBar from '../../groups/detail/AttributeSpreadBar';
import { NONE_VALUE, OTHER_VALUE, type RankedAttribute } from '../../members/memberAnalytics';
import { signalText } from '../../../ask/copy';
import type { AttrPredicate } from '../../../ask/slots';

/** Props for {@link ComposeAttributeRow}. */
export interface ComposeAttributeRowProps {
  /** The attribute, ranked, with its signals. */
  attribute: RankedAttribute;
  /** Whether its values are shown. */
  open: boolean;
  /** Open or close it. */
  onToggle: () => void;
  /** The value the reader tapped, when it is one of this attribute's. */
  tapped: AttrPredicate | null;
  /** Tap one of its values, or `null` to take the tap back. */
  onTap: (predicate: AttrPredicate | null) => void;
}

/**
 * Render one attribute row.
 *
 * @param props - See {@link ComposeAttributeRowProps}.
 */
const ComposeAttributeRow: React.FC<ComposeAttributeRowProps> = ({
  attribute,
  open,
  onToggle,
  tapped,
  onTap,
}) => {
  const nameId = useId();
  const bodyId = useId();
  const { summary, signals } = attribute;
  const named = summary.rows.filter((row) => row.value !== NONE_VALUE && row.value !== OTHER_VALUE);
  const tail = summary.rows.find((row) => row.value === OTHER_VALUE);
  const blanks = summary.rows.find((row) => row.value === NONE_VALUE);
  const total = summary.total.toLocaleString();

  const body = open ? (
    <div id={bodyId} className="space-y-2 border-t border-neutral-100 px-3 py-2">
      <AttributeSpreadBar rows={summary.rows} />
      <div role="group" aria-label={`Ask about one ${summary.label} value`} className="space-y-1">
        {named.map((row) => {
          const pressed = tapped?.value === row.value;
          return (
            <ListRow
              key={row.value}
              as="button"
              density="compact"
              ariaPressed={pressed}
              state={pressed ? 'selected' : 'default'}
              onClick={() =>
                onTap(pressed ? null : { attr: summary.key, op: 'eq', value: row.value })
              }
            >
              <span className="flex w-full items-center justify-between gap-(--sp-inline) text-xs">
                <span className="min-w-0 truncate font-mono text-neutral-800">{row.label}</span>
                <span className="shrink-0 tabular-nums text-neutral-600">
                  {row.count.toLocaleString()} of {total}
                </span>
              </span>
            </ListRow>
          );
        })}
      </div>
      {tail && tail.count > 0 && (
        <p className="text-xs text-neutral-600">
          {tail.label}: {tail.count.toLocaleString()} of {total} members.
        </p>
      )}
      {blanks && blanks.count > 0 && (
        <p className="text-xs text-neutral-600">
          Blank in {blanks.count.toLocaleString()} of {total} members.
        </p>
      )}
    </div>
  ) : undefined;

  return (
    <ListRow as="li" density="compact" headerClassName="relative" body={body}>
      <StretchedButton
        // Constant: `expanded` carries open or closed.
        label="Values"
        describedBy={nameId}
        expanded={open}
        // Names the body only while it exists.
        controls={open ? bodyId : undefined}
        onClick={onToggle}
      />
      <p id={nameId} className="text-sm font-semibold text-neutral-900">
        {summary.label}
      </p>
      {signals.map((signal) => (
        <p key={signal.kind} className="text-xs text-neutral-700">
          {signalText(signal, summary)}
        </p>
      ))}
    </ListRow>
  );
};

export default ComposeAttributeRow;
