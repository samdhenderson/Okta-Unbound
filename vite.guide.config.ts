/**
 * @module vite.guide.config
 * @description The user guide as a plain static site, for `/guide/` on the
 * docs site.
 *
 * The same source as the extension page, with three deliberate differences:
 *
 * - no `crx()`: there is no manifest and no extension here;
 * - `base: './'`, so the bundle is agnostic about the path it is served from.
 *   `.github/workflows/deploy-pages.yml` is the only place that decides that
 *   path, and hash routing (`src/guide/useHashRoute.ts`) never moves the
 *   document, so a relative asset URL cannot go stale mid-session;
 * - `VITE_GUIDE_HOST = 'web'`, the one flag the guide may branch on
 *   (`src/guide/host.ts`, `docs/guide.md`).
 *
 * Written out rather than subtracted from `vite.config.ts`. `.storybook/main.ts`
 * strips the `crx:*` sub-plugins because Storybook auto-merges the app config
 * and cannot opt out; this config is ours, so it states the three things the
 * guide needs. Stating them also guarantees the Storybook `useOktaApi` alias is
 * not here, which is what `src/guide/frameRule.test.ts` exists to protect.
 */
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // With `root` set, Vite takes `<root>/index.html` as the entry. It also makes
  // `src/guide` the Tailwind scan root, which is why `src/sidepanel/tailwind.css`
  // carries an `@source` line; see the comment there.
  root: path.resolve(here, 'src/guide'),
  base: './',
  plugins: [react(), tailwindcss()],
  // Absolute, not the `/src` of vite.config.ts: a leading-slash alias resolves
  // against `root`, which is no longer the repository root.
  resolve: { alias: { '@': path.resolve(here, 'src') } },
  define: { 'import.meta.env.VITE_GUIDE_HOST': JSON.stringify('web') },
  build: {
    // Outside `root`, so it has to be absolute and `emptyOutDir` explicit.
    outDir: path.resolve(here, 'guide-static'),
    emptyOutDir: true,
  },
});
