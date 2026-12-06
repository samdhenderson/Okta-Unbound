/**
 * Read Odyssey token values out of `src/sidepanel/tailwind.css`.
 * Scripts and Storybook's config share this, so no raw value is written twice
 * (docs/design-system.md).
 * @module
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const css = readFileSync(resolve(ROOT, 'src/sidepanel/tailwind.css'), 'utf8');

/** One token's value from tailwind.css; a missing token is a hard failure. */
export const token = (name) => {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`token --${name} not found in tailwind.css`);
  return m[1].trim();
};
