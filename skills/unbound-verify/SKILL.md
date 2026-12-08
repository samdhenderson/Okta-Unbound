---
name: unbound-verify
description: >-
  Verify a change in Unbound for Okta before calling it done: the full gate ladder
  in order, which gates block CI and which are advisory, how much of the ladder a
  change needs, the mandatory timeout wrapper for local vitest runs, and which
  green results are not evidence (a story with no play function, a grep on a file
  with a control byte, a coverage number that cannot see dead code, a test that
  passes for the wrong reason). Use before saying a change is done, when asked to
  run the checks or confirm CI will pass, or when a result looks green but
  something feels off. Not for verifying a documented claim before deleting
  something (use unbound-claim-check) or writing tests (use unbound-test).
metadata:
  version: "1.0.0"
---

# Verifying a change

The commands below are the whole ladder, and results from several of them lie by
omission rather than by error. This skill is the order to run them in, which ones actually block a
merge, and the specific ways a green result here has been wrong before in this
repo.

## The ladder, in order

Run top to bottom; stop at the first red result and fix before continuing —
each later step assumes the earlier ones pass.

| # | Command | Catches | Gate |
| --- | --- | --- | --- |
| 1 | `npm run type-check` | Type errors (`tsc --noEmit`, `strict`) | **Hard** — `verify` job |
| 2 | `npm run lint` | ESLint rules: no raw `console.*`, no new `any`-adjacent patterns, unused-disable-directives, hooks rules | **Hard** — `verify` job |
| 3 | `npm run format:check` (or `npm run format` to fix) | Prettier formatting | **Hard** — `verify` job |
| 4 | `npm run test:run` (dev loop) / `npm run test:coverage` (matches CI) | Unit + component tests, jsdom, browser-free; `test:coverage` also enforces the thresholds below | **Hard** — `verify` job runs `test:coverage` |
| 5 | `npm run test:storybook` | Every story rendered headless in real Chromium + an axe accessibility check; a story with a `play` function also gets interaction assertions | **Hard** — separate `storybook` job, no `continue-on-error` |
| 6 | `npm run knip` | Unused files, exports, and dependencies — the class of dead code `noUnusedLocals`/`no-unused-vars` structurally cannot see (both are file-local) | **Advisory** — `continue-on-error: true`, becomes hard once the current backlog reaches zero (`docs/development.md`) |
| 7 | `npm run knip:production` | Reachability from the entry points in `knip.production.json` only (background, content script, side panel, guide, export descriptors), tests/stories excluded from the project — surfaces code alive _only_ because its own test imports it | **Advisory permanently** — needs human judgment (see `docs/development.md`'s three-reasons list) |
| 8 | `npm run knip:circular` | Import cycles (`madge`) | **Hard** — `verify` job |
| 9 | `npm run lint:control-chars` | Raw control bytes outside tab/LF/CR in tracked text files | **Hard** — `verify` job |
| 10 | `npm run lint:cited-paths` | Every `src/…` path cited as a backticked span or a markdown link target still resolves on disk. Scope: tracked `.md` under `docs/` (except `docs/adr/`, which names paths as they were when the decision was made), plus the root files `README.md`, `PRIVACY.md`, `CONTRIBUTING.md` and `SECURITY.md` when they exist. It never reads the agent files or these skills, so a stale path there passes; the `agents` branch's CI checks those. Globs, directory references, and fenced code blocks are not treated as citations | **Hard** — `verify` job |
| 10a | `npm run lint:doc-links` | Every doc link and anchor resolves, and `docs/site.manifest.json` names every doc (`.storybook/scripts/gen-doc-pages.mjs --check`) | **Hard** — `verify` job |
| 10b | `npm run lint:rules` | House rules ESLint cannot see (`scripts/check-rules.mjs`): component size (fails past 500 lines), raw hex in `src/` `.ts`, `.tsx` and `.css` (a CSS hex is allowed only inside `@theme`) and in `.storybook/` outside `scripts/`, with the palette files and content script exempt, a story beside every `components/shared` component, doc word limits, no ticket or ADR ids in source | **Hard** — `verify` job, last step |
| 11 | `npm run build` | Production Vite/`@crxjs` bundle actually compiles (manifest, chunking, MV3-specific bundling that `tsc --noEmit` does not exercise) | **Hard** — `verify` job, after the coverage gate (the same build `release.yml` runs at tag time) |
| 12 | `npm run build-storybook` | The component-explorer static site builds (the same build `deploy-pages.yml` publishes). `test:storybook` does not read this build: its stories come from `.storybook/main.ts`'s `stories` glob | **Hard** — first step of the `storybook` job |
| 13 | `npm run build-guide` | The user guide's static build (`vite.guide.config.ts`) compiles | **Hard** — second build step of the `storybook` job |

Two things the table doesn't show:

- **`test:coverage` is the only test command that feeds the coverage gate.**
  `test:run` (no coverage flag) is the right command for the local dev loop —
  faster, same test set — but confirming a PR is clean means `test:coverage`,
  because that's what CI actually runs.
- **`format:check` runs before `lint` in CI**, not after — `ci.yml`'s order is
  check-version (`node scripts/check-version.mjs`, a plain x.y.z version),
  format, lint, type-check, test:coverage, knip, knip:production, knip:circular,
  control-chars, cited-paths, doc-links, rules. The ladder above orders by "what a local session
  should run first" (type errors are usually the fastest, cheapest signal),
  which is a different question from "what order CI executes in." Either order
  reaches the same gates; don't infer CI's order from this table.

## The timeout wrapper is mandatory, not optional

Never run `npx vitest run <file>` bare. `--testTimeout` does **not** stop a
render loop — an infinite loop starves the very timer that would cancel it.
Run single files through the wrapper, which kills the whole process tree after
240 seconds on any OS:

```
npm run test:file -- <file>
```

If a runner survives that on macOS or Linux, reap it with `pkill -9 -f '^[^ ]*node[^ ]* .*vitest'`
as **its own final command** — never chained ahead of anything that still needs
to run. `pkill -f` matches the full command line of every process, so the old
bare `-f vitest` pattern also SIGKILLed the invoking shell and silently ate
whatever came after it; the `^[^ ]*node[^ ]* ` anchor matches only a process
whose command line _starts_ with a node binary, which a shell never does. It
still matches other agents' runners, so with parallel writers,
`pgrep -a -f '^[^ ]*node[^ ]* .*vitest'` first and `kill -9 <pid>` only your own.

This matters beyond the one command hanging: husky's pre-commit runs
`vitest related --run` against staged files, resolving imports on disk — a
test file that hangs in isolation will also hang every future commit that
happens to import it, until someone notices and kills it manually.

(`docs/testing.md`'s external-timeout section is the source of this rule; it
also has the container-specific `VITEST_BROWSER_EXECUTABLE` pin for
`test:storybook` if that command tries to download a browser instead of using
the installed one.)

## Results you should not trust

A gate returning green, or a search returning empty, is not the same claim in
every case below. Each of these has produced a false "all clear" in this repo.

**"No matches" is not evidence of absence.** A literal NUL byte in
`src/sidepanel/hooks/useAppsData.ts` made the file _binary_ to `grep(1)`, and
grep skips binary files silently — no warning, no non-zero exit.
`grep -c appsCacheKey` on the very file that defined `appsCacheKey` returned
nothing. This is exactly why `lint:control-chars` (step 9) exists and is a hard
gate — but it only catches the byte, not the stale conclusions someone already
drew from the grep before the gate existed. When a search comes back
suspiciously empty on a file you expect to match, cross-check with
`file -b <path>` before trusting the "no matches."

**Substring matches masquerade as real hits.** A grep for `play:` also matches
`display:`. Anchor the pattern (word boundaries, or grep for the fuller token)
before trusting a match count either direction.

**Concurrent test runs fake a hang.** Six agents running vitest at once made
one file appear to hang past 580 seconds; run alone, it finishes in 29 seconds.
Before concluding a file hangs, re-run it by itself.

**Coverage cannot see dead code, in either direction.** `vitest.config.ts` sets
no `coverage.include`, so v8 only instruments files a test actually loads. An
untested dead module never appears in the report at all — it's absent from the
denominator, not scored 0%. A fully-tested dead module scores 100% and
inflates the average, so _deleting_ it makes the reported percentage go down
even though the codebase got healthier (`statusNormalizer.ts` cost the average
~0.1 points on removal). A small coverage drop on a deletion PR is expected,
not a regression — `npm run knip:production` (step 7) is the tool that actually
finds this class of dead code; coverage numbers cannot.

**A green story with no `play` function is a weak signal.** It asserts exactly
two things: it rendered without throwing, and it is axe-clean. Every story runs
as a headless-browser render test and must be axe-clean, and an a11y violation
fails CI (`docs/testing.md`). It does not check that the right text appeared,
that a callback fired, or that a derived value is correct. Most
`*.stories.tsx` files under `src/` define at least one `play` function, but a
`play` belongs to one story, not to its file, so look at the story you are
relying on. A story with no `play` function is not evidence of behaviour. This
also means "there's already a story" is not, on its own, grounds to delete a
`.test.tsx` under the duplicate-coverage carve-out (`docs/testing.md`): check
that the story's `play` function asserts what the test asserted.

**A passing new test can pass for the wrong reason.** Before trusting a test
you just wrote to prove a fix, prove it fails without the fix: revert the
source change, re-run the single test file (with the timeout wrapper), confirm
it goes red, then restore the fix and re-run to confirm green. A test that
never goes red at any point in that sequence is vacuous — it was passing
before your change too, and proves nothing.

## Scaling effort to the change

Not every change needs the full ladder. A one-line doc fix or a comment change
needs steps 1–3, plus `lint:cited-paths` and `lint:doc-links` (and
`lint:rules` for the word limit) when it touches `docs/` — not the browser
suite. Anything touching a `components/shared` primitive, `src/sidepanel/cache/`,
the `useOktaApi` message-passing path, or a zod schema at the Okta-response
boundary needs the full ladder including `test:storybook`, because those are
exactly the surfaces where a passing unit suite and a broken UI or a broken
cross-tab cache disagree. When in doubt, the routing table in the top-level
{{rules}} names which `docs/*.md` covers the surface you're touching — read
that first; it usually answers whether this is a narrow or wide change.

## Source of truth

`package.json` scripts, `.github/workflows/ci.yml` (PR gate) and
`.github/workflows/release.yml` (release-time build), `vitest.config.ts`
(the two projects and the coverage thresholds), `docs/testing.md`, and
`docs/development.md`. When this skill and those disagree, they win — file an
update here.
