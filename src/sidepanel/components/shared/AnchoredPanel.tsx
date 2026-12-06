/**
 * @module sidepanel/components/shared/AnchoredPanel
 * @description A small non-modal panel that floats beside the control that opened it and holds
 * a few facts and buttons.
 *
 * @remarks
 * - It is a non-modal `role="dialog"`. Focus moves to its first button on open. Escape, a press
 *   outside or tabbing out closes it and hands focus back to `returnFocusTo`.
 * - The caller positions it through `className`, inside a positioned ancestor that no scroller
 *   clips. For a list of choices use `Popover` or `Menu`, which open in flow.
 * - It renders only while open: the caller mounts it to open it and unmounts it to close it.
 *
 * @see docs/ux-guidelines.md
 */
import React, { useRef } from 'react';
import { useDismissable } from './useDismissable';
import { useFocusReturn } from './useFocusReturn';

/** Props for {@link AnchoredPanel}. */
export interface AnchoredPanelProps {
  /** The panel's DOM id: the opening control's `aria-controls`. */
  id: string;
  /** Accessible name of the dialog. */
  ariaLabel: string;
  /** The control that opened it: focus returns there, and a press on it is not "outside". */
  returnFocusTo: React.RefObject<HTMLElement | null>;
  /** Close the panel: Escape, an outside press, or tabbing out. */
  onClose: () => void;
  /** The panel's content. */
  children: React.ReactNode;
  /** Position and width classes only. */
  className?: string;
}

/** A floating non-modal dialog anchored to its opener. */
const AnchoredPanel: React.FC<AnchoredPanelProps> = ({
  id,
  ariaLabel,
  returnFocusTo,
  onClose,
  children,
  className = '',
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

  return (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-label={ariaLabel}
      tabIndex={-1}
      onKeyDown={dismiss.onKeyDown}
      onBlur={dismiss.onBlur}
      className={`flex flex-col gap-2 rounded-md border border-neutral-200 bg-white p-3 shadow-(--shadow-overlay) focus:outline-none ${className}`}
    >
      {children}
    </div>
  );
};

export default AnchoredPanel;
