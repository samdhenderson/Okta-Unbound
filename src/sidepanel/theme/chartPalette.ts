/**
 * @module sidepanel/theme/chartPalette
 * @description Named data-visualization palettes for member-analytics charts.
 *
 * @remarks
 * - The one sanctioned home for multi-stop chart colors.
 * - Stops reference Odyssey tokens via CSS custom properties wherever an equivalent token
 *   exists. The remaining ramp stops are chart-only tints, documented here rather than
 *   inlined as hex in a component.
 *
 * @see docs/design-system.md
 */

/**
 * Sequential indigo ramp for named attribute segments, deepest first so the
 * largest share reads darkest. The second stop is the Odyssey `primary` token;
 * the surrounding stops are chart-only tints that extend it darker and lighter.
 */
export const INDIGO_RAMP: readonly string[] = [
  '#4356cf', // chart-only — one step darker than `primary`
  'var(--color-primary)', // #546be7
  '#7385ec', // chart-only ramp tint
  '#95a2f1', // chart-only ramp tint
  '#b7c0f6', // chart-only ramp tint
  '#d6dbfb', // chart-only ramp tint
];

/** Neutral tone for the "(none)" segment (members missing the value). */
export const CHART_NONE_COLOR = 'var(--color-neutral-300)';

/** Lighter neutral for the aggregated "Other" long-tail segment. */
export const CHART_OTHER_COLOR = '#e5e5e5'; // chart-only — a hair lighter than neutral-200

/**
 * Diagonal hatch for the aggregated "Other" segment of a segmented spread bar. Use
 * {@link CHART_OTHER_COLOR} where the tail is one row in a list; in a bar whose
 * every other segment is a value, a flat fill reads as an (N+1)th value rather
 * than as "the rest". The hatch survives a greyscale print, so the distinction is
 * not carried by colour alone.
 */
export const CHART_TAIL_HATCH =
  'repeating-linear-gradient(45deg, var(--color-neutral-300) 0 3px, var(--color-neutral-100) 3px 6px)';

/**
 * Paint for the MFA enrollment partition, keyed by bucket rather than by position
 * in the row list. Enrollment rows arrive worst-first, so the positional ramp
 * above would paint "no factors enrolled" in the deepest indigo whatever its size,
 * encoding nothing but row order. Keyed by bucket, the gap is warning-toned, the
 * thin cover neutral, and full coverage takes the primary. The card states all
 * three in words too, so nothing is load-bearing on colour alone.
 */
export const MFA_ENROLLMENT_PAINT: Readonly<Record<string, string>> = {
  none: 'var(--color-warning)',
  single: 'var(--color-neutral-300)',
  multiple: 'var(--color-primary)',
};

/**
 * The Activity timeline's lanes, by who acted, and its failure rail. Each lane
 * is labelled on the chart, so colour never carries the meaning alone.
 */
export const ACTIVITY_LANE_PAINT: Readonly<
  Record<'people' | 'automation' | 'okta' | 'other' | 'failure', string>
> = {
  people: 'var(--color-primary)',
  automation: 'var(--color-accent)',
  okta: 'var(--color-neutral-400)',
  other: 'var(--color-neutral-300)',
  failure: 'var(--color-danger)',
};

/**
 * The Activity instrument's mark tones. Each mark is named in the instrument's
 * table and readout, so the colour only repeats what the words say.
 */
export const INSTRUMENT_TONE_PAINT: Readonly<
  Record<'primary' | 'warning' | 'danger' | 'accent' | 'neutral', string>
> = {
  primary: 'var(--color-primary)',
  warning: 'var(--color-warning)',
  danger: 'var(--color-danger)',
  accent: 'var(--color-accent)',
  neutral: 'var(--color-neutral-400)',
};
