# Unbound for Okta

A Chrome MV3 side-panel extension for Okta group and user administration, with no backend: it calls Okta's API through the admin's own browser session. React 19, TypeScript (`strict`), Tailwind v4, Vite, Vitest.

## Verify a change (local order)

1. `npm run type-check`
2. `npm run lint` (0 errors; warnings are legacy debt)
3. `npm run lint:rules`
4. `npm run format:check` (`npm run format` fixes)
5. One test file: `npm run test:file -- <file>`; the suite: `npm run test:run`. Never run a bare `npx vitest run`: `--testTimeout` cannot stop a render loop, and `test:file` kills the run after 240 seconds.
6. Docs changes: `npm run lint:doc-links` and `npm run lint:cited-paths`.

CI runs more (coverage, knip, stories in a real browser). The full ladder and which gates block: the `unbound-verify` skill.

## How API calls flow

```
Side panel (useOktaApi)  →  Background (ApiScheduler: rate limit)  →  Content script (fetch to Okta)
```

API calls happen only in the content script, which holds the live Okta session and XSRF token; nothing is persisted. All API traffic goes through the scheduler. Never add a side-panel→content call that bypasses rate limiting. (`docs/architecture.md`)

## When sources disagree

When a doc, this file or a skill disagrees with the code or tests, the code is right. Say which doc is stale and fix it.

## Rules

### Enforced by checks

ESLint and `npm run lint:rules` enforce: no raw hex outside the token files, no hand-rolled `<button>/<input>/<select>/<textarea>` (import from the `components/shared` barrel), no hand-written `role="dialog"` outside `components/shared`, no raw `console.*` (use `src/shared/utils/logger.ts`), no new `any`, no `Promise.all` over a `.map()` in the side panel, a component file under 500 lines (aim for 300), and a story beside every shared component. CI runs every story in a real browser and fails an axe violation. Run the checks and read their errors.

### Tests

- Never weaken a test to make it pass. Editing setup, mocks or fixtures is fine when behaviour legitimately changed. When an assertion looks wrong, flag it in the PR and stop.
- Remove a test only when its subject was deleted, a story already asserts the same render, the unit was replaced and the suite is retargeted assertion by assertion, or it pins something this repo deliberately doesn't test. The PR says what stays covered.
- Don't test CSS classes, referential identity or props passed to mocked children. A pure-render component gets a story, not a story and a test. (`docs/testing.md`, the `unbound-test` skill)

### Claims and copy

- Assert or withhold. What the panel shows, and the facts a doc states about the code, never carry "likely", "approximately", "probably" or a `?` on a label. A feature that can't state its answer is unfinished: fetch the missing field or narrow the question. Other prose may say "usually" when that is the truth. (`docs/claims.md`)
- A correctness decision reads evidence from the type (a `deduced` flag, a reason code, a three-valued union), never from a string written for a human.
- Absent is not zero. A fact that hasn't loaded renders as absent, never as `0`.

### Features

Home's feature list changes with every user-facing feature change. Adding, removing, renaming, moving or changing a feature updates the Home task rows that lead to it (adding one where none does) and `docs/features.md`, in the same PR, or the PR says why no row changes. A feature is what the app can do; a task is what an admin wants done. (`docs/home-feature-list.md`)

### Code

- Reuse before writing: `components/shared`, the `Icon` registry (`shared/Icon.tsx`), `src/shared/utils/`.
- A fan-out sized by data (one call per user, group or app) runs through `coreApi.runOperation`, never a hand-rolled loop. A fixed handful of reads may be awaited together. (`docs/scheduler.md`)
- The version comes only from `package.json`.
- Comments stay short; reasoning lives in `docs/`. Every source file has a short `@module` header (two lines and a pointer to the owning doc). An export gets a doc comment only when its name doesn't say what it is. (`docs/development.md`)
- Every cache key literal lives in `src/sidepanel/cache/keys.ts`.

### Security

Full posture: `docs/security.md`. Folder-specific guards are in {{area:src/content}} and {{area:src/background}}.

- No secrets anywhere, including tests, stories, fixtures and docs: no `SSWS` tokens, cookies, XSRF values, passwords or real org URLs and IDs. Use placeholders (`00gFAKE…`, `user@example.com`).
- The XSRF token is read per request in the content script. Never store, message or log it.
- Logs carry identifiers and outcomes, never request or response bodies or PII.
- No dynamic code: no `eval`, `new Function`, string-argument `setTimeout` or remote scripts. Parse untrusted expressions with `src/shared/ruleEvaluator.ts`.
- Every Okta response is untrusted: validate it with zod before rendering or branching. A scheduled response's `data` is typed `unknown`, so a read that skips the schema doesn't compile. Rule expressions, profile attributes and group names are end-user-controllable.
- Host checks parse hostnames with `src/shared/utils/oktaUrl.ts`; never substring-match a URL.
- The manifest stays least-privilege. A new permission, host permission or broader match pattern, `externally_connectable` or `onMessageExternal` needs an ADR, and a permission goes when its last user does. Never weaken the `content_security_policy`.
- Every CSV cell goes through `csvUtils.escapeCSV`.
- Render through React's escaping: no `dangerouslySetInnerHTML`, no hand-built HTML. External links come from the validated `oktaOrigin` plus a validated ID, with `rel="noopener noreferrer"`.
- Store no more than needed: `chrome.storage` and IndexedDB are plaintext. No credentials or session material; cached PII stays minimal and TTL'd.

## Before changing X, read Y

| Task | Read | Skill |
|---|---|---|
| Scoping a feature, a tab or a verb | `docs/product.md`, `docs/features-plan.md`, `docs/home-feature-list.md` | `unbound-feature-ideator` |
| Adding, removing or changing a feature, or its status | `docs/home-feature-list.md`, `docs/features.md` | `unbound-docs` |
| A worked-out fact on screen, or UI copy | `docs/claims.md` | `unbound-prose` |
| Styling, tokens, typography | `docs/design-system.md` | |
| A component, a primitive's props, list rows, cards | `docs/components.md`, `docs/component-primitives.md` | `unbound-component` |
| A verb strip, selection verbs, a run's confirm | `docs/action-bars.md`, `docs/selection-verbs.md` | |
| The shell, panel top, sticky bands, view stack | `docs/page-shell.md` | |
| Stories, viewports, story-as-test | `docs/component-explorer.md` | |
| Modals, a11y, loading/empty/error, motion | `docs/ux-guidelines.md`, `docs/motion.md` | |
| Refactoring a component, pipeline or hook | `docs/architecture.md`, `docs/state-management.md` | `unbound-refactor` |
| Fixing a bug | `docs/architecture.md` and the doc that owns the area | `unbound-bugfix` |
| Rate limits, concurrency, the plan ledger, 401s | `docs/scheduler.md` | |
| Tests | `docs/testing.md` | `unbound-test` |
| Verifying a change, CI, builds, releases, unused code | `docs/development.md` | `unbound-verify` |
| Deleting or merging something a doc says is safe | | `unbound-claim-check` |
| Logging, secrets, validation, `any` | `docs/development.md` | |
| Security posture, threat model, residual risks | `docs/security.md`, `docs/security-risks.md` | |
| Calling the Okta API, choosing an endpoint | | `okta-api` |
| An Okta expression, the rule evaluator, the rule builder or its catalog | `docs/rule-builder.md`, `docs/rule-expression.md`, `docs/claims.md` | `okta-expression-language` |
| A CSV export | | `unbound-export-descriptor` |
| An Activity pane, attribution, investigations | `docs/activity.md`, `docs/claims.md` | |
| The API Explorer | `docs/api-explorer.md` | |
| A spec, an ADR, TypeDoc comments, the docs site | `docs/README.md`, `docs/adr/README.md`, `docs/docs-site.md` | `unbound-docs` |
| Prose anywhere (docs, comments, copy, the guide) | | `unbound-prose` |
| The user guide, first run, publishing the guide | `docs/guide.md`, `docs/docs-site.md` | |

## Plan before risky changes

Write a short plan and wait for a go-ahead when a change commits to an approach (a new abstraction, data path, storage schema, cache-key grammar or message action), will need an ADR, applies one pattern across many call sites, is scoped from `docs/features-plan.md`, touches the security surface, or changes an existing contract. Name the affected files, the approach, the tests to check against and any new tests. Mechanical mass changes (dead-code deletion, renames, formatting, dependency bumps), approved migration slices and single-file fixes with no design content are exempt. The test: would a reviewer disagree with the approach once the code exists?

## Decision records

A rule belongs in the spec doc that owns it. Write an ADR under `docs/adr/` only when the reasoning has to outlive the rule, and state the rule in the owning spec in the same PR. A new record takes the next number after the highest in `docs/adr/`. The corpus was reset on 2026-09-09, so a citation written before then can name a record that no longer exists.

## Repository practice

- `main` is protected: changes land by squash-merged PR with `verify`, `storybook` and `pr-title` green. No direct or force pushes.
- The PR title is the commit subject: `type(scope): description`. Type is one of feat, fix, docs, chore, refactor, perf, test, ci, build; the scope is required and lower-case; start lower-case, no trailing period, at most 100 characters. `scripts/check-pr-title.mjs` checks it.
- One concern per PR. Don't bundle an unrelated fix with a feature.
- Rules for human contributors live in `CONTRIBUTING.md`; process detail in `docs/development.md`.
- These agent files are optional and untracked: they live on the `agents` branch, and `npm run setup:<tool>` installs them. No tracked file names them, a skill or a reviewer, except the setup script, `package.json`, `.gitignore` and `CONTRIBUTING.md`. `npm run lint:agent-cites` checks it.

