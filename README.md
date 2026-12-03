# Unbound for Okta

[![CI](https://github.com/samdhenderson/Okta-Unbound/actions/workflows/ci.yml/badge.svg)](https://github.com/samdhenderson/Okta-Unbound/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/badge/coverage-gated-brightgreen)](vitest.config.ts)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/pjgofecdjgljhpokbpjjbnbelcpkgibn?label=chrome%20web%20store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/okta-unbound/pjgofecdjgljhpokbpjjbnbelcpkgibn)
[![Docs](https://img.shields.io/badge/docs-storybook-FF4785?logo=storybook&logoColor=white)](https://samdhenderson.github.io/Okta-Unbound/)
[![User guide](https://img.shields.io/badge/user%20guide-read-0F9D58)](https://samdhenderson.github.io/Okta-Unbound/guide/)
[![Version](https://img.shields.io/github/package-json/v/samdhenderson/Okta-Unbound?label=version)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9%20strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](package.json)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)](manifest.json)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](package.json)

**Advanced group, user, and rule management for Okta administrators — delivered as a browser-local Chrome extension that never stores or transmits your credentials.**

Unbound for Okta is a Chrome Manifest V3 side-panel extension that gives Okta administrators
bulk operations, intelligent filtering, rule-impact analysis, and audit logging directly
alongside the Okta admin console. It operates **entirely within the administrator's own
browser session** — no backend, no external servers, no stored secrets. Every API call
reuses the admin's existing, authenticated Okta session and is rate-limited to stay within
Okta's API budget.

- **Trust model in one line:** the extension acts only as the signed-in administrator, only
  against that administrator's own Okta tenant, and only for the duration of the browser
  session.
- **Audience:** Okta administrators, and the security teams who review extensions before
  approving them for enterprise use.

---

## Contents

- [Features](#features)
- [Architecture & trust boundary](#architecture--trust-boundary)
- [Security posture](#security-posture)
- [Permissions & rationale](#permissions--rationale)
- [Data handling & privacy](#data-handling--privacy)
- [Installation](#installation)
- [Usage](#usage)
- [Development](#development)
- [Quality gates & CI](#quality-gates--ci)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Project status & versioning](#project-status--versioning)
- [License](#license)
- [Disclaimer](#disclaimer)

---

## Features

### Home tab

The panel's landing tab. Every fact on it either arrives free, arrives in one list
request, or is a button:

- A jump bar: paste an Okta id or type a name to go straight to a group, user, app
  or rule. A well-formed id resolves against the local org snapshot first, so on a
  warm org it costs **zero requests**
- A working set: what you pinned, and the last few entities you opened
- This org: the findings worth acting on — empty groups, groups no rule fills,
  paused rules, deactivated apps — each one a link into that list, already filtered
- Reports: empty groups nothing fills, and app access no rule maintains, both read
  out of rows already on disk and both expandable in place

The masthead above the rail still names whatever Okta page the browser is showing,
on every tab.

### Users tab

User search and membership analysis:

- Search by email, name, or login
- Comprehensive user profile display
- Group membership with type detection (`RULE_BASED`, `DIRECT`, `APP_GROUP`)
- Rule attribution: each membership is tested against the conditions of the rules that
  feed the group, so a hand-added user in a rule-fed group is no longer reported as
  rule-managed. Conditions the extension cannot evaluate locally (notably
  `isMemberOfGroup*`) are labelled indeterminate rather than guessed

### Groups tab

Hybrid search and bulk operations:

- **Live mode**: real-time API search with instant results
- **Cached mode**: load all groups once, then filter by type, size, push status
- A compact row per group answering _where do these members come from_ — rules that feed
  the group and rules that merely reference it are counted separately, never merged
- Drill into a group detail view: identity, member-source breakdown, both rule
  relationships, app-push mappings, and metadata — with the list's filters, selection and
  scroll position intact when you come back
- Multi-select with bulk operations (remove inactive users, export)
- Group collections for frequently used sets
- Compare 2–5 groups with Venn-diagram visualization
- Cross-group user search
- Cleanup triage: a fused "review score" surfaces empty, duplicate-named, and stale
  groups (stale = no update in over a year, from Okta's own `lastUpdated`)
- Group merge: consolidate membership into a survivor group, fully audited and reversible

### Rules tab

Group-rule inspection and consolidation:

- Load and cache all group rules
- Conflict and duplicate-condition detection between rules
- Rule condition parsing and display
- **Rule Impact Preview**: see which members only one rule accounts for (turning a rule
  off removes nobody; only deleting it with `removeUsers=true` does)
- Rule consolidation: add a target group or merge identical-condition rules via a safe
  create → activate → retire sequence

### History tab

Complete audit trail for compliance:

- Logs all administrative operations
- Configurable retention (30–365 days)
- Export to CSV for reporting
- Undo/redo support for reversible operations

---

## Architecture & trust boundary

All Okta API traffic flows through a single, rate-limited pipeline. The **live session and
XSRF token exist only in the content script**, are read fresh from the page per request, and
are never persisted or passed across extension messages.

```
Side panel (useOktaApi)  →  Background (ApiScheduler: rate limit)  →  Content script (fetch to Okta)
```

- The **side panel** renders the UI and requests operations; it never talks to Okta directly.
- The **background service worker** owns the `ApiScheduler` — 5 concurrent requests with a
  cooldown as Okta's rate-limit budget is consumed.
- The **content script** is the only component that calls the Okta API. It reads the XSRF
  token from the page DOM at fetch time, fetches same-origin Okta paths with an allow-listed
  HTTP method, and validates every response before returning it.

Full detail: [`docs/architecture.md`](docs/architecture.md).

---

## Security posture

This section is written for reviewers evaluating the extension before enterprise approval.
Each control is enforced in code and covered by the repo's non-negotiable hardening rules
([`CLAUDE.md`](CLAUDE.md)); the _why_ behind each control lives in the specs under
[`docs/`](docs/README.md), with significant decisions recorded in [`docs/adr/`](docs/adr/).

> **Full assessment:** [`docs/security.md`](docs/security.md) — trust model, threat model,
> control-by-control evidence with links into the code, an honest residual-risk register,
> and steps to verify the claims independently.

| Control                                       | How it's enforced                                                                                                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Session-based auth, no stored credentials** | The extension reuses the admin's existing Okta session; it never asks for, stores, or transmits API tokens or passwords.                                                                                           |
| **XSRF token isolation**                      | The token is read from the page DOM per request in the content script only — never persisted (`chrome.storage`/IndexedDB/`localStorage`), never sent across messages, never logged.                                |
| **No dynamic code execution**                 | `eval`, `new Function`, string-arg `setTimeout`, and remotely loaded scripts are banned; MV3 CSP enforces this and the manifest CSP is never weakened. Rule expressions are parsed with a real parser, not `eval`. |
| **Boundary validation**                       | Every Okta response is treated as untrusted input and validated with [zod](https://zod.dev) at the content-script boundary before rendering or branching.                                                          |
| **Validated message passing**                 | The background listener rejects foreign senders and tab-originated scheduling requests; the content script only fetches same-origin Okta paths with an allow-listed method.                                        |
| **Hostname parsing, not substring matching**  | Every "is this Okta?" decision parses the hostname (`shared/utils/oktaUrl.ts`); substring URL matching is banned.                                                                                                  |
| **Least-privilege manifest**                  | Only Okta domains are in scope; any new permission requires a written decision record justifying why a narrower alternative is insufficient.                                                                       |
| **Export safety**                             | Every CSV cell is escaped through `csvUtils.escapeCSV` (RFC 4180 quoting + spreadsheet-formula-injection guard).                                                                                                   |
| **XSS-safe rendering**                        | React escaping only; `dangerouslySetInnerHTML` and hand-built HTML strings are banned. External links are built from a validated Okta origin plus a validated ID, with `rel="noopener noreferrer"`.                |
| **Minimal, TTL'd storage**                    | `chrome.storage` and IndexedDB hold no credentials or session material; cached PII is minimal and time-limited, and audit retention is user-configurable.                                                          |

Data-handling specifics are in [`PRIVACY.md`](PRIVACY.md).

---

## Permissions & rationale

The extension requests the narrowest set of permissions its features require. Host access is
scoped to Okta domains only.

| Permission      | Why it's needed                                                                            |
| --------------- | ------------------------------------------------------------------------------------------ |
| `activeTab`     | Interact with the Okta admin tab the administrator is actively viewing.                    |
| `storage`       | Persist non-sensitive UI state, cached group/rule data (TTL'd), and audit history locally. |
| `sidePanel`     | Render the extension UI in Chrome's side panel.                                            |
| `contextMenus`  | Provide right-click entry points into extension actions.                                   |
| `notifications` | Surface completion/failure of long-running bulk operations.                                |
| `alarms`        | Drive scheduled cache expiry and audit-retention cleanup.                                  |

**Host permissions** (content script + API access) are limited to:

```
https://*.okta.com/*
https://*.oktapreview.com/*
https://*.okta-emea.com/*
```

No other origins are in scope, and the extension declares no `externally_connectable` surface.

---

## Data handling & privacy

- **Local only.** All data the extension reads stays in the browser. Nothing is sent to any
  server other than the administrator's own Okta tenant over their existing session.
- **No credential storage.** No API tokens, passwords, session cookies, or XSRF tokens are
  ever persisted.
- **Minimal, expiring caches.** Group/rule/user caches are stored in `chrome.storage.local`
  with a short TTL; audit logs store user _identifiers_, not emails, and honor a configurable
  retention window.
- **User-initiated exports.** CSV exports are generated locally on demand and escaped against
  formula injection.

Full policy: [`PRIVACY.md`](PRIVACY.md).

---

## Installation

### Option A — Chrome Web Store (recommended)

Install from the store listing: **[Unbound for Okta](https://chromewebstore.google.com/detail/okta-unbound/pjgofecdjgljhpokbpjjbnbelcpkgibn)**.

Chrome keeps it updated, and the store build is the one the version badge above tracks.

### Option B — Download from Releases

1. Go to the [Releases](https://github.com/samdhenderson/Okta-Unbound/releases) page.
2. Download the latest `okta-unbound-*.zip`.
3. Extract the zip.
4. Load in Chrome:
   - Open `chrome://extensions/`
   - Enable **Developer mode**
   - Click **Load unpacked**
   - Select the extracted `dist/` folder

### Option C — Build from source

```bash
git clone https://github.com/samdhenderson/Okta-Unbound.git
cd Okta-Unbound
npm install
npm run build
```

Then load the `dist/` folder as an unpacked extension (steps under Option B).

---

## Usage

1. Log into your Okta admin console.
2. Click the Unbound for Okta icon to open the side panel.
3. The extension automatically detects your current context (group, user, app).
4. Use the tabs to access different functionality.

---

## Development

Requires Node.js **≥16** (CI runs on Node 20).

```bash
npm run dev            # dev build with hot reload (load dist/ as an unpacked extension)
npm run build          # production build
npm run type-check     # tsc --noEmit (strict)
npm run lint           # eslint (0 errors required)
npm run format         # prettier --write
npm run format:check   # prettier --check (CI gate)
npm run test:run       # vitest jsdom unit project (browser-free)
npm run test:coverage  # unit tests with the enforced coverage gate
npm run test:storybook # run every story as a headless-browser test
npm run storybook      # component + docs explorer dev server (:6006)
npm run build-storybook # static docs site (components + Internals + Documentation)
npm run build-guide     # the user guide as a static site (deployed to /guide/)
npm run docs           # TypeDoc → Markdown for the Storybook Internals section
```

The message-passing model, module layout, and hard rules for contributors are documented in
[`CLAUDE.md`](CLAUDE.md) and [`docs/`](docs/README.md).

---

## Quality gates & CI

Every pull request and every push to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

- **Format check** — `prettier --check`
- **Lint** — `eslint`, 0 errors required
- **Type-check** — `tsc --noEmit` under TypeScript `strict`
- **Test + coverage gate** — Vitest unit project with enforced per-metric thresholds
  (defined in [`vitest.config.ts`](vitest.config.ts))
- **Storybook** (parallel job) — builds the component explorer and runs every story as a
  headless-browser render test

Release automation ([`beta-release.yml`](.github/workflows/beta-release.yml)) builds and
publishes signed zip artifacts on `v*-beta*` tags, and the documentation site is deployed to
GitHub Pages ([`deploy-pages.yml`](.github/workflows/deploy-pages.yml)).

---

## Documentation

- **Security assessment:** [`docs/security.md`](docs/security.md) — posture, threat model,
  controls, and residual risks for security reviewers.
- **Specs & contributor docs:** [`docs/`](docs/README.md) — a routing index of small,
  single-purpose specs (architecture, design system, components, testing, UX, state).
- **Architecture Decision Records:** [`docs/adr/`](docs/adr/) — the _why_ behind decisions
  significant enough to be worth a dated record.
- **Component explorer & API reference:**
  [samdhenderson.github.io/Okta-Unbound](https://samdhenderson.github.io/Okta-Unbound/) —
  every shared component as a live story, the generated API reference for the hooks,
  scheduler and cache, and the `docs/` specs rendered alongside them. Build it locally
  with `npm run build-storybook`.
- **User guide:**
  [samdhenderson.github.io/Okta-Unbound/guide](https://samdhenderson.github.io/Okta-Unbound/guide/) —
  the same page the extension ships, chapter by chapter, deployed beside the explorer
  from the same commit. Build it locally with `npm run build-guide`; its spec is
  [`docs/guide.md`](docs/guide.md).

---

## Contributing

1. Branch from `main`; open a pull request.
2. All CI gates above must pass before merge — format, lint (0 errors), type-check, the
   coverage gate, and the Storybook build/story tests.
3. Changes touching messaging, the manifest, storage, exports, logging, or Okta-response
   handling must respect the security-hardening rules in [`CLAUDE.md`](CLAUDE.md) and should
   be reviewed accordingly.
4. Any new permission, host permission, or broadened match pattern requires a written
   decision record justifying why the narrowest alternative is insufficient.
5. New or changed shared/feature components ship a co-located `.stories.tsx`; exported
   modules carry TypeDoc comments.

---

## Project status & versioning

The project is in **beta** and follows semantic versioning. The version badges above read
the live numbers — the repository's from `package.json`, the published extension's from the
[store listing](https://chromewebstore.google.com/detail/okta-unbound/pjgofecdjgljhpokbpjjbnbelcpkgibn) — so neither is restated here to go stale.

`package.json` is the single source of truth; the Chrome-compatible numeric version in
`manifest.json` is derived from it at build time.

---

## License

MIT License — see [LICENSE](LICENSE) for details.

---

## Disclaimer

This is an unofficial tool, not affiliated with, endorsed by, or supported by Okta, Inc.
