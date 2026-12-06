/**
 * @module sidepanel/components/shared/LegendItem
 * @description One chart legend entry: a swatch, a label and a trailing figure. With `onToggle`
 * it is a toggle button for the value it names.
 *
 * @see docs/components.md
 */
import React from 'react';

/** `muted` italicises a bucket that is not a real value (a blank, a folded tail). */
export type LegendItemTone = 'default' | 'muted';

/** Props for {@link LegendItem}. */
export interface LegendItemProps {
  label: string;
  /** A CSS `background` value. Comes from the theme's chart palette, never a literal. */
  swatch: string;
  /** A figure after the label, such as a share. */
  trailing?: string;
  /** Whether the entry's value is selected. Reflected as `aria-pressed` on a toggle. */
  pressed?: boolean;
  /** Makes the entry a toggle button. Without it the entry is plain content. */
  onToggle?: () => void;
  /** Keeps the button in place but inert, for a bucket that cannot be selected. */
  disabled?: boolean;
  tone?: LegendItemTone;
}

const toneClasses: Record<LegendItemTone, string> = {
  default: '',
  muted: 'italic',
};

const baseClasses = 'inline-flex items-center gap-1.5 text-[11px]';

/** A chart legend entry. */
const LegendItem: React.FC<LegendItemProps> = ({
  label,
  swatch,
  trailing,
  pressed = false,
  onToggle,
  disabled = false,
  tone = 'default',
}) => {
  const content = (
    <>
      <span
        className="h-2 w-2 flex-shrink-0 rounded-[3px]"
        style={{ background: swatch }}
        aria-hidden
      />
      <span
        className={`max-w-[9rem] truncate ${
          pressed ? 'font-semibold text-primary-text' : 'text-neutral-700'
        } ${toneClasses[tone]}`}
        title={label}
      >
        {label}
      </span>
      {trailing !== undefined && (
        <span className="flex-shrink-0 tabular-nums text-neutral-400">{trailing}</span>
      )}
    </>
  );

  if (!onToggle) return <span className={baseClasses}>{content}</span>;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={disabled ? undefined : pressed}
      className={`press-subtle ${baseClasses} ${disabled ? 'cursor-default' : 'cursor-pointer'}`}
    >
      {content}
    </button>
  );
};

export default LegendItem;
