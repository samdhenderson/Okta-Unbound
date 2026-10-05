/**
 * @module sidepanel/components/home/ask/kindTone
 * @description Each Ask slot kind's colour, in tokens: the monogram on a filled
 * pill, the field's border at rest and open, and the panel its matches grow
 * into — so a user slot reads as a user everywhere it appears.
 *
 * Full class strings, never assembled: Tailwind finds a class only where it is
 * written whole.
 */
import type { SlotKind } from '../../../ask/slots';

/** One kind's classes. */
export interface KindTone {
  /** The filled pill's monogram. */
  mark: string;
  /** A pill or field border at rest. */
  rest: string;
  /** A pill or field border while it is the open slot. */
  open: string;
  /** A pill's border under the pointer. */
  hover: string;
  /** Text and glyphs in the kind's colour. */
  text: string;
  /** The field's input border at rest. */
  field: string;
  /** The highlighted match in the open panel: fill and text. */
  current: string;
}

/** The handoff's palette, in tokens: users green, apps amber, groups neutral, attributes primary. */
export const KIND_TONE: Readonly<Record<SlotKind, KindTone>> = {
  user: {
    mark: 'bg-success-light text-success-text rounded-full',
    rest: 'border-success/40',
    open: 'border-success',
    hover: 'hover:border-success',
    text: 'text-success-text',
    field: '[&_input]:border-success/40 [&_input]:focus:border-success',
    current: 'bg-success-light text-success-text',
  },
  group: {
    mark: 'bg-neutral-100 text-neutral-700 rounded-sm',
    rest: 'border-neutral-300',
    open: 'border-neutral-600',
    hover: 'hover:border-neutral-600',
    text: 'text-neutral-700',
    field: '[&_input]:border-neutral-300 [&_input]:focus:border-neutral-600',
    current: 'bg-neutral-100 text-neutral-900',
  },
  app: {
    mark: 'bg-warning-light text-warning-text rounded-sm',
    rest: 'border-warning/40',
    open: 'border-warning',
    hover: 'hover:border-warning',
    text: 'text-warning-text',
    field: '[&_input]:border-warning/40 [&_input]:focus:border-warning',
    current: 'bg-warning-light text-warning-text',
  },
  attrPredicate: {
    mark: 'bg-primary-light text-primary-text rounded-sm',
    rest: 'border-primary/40',
    open: 'border-primary',
    hover: 'hover:border-primary',
    text: 'text-primary-text',
    field: '[&_input]:border-primary/40 [&_input]:focus:border-primary',
    current: 'bg-primary-light text-primary-text',
  },
};

/**
 * The open field's input as the panel's top: its sides and top in the kind's
 * colour, focused or not, and no bottom edge, so it opens into the panel.
 */
export const KIND_TAB: Readonly<Record<SlotKind, string>> = {
  user: '[&_input]:border-x-success [&_input]:border-t-success [&_input]:focus:border-x-success [&_input]:focus:border-t-success',
  group:
    '[&_input]:border-x-neutral-600 [&_input]:border-t-neutral-600 [&_input]:focus:border-x-neutral-600 [&_input]:focus:border-t-neutral-600',
  app: '[&_input]:border-x-warning [&_input]:border-t-warning [&_input]:focus:border-x-warning [&_input]:focus:border-t-warning',
  attrPredicate:
    '[&_input]:border-x-primary [&_input]:border-t-primary [&_input]:focus:border-x-primary [&_input]:focus:border-t-primary',
};
