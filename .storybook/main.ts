import type { StorybookConfig } from '@storybook/react-vite';
import path from 'path';
import { fileURLToPath } from 'node:url';
import type { PluginOption } from 'vite';

/** `optimizeDeps.entries` is a string or a list of them; normalise to a list. */
const toList = (entries: string | string[] | undefined): string[] | undefined =>
  entries === undefined ? undefined : Array.isArray(entries) ? entries : [entries];

const configDir =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

// Absolute path to the useOktaApi facade mock (Storybook-only).
const useOktaApiMock = path.resolve(configDir, 'mocks/useOktaApi.mock.ts');

/**
 * Redirect the `useOktaApi` FACADE module (src/sidepanel/hooks/useOktaApi.ts) to
 * the Storybook mock, for any import form (`./useOktaApi`, `../hooks/useOktaApi`,
 * `@/sidepanel/hooks/useOktaApi`). Resolving the specifier first means we match the
 * real file and deliberately DO NOT catch the `useOktaApi/` directory barrel
 * (which resolves to `useOktaApi/index.ts`).
 */
const mockUseOktaApiPlugin: PluginOption = {
  name: 'sb-mock-use-okta-api',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    if (!source.includes('useOktaApi') || source.includes('useOktaApi/')) return null;
    const resolved = await this.resolve(source, importer, { skipSelf: true, ...options });
    if (resolved && /[/\\]hooks[/\\]useOktaApi\.tsx?$/.test(resolved.id)) {
      return useOktaApiMock;
    }
    return null;
  },
};

/** Recursively drop plugins whose name is `crx` or starts with `crx:`. */
function stripCrx(plugins: readonly unknown[]): unknown[] {
  return plugins
    .map((p) => {
      if (Array.isArray(p)) return stripCrx(p);
      const name = (p as { name?: string } | null)?.name;
      if (name === 'crx' || (name && name.startsWith('crx:'))) return null;
      return p;
    })
    .filter((p) => p !== null);
}

const config: StorybookConfig = {
  stories: [
    './docs/**/*.mdx',
    './generated/docs/**/*.mdx',
    '../src/**/*.mdx',
    '../src/**/*.stories.@(ts|tsx)',
  ],
  addons: [
    '@storybook/addon-docs',
    '@storybook/addon-a11y',
    '@storybook/addon-vitest',
    'storybook-addon-pseudo-states',
  ],
  framework: '@storybook/react-vite',
  // The brand assets (the favicon `manager-head.html` links) at `/brand/`.
  staticDirs: [{ from: '../assets/brand', to: '/brand' }],
  docs: { autodocs: 'tag' },
  typescript: {
    // Read prop types + TSDoc from the strict interfaces for autodocs/Controls.
    reactDocgen: 'react-docgen-typescript',
  },
  async viteFinal(viteConfig) {
    // The @crxjs/vite-plugin (which builds the MV3 extension) contributes ~20
    // `crx:*` sub-plugins that require the extension manifest and break a plain
    // web build. Storybook auto-merges the app's vite.config.ts (so we inherit
    // @tailwindcss/vite + the `@` alias for free); we only need to drop crx.
    viteConfig.plugins = stripCrx(viteConfig.plugins ?? []) as typeof viteConfig.plugins;
    viteConfig.plugins = [mockUseOktaApiPlugin, ...(viteConfig.plugins ?? [])];

    viteConfig.resolve = viteConfig.resolve ?? {};
    viteConfig.resolve.alias = {
      ...(viteConfig.resolve.alias as Record<string, string>),
      '@': path.resolve(configDir, '../src'),
    };

    // Pre-bundle `zod` and `react-dom` up front. These are the runtime bare
    // specifiers the browser test runner would otherwise discover LAZILY, part-way
    // through a run: `zod` because EntityPicker.stories builds fake descriptor
    // schemas with it, `react-dom` because Modal.tsx imports `createPortal` from it
    // (distinct from the `react-dom/client` specifier main.tsx uses, which Vite
    // optimizes as a separate entry). Vite's dep scanner cannot pre-empt either one
    // — under Vitest browser mode the scan entry is the tester HTML, not the story
    // files, so every app dependency is discovered at request time.
    //
    // A lazy discovery triggers a mid-run dep re-optimization, which reloads the
    // page and invalidates already-served module URLs. Whichever story file is in
    // flight dies: mid-collection it surfaces as "Vitest failed to find the current
    // suite", otherwise as "Failed to fetch dynamically imported module" (notably
    // for the addon-docs react-dom-shim). The victim is a bystander — Vitest orders
    // files largest-first, so it is whatever happens to be first, which is why
    // `react-dom` (added to Modal.tsx in #68) was failing ActionBar.stories.tsx, a
    // file that imports neither it nor Modal. Including them here settles the
    // optimizer before the suite runs.
    //
    // `entries` is the general form of the same fix, and the reason the list
    // above should never need another hand-added name. The patterns are absolute
    // because a relative one is resolved against Vite's `root`, which under the
    // browser runner is not this directory. Vite's scanner crawls
    // these files and everything they import before the server starts serving,
    // so every bare specifier the stories can reach is bundled during the
    // initial crawl rather than discovered from a request. Without it the scan
    // entry under Vitest browser mode is the tester HTML, which imports no story
    // at all, so each new runtime dependency anyone adds to a component becomes
    // the next run's random bystander failure.
    viteConfig.optimizeDeps = viteConfig.optimizeDeps ?? {};
    viteConfig.optimizeDeps.entries = [
      ...(toList(viteConfig.optimizeDeps.entries) ?? []),
      path.resolve(configDir, 'preview.tsx'),
      path.resolve(configDir, '../src/**/*.stories.@(ts|tsx)'),
    ];
    viteConfig.optimizeDeps.include = [
      ...(viteConfig.optimizeDeps.include ?? []),
      'zod',
      'react-dom',
      // D-178: the addon-vitest setup files are imported by the browser runner before
      // any story, so a lazy discovery re-optimises mid-load and the import fails
      // with "Failed to fetch dynamically imported module". Pre-bundle them up front.
      // (`setup-file-with-project-annotations` cannot be listed: it imports a
      // `virtual:` module esbuild cannot resolve.)
      '@storybook/addon-vitest/internal/setup-file',
      '@storybook/addon-vitest/internal/setup-file.browser.4',
    ];
    return viteConfig;
  },
};

export default config;
