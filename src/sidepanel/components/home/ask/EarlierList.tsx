/**
 * @module sidepanel/components/home/ask/EarlierList
 * @description Questions recently asked in this org — tap one to ask it again.
 *
 * Only the question is remembered, never its answer: asking again reads again,
 * so nothing here can show a stale result.
 */
import React, { useId } from 'react';
import ListRow from '../../shared/ListRow';
import StretchedButton from '../../shared/StretchedButton';
import Eyebrow from '../../shared/Eyebrow';
import { questionText } from '../../../ask/copy';
import { getRelativeTime } from '../../../../shared/utils/dateFormat';
import type { AskHistoryEntry } from '../../../ask/historyStore';

/** Props for {@link EarlierList}. */
export interface EarlierListProps {
  /** The questions, newest first. */
  entries: AskHistoryEntry[];
  /** Ask one again. */
  onAsk: (entry: AskHistoryEntry) => void;
}

/** One remembered question: a row that asks it again. */
const EarlierRow: React.FC<{ entry: AskHistoryEntry; onAsk: (entry: AskHistoryEntry) => void }> = ({
  entry,
  onAsk,
}) => {
  const textId = useId();
  return (
    <ListRow as="li" density="compact" className="relative">
      <StretchedButton label="Ask again" describedBy={textId} onClick={() => onAsk(entry)} />
      <div className="flex items-center gap-3 min-w-0">
        <p id={textId} className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">
          {questionText(entry.verb, entry.slots)}
        </p>
        <span className="shrink-0 text-xs text-neutral-600">
          {getRelativeTime(new Date(entry.askedAt).toISOString())}
        </span>
      </div>
    </ListRow>
  );
};

/**
 * Render the list; nothing when it is empty.
 *
 * @param props - See {@link EarlierListProps}.
 */
const EarlierList: React.FC<EarlierListProps> = ({ entries, onAsk }) =>
  entries.length === 0 ? null : (
    <div className="space-y-2">
      <Eyebrow as="h3">Earlier</Eyebrow>
      <ul className="space-y-3">
        {entries.map((entry) => (
          <EarlierRow key={`${entry.askedAt}:${entry.verb}`} entry={entry} onAsk={onAsk} />
        ))}
      </ul>
    </div>
  );

export default EarlierList;
