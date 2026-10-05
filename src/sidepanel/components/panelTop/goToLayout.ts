/**
 * @module sidepanel/components/panelTop/goToLayout
 * @description The geometry of the launchpad's **Go to** tiles: their size, and
 * how many sit in a row.
 *
 * Rows are balanced, not filled. The grid takes the fewest rows the width
 * allows, then spreads the sections evenly across them, so nine sections at
 * five-a-row read 5 + 4, six read 3 + 3 and ten at four-a-row 4 + 3 + 3 —
 * never 5 + 1 or 4 + 4 + 2. Each row is centred, so a shorter one sits in the
 * middle. Wrapping at a fixed column count cannot do this; it always fills the
 * first rows, which is why the rows are laid out explicitly.
 */

/** One tile's side, in px. The CSS reads it as `--goto-tile`. */
export const GO_TO_TILE_PX = 60;

/** The gap between tiles, in px. The CSS reads it as `--goto-gap`. */
export const GO_TO_GAP_PX = 6;

/**
 * How many tiles fit side by side in `width` px.
 *
 * @param width - The space the grid may use.
 * @returns At least one, so a too-narrow panel still lays out a column.
 */
export function tilesPerRow(width: number): number {
  return Math.max(1, Math.floor((width + GO_TO_GAP_PX) / (GO_TO_TILE_PX + GO_TO_GAP_PX)));
}

/**
 * Spread `count` tiles over the fewest rows `maxPerRow` allows, evenly: rows
 * differ in length by at most one, and the longer rows come first.
 *
 * @param count - How many tiles.
 * @param maxPerRow - The most that fit in one row.
 * @returns Each row's length, top to bottom; empty when there are no tiles.
 */
export function balancedRows(count: number, maxPerRow: number): number[] {
  if (count <= 0) return [];
  const rows = Math.ceil(count / Math.max(1, maxPerRow));
  const base = Math.floor(count / rows);
  const longer = count % rows;
  return Array.from({ length: rows }, (_, row) => (row < longer ? base + 1 : base));
}
