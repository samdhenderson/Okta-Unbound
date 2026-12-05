# Development practices

## Commands

| Script                      | Purpose                                                 |
| --------------------------- | ------------------------------------------------------- |
| `npm run dev`               | Vite dev build (load `dist/` as an unpacked extension)  |
| `npm run build`             | Production build                                        |
| `npm run type-check`        | `tsc --noEmit`                                          |
| `npm run lint` / `lint:fix` | ESLint                                                  |
| `npm run format`            | Prettier                                                |
| `npm run test` / `test:run` | Vitest jsdom `unit` project (watch / once)              |
| `npm run test:storybook`    | Run every story as a headless-browser render test       |
| `npm run test:coverage`     | Coverage gate — thresholds in `vitest.config.ts`        |
| `npm run docs`              | TypeDoc → Markdown + bundle for the Storybook Internals |
| `npm run docs:clean`        | Delete the generated `.storybook/generated/`            |
| `npm run storybook`         | Component + docs explorer dev server (`:6006`)          |
| `npm run build-storybook`   | Static docs-site build (`storybook-static/`, CI gate)   |

## Logging policy (hard rule)

- **No raw `console.*` in committed code.** Use the level-gated `logger` util.
  `no-console` is an ESLint **`error`**, with narrow exceptions only for the logger
  module itself (inline `eslint-disable`) and test files, which may spy on console
  (config override). A new `console.*` fails `npm run lint` and cannot merge.
- **Never log secrets or payloads** — no XSRF tokens, no request/response bodies,
  no user PII. `apiRequest.ts` logs only whether a token is `{ present: boolean }`,
  never its value.
- Log levels are gated by build mode; debug logs must not ship enabled in production.

## Type safety policy

- `strict` is on. **No new `any`.** `@typescript-eslint/no-explicit-any` is an
  ESLint **`error`** (test/setup files are excepted by config override, mirroring
  `no-console`). The few intentional survivors carry reason-annotated inline
  `eslint-disable`s and are all raw payloads validated at the zod boundary.
- Validate external data (Okta responses) at the boundary with **zod**; use inferred
  types instead of hand-written `any`-laden interfaces.

## Documentation comments (TypeDoc)

API docs are generated from source comments with **TypeDoc** (`npm run docs`), which
emits **Markdown** surfaced in Storybook's **Internals** section. The config
(`typedoc.json`) covers the **non-component** code
(hooks, contexts, cache, `shared/`, background, content) **except** `*.test`/`*.spec`
/`*.stories` files; components are documented via their story autodocs instead. When
you add or move a module, document it in the same change — treat it like the
type-check gate, not a follow-up.

- **Every source file** keeps a short module header: `@module <path within src>`, a
  `@description` of two lines at most, and a pointer to the doc in `docs/` that owns
  the area.
- **Exported functions, hooks, and components** get a summary sentence; add
  `@param`/`@returns` where they carry signal and `@example` for non-obvious helpers.
- **An exported field** gets a comment only when its name does not already say what
  it is.
- **The reasoning behind a design lives in `docs/`.** A comment carries only what the
  code cannot show, such as a `CHARACTERIZED:` or intentional-quirk note that stops
  the next reader "fixing" a deliberate behaviour (see `useGroupLiveSearch.ts`,
  `useGroupFilters.ts` and `useAddToGroup.ts` in `src/sidepanel/hooks/`).
- `.storybook/generated/` is **generated output** — never hand-edit it. Change the
  source comment and re-run `npm run docs`.

## Quality gates

- **Prettier is the single formatting authority.** Settings live in the Prettier
  config, not in prose; it runs in `lint-staged` and CI, and ESLint keeps only
  code-quality rules. Don't fight it with manual formatting.
- **Husky + lint-staged** run `eslint --fix`, `prettier --write`, and
  `vitest related --run --project unit` on staged `*.{ts,tsx}` (the `unit` scope keeps
  the pre-commit browser-free).
- **CI runs two jobs on every pull request and on pushes to `main`**
  (`.github/workflows/ci.yml`), and green CI is required to merge. In the `verify`
  job, these gates block: `npm run format:check`, `npm run lint` (0 errors
  required), `npm run type-check`, `npm run test:coverage` (thresholds live in
  `vitest.config.ts`), `npm run knip:circular`, `npm run lint:control-chars` and
  `npm run lint:cited-paths`. Two steps are advisory (`continue-on-error: true`):
  `npm run knip` and `npm run knip:production`. The parallel `storybook` job
  blocks too: it runs `npm run build-storybook`, `npm run build-guide` and
  `npm run test:storybook`, so a broken story fails the PR. The docs site deploys
  from `main` through `deploy-pages.yml`. The `--max-warnings=0` lint mode stays
  deferred while a small number of warn-level legacy lint items remain: **the gate
  is 0 _errors_, not 0 warnings.**
- `release.yml` runs only when a version tag is pushed. Don't repurpose it for PRs.

## Versioning and releases

`package.json` `version` is the single source of truth, and it is always a plain
`x.y.z` number. The manifest takes it at build, and the background reads it at
runtime through `chrome.runtime.getManifest().version`. **Never hardcode a
version.** While the major number is 0 the extension is a beta. That is a label
on the release, and it is never part of the number.

Between releases, `package.json` holds the last version released. To release:

1. On an up-to-date `main` with a clean tree, run `npm version minor` when the
   release adds a feature, or `npm version patch` when it only fixes things. An
   update that crosses a minor version opens the user guide for the admin, and
   a patch opens nothing (`src/background/guideOnUpdate.ts`). The command updates `package.json` and
   `package-lock.json`, commits, and creates the tag `vX.Y.Z`.
2. Run `git push --follow-tags`.
3. `release.yml` takes it from there. It refuses to continue unless the tag,
   `package.json` and the built `dist/manifest.json` name the same version
   (`scripts/check-version.mjs`). Then it zips the build and attaches it to a
   GitHub release with notes generated from the merged pull requests. A 0.x
   release is marked a prerelease.
4. Download `okta-unbound-vX.Y.Z.zip` from that release and upload that file to
   the Chrome Web Store. Don't build a store zip by hand, because the release
   zip is the build the tag describes.

The Chrome Web Store rejects a version that is not higher than the last one
uploaded. [CHANGELOG.md](../CHANGELOG.md) lists the versions that reached the
store before this process existed. CI runs the plain-number check on every pull
request.

## Conventions

- Feature-based folders; separation of concerns (components render, hooks hold
  logic, `shared/utils` holds pure helpers). See [state-management.md](./state-management.md).
- One error model: async ops return `{ success, error }` envelopes at boundaries;
  don't mix throw/return/swallow for the same layer.
- Deduplicate shared logic (`isOktaUrl`, date formatting) into `shared/utils` — don't
  copy-paste.

## `AGENTS.md` (cross-tool portability)

The repo root carries an **`AGENTS.md`**, the emerging cross-tool convention other
coding agents look for. It is a **thin pointer**, not a second source of truth: it
holds a one-paragraph project description, a command list and a line directing readers
to CLAUDE.md and `docs/` for the routing table, hard rules and subagent definitions.
Keep its command list in step with `package.json`'s `scripts`, and never let it grow
into a parallel copy of the guidance, which belongs in CLAUDE.md and here.
