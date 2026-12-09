/**
 * @module sidepanel/components/entityActivity/histogramLayout
 * @description Timeline A's fixed measures, px: the rows of the plot and the pointer's reach.
 * The widths come from the model.
 *
 * @see docs/activity.md
 */
/** The tier-1 glyph row above the bars. */
export const GLYPH_ROW_H = 10;
/** The bars' height. */
export const PLOT_H = 64;
/** The axis row under the bars. */
export const AXIS_ROW_H = 16;
/** The plot's whole height. */
export const SVG_H = GLYPH_ROW_H + PLOT_H + AXIS_ROW_H;
/** A diamond's pointer reach, px square. */
export const DIAMOND_HIT_PX = 12;
/** A press that moves less than this is a press, not a drag. */
export const DRAG_SLOP_PX = 4;
/** The narrowest unread band that carries its label. */
export const LABEL_MIN_PX = 56;
