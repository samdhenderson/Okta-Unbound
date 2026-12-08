/**
 * @module sidepanel/components/shared/Icon
 * @description The inline SVG icon registry. A single stateless component maps an
 * {@link IconType} name to a Tailwind-sized, `currentColor` stroked SVG, so stat cards, quick
 * actions and facets reference icons by name without importing an external icon library.
 *
 * @see docs/components.md
 */
import React from 'react';
import { objectGlyphs } from './icon/objectGlyphs';
import { actionGlyphs } from './icon/actionGlyphs';
import { statusGlyphs } from './icon/statusGlyphs';

/**
 * Every icon name this registry can render: the single list the `Icon` catalog
 * story maps over, so a new glyph cannot be missing from it. Add a name here and a
 * matching entry in one of the glyph groups under `icon/`; the map in {@link Icon} is typed
 * `Record<IconType, …>`, so the compiler rejects a name with no glyph.
 */
export const ICON_TYPES = [
  'users',
  'user',
  'user-list',
  'check',
  'alert',
  'bolt',
  'chart',
  'app',
  'building',
  'home',
  'lock',
  'refresh',
  'download',
  'upload',
  'settings',
  'trash',
  'pencil',
  'grip',
  'more',
  'eye',
  'eye-off',
  'plus',
  'minus',
  'search',
  'link',
  'external-link',
  'handoff',
  'pin',
  'list',
  'hand',
  'key',
  'sparkles',
  'filter',
  'pause',
  'shield',
  'clipboard',
  'clipboard-check',
  'arrow-left',
  'chevron-left',
  'chevron-right',
  'chevron-down',
  'caret-down',
  'corner-up-left',
  'close',
  'clock',
  'terminal',
  'book',
  'okta-ring',
] as const;

/** A name from {@link ICON_TYPES}. */
export type IconType = (typeof ICON_TYPES)[number];

/** Props for {@link Icon}. */
interface IconProps {
  /** Which glyph to render (see {@link IconType}). */
  type: IconType;
  /** Extra classes merged after the size class (e.g. a color token). */
  className?: string;
  /** Preset square dimensions: xs=12px, sm=16px, md=20px, lg=24px, xl=32px. */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /**
   * The glyph's accessible name, for the rare icon that **is** the answer rather
   * than decorating one. Omit it in the common case: without this prop the glyph
   * is `aria-hidden` and leaves the accessibility tree (`docs/ux-guidelines.md`).
   *
   * This is **not** the way to name a control: an icon-only button takes its
   * name from the button (`IconButton`'s `label`, or an `aria-label`).
   */
  label?: string;
}

/** Maps a {@link IconProps.size} to its Tailwind width/height classes. */
const sizeClasses = {
  xs: 'w-3 h-3',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  xl: 'w-8 h-8',
};

/**
 * Renders the named inline SVG icon. Returns `null` for an unknown `type`.
 * Color follows `currentColor`, so set it via `className` or an ancestor.
 *
 * **Decorative by default:** every glyph leaves the accessibility tree unless a
 * {@link IconProps.label} says it carries meaning of its own.
 */
const Icon: React.FC<IconProps> = ({ type, className = '', size = 'md', label }) => {
  const baseClasses = `${sizeClasses[size]} ${className}`;

  const icons: Record<IconType, React.ReactElement> = {
    ...objectGlyphs(baseClasses),
    ...actionGlyphs(baseClasses),
    ...statusGlyphs(baseClasses),
  };

  const glyph = icons[type];
  if (!glyph) return null;

  /*
    Cloned rather than threaded through thirty-odd literals, so no new glyph can
    miss the contract. `focusable="false"` goes with it because SVGs are focusable
    by default in some engines, which would put a decorative glyph in the tab order.
  */
  const a11y: React.SVGProps<SVGSVGElement> = label
    ? { role: 'img', 'aria-label': label }
    : { 'aria-hidden': true, focusable: 'false' };

  return React.cloneElement(glyph, a11y);
};

export default Icon;
