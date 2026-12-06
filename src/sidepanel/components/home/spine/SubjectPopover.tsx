/**
 * @module sidepanel/components/home/spine/SubjectPopover
 * @description The small panel Spine's foot chip opens: who the Okta tab is on, and **Use
 * here**. With a subject in use it shows the subject's name and facts, **Open page** and **Stop
 * using**, plus **Use instead** once the Okta tab has moved on.
 *
 * @remarks
 * - A non-modal `role="dialog"` on the two hooks every overlay in the panel shares
 *   (`useDismissable`, `useFocusReturn`). Focus moves to its first button on open. Escape, a
 *   press outside or tabbing out closes it and hands focus back to the chip.
 * - It is anchored beside the chip and opens upward from the chip's foot slot, inside Spine's
 *   own container, so no scroller clips it and it covers the rows only while open. It is the
 *   one overlay that is not in flow, because opening in flow would move the rows the chip
 *   exists not to move.
 * - Its width is capped by the viewport less the spine and the gutters, so it holds at the
 *   360px floor.
 * - "Use here" is Home's verb and only makes the page Home's subject. The panel top's pill
 *   offers "Show here", which navigates. The two never share a control.
 */
import React, { useRef } from 'react';
import Button from '../../shared/Button';
import Eyebrow from '../../shared/Eyebrow';
import Icon from '../../shared/Icon';
import { useDismissable } from '../../shared/useDismissable';
import { useFocusReturn } from '../../shared/useFocusReturn';
import { costSentence } from '../../../selection/verbs/costSentence';
import { pluralize } from '../../../../shared/utils/plural';
import type { SubjectRef } from './taskRegistry';

/** What the panel offers. */
export type SubjectPopoverState =
  /** The Okta tab's entity, not in use. `free` when using it reads nothing. */
  | { mode: 'offer'; entity: SubjectRef; free: boolean }
  /**
   * The subject in use, its member count once read, and the Okta tab's entity
   * when it has moved to another one; `movedFree` when using that reads nothing.
   */
  | {
      mode: 'used';
      subject: SubjectRef;
      memberCount: number | null;
      movedTo: SubjectRef | null;
      movedFree: boolean;
    };

/** Props for {@link SubjectPopover}. */
export interface SubjectPopoverProps {
  /** The panel's DOM id: the chip's `aria-controls`. */
  id: string;
  /** What it offers. */
  state: SubjectPopoverState;
  /** The org's host, shown beside the kind. */
  host: string | null;
  /** The chip: focus returns there, and a press on it is not "outside". */
  returnFocusTo: React.RefObject<HTMLElement | null>;
  /** Close the panel. */
  onClose: () => void;
  /** Make the offered entity Home's subject: Use here, or Use instead. */
  onUse: () => void;
  /** Open the subject's page. */
  onOpen: () => void;
  /** Release the subject. */
  onStop: () => void;
}

const KIND_NOUN = { user: 'User', group: 'Group' } as const;
const KIND_GLYPH = { user: 'user', group: 'users' } as const;
const MEMBER = { one: 'member', other: 'members' };

/** `User · example.okta.com`, with a group's member count once it has been read. */
function metaLine(entity: SubjectRef, host: string | null, memberCount: number | null): string {
  return [
    KIND_NOUN[entity.kind],
    entity.kind === 'group' && memberCount !== null ? pluralize(memberCount, MEMBER) : null,
    host,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

/**
 * What pulling an entity in reads, in the house cost sentence, stated the same
 * way for Use here and for Use instead.
 */
function pullInNote(entity: SubjectRef, free: boolean): string {
  if (entity.kind === 'user') return 'Rows take the name. Nothing is read.';
  return `Rows take its name. Using it reads the member count. ${costSentence({
    requests: free ? 0 : 1,
    writes: 0,
  })}`;
}

/** The name, the kind, and the glyph tile beside them. */
const Header: React.FC<{ eyebrow: string; entity: SubjectRef; meta: string }> = ({
  eyebrow,
  entity,
  meta,
}) => (
  <div className="flex items-start gap-2">
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-light text-primary-dark"
    >
      <Icon type={KIND_GLYPH[entity.kind]} size="sm" />
    </span>
    <div className="min-w-0">
      <Eyebrow as="div">{eyebrow}</Eyebrow>
      <p className="text-sm font-semibold text-neutral-900 wrap-anywhere">{entity.name}</p>
      <p className="text-xs text-neutral-600 wrap-anywhere">{meta}</p>
    </div>
  </div>
);

/**
 * Render the panel, open.
 *
 * @param props - See {@link SubjectPopoverProps}.
 */
const SubjectPopover: React.FC<SubjectPopoverProps> = ({
  id,
  state,
  host,
  returnFocusTo,
  onClose,
  onUse,
  onOpen,
  onStop,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const dismiss = useDismissable(true, {
    containerRef: panelRef,
    triggerRef: returnFocusTo,
    onDismiss: onClose,
  });
  useFocusReturn(true, {
    containerRef: panelRef,
    returnTo: returnFocusTo,
    initialFocus: () => panelRef.current?.querySelector<HTMLElement>('button'),
  });

  const offer = state.mode === 'offer';

  return (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-label={offer ? 'Okta tab' : 'Home’s subject'}
      tabIndex={-1}
      onKeyDown={dismiss.onKeyDown}
      onBlur={dismiss.onBlur}
      className="absolute bottom-0 left-full z-30 ml-2 flex w-64 max-w-[calc(100vw_-_var(--spacing)*28)] flex-col gap-2 rounded-md border border-neutral-200 bg-white p-3 shadow-(--shadow-overlay) focus:outline-none"
    >
      {offer ? (
        <>
          <Header
            eyebrow="Okta tab"
            entity={state.entity}
            meta={metaLine(state.entity, host, null)}
          />
          <p className="text-xs text-neutral-600">{pullInNote(state.entity, state.free)}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={onUse}>
              Use here
            </Button>
          </div>
        </>
      ) : (
        <>
          <Header
            eyebrow="Home’s subject"
            entity={state.subject}
            meta={metaLine(state.subject, host, state.memberCount)}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={onOpen}>
              Open page
            </Button>
            <Button size="sm" variant="secondary" onClick={onStop}>
              Stop using
            </Button>
          </div>
          {state.movedTo && (
            <div className="space-y-2 border-t border-neutral-200 pt-2">
              <p className="text-xs text-neutral-600 wrap-anywhere">
                Okta tab moved to{' '}
                <span className="font-semibold text-neutral-900">{state.movedTo.name}</span>.{' '}
                {pullInNote(state.movedTo, state.movedFree)}
              </p>
              <Button size="sm" variant="secondary" onClick={onUse}>
                Use instead
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default SubjectPopover;
