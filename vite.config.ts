import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import manifest from './manifest.json' with { type: 'json' };
import pkg from './package.json' with { type: 'json' };

// package.json is the single source of truth for version. The Chrome
// manifest requires a dotted-numeric version, so strip any prerelease suffix
// (e.g. "0.4.0-beta.1" -> "0.4.0").
const manifestVersion = pkg.version.split('-')[0];

export default defineConfig({
  plugins: [react(), tailwindcss(), crx({ manifest: { ...manifest, version: manifestVersion } })],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  // The guide ships twice from one source (`src/guide/host.ts`). Stating the
  // value here as well as in vite.guide.config.ts makes `GUIDE_HOST` a
  // compile-time constant in both builds rather than a runtime read of an env
  // object one of them does not define.
  //
  // It does NOT remove the hosted build's install link from this bundle:
  // measured, the component is still in `dist/assets/guide-*.js`, because
  // Rollup keeps a statically imported component that a live ternary names.
  // What the flag guarantees is that the extension page never RENDERS it, which
  // is the rule (`docs/guide.md`) and what `src/guide/host.test.ts` pins.
  // Nothing about the link is secret, so its presence costs a kilobyte, not a
  // claim.
  define: { 'import.meta.env.VITE_GUIDE_HOST': JSON.stringify('extension') },
  build: {
    rollupOptions: {
      // The user guide is a second extension page with no manifest entry
      // (it is reached through `chrome.runtime.getURL`, never declared), so it
      // is listed here for crxjs to bundle alongside the manifest's own pages.
      input: { guide: 'src/guide/index.html' },
    },
  },
});
