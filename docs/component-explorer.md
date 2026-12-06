# Component explorer (Storybook)

Unfamiliar word? See the [glossary](./README.md#glossary).

**Storybook 10** (`@storybook/react-vite`) is the component explorer for shared and
feature UI, and it is also the single documentation site. This page covers how to run
it, where a story (a Storybook example of one component in one state) lives, what a story owes its docs page, and the rig around the
stories: viewports, motion, the browser test suite, screenshots and the deploy.

## Running it

```
npm run storybook        # dev server, http://localhost:6006
npm run build-storybook  # static build to storybook-static/ (gitignored)
```

Config lives in `.storybook/`:

- `main.ts` merges the app's own Vite config (so the Tailwind tokens, named design values such as colors and spacing, and the `@` alias
  come along), strips the `@crxjs` MV3 (Manifest Version 3, Chrome's extension rules) plugins (they need the extension manifest and
  break a plain web build), and aliases the `useOktaApi` facade (the one hook the panel calls Okta through) to
  `.storybook/mocks/useOktaApi.mock.ts`.
- `preview.tsx` imports `src/sidepanel/tailwind.css`, installs a benign `chrome` fake
  (`mocks/chrome.ts`, a stand-in for the browser's `chrome.*` extension API) and wraps every story in the real provider stack,
  `ErrorBoundary → ProgressProvider → SchedulerProvider`.
- `mocks/useOktaApi.mock.ts` is a `vi`-free `fn()` spy plus the
  `makeUseOktaApiValue()` fixture factory.

Addons: `@storybook/addon-docs`, `@storybook/addon-a11y`, `@storybook/addon-vitest`
(browser story tests) and `storybook-addon-pseudo-states` (hover/focus/active previews).

## Where stories live

Next to the component, as `<Component>.stories.tsx`, mirroring `.test.tsx`
colocation. `tsc` type-checks them (part of `npm run type-check`), and TypeDoc
(`typedoc.json`) and the `react-refresh/only-export-components` lint rule
(`eslint.config.js`) skip them. Copy the shape of
[`Button.stories.tsx`](../src/sidepanel/components/shared/Button.stories.tsx) for a new
story. Every `meta` uses `tags: ['autodocs']`, the tag that builds a component's docs page from its stories.

**Template A** is for pure primitives and leaf components (ones at the bottom of the component tree, with no feature children): props only, no mocks to
wire, and `parameters: { layout: 'centered' }`. The global decorator already supplies
the providers, which stay inert for a component that touches no context. Add one
`Story` export per variant, size or state worth seeing.

**Template B** is for hook-coupled containers and modals. Providers still come from
the global decorator, so do not wrap the story in your own. When the component calls
`useOktaApi`, override the mocked return value in `beforeEach`, per variant
(`ApiExplorerTab.stories.tsx` is the reference):

```tsx
import { useOktaApi, makeUseOktaApiValue } from '../../../.storybook/mocks/useOktaApi.mock';

export const Loading: Story = {
  beforeEach: () => {
    useOktaApi.mockReturnValue(makeUseOktaApiValue({ isLoading: true }));
  },
};
```

Template B keeps `preview.tsx`'s default `layout: 'fullscreen'`, because the extension
renders in a narrow side panel.

## Story documentation contract

Every `.stories.tsx` follows these four rules. `Button.stories.tsx` is the Template A
reference and `panelTop/Launchpad.stories.tsx` is the Template B one.

1. **`argTypes` descriptions.** Every prop that shows as a Control gets a one-line
   description mirroring the source `/** */` comment. Do not restate the type
   (react-docgen prints it). **Required on `shared/` primitives; best-effort on feature
   components.**
2. **`docs.description.component`.** Every `meta` carries a multi-line block saying what
   the component is and its notable states. Hook-coupled containers end it with a
   **Related internals** line linking the API pages they use
   (`**Related internals:** [Hooks](?path=/docs/internals-hooks--docs)`), as
   `panelTop/Launchpad.stories.tsx` and
   `rules/builder/preview/RulePreviewBody.stories.tsx` do.
3. **Canonical state names:** `Loading`, `Empty`, `ErrorState`, `Disabled`. Genuinely
   distinct variants keep their own names (`Searching`, `Scanning`). No test imports a
   `.stories` file, so renaming an export is safe.
4. **Per-story a11y (accessibility).** Add `parameters.a11y` only where it clarifies intent, and ship an
   accessible-name story for icon-only components (`IconButton.stories.tsx`). The global
   mode is `a11y.test: 'error'`, so an axe (automated accessibility checker) violation fails the story in the browser
   suite. Suppress a rule per story only with a comment saying why. A few page-fragment
   stories disable `heading-order`, since a standalone panel has no ancestor `<h1>`.

### Sidebar taxonomy

Story `title`s are `Section/Component`, and there is no `Components/` root.

- **`Rules/`, `Groups/`, `Users/`, `Home/`, `Apps/`, `Policies/`, `Members/`,
  `Export/`:** the feature's tab and its components.
- **`Shared/`:** reusable primitives (`components/shared/`).
- **`Sidepanel/`:** app-shell chrome (the fixed frame around the content) that is not feature-specific (`ActivityBar`,
  `PanelTop/*`, `Launchpad`, `ErrorBoundary`, `AuditLogViewer`).
- **`Demo/`:** `Demo/Scenes` (`src/sidepanel/demo/scenes.stories.tsx`) stages the whole
  side panel on the demo org. `npm run check:dock` walks it, and it carries `!test`, so
  the browser suite skips it. The demo dataset beside it also feeds the user guide.

`Introduction.mdx` is titled `Getting Started` so it sorts as its own root.

## Mocking: `useOktaApi`, not MSW

The side panel never calls `fetch`: every Okta request goes side panel, background
scheduler, content script ([architecture.md](./architecture.md)), so MSW has nothing to
intercept. Stories mock the `useOktaApi` facade (a Vite `resolveId` alias in `main.ts`)
and a fake `chrome` global for the providers that poll it on mount. Do not wire up MSW.

**Keep the mock's identities stable.** The real facade returns one memoized (computed once, then reused) object. The
mock builds its default value once and returns that singleton, and `mockReturnValue`
hands back a single object too. A fresh object per render would re-run any consumer
effect that lists an op in its dependencies (`useAddToGroup`'s debounced search, for
one) until React throws "Maximum update depth exceeded".

## Coverage expectation

Every component in `components/shared` has a co-located story, and
`npm run lint:rules` fails when one is missing. A feature component gets a story when it
helps: when it has states worth seeing side by side, or when a story is the cheapest way
to test its render ([testing.md](./testing.md)). `build-storybook` runs as its own job in
`.github/workflows/ci.yml`, so a story that fails to type-check or build fails the PR.

## The rig

### Side-panel viewport presets

`preview.tsx` registers three presets under the toolbar's **Viewport** control:
`sidepanelCompact` (360px), `sidepanelDefault` (480px) and `sidepanelWide` (720px). The
side panel is dragged to any width, so switch a story between presets to check it.
No preset is the default, so stories fill the canvas. The density steps in
`tailwind.css` change at 400px and 560px, so the three presets land on compact, default
and comfortable. The presets resize the explorer preview only; the headless runner
renders at its own window size, so test width-dependent logic through the presentational
prop (`ActivityBarView`'s `collapsed`, for example).

### Motion is off in stories

`preview.tsx`'s `withMotion` decorator (a wrapper applied around every story) stamps `data-motion="off"` on every story root,
which `tailwind.css` matches with the same block as `prefers-reduced-motion: reduce`
([motion.md](./motion.md#reduced-motion)). Every story is a render test in headless
Chromium and the suite already carries `retry: 2` for a Vite dep-optimizer race, and
`npm run shoot` would otherwise capture entrances mid-flight. It also exercises the
reduced-motion path on every CI run.

A story whose subject is the animation opts back in with `parameters: { motion: 'on' }`
and should have no `play` function, because an assertion racing a 220ms transition is the
flake (a test that fails at random) the default prevents. If one does need a `play`, drive it with `findBy*` or
`waitFor`, never `getBy*`.

### Fixed and bottom-anchored components

A `position: fixed` component (`ActivityBar`, `ActivityBarView`, pinned to `bottom-0`)
otherwise renders at the bottom of an empty canvas and escapes the autodocs preview. Wrap
its stories in the shared `inSidePanelFrame` decorator (`.storybook/decorators.tsx`): a
`transform` on the wrapper makes a containing block, so the fixed bar anchors to a
panel-sized frame.

### Stories as browser tests

`vitest.config.ts` has two projects: `unit` (jsdom) and `storybook` (headless Chromium,
where every story is a render test and a `play` function is an interaction test).

```
npm run test:run         # jsdom unit project only, browser-free
npm run test:storybook   # the browser story suite
```

CI runs both, and the `storybook` job installs Chromium. Locally, set
`VITEST_BROWSER_EXECUTABLE` to a Chromium path to skip the download. A story that cannot
run headless (a deliberately throwing one) opts out with
`tags: ['autodocs', '!test']` and stays in the explorer.

### Screenshots (`npm run shoot`)

`.storybook/scripts/shoot-stories.mjs` renders stories headlessly in system Chrome and
writes PNGs to `shots/` (gitignored), so a reviewer or agent can look at the UI without
booting the extension.

```
npm run shoot -- Shared/Button --max=18  # matching stories on ONE contact sheet
npm run shoot -- shared-button--loading  # one story, by id
npm run shoot -- Rules --list            # matching ids only, no browser launch
npm run shoot -- Modal --split           # one PNG per story instead of a sheet
```

At least one filter is required. A filter is a case-insensitive substring of
`Title/StoryName`, or an exact story id. Flags: `--max=12`, `--width=480`,
`--height=900`, `--cell=320` (on-sheet cell width), `--out=shots`. Several matches
compose into one labelled sheet, each capture is cropped to its rendered content, and
play functions run, so the Template B mocked states capture in their real state. It
reuses a dev server on `:6006` and otherwise starts a throwaway one. A story whose
content is entirely `position: fixed` (a modal overlay) cannot be cropped and falls back
to the full canvas. The viewport presets are explorer-only, so use `--width=360` for the
narrow layout.

### The docked strip in a real browser (`npm run check:dock`)

`.storybook/scripts/check-dock.mjs` loads the whole panel from the `Demo/Scenes` stage in
system Chrome with real CSS and classic scrollbars. It walks every page the demo org can
show that has a sticky `ActionBar` (the strip of verbs under a page header), scrolls until the strip docks (merges with the header into one pinned surface), and asserts that the
docked verbs sit on the header's content edges, that neither the document nor the app's
scroller (its one scrolling region) scrolls sideways, and that under reduced motion the verbs do not move. It runs
at 360px and 600px, or at `--width=N`, and exits `1` on a violation and `2` when a page
could not be reached or never docked. Run it after any change to `.dock-band`, the gutter
tokens, or where a strip sits on its rung (a screen inside a tab), because the story suite compiles no Tailwind.
The rule it checks is in [action-bars.md](./action-bars.md#the-band).

## One docs site

The static build is the whole documentation site, in three sidebar sections:
**Components** (stories and autodocs), **Internals** (the generated API reference for
non-component code: TypeDoc Markdown, grouped per subsystem by `bundle-internals.mjs`)
and **Documentation** (the `docs/*.md` specs, rendered by `gen-doc-pages.mjs`).
`npm run docs` refreshes Internals. Both scripts write to `.storybook/generated/`
(gitignored), and `build-storybook` runs them first.

`.github/workflows/deploy-pages.yml` builds the explorer and the user guide
(`npm run build-guide`, copied under `storybook-static/guide/`) from one commit and
pushes them to the public mirror's `gh-pages` branch, with one `.nojekyll` at the root.
It builds here because the mirror's source is comment-free, so TypeDoc there would emit
an empty Internals section. Setup is a `PUBLIC_REPO_TOKEN` secret and Pages pointed at
`gh-pages` on the mirror. The deploy also runs `src/guide/frameRule.test.ts` as its
gate ([guide.md](./guide.md#the-hosted-guide)). Assets are content-hashed, but a page
loaded just after a deploy can reference a chunk the push already replaced and render
blank; a hard reload fixes it.
