# Unbound for Okta

[![CI](https://github.com/samdhenderson/Okta-Unbound/actions/workflows/ci.yml/badge.svg)](https://github.com/samdhenderson/Okta-Unbound/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/badge/coverage-gated-brightgreen)](vitest.config.ts)
[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-blue)](LICENSE)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/pjgofecdjgljhpokbpjjbnbelcpkgibn?label=chrome%20web%20store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/okta-unbound/pjgofecdjgljhpokbpjjbnbelcpkgibn)
[![Docs](https://img.shields.io/badge/docs-storybook-FF4785?logo=storybook&logoColor=white)](https://samdhenderson.github.io/Okta-Unbound/)
[![User guide](https://img.shields.io/badge/user%20guide-read-0F9D58)](https://samdhenderson.github.io/Okta-Unbound/guide/)
[![Version](https://img.shields.io/github/package-json/v/samdhenderson/Okta-Unbound?label=version)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9%20strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](package.json)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)](manifest.json)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](package.json)

A Chrome side panel for Okta admins. It runs in your own signed-in browser session, with no backend and no stored secrets, and rate-limits every call to stay inside Okta's API budget.

Unbound for Okta is a Chrome Manifest V3 extension. It sits beside the Okta admin console,
answers questions about groups, users, apps, rules and policies, and makes bulk changes in
your org after you confirm them.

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

The panel's landing tab. Nothing on it reads Okta until you ask:

- A search box: paste an Okta id from a ticket to land on a group, user, app or rule, or
  type three or more characters of a name to search groups and users
- Tasks by kind: Users, Groups, Apps, Rules and Policies down the left edge, with the
  chosen kind's tasks beside them. Each task leads to the page, pane or check that answers
  it, and asks which user, group or other entity it is about when nothing answers that yet
- A subject: the user or group the Okta tab is on can be made Home's subject, so every task
  of its kind takes its name
- Pinned: the pages you pinned from the Menu, scoped to the org you are connected to
- The user guide, offered above the tasks until you open or dismiss it

The panel top shows the live Okta tab's page, on every tab.

### Users tab

User search and membership analysis:

- Search by name, login or email (two or more characters)
- A profile you can customize: choose which attributes show and in what order
- Edit a profile after a confirm, with a preview of the groups the person would gain or lose
- Suspend, unsuspend, and set a password (send a reset email, set one you choose, or set a
  one-time password)
- Group membership sources: each membership reads Rule, Direct, App or Unresolved. A
  source the panel had to deduce, not establish, is flagged, and you can ask Okta for its
  own answer on one membership at a time (one request per press)
- Check a rule against a person, and see which profile fields your rules read
- Compare two users: the groups and apps one has and the other does not, and why
- Activity: what was done to a person and by whom, their sign-ins, and what they did,
  read from the System Log and held in memory only
- Find who was refused or locked out today, org-wide

### Groups tab

Search, inspect and act on groups:

- **Live search** asks Okta for groups by name; the loaded list filters by type, size and
  push status
- A group page with its members and what put each one there, the rules that fill the group
  and the rules that read it in a condition, the apps and admin roles it grants, and a
  breakdown of its members by profile value
- Activity for a group: who joined or left, its app assignments, and who or what made each
  change
- Dormant members, MFA coverage (after a scan you start), and copy the member list
- Tick members to set an attribute on them or remove them; add members from a pasted list
  of up to 200 logins or emails; remove every deprovisioned member in one run
- Compare two to five groups: each group's unique and shared member counts, the pairwise
  overlap for three or more, and a CSV download

### Rules tab

Group-rule inspection and editing:

- Rule totals (total, active, inactive, conflicts), search, a status filter and sorting
- Read a rule: its condition, the groups it adds to, and the conflicts it has
- Find duplicate rules, and review a merge of one set into a single rule. The merged-away
  rules are deleted without `removeUsers`, so their members stay in the groups
- **Preview impact**: the members only one rule accounts for. Turning a rule off removes
  nobody; only deleting it with `removeUsers=true` does
- Activate or deactivate a rule after a confirm
- Add or remove the groups a rule fills, or move a target group to another rule
- Check one person against a rule, clause by clause
- Build a group rule: start with the group chosen, write the condition in blocks or text,
  preview who it would add, then create it, or create and activate it

### Apps tab

- Search applications, filter by status or group push, and sort the list
- An app page with Access, Profiles and Activity panes. Access shows which groups assign
  the app in priority order, problems in how it is assigned, and a count of the people who
  have it
- Scan an app's individual assignments, see which a group already covers or is one group
  away from, and add the people to that group

### Policies tab

- Browse authentication policies, filter them, and open one
- Read a policy's rules in evaluation order, and a sign-in policy's custom expressions as
  sentences
- Draft a sign-in expression in a sentence editor or as text. It is copied out; nothing is
  written to Okta

### Export tab

- Download users, groups, rules, apps, policies, devices, network zones or identity
  providers as CSV, with the columns you pick, saved as a preset if you like
- Filter users, groups or devices by conditions before you download
- Three reports that cost no requests: empty groups nothing fills, app access no rule
  maintains, and app access with no membership change in 6 months

### Selection

- Press Select on a list, then tick people, groups or rules. The selection follows you
  across tabs and shows its count in the panel top
- Bulk actions: add to groups, remove from groups, set a profile attribute, remove inactive
  members from ticked groups, and turn ticked rules on or off
- Turn one selection into another: the members of ticked groups, the groups ticked rules
  feed, or the rules upstream of ticked rules
- Reports across the selection: members several groups share, MFA coverage across groups,
  and what ticked rules hold up
- After a write, see why each skipped item was not changed, stop a run in progress, and
  download the run's results as CSV
- Save a selection under a name, load it back, rename it or forget it

### History tab

What you changed, from the Actions view, and what the panel asked Okta, from the Requests
view:

- Changes grouped into runs. The 50 most recent runs are kept in this browser, and the
  oldest drops first
- Undo a profile edit, a bulk profile edit or a rule target edit. Group adds and removes,
  rule on and off, rule merges and password changes are recorded and marked not undoable
- Search past changes, or show only the undoable or failed ones
- Reopen a finished run's results
- Requests: every request the panel sent to Okta, grouped by the reason it was made, with
  ids and email addresses in the endpoints replaced by placeholders
- Clear History deletes both views
- Separately, the extension writes an audit trail of every rule edit, merge, activation,
  deactivation and creation, every export, and every removal of deprovisioned users from a
  group to IndexedDB, kept for
  90 days. It records the signed-in admin's email. No screen shows the trail yet

---

## Architecture & trust boundary

All Okta API traffic flows through a single, rate-limited pipeline. The **live session and
XSRF token exist only in the content script**, are read fresh from the page per request, and
are never persisted or passed across extension messages.

```
Side panel (useOktaApi)  →  Background (ApiScheduler: rate limit)  →  Content script (fetch to Okta)
```

- The **side panel** renders the UI and requests operations; it never talks to Okta directly.
- The **background service worker** owns the `ApiScheduler`: 10 concurrent requests, at
  most 4 to any one Okta rate-limit bucket, with a cooldown as Okta's rate-limit budget is
  consumed.
- The **content script** is the only component that calls the Okta API. It reads the XSRF
  token from the page DOM at fetch time, fetches same-origin Okta paths with an allow-listed
  HTTP method, and validates every response before returning it.

Full detail: [`docs/architecture.md`](docs/architecture.md).

---

## Security posture

This section is written for reviewers evaluating the extension before enterprise approval.
Each control is enforced in code. The rules contributors follow are in
[`CONTRIBUTING.md`](CONTRIBUTING.md); the _why_ behind each control lives in the specs under
[`docs/`](docs/README.md), with significant decisions recorded in [`docs/adr/`](docs/adr/).
To report a vulnerability, follow [`SECURITY.md`](SECURITY.md).

> **Full assessment:** [`docs/security.md`](docs/security.md) — trust model, threat model,
> control-by-control evidence with links into the code, an honest residual-risk register,
> and steps to verify the claims independently.

| Control                                       | How it's enforced                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Session-based auth, no stored credentials** | The extension reuses the admin's existing Okta session; it never asks for, stores, or transmits API tokens or passwords.                                                                                                                                                                                           |
| **XSRF token isolation**                      | The token is read from the page DOM per request in the content script only — never persisted (`chrome.storage`/IndexedDB/`localStorage`), never sent across messages, never logged.                                                                                                                                |
| **No dynamic code execution**                 | `eval`, `new Function`, string-arg `setTimeout`, and remotely loaded scripts are banned; MV3 CSP enforces this and the manifest CSP is never weakened. Rule expressions are parsed with a real parser, not `eval`.                                                                                                 |
| **Boundary validation**                       | Every Okta response is treated as untrusted input and validated with [zod](https://zod.dev) at the content-script boundary before rendering or branching.                                                                                                                                                          |
| **Validated message passing**                 | The background listener rejects foreign senders and tab-originated scheduling requests; the content script only fetches same-origin Okta paths with an allow-listed method.                                                                                                                                        |
| **Hostname parsing, not substring matching**  | Every "is this Okta?" decision parses the hostname (`shared/utils/oktaUrl.ts`); substring URL matching is banned.                                                                                                                                                                                                  |
| **Least-privilege manifest**                  | Only Okta domains are in scope; any new permission requires a written decision record justifying why a narrower alternative is insufficient.                                                                                                                                                                       |
| **Export safety**                             | Every CSV cell is escaped through `csvUtils.escapeCSV` (RFC 4180 quoting + spreadsheet-formula-injection guard).                                                                                                                                                                                                   |
| **XSS-safe rendering**                        | React escaping only; `dangerouslySetInnerHTML` and hand-built HTML strings are banned. External links are built from a validated Okta origin plus a validated ID, with `rel="noopener noreferrer"`.                                                                                                                |
| **Bounded storage**                           | `chrome.storage` and IndexedDB hold no credentials or session material. The audit trail is pruned after 90 days, the undo history is capped at 50 runs, the request log at 50 batches with redacted endpoints, and per-tab state expires after 30 minutes. The org inventory has no expiry and holds no user rows. |

Data-handling specifics are in [`PRIVACY.md`](PRIVACY.md).

---

## Permissions & rationale

The extension requests the narrowest set of permissions its features require. Host access is
scoped to Okta domains only.

| Permission      | Why it's needed                                                                                                                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab`     | On a toolbar click, read the active tab's URL when it is not an Okta page, to prompt the administrator to navigate to Okta.                                                                                                              |
| `storage`       | Keep the extension's settings and state on this machine: undo history, request log, pins, saved collections, per-tab state, and a per-org rate-limit memo.                                                                               |
| `sidePanel`     | Render the extension UI in Chrome's side panel.                                                                                                                                                                                          |
| `contextMenus`  | Add the right-click "Open Unbound for Okta" entry on Okta pages.                                                                                                                                                                         |
| `notifications` | Show one message when the toolbar icon is clicked on a page that is not an Okta page, asking the administrator to navigate to one.                                                                                                       |
| `alarms`        | Run three background tasks: prune the audit trail daily, prune expired tab state hourly, and attempt an org inventory refresh every 15 minutes.                                                                                          |
| `scripting`     | Re-inject the extension's own content script into already-open Okta tabs after an install or update. The files and match patterns are read back from the manifest, so injection cannot reach a page the manifest does not already match. |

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
- **What is stored.** In `chrome.storage.local`: the undo history (which keeps the prior and
  new values of edited profile attributes so an edit can be undone), the request log, pins
  and recent items, saved collections, and the Rules tab's last view. In IndexedDB: the
  audit trail, an org inventory of groups, apps, rules and app-to-group assignments (no user
  rows), export presets, and profile layout preferences. Member lists, user records and
  System Log events stay in memory. Retention differs per store and is listed in
  [`PRIVACY.md`](PRIVACY.md).
- **The audit trail.** It records the signed-in admin's email, and affected users by Okta id.
  It is kept for 90 days. No setting changes that period.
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
   - Select the extracted folder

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
3. When the Okta tab is on a user or group page, the panel offers it as Home's subject, and
   offers to open the page in the panel.
4. Open the Menu to go to a section, or to search for a group, user, app, rule or policy.

---

## Development

Requires Node.js **≥20.19.0** (CI runs on Node 20).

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
npm run build-storybook # static docs site (Learn, Reference, Components)
npm run build-guide     # the user guide as a static site (deployed to /guide/)
npm run docs           # one Internals page per module, built from TypeDoc's JSON
```

The message-passing model and module layout are in [`docs/architecture.md`](docs/architecture.md),
and the rules for contributors are in [`CONTRIBUTING.md`](CONTRIBUTING.md).

---

## Quality gates & CI

Every pull request and every push to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

Hard gates (a failure fails the CI run):

- **Format check**: `prettier --check`
- **Lint**: `eslint`, 0 errors required
- **Type-check**: `tsc --noEmit` under TypeScript `strict`
- **Test + coverage gate**: the Vitest unit project with enforced per-metric thresholds
  (defined in [`vitest.config.ts`](vitest.config.ts))
- **Production build**: `npm run build`, the same build the release workflow runs
- **Circular dependencies**: `madge --circular` over `src`
- **No control bytes in source**: a raw control byte makes a file binary to `grep`
- **Cited paths resolve**: every `src/` path cited in docs and ADRs exists
- **Doc links resolve**: every link and anchor between docs resolves, and the docs-site manifest names every doc
- **Storybook** (parallel job): builds the component explorer, builds the user guide, and
  runs every story as a headless-browser render test

Dead-code checks (`knip` and `knip:production`) run on every pull request as advisory steps
and do not block.

Release automation ([`release.yml`](.github/workflows/release.yml)) runs when a version tag
is pushed. It refuses unless the tag matches `package.json`, then zips the build and attaches
it to a GitHub release. The documentation site and the guide are
deployed to this repository's GitHub Pages ([`deploy-pages.yml`](.github/workflows/deploy-pages.yml)).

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

1. Find or open an [issue](https://github.com/samdhenderson/Okta-Unbound/issues), branch from
   `main`, and open a pull request titled `type(scope): description` that names the issue it
   closes.
2. The hard CI gates above must pass before merge: format, lint (0 errors), type-check, the
   coverage gate, circular dependencies, control bytes, cited paths, doc links, and the Storybook
   builds and story tests.
3. Changes touching messaging, the manifest, storage, exports, logging, or Okta-response
   handling must respect the controls in [`docs/security.md`](docs/security.md) and should
   be reviewed accordingly. The full contributor rules are in
   [`CONTRIBUTING.md`](CONTRIBUTING.md).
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

Copyright (C) 2024–2026 Sam Henderson. Licensed under GPL-3.0-only. [LICENSE](LICENSE) holds
the full text of the GNU General Public License, version 3.

Releases published before the move to GPL-3.0-only were licensed under MIT. Copies obtained
under those terms keep them.

The Okta Odyssey design tokens and the Inter and Roboto Mono fonts are included under their
own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Disclaimer

This is an unofficial tool, not affiliated with, endorsed by, or supported by Okta, Inc.
