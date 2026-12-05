# Dead-code detection

`tsconfig`'s `noUnusedLocals` and eslint's `no-unused-vars` are both **file-local** —
neither can ever flag an unused _export_. Nothing in CI could see a module that no
production code imports. [knip](https://knip.dev) closes that gap; `madge` covers
import cycles.

```
npm run knip              # unused files, exports, and dependencies
npm run knip:production   # reachability from the manifest entry points only
npm run knip:circular     # import cycles (madge)
npm run lint:control-chars   # no raw control bytes (see below)
npm run lint:cited-paths     # every path a doc cites still exists (see below)
```

## Why `lint:cited-paths` sits with the dead-code tools

Docs and `.claude/` skills/agents cite `src/…` paths as evidence ("see
`shared/utils/oktaUrl.ts`") so a reader, human or agent, can go check. Deleting or
renaming the file doesn't delete the citation, and a doc naming a file that no longer
exists sends the next reader looking for something that was removed.

`scripts/check-cited-paths.mjs` fails CI when a backticked or markdown-linked path in
`docs/`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, `README.md`, `PRIVACY.md`,
`CONTRIBUTING.md` or `SECURITY.md` names a file that does not exist on disk. Globs,
directory references and fenced code blocks are skipped, because they do not point
at one file. When a file is deleted or renamed, fix or drop the citation in the same
change.

## Why `lint:control-chars` sits with the dead-code tools

A raw control byte in a source file — a literal NUL used as a separator in a key,
say — makes the file **binary** as far as `grep(1)` is concerned, and grep skips
binary files _silently_: no warning, no non-zero exit, just no matches. Every
grep-based scan then has a blind spot on that file, which is this doc's failure mode
one layer down — a tool reporting "nothing here" when it never looked.

Write the escape sequence instead; it compiles to the same runtime string and keeps
the file text. `scripts/check-control-chars.mjs` fails CI on any tracked text file
carrying a raw control byte other than tab, newline, or carriage return.

## Two configs, two different questions

**`knip.json` → `npm run knip`.** "Is this referenced by anything at all?" Tests and
stories count as consumers, because they are legitimate entry points. Catches modules
nothing imports, unused exports, and unused dependencies.

**`knip.production.json` → `npm run knip:production`.** "Is this reachable from a
build entry point?" The three manifest entry points are `src/background/index.ts`,
`src/content/index.ts` and `src/sidepanel/main.tsx`. The user guide
(`src/guide/main.tsx`, a fourth Vite input declared in `vite.config.ts`) and the
export descriptors are entry points too. Tests and stories are excluded from the
project entirely.

The second config exists because the first one **structurally cannot** find the most
expensive class of dead code in this repo: a module with no production callers that
stays "referenced" purely because its own test file imports it. Such a module is
invisible to `npm run knip` and sits at the top of `npm run knip:production`.

Dependency and duplicate-export checks are switched off in the production config;
they are the default config's job and would otherwise report every test-only
devDependency as unused.

## How to act on the output

`npm run knip` findings are **actionable**. An unused file or export is dead until
someone shows otherwise.

`npm run knip:production` findings need **judgment**, which is why it is advisory and
never a CI gate. Three legitimate reasons an export appears there:

1. **A testing seam** — an internal helper exported so a unit test can reach it
   (`checkRuleOverlap`, `rulesAreSimilar`, `resetEntityCache`). Real, but
   consider whether the test should go through the public surface instead.
2. **A public API with no current caller** — a shared primitive or type kept for
   symmetry. Check the barrel; an unexported sibling is usually the bug.
3. **Genuinely dead** — nothing reaches it, and the only thing keeping it alive is its
   own test. Delete both. Deleting a test whose subject is deleted is not test
   tampering: no failure is being silenced, and the no-tampering rule does not apply
   (see [testing.md](./testing.md)).

### Known false positives

- **Export descriptors** (`src/sidepanel/export/descriptors/*.ts`) are loaded at build
  time via `import.meta.glob` in `src/sidepanel/export/registry.ts`. Static analysis
  cannot see that, so they are declared as explicit entry points in both configs.
  Their **named** exports genuinely have no production consumer — the registry uses
  the default export — so they surface as "duplicate exports". That is expected.
- **`tailwindcss`** is consumed through the `@tailwindcss/vite` plugin and a CSS
  `@import`, not a JS import. Listed in `ignoreDependencies`.
- **`.storybook/`** is excluded. It is not in `tsconfig.json`'s `include`, so knip
  falls back to a non-JSX parser and fails on `preview.tsx`. (That same gap means
  `npm run type-check` does not cover `.storybook/` either — tracked separately.)

## CI

`npm run knip` and `npm run knip:production` run in the `verify` job with
`continue-on-error: true`; `npm run knip:circular` is already a hard gate (there are
no cycles, and there should not be a first one).

**`npm run knip` becomes a hard gate once the backlog below reaches zero** — drop its
`continue-on-error` at that point. `knip:production` stays advisory permanently.

## The standing backlog

Measured with `npx knip --include files` and
`npx knip --config knip.production.json --include files`.

**`knip.json` reports no unused files.** Its only output is four configuration hints
about `knip.json` itself (the `.storybook/**` ignore, a redundant `src/guide/main.tsx!`
entry, and the `.mdx` and `.css` extensions).

**`knip.production.json` reports 25 files.** Every one of them is imported only from
tests, stories or one another, which is why the default config does not list them.
Do not delete them on the strength of that list. Paths are relative to `src/`.
They fall into two groups:

- _Story and test support, expected to appear:_ `guide/chapters/chapterStory.tsx`;
  the fixtures `sidepanel/activity/digest/digest.fixtures.ts`,
  `sidepanel/components/apps/detail/appDetail.fixtures.ts`,
  `sidepanel/components/apps/profiles/profiles.fixtures.ts`,
  `sidepanel/components/entityActivity/entityActivity.fixtures.ts`,
  `sidepanel/components/groups/compare/comparisonFixtures.ts`,
  `sidepanel/components/panelTop/storyFixtures.ts`,
  `sidepanel/components/qualification/storyFixtures.ts`,
  `sidepanel/components/rules/builder/preview/previewFixtures.ts`,
  `sidepanel/components/rules/builder/sentence/sentenceShapeFixtures.ts`,
  `sidepanel/components/rules/builder/sentence/sentenceStoryFixtures.ts`,
  `sidepanel/components/users/profileDisplayStoryFixture.ts`; the harnesses and helpers
  `sidepanel/components/panelTop/StoryPlaceholders.tsx`,
  `sidepanel/components/rules/builder/sentence/SentenceStoryHarness.tsx`,
  `sidepanel/components/rules/builder/sentence/sentenceStoryHelpers.ts` and
  `sidepanel/components/rules/builder/sentence/sentenceTestKit.ts`; and `sidepanel/demo/api.ts` with
  `sidepanel/demo/control.ts`, which only `sidepanel/demo/scenes.stories.tsx` imports.
- _Production-folder files with no production importer:_
  `shared/rules/builder/tree/joinEdits.ts` (its test only),
  `sidepanel/components/groups/detail/MemberSourceMeter.tsx` (its test and story),
  `sidepanel/components/members/CompositionReports.tsx` (its story) and
  `sidepanel/components/members/AttributeFacet.tsx` (that story and `CompositionReports.tsx`),
  `sidepanel/components/rules/builder/RuleConditionFactsContext.tsx` (one test),
  `sidepanel/hooks/useEntitySelection.ts` and `sidepanel/hooks/useFly.ts` (their tests). Each of these is
  a candidate for the "genuinely dead" case above, and each needs a person to decide
  whether to delete it together with its test or wire it in.

What `npm run knip` reports beyond files is unused exports and unused exported
types, which is the backlog it needs to clear before it becomes a hard gate.
