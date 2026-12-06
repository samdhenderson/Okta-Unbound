/**
 * @module sidepanel/components/shared/DisclosureRow
 * @description A chromeless full-width row that shows or hides the region below it: a
 * chevron, then the caller's content. For a tree node, where a bordered card per level nests.
 *
 * @see docs/components.md
 */
import React from 'react';
import Icon from './Icon';

type DisclosureRowSize = 'sm' | 'md';
type DisclosureRowAlign = 'start' | 'center';

/** Props for {@link DisclosureRow}. */
export interface DisclosureRowProps {
  /** Whether the region is showing. Sets the chevron and `aria-expanded`. */
  open: boolean;
  onToggle: () => void;
  /** The row's label. It is the button's accessible name, so it must hold text. */
  children: React.ReactNode;
  /** `id` of the region this row discloses, emitted as `aria-controls`. */
  controls?: string;
  /** Text and chevron scale: `md` is 14px text with a 16px chevron, `sm` is 12px with 12px. */
  size?: DisclosureRowSize;
  /** `start` pins the chevron to the first line of a label that wraps; `center` suits one line. */
  align?: DisclosureRowAlign;
  /** Layout only (indent, margin). Never colour or type. */
  className?: string;
}

const baseClasses =
  'flex w-full gap-1 rounded-sm text-left hover:bg-neutral-50 focus:outline-2 focus:outline-offset-2 focus:outline-primary';

const sizeClasses: Record<DisclosureRowSize, string> = {
  sm: 'text-xs',
  md: 'text-sm',
};

const chevronSize: Record<DisclosureRowSize, 'xs' | 'sm'> = {
  sm: 'xs',
  md: 'sm',
};

const alignClasses: Record<DisclosureRowAlign, string> = {
  start: 'items-start',
  center: 'items-center',
};

/** The nudge that centres the chevron on the first text line when the row is top-aligned. */
const chevronAlignClasses: Record<DisclosureRowAlign, string> = {
  start: 'mt-0.5',
  center: '',
};

/**
 * @example
 * ```tsx
 * <DisclosureRow open={isOpen} onToggle={() => setIsOpen((v) => !v)} controls={regionId}>
 *   <span className="min-w-0 break-all">saml2:Assertion</span>
 * </DisclosureRow>
 * {isOpen && <ul id={regionId}>…</ul>}
 * ```
 */
const DisclosureRow: React.FC<DisclosureRowProps> = ({
  open,
  onToggle,
  children,
  controls,
  size = 'md',
  align = 'start',
  className = '',
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={open}
    aria-controls={controls}
    className={`${baseClasses} ${sizeClasses[size]} ${alignClasses[align]} ${className}`.trim()}
  >
    <Icon
      type={open ? 'chevron-down' : 'chevron-right'}
      size={chevronSize[size]}
      className={`shrink-0 text-neutral-500 ${chevronAlignClasses[align]}`.trim()}
    />
    {children}
  </button>
);

export default DisclosureRow;
