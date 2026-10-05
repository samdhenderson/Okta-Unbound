/**
 * @module sidepanel/components/palette/PaletteRowBody
 * @description The inside of a suggestion row — glyph, label, optional second
 * line, optional right-edge mark. The class string that wraps it lives beside
 * this in `paletteRowStyles`.
 *
 * Its one consumer is the API Explorer's path field (`PathCombobox`), whose
 * suggestions are `role="option"` inside a `role="listbox"`, where an
 * interactive child is a `nested-interactive` axe violation and a focusable
 * option would defeat the `aria-activedescendant` model the field depends on.
 * So the element is the caller's and the interior is here.
 */
import React from 'react';
import Icon, { type IconType } from '../shared/Icon';

/** Props for {@link PaletteRowBody}. */
export interface PaletteRowBodyProps {
  /** Glyph from the shared {@link Icon} registry. */
  icon: IconType;
  /** Primary line — the section name, the entity's name, the endpoint path. */
  label: string;
  /** Optional second line: a description, a status, a login, a summary. */
  secondary?: string;
  /** Right-edge mark: a destination, a default, a group name. */
  trailing?: React.ReactNode;
  /** Whether this row is the one the reader is on or pointed at. Tints it. */
  isCurrent?: boolean;
  /** The current row's glyph colour. Defaults to primary, matching `paletteRowClassName`. */
  currentIconClass?: string;
  /** Render the label in a monospace face — for a row whose label is a path. */
  mono?: boolean;
}

/**
 * The inside of a suggestion row. The caller supplies the element around it.
 *
 * @param props - See {@link PaletteRowBodyProps}.
 */
const PaletteRowBody: React.FC<PaletteRowBodyProps> = ({
  icon,
  label,
  secondary,
  trailing,
  isCurrent = false,
  currentIconClass = 'text-primary-text',
  mono = false,
}) => (
  <>
    <Icon
      type={icon}
      size="sm"
      className={`shrink-0 ${isCurrent ? currentIconClass : 'text-neutral-500'}`}
    />
    <span className="flex-1 min-w-0">
      <span className={`block truncate ${mono ? 'font-mono' : ''}`}>{label}</span>
      {secondary && <span className="block truncate text-xs text-neutral-600">{secondary}</span>}
    </span>
    {trailing && <span className="shrink-0 text-xs font-medium">{trailing}</span>}
  </>
);

export default PaletteRowBody;
