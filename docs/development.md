# Development practices

Unfamiliar word? See the [glossary](./README.md#glossary).

## Commands

The `package.json` scripts are the authority, and `CONTRIBUTING.md` lists the ones a
contributor runs. `npm run docs:clean` deletes the generated `.storybook/generated/`.

## Logging policy (hard rule)

- **No raw `console.*` in committed code.** Use the level-gated `logger` util
  (`src/shared/utils/logger.ts`). `no-console` is an ESLint `error`, excepted only in the
  logger module and in test files, which may spy on console. A new `console.*` fails
  `npm run lint` and cannot merge.
- **Never log secrets or payloads**: no XSRF tokens (Okta's request-forgery tokens), request or response bodies, or user PII (personal data such as names and emails).
  `apiRequest.ts` logs only whether a token is `{ present: boolean }`.
- `debug` and `info` are emitted only in dev builds; `warn` and `error` always emit.

## Type safety policy

- `strict` is on. **No new `any`.** `@typescript-eslint/no-explicit-any` is an ESLint `error`,
  with test and setup files excepted. The few intentional survivors carry reason-annotated
  inline `eslint-disable`s and are raw payloads validated at the zod boundary.
- Validate external data (Okta responses) at the boundary (the content script, before the rest of the code sees the data) with **zod** (a TypeScript validation library), and use inferred types
  instead of hand-written `any`-laden interfaces.

## Documentation comments (TypeDoc)

API docs are generated from source comments by TypeDoc (`npm run docs`), which writes JSON
that `gen-internals.mjs` turns into one page per module under Storybook's **Reference > Code**
section ([docs-site.md](./docs-site.md)). `typedoc.json` covers the non-component code (hooks,
contexts, cache, `shared/`, background, content) except `*.test`, `*.spec` and `*.stories`
files, and components are documented through their story autodocs (the Storybook tag that builds a docs page from a component's stories). When you add or move a
module, document it in the same change.

Every source file follows one shape, so a reader always knows where to look.

**The module header** is the first thing in the file:

```ts
/**
 * @module sidepanel/components/shared/Button
 * @description The text button. Use it for any clickable action that has a label.
 *
 * @remarks
 * - Icon-only: use `IconButton`. Filter toggle: use `FilterPill`.
 * - `disabled` takes the button out of the tab order. Use `unavailableReason` when it
 *   must stay focusable and say why.
 *
 * @see docs/components.md
 */
```

- `@module` is the path within `src/`, without the extension.
- `@description` is one or two sentences: what the module is, and when you reach for it.
- `@remarks` is optional, and holds at most six bullets. Each is something a developer must
  know to use or change the module: a rule for calling it, something that must stay true, a
  behaviour that would surprise. Leave the tag out when there is nothing to say.
- `@see` names the doc in `docs/` that owns the area. Leave it out when no doc does.

**An export** (function, hook, component, type) gets:

- A summary sentence, unless the name and type already say it.
- `@param name - …` for a parameter whose name and type do not explain it.
- `@returns` when the type does not tell the whole story. Say what `null`, `undefined` or an
  empty result means.
- `@throws` when it can throw, with the condition.
- `@example` for a helper whose call shape is not obvious.
- `@remarks` for a deliberate quirk the next reader might "fix". A `CHARACTERIZED:` note
  belongs here.

**A prop or a field** gets one line when its name does not already say what it is. Props on
shared components are the text of their Storybook Controls table, so write them for someone
choosing a value.

**What never goes in a comment:** how the code came to be, an incident, a rejected option, a
ticket id or ADR number, or a paragraph that repeats a doc. The reasoning behind a design
lives in `docs/`. An inline comment says why, where the code cannot.

- `.storybook/generated/` is generated output. Change the source comment and re-run
  `npm run docs`.

## Quality gates

A gate is a check that must pass before a change merges.

- **Prettier is the single formatting authority.** Its settings live in `.prettierrc.json`, it
  runs in `lint-staged` and CI, and ESLint keeps only code-quality rules.
- **Husky + lint-staged** (Git hooks that run checks on the files you are committing) run `eslint --fix`, `prettier --write` and
  `vitest related --run --project unit` on staged `*.{ts,tsx}`. The `unit` scope keeps the
  pre-commit browser-free.
- **CI runs two jobs on every pull request and on pushes to `main`**
  (`.github/workflows/ci.yml`), and green CI is required to merge. In the `verify` job these
  block: `npm run format:check`, `npm run lint` (0 errors required), `npm run type-check`,
  `npm run test:coverage` (thresholds in `vitest.config.ts`), `npm run build` (the production
  bundle, the same build `release.yml` runs), `npm run knip:circular` (import cycles, modules that import each other in a loop),
  `npm run lint:control-chars`, `npm run lint:cited-paths`, `npm run lint:doc-links` and
  `npm run lint:rules`, plus `npm run lint:agent-cites` (no tracked file names the optional agent files). Two steps
  are advisory (`continue-on-error: true`, so they report but never block a merge): `npm run knip` and `npm run knip:production`. The
  parallel `storybook` job blocks too: it runs `npm run build-storybook`, `npm run build-guide`
  and `npm run test:storybook`. The docs site deploys from `main` through `deploy-pages.yml`.
  The `--max-warnings=0` lint mode stays deferred while a small number of warn-level legacy
  lint items remain: **the gate is 0 _errors_, not 0 warnings.**
- `release.yml` runs only when a version tag is pushed. Don't repurpose it for PRs.

## Versioning and releases

`package.json` `version` is the single source of truth, and it is always a plain
`x.y.z` number. The manifest takes it at build, and the background reads it at
runtime through `chrome.runtime.getManifest().version`. **Never hardcode a
version.** While the major number is 0 the extension is a beta. That is a label
on the release, and it is never part of the number.

Between releases, `package.json` holds the last version released. Every release
since 0.3.0 has an annotated tag `vX.Y.Z` and a GitHub release. The tags before
0.12.0 were applied retroactively when the history was rewritten for publication;
[CHANGELOG.md](../CHANGELOG.md) lists which of them reached the Chrome Web Store.

`main` is protected, so the version bump lands by pull request like any other
change. To release:

1. In a branch, run `npm version minor --no-git-tag-version` when the release adds
   a feature, or `npm version patch --no-git-tag-version` when it only fixes things.
   An update that crosses a minor version opens the user guide for the admin, and
   a patch opens nothing (`src/background/guideOnUpdate.ts`). The command updates
   `package.json` and `package-lock.json`. Open a pull request titled
   `chore(release): X.Y.Z` and merge it.
2. On the merged commit of an up-to-date `main`, create the tag and push it:
   `git tag -a vX.Y.Z -m "vX.Y.Z"`, then `git push origin vX.Y.Z`.
3. `release.yml` takes it from there. It refuses to continue unless the tag,
   `package.json` and the built `dist/manifest.json` name the same version
   (`scripts/check-version.mjs`). Then it zips the build and attaches it to a
   GitHub release with notes generated from the merged pull requests, grouped by
   their `type:` label (`.github/release.yml`). A 0.x release is marked a
   prerelease.
4. Download `okta-unbound-vX.Y.Z.zip` from that release and upload that file to
   the Chrome Web Store. Don't build a store zip by hand, because the release
   zip is the build the tag describes.

The Chrome Web Store rejects a version that is not higher than the last one
uploaded. CI runs the plain-number check on every pull request.

## Pull requests

`main` is protected. A change lands only by a squash-merged pull request with CI
green, so history stays linear and each commit on `main` is one pull request. The
pull request title becomes the commit subject, so it must read
`type(scope): description`; `scripts/check-pr-title.mjs` checks it in the `pr-title`
job of `ci.yml`, and the `pr-label` job labels the pull request from the type for the
release notes. The allowed types and the scope rules are in
[CONTRIBUTING.md](../CONTRIBUTING.md#pull-requests).

## Issues

Work is tracked in GitHub Issues. Each issue carries a `type:` label (`type: bug`,
`type: feature`, `type: chore`, `type: docs`, `type: refactor`), an `area:` label and a
`priority:` label, and sits in the milestone of the version it is planned for. A pull
request names the issue it closes (`Closes #123`) in its description.

## Conventions

- Feature-based folders; components render, hooks hold logic, `shared/utils` holds pure
  helpers. See [state-management.md](./state-management.md).
- One error model: async operations return `{ success, error }` envelopes at boundaries. Do
  not mix throw, return and swallow for the same layer.
- Deduplicate shared logic (`isOktaUrl`, date formatting) into `shared/utils`.

## Dead-code detection

`tsconfig`'s `noUnusedLocals` and ESLint's `no-unused-vars` are file-local, so neither can flag
an unused export. [knip](https://knip.dev) closes that gap and `madge` covers import cycles.

```
npm run knip                 # unused files, exports, and dependencies
npm run knip:production      # reachability from the entry points only
npm run knip:circular        # import cycles (madge)
npm run lint:control-chars   # no raw control bytes
npm run lint:cited-paths     # every path a doc cites still exists
npm run lint:doc-links       # every doc link and anchor resolves; the manifest names every doc
npm run lint:agent-cites     # no tracked file names the optional agent files
```

### Two configs, two questions

- **`knip.json` → `npm run knip`** asks whether anything references this at all. Tests and
  stories count as consumers, because they are legitimate entry points. It catches modules
  nothing imports, unused exports and unused dependencies.
- **`knip.production.json` → `npm run knip:production`** asks whether a build entry point
  reaches this. The entry points (the files a build starts from) are `src/background/index.ts`, `src/content/index.ts`,
  `src/sidepanel/main.tsx`, the user guide (`src/guide/main.tsx`, a fourth Vite input) and the
  export descriptors. Tests and stories are excluded from the project. It exists because the
  first config cannot find a module with no production callers that stays referenced only by
  its own test. Dependency and duplicate-export checks are off here, since they would report
  every test-only devDependency as unused.

### Acting on the output

`npm run knip` findings are actionable: an unused file or export is dead until someone shows
otherwise. `npm run knip:production` findings need judgment, which is why it is advisory. An
export appears there for one of three reasons:

1. **A testing seam**, an internal helper exported so a unit test can reach it
   (`checkRuleOverlap`, `rulesAreSimilar`, `resetEntityCache`). Consider whether the test should
   use the public surface instead.
2. **A public API with no current caller**, such as a shared primitive or type kept for
   symmetry. Check the barrel (`components/shared/index.ts`, the one place shared components are imported from); an unexported sibling is usually the bug.
3. **Genuinely dead**: the only thing keeping it alive is its own test. Delete both. Deleting
   a test whose subject is deleted is not test tampering ([testing.md](./testing.md)).

**Known false positives.** Export descriptors (`src/sidepanel/export/descriptors/*.ts`, each defining one export's fields and filter) load
through `import.meta.glob` in `src/sidepanel/export/registry.ts`, so both configs declare them
as entry points. Their named exports have no production consumer (the registry uses the default
export) and surface as duplicate exports. `tailwindcss` is consumed through the
`@tailwindcss/vite` plugin and a CSS `@import`, so it is in `ignoreDependencies`.
`.storybook/` is in `knip.json`'s `ignore`, and `tsconfig.json` includes only `src`, so
`npm run type-check` does not cover `.storybook/` either.

**CI.** `npm run knip` and `npm run knip:production` run in the `verify` job with
`continue-on-error: true`. `npm run knip:circular` is a hard gate, and there are no cycles.
`npm run knip` becomes a hard gate once its backlog reaches zero; drop its `continue-on-error`
then. `knip:production` stays advisory.

### Standing backlog

`npx knip --include files` reports no unused files, only four configuration hints about
`knip.json` itself. Without `--include`, it reports 49 unused exports, 99 unused exported types
and 12 duplicate exports, which is what has to clear before it becomes a gate.

`npx knip --config knip.production.json --include files` reports 25 files, each imported only
from tests, stories or one another. Do not delete them on the strength of that list. Eighteen
are story and test support (fixtures, harnesses, and `sidepanel/demo/api.ts` with
`sidepanel/demo/control.ts`, which only `scenes.stories.tsx` imports). Seven are
production-folder files (paths relative to `src/`) with no production importer, each needing a person to decide whether to
delete it with its test or wire it in: `shared/rules/builder/tree/joinEdits.ts`,
`sidepanel/components/groups/detail/MemberSourceMeter.tsx`,
`sidepanel/components/members/CompositionReports.tsx`,
`sidepanel/components/members/AttributeFacet.tsx`,
`sidepanel/components/rules/builder/RuleConditionFactsContext.tsx`,
`sidepanel/hooks/useEntitySelection.ts` and `sidepanel/hooks/useFly.ts`.

### Why `lint:cited-paths`, `lint:doc-links` and `lint:control-chars` sit here

Each guards a tool or reader from silently seeing nothing.

- **`lint:cited-paths`** (`scripts/check-cited-paths.mjs`) fails CI when a backticked or
  markdown-linked path in `docs/` (except `docs/adr/`), `README.md`,
  `PRIVACY.md`, `CONTRIBUTING.md` or `SECURITY.md` names a file that does not
  exist. Globs, directory references and fenced code blocks are skipped. When you delete or
  rename a file, fix or drop the citation in the same change.
- **`lint:doc-links`** (`.storybook/scripts/gen-doc-pages.mjs --check`) fails CI on a link or
  anchor between docs that resolves to nothing, a `docs/*.md` file the docs-site manifest does
  not name, and a `docs/README.md` doc table that differs from the manifest
  ([docs-site.md](./docs-site.md)).
- **`lint:control-chars`** (`scripts/check-control-chars.mjs`) fails CI on any tracked text
  file carrying a raw control byte other than tab, newline or carriage return. A raw byte (a
  literal NUL used as a key separator, say) makes the file binary to `grep(1)`, which skips it
  without a warning, so every grep-based scan has a blind spot on that file. Write the escape
  sequence instead; it compiles to the same string.
