/**
 * @module sidepanel/components/home/pinned/PinDetailCard
 * @description The selected pin, described: its facts from one read, when
 * that read happened, the questions it can start, and Open / Unpin.
 *
 * Before the read arrives the card shows what the pin stored — its name and
 * id — and says it is reading. A pin Okta reports gone keeps Unpin and loses
 * everything that would act on the entity. A failed read says so, beside any
 * facts still on show from the read before it.
 */
import React, { useId } from 'react';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import EntityIdentity from '../../shared/EntityIdentity';
import Eyebrow from '../../shared/Eyebrow';
import Icon from '../../shared/Icon';
import IconButton from '../../shared/IconButton';
import { askText } from '../../../ask/copy';
import type { AskPrefill } from '../../../ask/then';
import type { EntityFactsRead } from '../../../hooks/useEntityFacts';
import type { WorkingSetRef } from '../../../../shared/storage/workingSetStore';
import { formatTime } from '../../../../shared/utils/dateFormat';
import { KIND_NOUN, pinIdentity } from './pinIdentity';

/** Props for {@link PinDetailCard}. */
export interface PinDetailCardProps {
  /** The selected pin. */
  pin: WorkingSetRef;
  /** Its read. */
  detail: EntityFactsRead;
  /** Whether it can be read now; without a connected Okta tab it cannot. */
  readable: boolean;
  /** The questions it can start. */
  asks: AskPrefill[];
  /** Ask one. */
  onAsk: (ask: AskPrefill) => void;
  /** Open it in the panel; omitted when this build cannot open its kind. */
  onOpen?: () => void;
  /** Unpin it. */
  onUnpin: () => void;
}

/** The read's state, as one line; a failure is said apart, as an alert. */
function readLine(pin: WorkingSetRef, detail: EntityFactsRead, readable: boolean): string {
  const noun = KIND_NOUN[pin.kind];
  if (detail.lookup?.kind === 'missing') return `Okta reports no ${noun} with this id.`;
  if (detail.readAt !== null) return `Read at ${formatTime(detail.readAt)}`;
  if (detail.isLoading) return `Reading the ${noun}…`;
  return readable || detail.failed ? '' : `Open an Okta admin tab to read this ${noun}.`;
}

/**
 * Render the card.
 *
 * @param props - See {@link PinDetailCardProps}.
 */
const PinDetailCard: React.FC<PinDetailCardProps> = ({
  pin,
  detail,
  readable,
  asks,
  onAsk,
  onOpen,
  onUnpin,
}) => {
  const nameId = useId();
  const facts = detail.lookup?.kind === 'found' ? detail.lookup.facts : null;
  const gone = detail.lookup?.kind === 'missing';
  const identity = pinIdentity(pin, facts);
  const line = readLine(pin, detail, readable);

  return (
    <article aria-labelledby={nameId} className="space-y-3 border-t border-neutral-200 pt-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 items-center gap-2">
            <h4 id={nameId} className="truncate text-base font-semibold text-neutral-900">
              {identity.name}
            </h4>
            {identity.badge && (
              <Badge variant={identity.badge.variant}>{identity.badge.text}</Badge>
            )}
          </div>
          <EntityIdentity rows={identity.rows} />
        </div>
        <IconButton
          label={`Read this ${KIND_NOUN[pin.kind]} again`}
          variant="ghost"
          size="sm"
          disabled={detail.isLoading}
          onClick={detail.refresh}
        >
          <Icon type="refresh" size="sm" />
        </IconButton>
      </div>

      {/* Both regions stay mounted across pins, so a change of line is announced. */}
      <p role="status" className="text-xs text-neutral-600 empty:hidden">
        {line}
      </p>
      <p role="alert" className="text-xs text-neutral-700 empty:hidden">
        {detail.failed ? `This ${KIND_NOUN[pin.kind]} couldn’t be read just now.` : ''}
      </p>

      {!gone && asks.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>Ask</Eyebrow>
          <ul aria-label={`Questions about ${identity.name}`} className="flex flex-wrap gap-1.5">
            {asks.map((ask) => {
              const text = askText(ask);
              return (
                <li key={`${ask.verb}:${text}`}>
                  <Button size="xs" variant="secondary" onClick={() => onAsk(ask)}>
                    {text}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {onOpen && !gone && (
          <Button size="sm" onClick={onOpen}>
            Open
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onUnpin}>
          Unpin
        </Button>
      </div>
    </article>
  );
};

export default PinDetailCard;
