/**
 * @module sidepanel/components/rules/builder/sentence/sentenceStoryHelpers
 * @description Queries and gestures the sentence editor's stories share: the
 * text printed under the harness, a row by its name, and a ⋯ menu item.
 */
import { userEvent, within } from 'storybook/test';

/** A story's canvas. */
export type Canvas = ReturnType<typeof within>;

/** The text under the editor. */
export const sourceOf = (canvas: Canvas): string | null => canvas.getByTestId('source').textContent;

/** The row whose name matches `name`. */
export const rowNamed = (canvas: Canvas, name: RegExp | string): HTMLElement =>
  canvas.getByRole('listitem', { name });

/** Open a row's ⋯ menu and run the item that matches `item`. */
export const runMenuItem = async (
  canvas: Canvas,
  row: HTMLElement,
  item: RegExp,
): Promise<void> => {
  await userEvent.click(within(row).getAllByRole('button', { name: /^More actions for/ })[0]);
  await userEvent.click(await canvas.findByRole('menuitem', { name: item }));
};
