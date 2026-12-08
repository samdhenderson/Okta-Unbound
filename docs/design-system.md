# Design system

The "Odyssey" design system. Tokens (named values for a color, a spacing role or a duration) are defined
once in the `@theme` block of
[`src/sidepanel/tailwind.css`](../src/sidepanel/tailwind.css) and consumed as Tailwind utilities
(`bg-primary`, `text-neutral-700`) or CSS vars (`var(--color-success-text)`).

Unfamiliar word? See the [glossary](./README.md#glossary).

## Hard rule: no raw hex

**Never write a hex color outside `tailwind.css`.** Every color maps to a token. `npm run lint:rules`
scans every `.ts`, `.tsx` and `.css` file under `src/`, tests and stories excluded, and the code and style
files in `.storybook/` outside its `scripts/` tooling. In `src/` CSS a hex is allowed only inside an `@theme`
block, where the tokens are defined. Two places are exempt: the
chart palette in `src/sidepanel/theme/`, and the content script (`src/content/`), which draws on Okta's
page where the tokens do not exist. If you need a color that does not exist, add a token.

## Color tokens

| Token     | Base      | Variants                                 |
| --------- | --------- | ---------------------------------------- |
| `primary` | `#546be7` | `-text`, `-dark`, `-light`, `-highlight` |
| `danger`  | `#e72500` | `-text`, `-light`                        |
| `success` | `#16884a` | `-text`, `-light`                        |
| `warning` | `#a16c03` | `-text`, `-light`                        |
| `info`    | `#546be7` | `-light`                                 |
| `accent`  | `#9333ea` | `-dark`                                  |

The neutral scale is `neutral-50, 100, 200, 300, 400, 500, 600, 700, 900` (no `800`). Use `neutral-900`
for headings, `neutral-700` for body text, `neutral-200` for borders and `neutral-50` for surfaces (painted layers).
`neutral-400` is for disabled controls and decoration only (see Contrast).

The visual status vocabulary is `'success' | 'warning' | 'danger' | 'info'`, and it is `danger`, not
`error`. The rule covers tone, variant and badge props, and an operation's result may still be called
`error`.

## Contrast, and the muted register

Contrast ratios of the text tokens on the surfaces they render on (`white`, `neutral-50` which is also
`bg-canvas`, and `primary-light`, `ListRow`'s selected state):

| Text token    | on `white` | on `neutral-50` / `canvas` | on `primary-light` |
| ------------- | ---------- | -------------------------- | ------------------ |
| `neutral-400` | 2.22:1     | 2.02:1                     | 2.01:1             |
| `neutral-600` | 5.10:1     | 4.64:1                     | 4.62:1             |

**`neutral-600` is the floor for a non-answer.** A string that tells a reader the app does not know
something (`Source unknown`, `Source not compared`, a deduction that must not be read as proven) is the
text a reader most needs to notice, so it clears 4.5:1 on every surface above. `AppScopeIndicator` and
`GroupSourceIndicator` set the muted register (the look of text saying the app does not know): `italic text-neutral-600`, un-chipped, beside a `neutral-100`
chip for the proven answer. `neutral-400` is not a text colour on these surfaces. It stays correct on
`disabled:` variants (WCAG 1.4.3, the Web Content Accessibility Guidelines' contrast rule, exempts disabled controls) and on `aria-hidden` decoration.

Not settled: whether the wider `neutral-500` (secondary) and `neutral-400` (tertiary) hierarchy keeps
both tones, and at what size and weight each is allowed. `neutral-500` is 3.02:1 on `neutral-50`. Only
the two non-answer sites above have been measured against their rendered background.

**The story a11y gate does not check contrast.** `.storybook/preview.tsx` sets `a11y.test: 'error'` (a11y is
short for accessibility), so an axe violation (axe is an automated accessibility checker) fails the browser
suite, but the vitest browser runner applies no Tailwind. Every story (a Storybook example of one component
in one state) renders as unstyled black on white, and axe measures 21:1 on text whose real ratio is 2.22:1. Establish
contrast by measurement against the surface token the component renders on, never from a green story
run. For the same reason a story assertion about layout, spacing or colour proves nothing.

## Chart palettes

Sequential ramps for data visualization (`AttributeFacet`) are the one place a multi-stop palette is
legitimate. They live as named exported constants in
[`src/sidepanel/theme/chartPalette.ts`](../src/sidepanel/theme/chartPalette.ts), outside `components/**`,
so the hex gate does not apply. Stops reference Odyssey tokens through CSS vars where an equivalent
exists, and the chart-only tints (`INDIGO_RAMP`) are documented in that module. Never inline hex in a
component.

## Typography

`--font-primary` and `--font-heading` are Inter. `--font-mono` is Roboto Mono (ids, tokens, code). The
scale is `text-xs` (chips, meta), `text-sm` (body), `text-base` (emphasis) and `text-lg` (modal and
section titles), with `font-medium` for secondary and `font-semibold` for primary text and headings.
Field labels (label above value) are `text-xs font-medium text-neutral-600`.

**There is exactly one eyebrow recipe**, `text-xs font-semibold uppercase tracking-wide text-neutral-600`,
in the shared `Eyebrow` component (`components/shared/Eyebrow.tsx`). An eyebrow is the small uppercase label
above a section. Never hand-roll it. `Eyebrow` has no
colour, size or tracking prop, so a section that wants a different treatment changes the component.

## Panel width

**Design for 480px.** The panel (the extension's UI) is a Chrome side panel the reader drags to width, and no extension API
sets that width, so 480px is the width a layout is drawn, reviewed and screenshotted at. The code does not
enforce it. **360px is the floor** and **720px the ceiling**: a layout holds at both by wrapping,
truncating or moving a control behind **More**, never by dropping a fact or a verb. A comment or spec that
cites 360px names the floor a layout must survive. The three widths are Storybook's `sidepanelCompact`,
`sidepanelDefault` and `sidepanelWide` presets ([component-explorer.md](./component-explorer.md)).

## Spacing

**Consume a role, never a raw step.** Seven roles resolve against the panel's measured width, so the same
class tightens at 360px and loosens at 720px with no prop or second code path:

| Token                       | Role                                                        | Consume as               |
| --------------------------- | ----------------------------------------------------------- | ------------------------ |
| `--sp-gutter`               | Panel horizontal padding                                    | `px-(--sp-gutter)`       |
| `--sp-rung`                 | Gap between stacked cards (`rung` is only the token's name) | `space-y-(--sp-rung)`    |
| `--sp-card`                 | Inside a `DetailSection`                                    | `p-(--sp-card)`          |
| `--sp-row-y` / `--sp-row-x` | `ListRow` padding                                           | `py-(--sp-row-y)`        |
| `--sp-inline`               | Between chips, pills, icons                                 | `gap-(--sp-inline)`      |
| `--sp-field`                | Between form controls                                       | `gap-(--sp-field)`       |
| `--sp-toolbar`              | Inside a toolbar cluster                                    | `space-y-(--sp-toolbar)` |

`--sp-toolbar` sits strictly between `--sp-rung` and `--sp-inline` at every density (how tight the
spacing is: 12px at default and comfortable, 8px at compact). It spaces the stacked pieces of a tab's
toolbar cluster (the action bar of verbs under a page header,
the disclosed filter panel and the alert in `AppsTab`, `GroupsTab` and `AuthPoliciesTab`) and separates
`ListCountRow` from the list below it. The Rules list (`RulesListRung`) is not converted: its action bar
must stay a direct child of the rung (the list screen) so `sticky` (held in place while content scrolls) and the `.dock-sentinel` timeline keep working.

`--sp-gutter` covers both axes, so a tab root is `px-(--sp-gutter) py-(--sp-gutter)`. There is no
separate vertical role: `gutter` and `card` resolve to the same value at every density.

There are three density scopes: `compact` below 400px, `default` from 400 to 559px, and `comfortable` at
560px and up. **Density is derived from panel width, never chosen**, and it changes space only: type never
scales. `--sp-rung` is the one role that does not widen at `comfortable` (it holds at 16px, because 24px
read as drift). `[data-density='…']` pins a scope for a story or a test and wins over the width query.

A raw `p-4` on a card is a defect, the same way a raw duration literal is. Radius is `rounded-md`.
Component sizing goes through the size props (`sm|md|lg`, with `Icon` and `LoadingSpinner` carrying extra
steps; see [components.md](./components.md)).

## Surfaces

The canvas/card model, elevation (shadow depth), `.lift`, the docking band (the action strip merged into
the page header) and `ListRow`'s chrome (its border and hover styling) and interior contract
are in [component-primitives.md](./component-primitives.md#surfaces-and-elevation).

## Motion

Durations and easings live in their own `@theme static` block in `tailwind.css`, under the same hard
rule: never write a raw `ms` or `cubic-bezier()` outside it. The token table, the animation primitives,
the reduced-motion contract and the skeleton-vs-spinner rule (a skeleton is a gray placeholder shaped like loading content) are in [motion.md](./motion.md).

Four JS constants are hand-kept mirrors of tokens, because `getComputedStyle().getPropertyValue('--dur-*')`
returns `''` in jsdom (the simulated browser unit tests run in): `Modal.tsx`'s `EXIT_MS` (`--dur-quick`), `useCountUp`'s `COUNT_UP_MS`
(`--dur-tell`), `PageHeader.tsx`'s `SWAP_MS` (`--dur-move`) and `Tooltip.tsx`'s `HOVER_INTENT_MS`
(`--dur-hover-intent`). If a token in `tailwind.css` moves, its mirror must move with it. No lint gate
checks this.
