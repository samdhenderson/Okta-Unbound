# Contributing to Unbound for Okta

Unbound for Okta is a Chrome side-panel extension for Okta group and user
administration. It is licensed under GPL-3.0-only, and you are welcome to send
fixes and features. This page covers how to get it running, what CI checks, the
rules the code follows, and how to propose a change. If you found a security
problem, do not open an issue: follow [SECURITY.md](./SECURITY.md).

## Setup

You need Node 20.19.0 or newer (the `engines` field in `package.json`) and
Chrome.

```
npm ci
npm run dev
```

`npm run dev` builds the extension into `dist/`. In Chrome, open
`chrome://extensions`, switch on Developer mode, choose Load unpacked, and pick
the `dist/` folder. Open an Okta admin console tab and click the toolbar icon to
open the side panel.

The panel acts on whichever Okta org the open tab is signed in to, and its verbs
write to that org.

If you work with an AI coding agent, `npm run setup:claude` (Claude Code) or
`npm run setup:agents` (tools that read AGENTS.md) installs the project's agent rules
and skills from the `agents` branch. It is optional and writes only untracked files;
read the hooks it shows you before you accept them.

## Commands

Every name below is a script in `package.json`.

| Command                    | What it does                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `npm run dev`              | Dev build into `dist/`                                                             |
| `npm run build`            | Production build                                                                   |
| `npm run type-check`       | `tsc --noEmit`                                                                     |
| `npm run lint`             | ESLint (`lint:fix` repairs what it can)                                            |
| `npm run format`           | Prettier over `src/` and the root config files                                     |
| `npm run test:run`         | Unit tests once (jsdom, no browser)                                                |
| `npm run test`             | Unit tests in watch mode                                                           |
| `npm run test:storybook`   | Every story as a headless-browser render test                                      |
| `npm run test:coverage`    | Unit tests with the coverage thresholds enforced                                   |
| `npm run knip`             | Unused files, exports and dependencies                                             |
| `npm run knip:circular`    | Circular imports                                                                   |
| `npm run lint:cited-paths` | Check that every path cited in the docs still exists                               |
| `npm run lint:doc-links`   | Check every doc link and anchor, and that the manifest names every doc             |
| `npm run lint:rules`       | Component size, raw hex colours, a story beside every shared component, doc length |
| `npm run lint:agent-cites` | No tracked file names the optional agent files (see Setup)                         |

The commit hook (`.husky/pre-commit`) runs `lint-staged`. On staged `.ts` and
`.tsx` files that means ESLint with `--fix`, Prettier, and the unit tests related
to what you changed. Staged JSON, CSS and Markdown get Prettier.

## What CI checks

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main`.
[docs/development.md](./docs/development.md) states that green CI is required to
merge.

**Blocking.** A failure in any of these fails the run:

- Format check (`npm run format:check`)
- Lint, with zero errors. Warnings are old debt and do not fail it.
- Type-check
- Unit tests with the coverage gate (`npm run test:coverage`). The thresholds
  live in `vitest.config.ts` and nowhere else.
- Production build (`npm run build`), the same build the release runs
- Circular imports (`npm run knip:circular`)
- No raw control bytes in source files (`npm run lint:control-chars`)
- Cited paths resolve (`npm run lint:cited-paths`)
- Doc links resolve and the site manifest names every doc (`npm run lint:doc-links`)
- Component size, raw hex, shared stories and doc length (`npm run lint:rules`)
- No tracked file names the optional agent files (`npm run lint:agent-cites`)
- The Storybook build, the user guide build, and the story browser tests
- The pull request title, which must read `type(scope): description` (see
  [Pull requests](#pull-requests))

**Advisory.** These two run with `continue-on-error`, so they report and do not
block:

- `npm run knip`, which lists unused code. It is advisory while a known backlog
  of unused code is cleared ([docs/development.md](./docs/development.md)).
- `npm run knip:production`. Some exports exist only as test seams, so a person
  decides what its report means.

Before you push, run `npm run type-check`, `npm run lint`, `npm run format` and
`npm run test:run`. If you changed a component, run `npm run test:storybook` too.
That script can exit 0 while stories fail, so read the "Test Files" line of its
output.

## The rules the code follows

These are not preferences. A pull request that breaks one will be asked to
change. The linked doc owns each rule and gives the reasoning.

### Tests ([docs/testing.md](./docs/testing.md))

- **Never weaken a test to make it pass.** Editing setup, mocks or fixtures is
  fine when behaviour really changed. Rewriting an assertion or deleting a case to
  silence a failure is not. If the assertion looks wrong, say so in the pull
  request and stop.
- **Removing a test is different from silencing one.** It is allowed when the
  subject was deleted, when a story already asserts the same render, when the unit
  was replaced and the suite retargeted assertion by assertion, or when the
  assertion pins something we deliberately do not test. Each removal needs a note
  in the pull request saying what stays covered.
- **Do not test CSS classes, referential identity, or props passed to mocked
  children.** Do not ship both a test and a story for a component that only
  renders.

### UI and design system

- **No raw hex colours.** Use the Odyssey tokens. `npm run lint:rules` checks it.
  The chart palette in `src/sidepanel/theme/` and the content script are exempt
  ([docs/design-system.md](./docs/design-system.md)).
- **No raw `ms` values or `cubic-bezier()`.** Use the motion tokens (`--dur-*`,
  `--ease-*`) ([docs/motion.md](./docs/motion.md)).
- **Never hand-roll a `<button>`, `<input>`, `<select>` or `<textarea>`.** Import
  it from the `components/shared` barrel. ESLint enforces it, with no
  per-file exceptions ([docs/components.md](./docs/components.md)).
- **Never hand-roll a list-row container.** Use the shared `ListRow` (`density`,
  `state`, `as`). Row interiors follow the typography contract in
  [docs/component-primitives.md](./docs/component-primitives.md).
- **Never call the shared `ActionBar` directly from a detail page.** Wrap it in an
  `<Entity>ActionBar` component, even for one action (`UserActionBar` is the
  reference shape). A verb goes in the row if it is reversible or read-only. It
  goes in the tier behind More if it changes entity state with no symmetric undo,
  and then it gets a confirm `Modal` that states the consequence in plain
  language. Never declare an `ActionDescriptor` with no wired handler
  ([docs/action-bars.md](./docs/action-bars.md)).
- **The header describes the entity, and the body must not repeat it.** A detail
  page passes a `descriptor` to `PageHeader`, built by a pure
  per-entity descriptor builder (`groupIdentity`, `userIdentity`), and never adds
  a second identity card. The path line at the top of the panel names what you
  are browsing, published by the active tab's `PageHeader`. Its Okta context pill
  and the offer it carries describe the live Okta tab, and the two never
  converge. The Menu mark describes neither: it is the door to the sections
  ([docs/page-shell.md](./docs/page-shell.md)).
- **A sticky band publishes its measured height.** `PageHeader` publishes
  `--header-h` and the docked `ActionBar` publishes `--strip-h`. Never hard-code
  a sticky offset. The panel top is not sticky, sits outside the scroller and
  publishes nothing ([docs/page-shell.md](./docs/page-shell.md)).
- **Modals** need `role="dialog"`, `aria-modal`, a focus trap, focus restore and
  Escape to close. Use the shared `Modal`. ESLint refuses a hand-written
  `role="dialog"` outside `components/shared`
  ([docs/ux-guidelines.md](./docs/ux-guidelines.md)).
- **Visual status vocabulary is `danger`, not `error`.** That covers tone, variant
  and badge props. An operation's result may still be called `error`
  ([docs/design-system.md](./docs/design-system.md)).
- **Every component in `components/shared` has a co-located `.stories.tsx`,** and
  the story must be axe-clean. `npm run lint:rules` checks the file exists. A
  feature component gets a story when it helps
  ([docs/component-explorer.md](./docs/component-explorer.md)).

### What the panel claims ([docs/claims.md](./docs/claims.md))

- **Assert or withhold, never hedge.** No "likely", "approximately" or
  "probably", and no `?` appended to a label. State the fact, or name the absence
  and its reason. Uncertainty is a defect, not a disclosure: a feature that cannot
  state its answer with certainty is unfinished, and the fix is to go and find
  out, by fetching the missing field or by narrowing the question until it can be
  answered. Shipping a qualifier is not an option.
- **A correctness decision never reads a string written for a human.** Evidence
  lives in the type (a `deduced` flag, a reason code, a three-valued union), so
  copy can be rewritten without moving a gate.
- **Absent is not zero.** A fact that has not loaded renders as absent, never as
  `0`. A verb with no wired handler is omitted, not shipped `disabled` forever.
- **Home's feature list is maintained with every feature change.** Adding,
  removing, renaming, moving or changing a user-facing feature updates the task
  rows on Home that lead to it, adding one where none does yet, and updates
  [docs/features.md](./docs/features.md). Do it in the same pull request, or say
  in the description why no row changes. A feature is what the app can do. A task
  is what an admin wants done, and it is a row on Home that leads to a feature. A
  stale row is a defect ([docs/home-feature-list.md](./docs/home-feature-list.md)).

### Security

The full posture, threat model and reasoning are in
[docs/security.md](./docs/security.md). Changes to messaging, the manifest,
storage, exports, logging or the handling of Okta responses get a security-minded
review.

- **No secrets in the repo, ever.** No `SSWS` tokens, cookies, XSRF values,
  passwords, or real org URLs and IDs, including in tests, stories, fixtures and
  docs. Use fake placeholders (`00gFAKE...`, `user@example.com`).
- **The XSRF token lives only in the content script, per request.** It is read
  from the page DOM at fetch time. Never persist it, message it or log it.
- **No dynamic code execution.** No `eval`, `new Function`, string-argument
  `setTimeout` or remote scripts. Never weaken the manifest's
  `content_security_policy`. Parse untrusted expressions with a real parser
  (`shared/ruleEvaluator.ts`).
- **Every Okta response is untrusted.** Validate it with zod at the
  content-script boundary before rendering or branching. Rule expressions,
  profile attributes and group names are controlled by end users.
- **Message passing stays validated.** The background listener rejects foreign
  senders and tab-originated `scheduleApiRequest`. The content script enforces a
  same-origin, single-`/` path guard, a path-normalisation guard
  (`shared/utils/apiPath.ts`: a path must parse to itself, so a same-origin `..`
  cannot address the admin console) and an HTTP-method allow-list. There is
  deliberately no path allow-list. New message actions validate sender and
  structure the same way. Never add `externally_connectable` or
  `onMessageExternal` without an ADR.
- **Host checks parse hostnames.** Use `shared/utils/oktaUrl.ts`. Matching a URL
  by substring is banned.
- **Least privilege in the manifest.** Any new permission, host permission or
  broader match pattern needs an ADR, and a permission is removed when its last
  user goes.
- **Escape all export output.** Every CSV cell goes through
  `csvUtils.escapeCSV` (RFC 4180 plus a formula-injection guard). Never
  interpolate cells directly.
- **Rendering stays XSS-safe.** Rely on React's escaping. `dangerouslySetInnerHTML`
  and hand-built HTML strings are banned. External links come from the validated
  `oktaOrigin` plus a validated ID, with `rel="noopener noreferrer"`.
- **Store no more than needed.** `chrome.storage` and IndexedDB are plaintext.
  Keep credentials and session material out of them, keep cached personal data
  minimal and TTL'd, and respect the audit retention settings.

### Code hygiene ([docs/development.md](./docs/development.md))

- **All API traffic goes through the scheduler path.** The side panel talks to
  the background `ApiScheduler`, which talks to the content script, which is the
  only place that calls Okta. Never add a direct side-panel call to the content
  script that bypasses rate limiting ([docs/architecture.md](./docs/architecture.md)).
- **A fan-out sized by data (one call per user, group or app) runs through
  `coreApi.runOperation`.** Never a hand-rolled `Promise.all` or `for await`. A
  fixed handful of reads may be awaited together. ESLint refuses `Promise.all`
  over a `.map()` in the side panel ([docs/scheduler.md](./docs/scheduler.md)).
- **Tabs stay mounted,** so gate every fetch, poll and shared listener on
  `isActive` ([docs/state-management.md](./docs/state-management.md)).
- **A component file aims for 300 lines, may stretch to 400, and may not pass 500.** Push logic into hooks.
  `npm run lint:rules` fails a component over 500
  ([docs/state-management.md](./docs/state-management.md)).
- **No raw `console.*`.** Use `src/shared/utils/logger.ts`. Never log XSRF tokens,
  request or response bodies, or personal data. Log identifiers and outcomes.
- **No new `any`.** Validate Okta responses at the boundary with zod.
- **Comments.** Every source file opens with a short `@module` header: two lines
  and a pointer to the doc that owns the area. An export or a field gets a doc
  comment only when its name does not already say what it is. The reasoning
  behind a choice lives in `docs/`, not in the code.
- **Prose.** New prose (docs, comments, copy, pull request descriptions) uses no
  em dashes and is first-hand and specific, with little jargon.
- **The version comes from `package.json`** and is never hardcoded.

## Proposing a change

Keep one concern per pull request. History is squash-merged, so a focused pull
request is the only thing that stays readable later. Do not fold an unrelated fix
into a feature.

Agree a short plan before you write code when your change commits to an approach
(a new abstraction, data path, storage schema, cache-key grammar or message
action), touches the security surface, changes an existing contract, applies one
pattern across many call sites, or is scoped from
[docs/features-plan.md](./docs/features-plan.md). Open an issue with the affected
files, your approach, which existing tests you will check against, and any new
tests. Mechanical changes (renames, deleting dead code, formatting) and
single-file fixes with no design content do not need one.

The test is whether a reviewer would disagree with your approach once the code
exists. If so, plan first. If the only possible disagreement is "you missed
one", just send the change.

### Issues

Work is tracked in [GitHub Issues](https://github.com/samdhenderson/Okta-Unbound/issues).
Use the bug, feature or task template; each asks you to leave out org URLs, user
data and tokens. Maintainers label every issue with a `type:`, an `area:` and a
`priority:`, and put it in the milestone of the version it is planned for.

### Pull requests

`main` is protected. A change lands only by a pull request with CI green, and it
is squash-merged, so history stays linear. Start the description with
`Closes #123` for the issue it settles, or say in one line why there is none. Then
fill in the rest of the template. It asks about Home's feature list, removed tests
and the security surface because those are the rules above that reviewers check
first.

The pull request title becomes the commit subject on `main`, so it must read
`type(scope): description`. The `pr-title` job in CI runs
`scripts/check-pr-title.mjs` and fails a title that does not match:

- **Type** is one of `feat`, `fix`, `docs`, `chore`, `refactor`, `perf`, `test`,
  `ci` or `build`.
- **Scope** is required: lower-case letters, digits and hyphens, such as `rules`
  or `guide`.
- **Description** starts with a lower-case letter, a digit or a backtick, has no
  trailing period, and the whole title is at most 100 characters.

For example, `feat(rules): edit a rule in place`. The type also labels the pull
request, and the release notes group by that label. How releases are cut is in
[docs/development.md](./docs/development.md#versioning-and-releases).

## Licensing of contributions

Contributions are accepted under GPL-3.0-only, the license in
[LICENSE](./LICENSE). There is no contributor license agreement (CLA) and no
Developer Certificate of Origin (DCO) sign-off. You keep the copyright in what
you contribute.

## Architecture decision records

A convention belongs in the spec doc that owns it, written as an instruction. An
ADR is for a real fork, where someone later would otherwise argue the decision
again. Ask whether anyone would re-litigate it if the reasoning were lost. If yes,
write a record and also state the resulting rule in the owning doc in the same
pull request. If not, state it in the doc and write nothing else.
[docs/adr/README.md](./docs/adr/README.md) has the format and the current list.
