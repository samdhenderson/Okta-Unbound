/**
 * @module docsite/useTermCard
 * @description Open, close and placement for a glossary term's definition card.
 * @see docs/docs-site.md
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';

/** Fallbacks for `--dur-hover-intent` and `--dur-quick`: a timer cannot use a stylesheet that is not loaded. */
const HOVER_INTENT_FALLBACK_MS = 400;
const GRACE_FALLBACK_MS = 140;

/** Gap between the term and its card, and the card's minimum distance from every viewport edge. */
const GAP = 6;
const EDGE = 8;

/** The closer of the card that is open now, so opening one closes the other. */
let closeCurrent: (() => void) | null = null;

/** A duration token in milliseconds, or the fallback where no stylesheet defines it. */
const tokenMs = (token: string, fallback: number): number => {
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return fallback;
  return raw.endsWith('ms') ? value : raw.endsWith('s') ? value * 1000 : value;
};

/** Keys that open the card from a focused term, as on a disclosure. */
const OPEN_KEYS = new Set(['Enter', ' ', 'ArrowDown']);

/** The props {@link useTermCard} hands to the trigger span. */
export interface TermTriggerProps {
  ref: React.RefObject<HTMLElement | null>;
  'aria-describedby': string | undefined;
  onPointerEnter: React.PointerEventHandler<HTMLElement>;
  onPointerLeave: React.PointerEventHandler<HTMLElement>;
  onPointerDown: React.PointerEventHandler<HTMLElement>;
  onClick: React.MouseEventHandler<HTMLElement>;
  onFocus: React.FocusEventHandler<HTMLElement>;
  onBlur: React.FocusEventHandler<HTMLElement>;
  onKeyDown: React.KeyboardEventHandler<HTMLElement>;
}

/** The props {@link useTermCard} hands to the card span. */
export interface TermCardProps {
  ref: React.RefObject<HTMLElement | null>;
  id: string;
  onPointerEnter: React.PointerEventHandler<HTMLElement>;
  onPointerLeave: React.PointerEventHandler<HTMLElement>;
  onBlur: React.FocusEventHandler<HTMLElement>;
}

export interface TermCard {
  open: boolean;
  /** The id of the hidden definition the trigger is always described by. */
  definitionId: string;
  trigger: TermTriggerProps;
  card: TermCardProps;
}

export function useTermCard(): TermCard {
  const cardId = useId();
  const definitionId = `${cardId}-definition`;
  const triggerRef = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // The kind of the last pointer press on the trigger; focus after a tap must not start a timer.
  const lastPress = useRef('');
  const restoringFocus = useRef(false);

  const close = useCallback(() => {
    setPending(false);
    setLeaving(false);
    setOpen(false);
  }, []);

  // Timers are state plus an effect, so a cleanup cancels them on unmount.
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(
      () => {
        setPending(false);
        setOpen(true);
      },
      tokenMs('--dur-hover-intent', HOVER_INTENT_FALLBACK_MS),
    );
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(close, tokenMs('--dur-quick', GRACE_FALLBACK_MS));
    return () => window.clearTimeout(timer);
  }, [leaving, close]);

  useEffect(() => {
    if (!open) return;
    if (closeCurrent && closeCurrent !== close) closeCurrent();
    closeCurrent = close;
    return () => {
      if (closeCurrent === close) closeCurrent = null;
    };
  }, [open, close]);

  const within = useCallback(
    (node: unknown) =>
      node instanceof Node &&
      (triggerRef.current?.contains(node) === true || cardRef.current?.contains(node) === true),
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const focusInCard = cardRef.current?.contains(document.activeElement) === true;
      close();
      if (focusInCard) {
        restoringFocus.current = true;
        triggerRef.current?.focus({ preventScroll: true });
        restoringFocus.current = false;
      }
    };
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (event.pointerType === 'touch' && !within(event.target)) close();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, close, within]);

  // Against the term's last line box, since a term can wrap. Runs after the card has laid out and
  // before paint, and again on scroll and resize: the card follows its term rather than closing.
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const card = cardRef.current;
    if (!trigger || !card) return;
    const rects = trigger.getClientRects();
    const rect = rects.item(rects.length - 1) ?? trigger.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    // Not `innerHeight`: on a phone the layout viewport can be taller than the screen.
    const viewportHeight = document.documentElement.clientHeight;
    const { offsetWidth: width, offsetHeight: height } = card;
    const left = Math.min(Math.max(EDGE, rect.left), Math.max(EDGE, viewportWidth - width - EDGE));
    let top = rect.bottom + GAP;
    if (top + height > viewportHeight - EDGE && rect.top - GAP - height >= EDGE) {
      top = rect.top - GAP - height;
    }
    top = Math.max(EDGE, Math.min(top, viewportHeight - height - EDGE));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  const isTouch = (event: React.PointerEvent) => event.pointerType === 'touch';

  const trigger: TermTriggerProps = {
    ref: triggerRef,
    'aria-describedby': definitionId,
    onPointerEnter: (event) => {
      if (isTouch(event)) return;
      setLeaving(false);
      if (!open) setPending(true);
    },
    onPointerLeave: (event) => {
      if (isTouch(event)) return;
      setPending(false);
      if (open) setLeaving(true);
    },
    onPointerDown: (event) => {
      lastPress.current = event.pointerType;
    },
    onClick: () => {
      if (lastPress.current !== 'touch') return;
      setPending(false);
      setLeaving(false);
      setOpen((current) => !current);
    },
    onFocus: () => {
      if (restoringFocus.current || lastPress.current === 'touch') return;
      // A pointer press focuses too; only keyboard focus opens at once.
      if (lastPress.current) return;
      setPending(false);
      setLeaving(false);
      setOpen(true);
    },
    onBlur: (event) => {
      lastPress.current = '';
      if (!within(event.relatedTarget)) close();
    },
    onKeyDown: (event) => {
      lastPress.current = '';
      if (open || !OPEN_KEYS.has(event.key)) return;
      event.preventDefault();
      setOpen(true);
    },
  };

  const card: TermCardProps = {
    ref: cardRef,
    id: cardId,
    onPointerEnter: (event) => {
      if (!isTouch(event)) setLeaving(false);
    },
    onPointerLeave: (event) => {
      if (!isTouch(event)) setLeaving(true);
    },
    onBlur: (event) => {
      if (!within(event.relatedTarget)) close();
    },
  };

  return { open, definitionId, trigger, card };
}
