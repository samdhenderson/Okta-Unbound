/**
 * @module sidepanel/components/shared/Modal
 * @description The accessible modal dialog, the canonical overlay for all pop-up UI. It
 * provides `role="dialog"` + `aria-modal`, a Tab focus trap, autofocus into the panel, focus
 * restoration on close, and Escape / overlay-click to dismiss.
 *
 * @remarks
 * - A dialog holding something that cannot be recovered once it closes passes
 *   {@link GuardClose}, which asks before the first close.
 * - Closing is animated. The panel is held in the DOM for one exit animation after `isOpen`
 *   flips false, but is `aria-hidden` + `inert` for that whole window, so nothing on a modal
 *   on its way out can be queried, focused or clicked.
 * - The overlay renders through a portal into the app shell's modal layer
 *   ({@link MODAL_LAYER_ID}), a node mounted after the scroll root, so no ancestor's DOM order,
 *   stacking context, `overflow` or `transform` can affect it. It shares `z-50` with the
 *   `ActivityBar`, where DOM order decides what paints on top.
 * - With no layer declared (a component test or a story) the overlay renders in place.
 * - The opening focus never scrolls: it is taken with `preventScroll`.
 *
 * @see docs/ux-guidelines.md
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../shared/Icon';
import Button from './Button';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useFocusReturn } from './useFocusReturn';

/**
 * A question put before a close that would discard something the reader cannot get back, such
 * as a one-time password Okta shows once.
 *
 * @remarks
 * While `active` is true, the first Escape, overlay click, × or guarded footer press does not
 * close the dialog. It asks, in the dialog, with two labelled verbs. A second Escape (or
 * overlay click) closes, so the dialog is still closable by keyboard.
 */
export interface GuardClose {
  /** Whether a close now would discard it. `false` closes at once, as usual. */
  active: boolean;
  /** The question, naming what is lost and how to get it again. */
  message: string;
  /** The control that returns to the dialog, named for what it returns to. */
  keepLabel: string;
  /** The control that closes anyway, named for what it gives up. */
  discardLabel: string;
}

interface ModalProps {
  /**
   * When false the modal closes. The panel is held in the DOM for the duration of
   * its exit animation (hidden from the accessible tree), then unmounted; while
   * false and settled the modal renders nothing.
   */
  isOpen: boolean;
  /** Invoked on Escape, overlay click, or the header close button. */
  onClose: () => void;
  /** Dialog title; wired to `aria-labelledby`. */
  title: string;
  /** Body content. */
  children: React.ReactNode;
  /**
   * Optional footer (typically action buttons), shown in a styled footer bar. A
   * function receives the dialog's own close request, so a footer control can
   * route through {@link ModalProps.guardClose} the way Escape does.
   */
  footer?: React.ReactNode | ((requestClose: () => void) => React.ReactNode);
  /** Ask before a close that would discard something. See {@link GuardClose}. */
  guardClose?: GuardClose;
  /** Max-width preset for the panel. Defaults to `md`. */
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
};

/**
 * `id` of the app shell's modal layer: the node every {@link Modal} overlay is
 * portalled into. Mounted by `App` after the scroll root, so an overlay always
 * paints above the equally-ranked `ActivityBar`. Nothing else may render into it.
 */
export const MODAL_LAYER_ID = 'okta-unbound-modal-layer';

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Upper bound on the exit hold, in milliseconds. Mirrors `--dur-quick` (140ms), the
 * `animate-panel-out` / `animate-overlay-out` duration in `tailwind.css`; keep the two in step
 * if that token moves.
 *
 * A fallback only: the hold is normally released by the panel's own
 * `animationend`/`transitionend`, which never arrive if the animation is
 * interrupted, an ancestor display-none's the panel, or the environment runs no
 * animations (jsdom, where `getComputedStyle().transitionDuration` is `''`).
 */
const EXIT_MS = 140;

/**
 * Accessible modal dialog.
 *
 * The exit is a JS mount-hold: the panel stays in the DOM until its exit animation
 * ends (or {@link EXIT_MS} elapses), `aria-hidden` + `inert` for that window, while
 * focus returns to the trigger immediately. Under `prefers-reduced-motion: reduce`
 * the hold is skipped and the panel unmounts synchronously.
 *
 * @example
 * ```tsx
 * <Modal
 *   isOpen={open}
 *   onClose={() => setOpen(false)}
 *   title="Confirm removal"
 *   footer={<Button variant="danger" onClick={confirm}>Remove</Button>}
 * >
 *   <p>This cannot be undone.</p>
 * </Modal>
 * ```
 */
const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  guardClose,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const guardRef = useRef<HTMLDivElement>(null);
  const [guarding, setGuarding] = useState(false);
  const titleId = useId();
  const reduced = useReducedMotion();

  // Mount-hold state machine. `present` keeps the panel in the DOM for one exit
  // animation after `isOpen` goes false; `closing` marks that window.
  //
  // Derived during render rather than in an effect, and `present` is lazily seeded
  // from `isOpen`, so a modal opened from the start has its panel in the first
  // commit (the focus effect below needs it there) and a closed one renders nothing.
  const [present, setPresent] = useState(isOpen);
  const [closing, setClosing] = useState(false);
  const [prevOpen, setPrevOpen] = useState(isOpen);

  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen);
    setGuarding(false);
    if (isOpen) {
      // Re-opening mid-exit is a legal transition: cancel the hold.
      setPresent(true);
      setClosing(false);
    } else if (present) {
      // Reduced motion skips the hold entirely — no animation to wait for.
      if (reduced) setPresent(false);
      else setClosing(true);
    }
  }

  // Release the hold on the panel's own exit animation, or on the timeout,
  // whichever lands first.
  useEffect(() => {
    if (!closing) return;
    const panel = panelRef.current;

    const finish = (event?: { target: unknown }) => {
      // Ignore animations/transitions bubbling up from content inside the panel.
      if (event && event.target !== panel) return;
      setPresent(false);
      setClosing(false);
    };

    const timer = window.setTimeout(finish, EXIT_MS);
    panel?.addEventListener('animationend', finish);
    panel?.addEventListener('transitionend', finish);
    return () => {
      window.clearTimeout(timer);
      panel?.removeEventListener('animationend', finish);
      panel?.removeEventListener('transitionend', finish);
    };
  }, [closing]);

  // A modal on its way out must not be re-closable — a second Escape or overlay
  // click during the exit would fire `onClose` again on an already-closed modal.
  //
  // A guarded close asks first; a close requested while the question is up
  // closes — so a second Escape still gets the reader out.
  const guardActive = guardClose?.active === true;
  const requestClose = useCallback(() => {
    if (closing) return;
    if (guardActive && !guarding) {
      setGuarding(true);
      return;
    }
    setGuarding(false);
    onClose();
  }, [closing, onClose, guardActive, guarding]);

  // The question takes focus, on its keep control, so Enter returns rather than
  // discards.
  useEffect(() => {
    if (guarding) guardRef.current?.querySelector<HTMLElement>('button:last-of-type')?.focus();
  }, [guarding]);

  // Nothing left to lose — a copy landed while the question was up — so the
  // question goes with it.
  if (guarding && !guardActive) setGuarding(false);

  // Remember the trigger, autofocus into the modal, and restore focus on close.
  // Keyed on `isOpen`, not `present`: focus returns to the trigger the instant the
  // modal is dismissed, not `EXIT_MS` later.
  useFocusReturn(isOpen, {
    containerRef: panelRef,
    initialFocus: () => {
      const panel = panelRef.current;
      return panel?.querySelector<HTMLElement>(FOCUSABLE) ?? panel;
    },
    // The overlay is fixed over its host, so there is nothing to scroll to. A host
    // that contains it in a page (the guide's stage) must not have its scroll taken.
    preventScroll: true,
  });

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key !== 'Tab') return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [requestClose],
  );

  if (!present) return null;

  const overlay = (
    <div
      className={`fixed inset-0 bg-black/60 backdrop-blur-[1px] flex items-center justify-center z-50 isolate ${
        closing ? 'animate-overlay-out pointer-events-none' : 'animate-overlay-in'
      }`}
      onClick={requestClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        // While closing the panel is pixels only, so `isOpen === false` means "the
        // dialog is gone" the moment it flips.
        aria-hidden={closing || undefined}
        inert={closing || undefined}
        tabIndex={-1}
        className={`bg-white rounded-md shadow-xl ${sizeClasses[size]} w-full mx-4 my-4 max-h-[calc(100vh-2rem)] flex flex-col focus:outline-none ${
          closing ? 'animate-panel-out' : 'animate-panel-in'
        }`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        style={{ fontFamily: 'var(--font-primary)' }}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 shrink-0">
          <h3 id={titleId} className="text-lg font-semibold text-neutral-900">
            {title}
          </h3>
          <button
            onClick={requestClose}
            className="text-neutral-400 hover:text-neutral-700 transition-colors duration-(--dur-instant) p-1 rounded-md hover:bg-neutral-50"
            aria-label="Close modal"
          >
            <Icon type="close" size="md" />
          </button>
        </div>

        <div className="px-6 py-4 flex-1 min-h-0 overflow-y-auto scrollable-list">
          {children}
          {guarding && guardClose && (
            <p
              role="alert"
              className="mt-(--sp-field) rounded-md border border-warning-light bg-warning-light px-3 py-2 text-sm text-warning-text"
            >
              {guardClose.message}
            </p>
          )}
        </div>

        {guarding && guardClose ? (
          <div
            ref={guardRef}
            className="flex flex-wrap items-center justify-end gap-3 px-6 py-4 bg-neutral-50 rounded-b-md border-t border-neutral-200 shrink-0"
          >
            <Button variant="secondary" size="sm" onClick={requestClose}>
              {guardClose.discardLabel}
            </Button>
            <Button variant="primary" size="sm" onClick={() => setGuarding(false)}>
              {guardClose.keepLabel}
            </Button>
          </div>
        ) : (
          footer && (
            <div className="flex items-center justify-end gap-3 px-6 py-4 bg-neutral-50 rounded-b-md border-t border-neutral-200 shrink-0">
              {typeof footer === 'function' ? footer(requestClose) : footer}
            </div>
          )
        )}
      </div>
    </div>
  );

  // Resolved on the render that shows the overlay, not latched at mount: nearly
  // every Modal mounts closed during the shell's first commit, before the layer
  // node exists.
  const layer = document.getElementById(MODAL_LAYER_ID);
  return layer ? createPortal(overlay, layer) : overlay;
};

export default Modal;
