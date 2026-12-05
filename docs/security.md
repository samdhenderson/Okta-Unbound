# Security assessment

_A reviewer-facing description of Unbound for Okta's security posture: the trust model,
the controls that enforce it (with links to the implementing code), and an honest
account of residual risks and known gaps. Written for security professionals
evaluating the extension before enterprise approval._

**Scope:** the extension source under [`../src/`](../src/) and [`../manifest.json`](../manifest.json).
**Status:** point-in-time, re-verified against source on **2026-09-09**; symbols are cited
by name (line numbers drift). Independently verifiable — see
[How to verify](./security-risks.md#2-how-to-verify-independently).

---

## 1. Posture summary

Unbound for Okta is a Chrome **Manifest V3** side-panel extension that acts **only as the
signed-in administrator, only against that administrator's own Okta tenant, only for the
life of the browser session**. It has no backend, stores no credentials, and opens no
external message surface.

| Domain           | Posture                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication   | Reuses the existing Okta session; no credentials requested, stored, or transmitted                                                                                        |
| Secret handling  | XSRF token read from the page DOM per request, never persisted/logged/messaged                                                                                            |
| Trust boundary   | Same-origin + method allow-list enforced **independently** at the background entry and the content-script fetch site                                                      |
| Code execution   | No `eval`/`new Function`/`innerHTML`/`dangerouslySetInnerHTML` in production; rule expressions use a real parser; explicit pinned CSP                                     |
| Response data    | Every Okta response validated with zod at the content-script/handler boundary; only six allow-listed response headers cross the message boundary                          |
| Data at rest     | No credentials in storage; TTL'd caches, capped undo history (now holds prior profile values — risk #10), capped/redacted request log, 90-day audit retention, no control |
| External surface | No `externally_connectable`, no `onMessageExternal`; host access scoped to three Okta domains                                                                             |

Substantive gaps a reviewer should weigh are collected in
[§8 Residual risks & known gaps](./security-risks.md); none are credential- or
session-exfiltration risks.

---

## 2. Trust model & architecture

The extension runs across three isolated contexts. Privilege decreases toward the page:
the side panel renders UI, the background service worker enforces policy and rate limits,
and the content script is the only component that touches the Okta API.

```
Side panel (useOktaApi)  →  Background (ApiScheduler)  →  Content script (fetch)  →  Okta API
   renders UI, no             validates + rate-limits,      holds the live session,
   direct Okta access         routes every API call         reads XSRF per request
```

- **Side panel** — [`src/sidepanel/`](../src/sidepanel/). Never calls Okta directly; all
  API traffic is emitted as a `scheduleApiRequest` message to the background via
  `makeApiRequest` ([`useOktaApi/core.ts`](../src/sidepanel/hooks/useOktaApi/core.ts)).
- **Background service worker** — [`src/background/index.ts`](../src/background/index.ts).
  Owns the `ApiScheduler` and is the message-policy boundary.
- **Content script** — [`src/content/`](../src/content/), injected **only** on Okta origins.
  Holds the authenticated session cookies + XSRF token; performs the only Okta `fetch`.

**The background is also an originator of traffic, not only a router.** Two
background-owned callers schedule Okta requests with no side panel open: the org-snapshot
walk ([`background/snapshotBridge.ts`](../src/background/snapshotBridge.ts), armed by
[`snapshotScheduler.ts`](../src/background/snapshotScheduler.ts) on tab-navigation and a
`chrome.alarms` tick) and the once-per-org rate-limit-threshold probe
([`background/rateLimitThreshold.ts`](../src/background/rateLimitThreshold.ts)). Neither
widens the boundary: the background cannot fetch Okta itself, so each of those requests
exits through the same scheduler and the same content-script choke point, at `low`
priority, against a tab whose URL has been parsed and confirmed as an Okta origin
(`oktaOriginOf`). Because authenticated traffic can happen without a user gesture, the
snapshot walk is opportunistic — it no-ops when no logged-in Okta tab exists.

**Content-script re-injection.** On install/update, MV3 orphans the content script in every
already-open Okta tab without injecting the new one.
[`background/reinjectContentScripts.ts`](../src/background/reinjectContentScripts.ts)
closes that gap — see §7 for the `scripting` permission it needs and the bound on where it
can inject. The re-injected script and any script Chrome injected itself are reconciled by
a liveness-probe claim (`window.__oktaUnboundClaim`) in
[`content/index.ts`](../src/content/index.ts), so a tab never ends up with two listeners
answering the same message.

The live session and XSRF token exist **only** in the content script and are never
persisted or passed across extension messages. Full architecture:
[`architecture.md`](./architecture.md).

---

## 3. Threat model

**Assets:** the administrator's authenticated Okta session (cookies + XSRF token); the
integrity of admin operations (group membership, rule lifecycle, user lifecycle, and
**user profile attribute writes**); cached tenant data (group/user names, emails,
memberships, audit history, the redacted API request log, and the prior/new attribute
values captured for undo).

**Trust boundaries:**

- Web page (the Okta admin console DOM) ↔ content script.
- Content script ↔ background ↔ side panel (extension-internal messaging).
- Extension ↔ Okta API (network).

**Adversaries considered:**

- A **malicious or compromised web page** attempting to drive authenticated Okta calls or
  read the session/XSRF token through the extension.
- **Another installed extension** attempting to message this extension.
- **Malicious tenant data** — Okta group names, rule expressions, and profile attributes
  are end-user-controllable and are treated as untrusted input (injection, XSS, CSV
  formula injection).
- **Local disk/profile access** to unencrypted extension storage.

**Out of scope:** the security of Okta itself; a fully compromised browser or OS; a
malicious administrator acting within their own granted privileges; supply-chain
compromise of pinned dependencies (mitigated by lockfile + review, not eliminated).

---

## 4. Message-passing & trust boundary

All controls below are in [`background/index.ts`](../src/background/index.ts) unless noted.

- **Foreign-sender rejection.** The `chrome.runtime.onMessage` listener opens with
  `sender.id !== chrome.runtime.id → reject`, before any action dispatch. Defends against
  other installed extensions. (Defense-in-depth: MV3 does not deliver web-page messages to
  `onMessage` absent `externally_connectable`.)
- **Tab-origin rejection for API calls.** `case 'scheduleApiRequest'` rejects any message
  where `sender.tab` is set, so a content script (which runs in a page context) can never
  drive an authenticated Okta request — only extension pages reach the scheduler.
- **Tab-origin rejection for every privileged action.** The same `rejectIfFromTab` guard
  fronts `pauseScheduler`, `resumeScheduler`, `clearSchedulerQueue`, `saveTabState`,
  `loadTabState`, `clearTabState`, and the two actions added since — `updateOperationPlan`
  and `syncSnapshot`. The unguarded actions are the two pure reads that expose no tenant
  data (`getSchedulerState`, `getSchedulerMetrics`). Pinned by `background/index.test.ts`
  ("rejects tab-originated privileged actions").
- **Structural validation.** `isValidScheduleRequest` requires `endpoint` to be a string
  beginning with a single `/` (rejects absolute and protocol-relative `//` URLs), an
  integer `tabId`, and — when present — a method in `{GET, POST, PUT, PATCH, DELETE}`, a
  priority in `{interactive, high, normal, low}`, and a `reason` that is a string no longer
  than `MAX_REASON_LENGTH` (80), and a `logQuery` that is a boolean (anything else is
  rejected, never coerced). The `reason` is the verbose request log's "why" and is
  persisted, so bounding it here bounds what a malformed caller can put in storage; the
  same cap is re-applied inside `shared/requestLog.ts` because background-internal callers
  never pass through this handler. `logQuery: false` only ever narrows what the request
  log stores (see the request-log bullet below); it changes nothing about the fetch.
- **`updateOperationPlan` gates only a declared pace, and is validated.** `isValidPlanUpdate` caps the
  plan id (64), the plan name (80) and the leg count (16), and holds every leg `endpoint`
  to the same same-origin single-`/` shape a real request must satisfy, and a leg's
  `maxPerMinute` to an integer from 1 to `MAX_PACE_PER_MINUTE`. The ledger cannot reserve or
  redirect a request. The one thing it gates is a declared pace (ADR 0022), which only
  ever holds requests that name the declaring plan's id. `scheduleApiRequest` takes that id
  from the message, so any side-panel request naming plan X is held by X's cap; plan ids are
  minted in the side panel and never exposed to tabs. The
  risk the validator guards is unbounded strings and arrays reaching the state broadcast, not
  privilege.
- **`syncSnapshot` validates the origin by parsing it.** `isValidSyncSnapshotRequest`
  requires `isOktaUrl(origin)` (a parsed hostname, never a substring match) and an integer
  `tabId`. Both are load-bearing: the origin keys the IndexedDB rows, so an arbitrary
  string would let one org's inventory be filed under another's key, and the `tabId`
  selects the content script whose authenticated session performs every fetch. The
  response relays counts, completion flags and an HTTP status per collection — never rows,
  which the panel reads back from IndexedDB itself.
- **Scheduler-routed transport.** Raw Okta traffic flows side panel → background
  ([`ApiScheduler`](../src/shared/scheduler/apiScheduler.ts)) → content script. `makeApiRequest`
  is the only emitter of `scheduleApiRequest`. The separate `sendMessage`
  ([`core.ts`](../src/sidepanel/hooks/useOktaApi/core.ts)) is a direct side-panel to
  content-script message that carries no Okta API calls, and its only caller is
  `extractSamlResponse` (next bullet). The side panel's page readers (`getGroupInfo`,
  `getUserInfo` and the like) call `chrome.tabs.sendMessage` themselves, in
  [`useOktaTabContext`](../src/sidepanel/hooks/useOktaTabContext.ts).
- **No external surface.** No `externally_connectable` key in the manifest and no
  `onMessageExternal` listener anywhere in `src/` (grep-verified).
- **The one non-API fetch: `extractSamlResponse`.** The Explorer's SAML pane can follow
  an app's sign-on link ([`content/samlRequest.ts`](../src/content/samlRequest.ts)). It is
  its own action rather than a loosening of `makeApiRequest`, which parses a body only for
  JSON: the sign-on page is fetched inside the content script and **only the base64
  `SAMLResponse` crosses back** — never the HTML, never a fragment of it, never a header,
  and a fetch failure is reported without the URL. It runs the same same-origin and
  normalisation guards as every other fetch there, is validated for sender identically, and
  takes a **path only** — the panel strips Okta's absolute `appLinks` URL to
  `pathname + search` and refuses any link off the org's origin, so no message can point an
  authenticated fetch at another host. It stays off the scheduler deliberately: the
  scheduler manages `/api/v1` rate-limit buckets, and this is a user-initiated page load,
  never looped or batched. **It is not a read** — it mints a real assertion and records an
  app sign-on in the org's System Log, which the UI states before the control that causes
  it (`docs/api-explorer.md`).
  `FEATURE_FLAGS.explorer` and `FEATURE_FLAGS.samlTracer` are both `false` in
  `src/sidepanel/featureFlags.ts`, so no surface in the built panel sends this action
  today. The content-script handler still ships and still answers it.

---

## 5. API fetch boundary: same-origin, method allow-list, XSRF isolation

Enforced at the single fetch choke point,
[`content/apiRequest.ts`](../src/content/apiRequest.ts) (`handleMakeApiRequest`):

- **Same-origin path guard.** `isSameOriginPath(endpoint)` rejects non-strings, anything
  not starting with a single `/`, and protocol-relative `//host`, then re-parses
  `new URL(endpoint, window.location.origin)` and requires the origin to match the current
  Okta page. This is a **second, independent** copy of the background's check — genuine
  defense in depth at the fetch site. The request URL is always
  `window.location.origin + endpoint`; the origin is never taken from the message.
- **Path-normalisation guard.** `isNormalizedPath(endpoint)`
  ([`shared/utils/apiPath.ts`](../src/shared/utils/apiPath.ts)) requires the path to survive
  a parse unchanged — `new URL(path, origin).pathname === path`. Same-origin is only half
  the question: the request URL is built by concatenation, so `/api/v1/../admin/users` is
  same-origin, reads as an API call, and fetches the admin console. Only the path is
  normalised; the query string is left exactly as assembled, because Okta's `search` and
  `filter` expressions carry spaces and quotes that a round-trip comparison would reject
  and `fetch` encodes correctly anyway. `apiPath.test.ts` proves the guard accepts every
  path the app actually builds before proving it refuses traversal.
- **HTTP-method allow-list.** `ALLOWED_METHODS = {GET, POST, PUT, PATCH, DELETE}`; anything
  else is rejected. There is deliberately no path allow-list; the same-origin guard, the
  normalisation guard and the method list are the whole contract.
- **Response-header allow-list (outbound).** Only six headers cross the message boundary
  back to the background: `FORWARDED_RESPONSE_HEADERS` = `link`, `x-rate-limit-limit`,
  `x-rate-limit-remaining`, `x-rate-limit-reset`, `x-total-count`, `x-okta-request-id`, projected by
  `collectForwardedHeaders`. Every allow-listed key has a named
  consumer (the three rate-limit counters feed
  `shared/scheduler/rateLimitDetector.parseHeaders`; `link` drives every paginated walk;
  `x-total-count` feeds `shared/snapshot/syncMeta.readTotalCount` and the app-assignment
  count probe; `x-okta-request-id` is recorded by `coreApi.makeApiRequest` for writes
  only, so Activity can name this panel as the actor), and adding a key means naming its consumer. The bag is carried on the
  failure arm too, deliberately: a 429 is a non-ok response, and its `x-rate-limit-reset` /
  `-remaining` are the only authoritative statement of when the scheduler may resume.
  Pinned by `content/apiRequest.test.ts` ("forwarded response headers", "rate-limit headers
  on a failure").
- **Okta's error causes (outbound, failure arm only).** A failed response carries
  `errorCauses: string[]` when Okta named one: `oktaErrorCauses`
  (`shared/schemas/okta.ts`) parses the body with `oktaErrorBodySchema` and keeps at most
  `OKTA_ERROR_CAUSES_MAX` (5) `errorCauses[].errorSummary` strings of at most
  `OKTA_ERROR_TEXT_MAX` (300) characters each; anything off-shape yields none. The side
  panel re-validates it after the message boundary (`readOktaRejection`, which also bounds
  the summary) before the Export filter renders it. The text is untrusted — Okta can echo
  the admin's filter back in it — so it is rendered as React-escaped text only and **never
  logged** (the probe logs the entity id alone). This is a field on the existing response,
  not a new message action. Pinned by `content/apiRequest.test.ts` ("errorCauses") and
  `exportEngine.test.ts` ("Okta's 400").
- **XSRF token isolation.** `getXsrfToken()` reads `#_xsrfToken` from the page DOM at fetch
  time and spreads it into the `X-Okta-Xsrftoken` header only when present. It is **never**
  written to `chrome.storage`/IndexedDB/`localStorage`, **never** returned across a
  message, and **never** logged — only a `{ present: boolean }` flag is logged. Backed by a
  regression test asserting the token string never reaches logged output
  ([`content/index.test.ts`](../src/content/index.test.ts)).

---

## 6. Input validation & injection defenses

- **Boundary validation (zod).** [`shared/schemas/okta.ts`](../src/shared/schemas/okta.ts)
  defines schemas for users, groups, and group rules; `parseOkta()` uses `safeParse` and
  throws on failure, logging only issue `path`/`code` (never the received value — a
  deliberate PII guard). Single-entity reads/writes validate strictly; list, search, and
  membership responses validate through `parseOktaList()`, which drops-and-logs malformed
  items rather than failing the whole response (degrade-not-crash). The house rule is
  simply: **every Okta response is untrusted and is validated with zod at the boundary
  before any field is read or branched on.** `oktaUserSchema`'s `credentials` block is
  deliberately **not** `.passthrough()`, unlike its siblings: Okta returns
  `credentials.password` and `credentials.recovery_question` on that object, so passthrough
  would carry credential material past the boundary into side-panel state. Note the one
  stated exception — `oktaAppUserSchema` (app-assignment rows) keeps a `.passthrough()`
  `credentials` object so org-specific assignment extras survive; only
  `credentials.userName` is ever read or exported (`export/descriptors/appUsers.ts`), so
  the residual is unread payload held in memory, itemised at [risk #11](./security-risks.md).
- **The content script's own handlers validate too.** The page-context handlers make their
  own Okta reads, and both parse before reading: `handleGetPolicyInfo` validates
  `GET /api/v1/policies/{id}` with `oktaPolicyListItemSchema`, and `handleGetAppInfo`
  validates `GET /api/v1/apps/{id}` with `oktaAppListItemSchema`
  ([`content/index.ts`](../src/content/index.ts)). A validation miss degrades to the
  URL/DOM-derived data exactly as a failed request does; it never breaks page detection.
  The app read is conditional — it happens only when the DOM heading came up empty.
- **No dynamic code execution.** Rule expressions are end-user-authored, hence untrusted.
  Syntax is handled by [`jsep`](https://github.com/EricSmekens/jsep) — pinned exactly at
  `1.4.0`, MIT, no transitive dependencies — which builds an **AST only**: it evaluates
  nothing and generates no code. Semantics are first-party:
  [`shared/ruleEvaluator.ts`](../src/shared/ruleEvaluator.ts) walks that AST against an
  explicit **allow-list** of operators, fixed- and variadic-arity Okta EL functions
  (`SUPPORTED_FUNCTIONS`), unary minus on numeric literals, `?:` conditionals (eager
  three-valued/Kleene, so both branches are always walked), and `user.<attribute>` reads —
  dotted, or computed with a **string-literal** key (`user["cost center"]`; a
  non-literal computed key is not modelled and stays unevaluable). Anything outside
  that grammar — unknown function, unmodelled node, wrong argument count — is reported
  _unevaluable_, never approximated. The grammar gate is an **AST walk**, not a substring
  scan, so nothing can pass it and then fail inside the evaluator. To verify it directly,
  call `checkRuleNodeSupport()` on a node from `parseRuleExpression()` — that is the same
  walk `tryEvaluateRuleExpression` applies internally. Parsing is capped at 4096 characters to bound the work
  an adversarial tenant value can force, and expression text is **never logged**
  (literals can carry tenant PII) — only a reason code. Grep confirms **zero**
  `eval`/`new Function`/string-`setTimeout`/`innerHTML`/`document.write`/
  `dangerouslySetInnerHTML` in production code. The manifest pins an explicit CSP
  (`script-src 'self'; object-src 'self'`) matching the hardened MV3 default, so
  dynamic execution and remote scripts are blocked at runtime. The house rule behind this:
  **parse untrusted expressions with a real parser and walk the AST against an allow-list —
  never evaluate them.** Evaluating libraries (`jse-eval`, `expression-eval`) are rejected
  for this reason: they execute arbitrary JS semantics.
- **Tenant regexes never reach `RegExp`.** `isMemberOfGroupNameRegex`'s pattern is
  tenant-authored, so it is evaluated by
  [`shared/rules/safeRegex.ts`](../src/shared/rules/safeRegex.ts) (ADR-0002): a
  hand-written pattern parser → Thompson NFA → breadth-wise simultaneous-state
  simulation, which has no backtracking in its implementation and therefore no
  input that can trigger catastrophic backtracking. `new RegExp` is never called on
  tenant text. Hard caps (pattern length, input length, NFA state
  count, total step budget) are enforced before and during simulation, and every
  guard failure is a structured decline (`unsupported-syntax`, `parse-error`,
  `pattern-too-long`, `input-too-long`, `too-many-states`, `step-budget-exceeded`,
  `internal-error`) collapsed into `unevaluable` with reason `regex-unsupported-syntax`
  or `regex-too-complex` — never a guess. Changes to `safeRegex.ts`, and its
  adversarial test corpus (nested quantifiers, alternation blowups at the caps),
  need `security-logging-reviewer` review.
- **"Cannot evaluate" is never reported as "does not match."**
  `tryEvaluateRuleExpression()` returns `match | no-match | unevaluable`, using
  three-valued logic so an unresolved operand poisons only the sub-expressions that
  depend on it. This is a correctness property with security weight: these answers drive
  membership attribution, so conflating "could not parse" with "did not match" would
  present a confidently wrong access answer. Group-membership functions
  (`isMemberOfGroup*`, including `isMemberOfGroupNameRegex`) resolve only when a
  caller supplies the user's complete group list (`RuleGroupContext`); without one
  they are `unevaluable`, never guessed. `app.*` context is always `unevaluable` — no
  caller supplies it — and callers render both as indeterminate rather than resolving
  either way.
- **A failed load is never reported as an attribution.** The same property one level up:
  classifying a user's groups against a rule list that could not be fetched makes every
  group look untargeted, which the heuristic reads as an _exactly known manual add_. The
  user path (`hooks/useUserMemberships`) therefore distinguishes "the org has no rules"
  from "we could not obtain the rules" and reports the latter as unclassified. The org
  snapshot carries the same property end to end: a walk that stops throws a
  `PaginatedFetchError` carrying the failing page's HTTP status
  ([`shared/utils/oktaPagination.ts`](../src/shared/utils/oktaPagination.ts)), the status
  rides `WalkOutcome` through the background relay into per-collection sync metadata, and
  Home distinguishes "you are not allowed to read this" (401/403) from any other failure
  instead of rendering a partial walk as a complete org. A successful walk carries no
  status, so a later success clears an earlier failure rather than merging with it. The
  status is an integer, never a response body. The two
  attribution paths — the group view's Okta-asserted `_embedded['group-rules']` and the
  user view's client-side heuristic — are reconciled by **stating provenance** rather than
  by silently differing, and where they are permitted to differ is pinned by
  `shared/membership/attributionParity.test.ts`. The same rule governs the org snapshot:
  a collection the snapshot never walked yields "nobody asked", never "no rows".
- **Okta-origin validation.** [`shared/utils/oktaUrl.ts`](../src/shared/utils/oktaUrl.ts)
  `isOktaUrl()` **parses the hostname** (`new URL`), requires `https:`, and matches against
  a hardcoded domain list by exact or dot-suffix equality — never substring matching.
  Unit tests reject `okta.com.evil.com`, `evilokta.com`, and non-HTTPS URLs.
- **CSV / export injection.** [`shared/utils/csvUtils.ts`](../src/shared/utils/csvUtils.ts)
  `escapeCSV()` applies both RFC 4180 quoting **and** a spreadsheet-formula-injection guard
  (prefixes values leading with `= + - @ tab CR` with a quote); `generateCSV()` routes
  every cell and header through it, and every export path builds its output via
  `generateCSV`/`downloadCSV` — no export string-interpolates cells.
- **XSS-safe rendering.** Rendering relies on React's escaping. External Okta links use the
  canonical builder
  [`OpenInOktaLink`](../src/sidepanel/components/shared/OpenInOktaLink.tsx) — a validated
  origin + validated ID, `target="_blank" rel="noopener noreferrer"`, rendering `null` if
  unbuildable.

---

## 7. Data handling, storage, logging & manifest

- **Least-privilege manifest.** [`manifest.json`](../manifest.json) scopes content-script
  `matches` and `host_permissions` to `*.okta.com`, `*.oktapreview.com`, `*.okta-emea.com`
  only — no `<all_urls>`. `permissions` are the seven `activeTab, storage, contextMenus,
notifications, sidePanel, alarms, scripting`, each mapped to a real consumer:

  - `storage`: `chrome.storage.local` (undo history, request log, working set, saved
    collections, selected tab, per-tab UI state, two first-run flags),
    `chrome.storage.session` (the rate-limit memo below) and one install-time
    `chrome.storage.sync` write (`version`, `operationDelay`) that nothing reads.
  - `sidePanel`: `chrome.sidePanel.open`, from the toolbar click and from the context
    menu.
  - `contextMenus`: one "Open Unbound for Okta" page item, limited by
    `documentUrlPatterns` to the three Okta domains.
  - `notifications`: the one notice shown when the toolbar icon is clicked on a
    non-Okta page.
  - `activeTab` — the toolbar-click flow (`chrome.action.onClicked`) reads the active tab's
    URL on non-Okta pages, which host permissions do not cover, to prompt navigation to
    Okta.
  - `alarms` — the daily audit-retention sweep, the hourly tab-state cleanup, and the
    periodic org-snapshot attempt; alarms survive MV3 worker suspension where `setInterval`
    would not.
  - `scripting` — **used in exactly one place**,
    [`background/reinjectContentScripts.ts`](../src/background/reinjectContentScripts.ts),
    to re-inject the manifest-declared content scripts into already-open Okta tabs after an
    install or update (MV3 orphans the old script and injects no new one, leaving the panel
    reading "Disconnected" until each tab is reloaded). Its blast radius is bounded by the
    manifest itself: both the script files and the tab query's match patterns are read back
    from `chrome.runtime.getManifest().content_scripts`, so nothing is hardcoded and
    injection can never reach a tab the manifest does not already match. No code string is
    ever injected — only the built files — and failures are per-tab and non-fatal. It logs
    tab ids and outcomes only, never URLs or page content.

  The manifest pins an explicit `content_security_policy` for extension pages.

- **No secrets at rest.** No credential, cookie, session, or XSRF value is written to any
  storage API (grep-verified across every `chrome.storage.*.set` / IndexedDB write). What
  is stored is per-tab UI state, the selected tab, undo history, the request log, the
  working set, saved collections and two first-run flags in `chrome.storage.local`;
  one rate-limit integer per org in `chrome.storage.session`; and the audit trail,
  export presets, profile display config and org snapshot in IndexedDB.
- **TTL'd / bounded storage.** Cached entity data carries a TTL —
  [`sidepanel/cache/entityCache.ts`](../src/sidepanel/cache/entityCache.ts) (in-memory,
  5-minute default); the org's group rules are held there too, keyed per origin
  (`cacheKeys.orgRules`). The Rules tab also keeps the rule list it last loaded,
  match expressions included, in `chrome.storage.local` under `tab_state_rules` for 30
  minutes (`shared/tabState/`), so it can reopen without a refetch. The background-owned org snapshot is IndexedDB-backed and
  **not** TTL'd the same way — it is reconciled by walk-and-sweep rather than expiry, and
  whether it needs a TTL or a clear-on-sign-out is an open question tracked as `D-028`
  item 7. Worth stating for a reviewer weighing that gap: the snapshot's collections are
  `groups`, `apps`, `rules` and `appGroups`
  ([`shared/snapshot/types.ts`](../src/shared/snapshot/types.ts)) — **no user rows, so no
  emails or profiles** — and every row is a zod-parsed entity keyed by org origin, never a
  raw response body. `entityCache` treats TTL as a freshness verdict
  rather than a deletion, so it is **separately bounded** at `MAX_ENTRIES` (500) with
  eviction on write — expired entries first, then least-recently-read, and never a key
  with a live subscriber or an in-flight fetch, since dropping those would force the
  refetch the cache exists to avoid. Undo history is capped at 50 runs, at most
  `MAX_RUN_ENTRIES` (100) entries a run and `MAX_UNDO_ENTRIES` (200) in all
  ([`shared/undoManager.ts`](../src/shared/undoManager.ts)) and its
  profile-update entries carry the **prior and new values** of the attributes a write
  touched — bounded inside that same module at `MAX_CAPTURED_ATTRIBUTES` (25) and
  `MAX_CAPTURED_VALUE_CHARS` (1024), with an over-cap value **omitted entirely rather
  than truncated** (a prefix is still PII with none of the restore utility). Its
  `UPDATE_RULE_CONDITION` entries carry a rule's name, target group ids and full match
  expression before and after the edit
  ([`shared/undoTypes.ts`](../src/shared/undoTypes.ts)); the audit trail's
  `update_rule_condition` and `create_rule` rows have no expression field (their
  error messages are Okta's error summaries as returned). Unlike the audit trail, the undo
  history has **no time-based retention** — the same three bounds (an entry without a
  `runId` is its own run; only membership entries share one; the stored `maxSize` is
  clamped to 50 on read) are the only ones, and every profile entry is its own run, so at most 50 are held;
  see [risk #10](./security-risks.md). The audit trail
  ([`shared/storage/auditStore.ts`](../src/shared/storage/auditStore.ts)) has a
  90-day retention (the default `getSettings` returns, and no surface writes another), pruned
  by the daily `auditRetentionCleanup` alarm in
  [`background/index.ts`](../src/background/index.ts). The store also supports disabling the
  trail (`updateSettings`) and a full purge (`clearAllLogs`), but no surface calls either,
  and no surface displays the trail (`D-211`). Security-sensitive profile fields (password, credentials, recovery
  Q/A) are excluded from rendering via `EXCLUDED_PROFILE_FIELDS`
  ([`shared/utils/profileFields.ts`](../src/shared/utils/profileFields.ts)) — and the
  **same set is refused at the write boundary**: `assertNoExcludedKeys`
  throws before any profile patch is scheduled, so no caller can reach the endpoint with
  a credential key by forgetting to filter, and none of those keys can be captured for
  undo.
- **Rule builder group scope (memory only, bounded).**
  [`sidepanel/hooks/useGroupScopedPreview.ts`](../src/sidepanel/hooks/useGroupScopedPreview.ts)
  previews a rule condition no user search can bound over the members of a group the
  reader picks ([ADR-0015](./adr/0015-rule-preview-population.md)). Picking reads
  `GET /api/v1/groups/{id}?expand=stats` for the member count; pressing the walk reads
  `GET /api/v1/groups/{id}/users`, one `runOperation` leg through the scheduler,
  cancellable from the activity bar. Each row is validated with `oktaUserSchema`, then
  reduced before it is held
  ([`scopeProjection.heldMember`](../src/shared/rules/builder/preview/scopeProjection.ts)):
  a group of `FULL_PROFILE_CEILING` (10,000) members or fewer keeps each member's whole
  profile plus id, status and the account dates; a larger group, or one whose count Okta
  does not report, keeps id, status, the account dates, `login`, `email`, `firstName`,
  `lastName`, `displayName` and only the profile attributes the condition reads.
  `credentials`, `managedBy`, `_links` and `_embedded` are never held. A group above
  `MAX_SCOPED_MEMBERS` (100,000) is refused before its walk, and a walk past its mode's
  ceiling stops. The hook header records the measured heap cost: 8–32 MB at the full
  ceiling (64 MB with two-byte names), under 50 MB at the projected cap (100 MB
  two-byte). The members live **only in that hook's React state**: not `entityCache`,
  not IndexedDB, not `chrome.storage`, and its log lines carry stop codes, the mode and
  counts, never a user field or a group name (its test asserts all four, spying the
  logger and the console). Each group is walked once per builder session and reused.
  Every held group is dropped when the builder rung unmounts or the org origin changes
  (a walk cut short by the change writes nothing, so flipping back does not restore
  it), and an inactive tab stops a walk. The pages land in the request log below as
  redacted endpoints, never a response body.
- **Rule builder preview users (memory only).**
  [`sidepanel/hooks/useRulePreview.ts`](../src/sidepanel/hooks/useRulePreview.ts) holds
  the users its candidate search or the referenced group rosters returned
  (`RulePreviewResult.candidates`, assembled in
  [`sidepanel/hooks/rulePreviewAssembly.ts`](../src/sidepanel/hooks/rulePreviewAssembly.ts))
  **only in that hook's React state**: not `entityCache`, not IndexedDB, not
  `chrome.storage`, and its logs carry counts and outcome codes only. A result is keyed
  by the org origin, the condition text, the targets and the rule; when any of them
  changes the result is dropped (switching back does not restore it), and it goes when
  the builder rung unmounts. The builder's data-backed lints read those users, and the
  case-variants message
  ([`lintCopy.ts`](../src/sidepanel/components/rules/builder/lintCopy.ts)) prints
  attribute values from them on screen, each cut at `VARIANT_VALUE_MAX_CHARS` (60) so a
  long tenant value cannot flood the lint list. React escapes them; they are never
  logged, stored, or exported.
- **API request log (bounded and redacted).**
  [`shared/requestLog.ts`](../src/shared/requestLog.ts) persists a rolling log of
  every settled Okta request to `chrome.storage.local` under `apiRequestLog`. Capture is
  unconditional (it happens in the scheduler, the one place that sees both side-panel and
  background traffic); the History tab shows it in its own Requests view. Three bounds
  matter to a reviewer: endpoint strings are run through
  [`shared/utils/redact.ts`](../src/shared/utils/redact.ts) **before they reach storage**
  (an admin-typed `q=`/`search=` value can carry PII, and Okta-id-shaped and email-shaped
  substrings are swapped for placeholders); the history is capped at 50 entries by
  default (`MAX_REQUEST_LOG_SIZE`), with a batch of any size occupying one slot — the
  stored `maxSize` is read back unvalidated (`D-195`); and per-entry distinct endpoints are capped at
  `MAX_LOGGED_ENDPOINTS` (20), with truncation declared rather than hidden. Redaction is
  pattern-based, not field-name-based, so it catches identifiers wherever they appear but
  cannot catch unstructured PII with no matching shape — an accepted limitation, itemised
  at [risk #12](./security-risks.md). Redaction also never URL-decodes, so a request
  whose query is wholly admin-typed is scheduled with `logQuery: false`
  (`MakeApiRequestOptions` → the `scheduleApiRequest` message → `QueuedRequest` →
  `recordRequest`) and stored as its redacted path plus `?<withheld>`. The rule
  preview's two searches (`useOktaApi/rulePreviewReads.ts`) set it on every page,
  next-link pages included, because Okta's `next` links echo the `search=` value:
  `GET /api/v1/users?search=` for candidates, and `GET /api/v1/groups?search=` for a
  condition's name-based group arguments (not sent while the `groupSearchCoversEveryType`
  fact is pending), which reads the rosters of at most
  `MAX_GROUPS_PER_NAME_SEARCH` (50) groups per name and none past that. No
  request or response body is recorded; an entry holds a reason, method, redacted
  endpoint, counts and timings.
- **Working set (Home).** [`shared/storage/workingSetStore.ts`](../src/shared/storage/workingSetStore.ts)
  persists pinned and recently-viewed entities in one `chrome.storage.local` key. Entries
  are **scoped by org origin** — an admin working across two orgs must never see one org's
  names while connected to the other — and each holds only an id, a display name, an
  optional pane and a timestamp: no email, status, profile or member list. `recent` is
  capped at 5 per org and expires after 14 days; `pinned` is capped at 20 and does not
  expire.
- **Selection basket — held in memory, never written to disk.**
  [`sidepanel/selection/selectionStore.ts`](../src/sidepanel/selection/selectionStore.ts)
  is deliberately not persisted, unlike the working set above. `workingSetStore` is
  entitled to persist because it is bounded at twenty rows per org by construction; a
  basket has no such bound — the driving use case banks around 1,200 display names,
  which in this app are usually email addresses — and `chrome.storage` is plaintext
  with no TTL. A cohort worth keeping is kept deliberately as a named saved set, not as
  a by-product of ticking boxes. A future change must not persist the basket to solve a
  reload-loses-selection complaint without first shrinking that bound.
- **Activity events and recorded request ids — memory only, session only.** The
  Activity panes ([docs/activity.md](./activity.md)) render System Log events, which
  carry IP addresses, approximate geolocation, user agents and session ids. They are
  held in the reading hook's React state and discarded when the pane unmounts or the
  panel closes: never written to `chrome.storage`, IndexedDB or the entity cache,
  never exported (there is no Activity CSV), and never logged — `activityOperations`
  logs the scope kind and outcome only, never an id, name or event, and passes
  `logQuery: false` so the persisted request log records `/api/v1/logs?<withheld>`
  rather than a filter full of ids. The one way event content leaves the panel is
  _Copy event JSON_, a press that puts one whole event (IP, geo, user agent
  included) on the clipboard. The reads the Activity pictures make on request follow
  the same rule: a day of background check-ins, an app's sign-ins and its
  assignee list (ids, app usernames, scopes — `listAppAssignees` logs the app id
  and outcome only), which apps a group grants, and the org's refusals and
  lockouts today are React state only and never cached. The org report is keyed
  on the connected tab and origin, so one org's people are never shown, or
  merged by a further read, under another's. What each org's System Log filter
  accepts (`systemLogCapabilities`) is a per-origin module map, memory only,
  learned only from evidence: a refusal that the read without the clause
  answers, or the events a 200 actually returned. The request ids of
  this panel's own writes live in a module-level `Set` in
  `sidepanel/activity/recordedRequestIds.ts`, capped at 5,000 and gone with the panel.
  A pivot id (transaction or session) is pattern-checked before it is put in a filter.
- **Saved collections — the named set the basket bullet points at.**
  [`sidepanel/selection/collectionStore.ts`](../src/sidepanel/selection/collectionStore.ts)
  persists named cohorts in one `chrome.storage.local` key, with the same
  `{ version, origins }` envelope and untrusted-input `normalizeFile` as
  `workingSetStore`. Entries are **scoped by org origin**, so one org never shows
  another's names or unresolvable ids — the defect the retired `GroupCollections`
  shipped with. A row holds a `SelectionKind`, an id, and **optionally** a display
  name: ids for groups, rules, apps and policies resolve for free from the org
  snapshot or one shared list, so no name is written for those kinds at all. Users
  are the sole exception — the snapshot holds no user rows, so each id costs its
  own request to name — and the admin decides, per save, whether to store the name
  or pay the requests (`Remember display names`). No email, status, profile or
  member list is stored either way. Two bounds, enforced in the writer and
  re-applied on read: **20 collections per org** and **2,000 rows per collection**
  (equal to `SELECTION_LIMIT`), with an over-cap save **refused whole rather than
  truncated**. There is **no TTL** — a saved collection is a decision the admin
  made, the same argument `workingSetStore` gives for `pinned` — so the caps are
  the only bound, and the worst case they permit is 40,000 display names in
  plaintext per org. That is a real posture change, is registered at
  [risk #9](./security-risks.md), and is argued in
  [ADR-0006](./adr/0006-saved-collections.md).
- **Session-scoped rate-limit memo.**
  [`background/rateLimitThreshold.ts`](../src/background/rateLimitThreshold.ts) stores one
  integer (or `null`) per org in `chrome.storage.session` under `rateLimitThreshold:<origin>`
  — the org's own warning threshold, learned by one `GET /api/v1/rate-limit-settings/warning-threshold` per
  org per browser session through the normal scheduler path. A failure is memoised too, so
  a non-super-admin's 403 costs one request rather than one per request. Session storage
  dies with the browser, and the key holds no tenant data. Covered by the existing
  `storage` permission — no manifest change.
- **Logging discipline.** [`shared/utils/logger.ts`](../src/shared/utils/logger.ts) gates
  `debug`/`info` to dev builds (compiled out in production); `no-console` is an ESLint
  `error` with the logger module as the only exception. Fetch call sites log path (query
  stripped), method, and `hasBody`/`present` booleans — never tokens, bodies, or PII.
- **Secrets hygiene.** No real secrets, org URLs, or tokens anywhere in source, tests,
  fixtures, or docs; placeholders are obviously fake (`00gFAKE…`, `*@example.com`).

---

## 8. Residual risks & known gaps

The findings register lives in its own doc: [`security-risks.md`](./security-risks.md).
It carries all twelve findings with severity, location, and what was re-verified on
2026-09-09, plus the reproducible checks a reviewer can run and how to report a
vulnerability.
