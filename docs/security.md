# Security assessment

A reviewer-facing description of Unbound for Okta's security posture: the trust model,
the controls that enforce it (with links to the code), and where the residual risks are
kept. Written for security professionals evaluating the extension before enterprise
approval. Unfamiliar word? See the [glossary](./README.md#glossary).

**Scope:** the extension source under [`../src/`](../src/) and [`../manifest.json`](../manifest.json).
**Status:** point-in-time, re-verified against source on **2026-12-06**; symbols are cited
by name because line numbers drift. To check the claims yourself, see
[How to verify](./security-risks.md#2-how-to-verify-independently).

---

## 1. Posture summary

Unbound for Okta is a Chrome **Manifest V3** side-panel extension that acts only as the
signed-in administrator, only against that administrator's own Okta tenant, only for the
life of the browser session. It has no backend, stores no credentials, and opens no
external message surface.

| Domain           | Posture                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication   | Reuses the existing Okta session; no credentials requested, stored, or transmitted                                                                                              |
| Secret handling  | XSRF (request-forgery) token read from the page DOM per request, never persisted/logged/messaged                                                                                |
| Trust boundary   | Same-origin + method allow-list enforced independently at the background entry and the content-script fetch site                                                                |
| Code execution   | No `eval`/`new Function`/`innerHTML`/`dangerouslySetInnerHTML` in production; rule expressions use a real parser; explicit pinned CSP (Content Security Policy)                 |
| Response data    | Every Okta response validated with zod (a schema validator) before any field is read; only six allow-listed response headers cross the message boundary                         |
| Data at rest     | No credentials in storage; request log and tab state in memory only; undo history capped and expired after 30 days (holds prior profile values, risk 2); 90-day audit retention |
| External surface | No `externally_connectable`, no `onMessageExternal`; host access scoped to three Okta domains                                                                                   |

The gaps a reviewer should weigh are in [`security-risks.md`](./security-risks.md); none
is a credential- or session-exfiltration risk.

---

## 2. Trust model & architecture

The extension runs in three isolated contexts. Privilege decreases toward the page.

```
Side panel (useOktaApi)  →  Background (ApiScheduler)  →  Content script (fetch)  →  Okta API
   renders UI, no             validates + rate-limits,      holds the live session,
   direct Okta access         routes every API call         reads XSRF per request
```

- **Side panel** ([`src/sidepanel/`](../src/sidepanel/)) never calls Okta directly. Every
  API call is a `scheduleApiRequest` message to the background, sent by `makeApiRequest`
  ([`useOktaApi/core.ts`](../src/sidepanel/hooks/useOktaApi/core.ts)).
- **Background service worker** ([`src/background/index.ts`](../src/background/index.ts))
  owns the `ApiScheduler` and is the message-policy boundary.
- **Content script** ([`src/content/`](../src/content/)) is injected only on Okta origins,
  holds the session cookies and XSRF token, and performs the only Okta `fetch`.

The live session and XSRF token exist only in the content script and are never persisted or
passed across extension messages. Full architecture: [`architecture.md`](./architecture.md).

**The background also originates traffic.** Two background-owned callers schedule Okta
requests with no side panel open: the org-snapshot walk (a page-by-page read of the org's groups, apps, rules and
assignments)
([`snapshotBridge.ts`](../src/background/snapshotBridge.ts), armed by
[`snapshotScheduler.ts`](../src/background/snapshotScheduler.ts) on tab navigation and a
`chrome.alarms` tick) and the once-per-org rate-limit-threshold probe
([`rateLimitThreshold.ts`](../src/background/rateLimitThreshold.ts)). The background cannot
fetch Okta itself, so each request exits through the same scheduler and content-script
choke point, at `low` priority, against a tab whose URL parses as an Okta origin
(`oktaOriginOf`). The snapshot walk can run without a user gesture, so it is opportunistic
and does nothing when no logged-in Okta tab exists.

**Content-script re-injection.** On install or update, MV3 orphans the content script in
every open Okta tab without injecting the new one.
[`reinjectContentScripts.ts`](../src/background/reinjectContentScripts.ts) closes that gap
(its `scripting` permission is covered in §7). A liveness-probe claim
(`window.__oktaUnboundClaim`) in [`content/index.ts`](../src/content/index.ts) keeps a tab
from running two listeners.

---

## 3. Threat model

**Assets:** the administrator's authenticated Okta session (cookies and XSRF token); the
integrity of admin operations (group membership, rule and user lifecycle, user profile
attribute writes); cached tenant data (names, emails, memberships, audit history, the
redacted request log, prior and new attribute values captured for undo).

**Trust boundaries:** the Okta admin console DOM and the content script; the content
script, background and side panel; the extension and the Okta API.

**Adversaries considered:**

- A malicious or compromised web page trying to drive authenticated Okta calls or read the
  session or XSRF token through the extension.
- Another installed extension trying to message this one.
- Malicious tenant data. Group names, rule expressions and profile attributes are
  end-user-controllable and treated as untrusted input (injection, XSS, CSV formula
  injection).
- Local disk or profile access to unencrypted extension storage.

**Out of scope:** the security of Okta itself; a fully compromised browser or OS; a
malicious administrator acting within their own privileges; supply-chain compromise of
pinned dependencies (mitigated by lockfile and review, not eliminated).

---

## 4. Message-passing & trust boundary

All controls below are in [`background/index.ts`](../src/background/index.ts) unless noted.

- **Foreign-sender rejection.** The `chrome.runtime.onMessage` listener opens with
  `sender.id !== chrome.runtime.id → reject`, before any action dispatch, and the content
  script's `handleMessage` does the same. This defends against other installed extensions.
- **Tab-origin rejection.** `rejectIfFromTab` rejects any message with `sender.tab` set, so a
  content script (a page context) can never drive an authenticated Okta request. It fronts
  `scheduleApiRequest`, `pauseScheduler`, `resumeScheduler`, `clearSchedulerQueue`,
  `updateOperationPlan` and `syncSnapshot`. The only unguarded actions are the two data-free
  reads `getSchedulerState` and `getSchedulerMetrics`. Pinned by `background/index.test.ts`
  ("rejects tab-originated privileged actions"). The side panel's own listeners
  (`SchedulerContext`, `snapshotReader`) take a broadcast only from the extension's
  background, never from a tab.
- **Structural validation.** `isValidScheduleRequest` requires `endpoint` to be a string
  beginning with a single `/` (no absolute or `//` URL) and an integer `tabId`. When present,
  `method` must be in `{GET, POST, PUT, PATCH, DELETE}`, `priority` in
  `{interactive, high, normal, low}`, `reason` a string of at most `MAX_REASON_LENGTH` (80)
  characters, and `logQuery` a boolean. Anything else is rejected, never coerced. The
  `reason` is persisted in the request log, so the cap bounds what a malformed caller can put
  in storage; `shared/requestLog.ts` re-applies it for background-internal callers.
  `logQuery: false` only narrows what the log stores.
- **`updateOperationPlan` is validated and gates only a declared pace.** A plan is the request budget an operation declares. `isValidPlanUpdate`
  caps the plan id (64), plan name (80) and leg count (16), holds every leg `endpoint` to the
  same single-`/` shape, and holds `maxPerMinute` to an integer from 1 to
  `MAX_PACE_PER_MINUTE`. The ledger cannot reserve or redirect a request; the one thing it
  gates is a declared pace (ADR 0022), which holds only requests naming the declaring plan's
  id. Plan ids are minted in the side panel and never exposed to tabs.
- **`syncSnapshot` parses its origin.** `isValidSyncSnapshotRequest` requires
  `isOktaUrl(origin)` (a parsed hostname) and an integer `tabId`. The origin keys the
  IndexedDB rows, and `snapshotBridge.tabIsOnOrigin` checks that the tab's live URL parses to
  exactly that origin, failing closed. The response relays counts, completion flags and an
  HTTP status per collection, never rows.
- **Scheduler-routed transport.** `makeApiRequest` is the only emitter of
  `scheduleApiRequest`. `sendMessage` ([`core.ts`](../src/sidepanel/hooks/useOktaApi/core.ts))
  is a direct side-panel to content-script message that carries no Okta API calls; its only
  caller is `extractSamlResponse`. The page readers (`getGroupInfo`, `getUserInfo` and the
  like) use `chrome.tabs.sendMessage` from
  [`useOktaTabContext`](../src/sidepanel/hooks/useOktaTabContext.ts).
- **No external surface.** No `externally_connectable` key in the manifest and no
  `onMessageExternal` listener anywhere in `src/`.
- **The one non-API fetch: `extractSamlResponse`.** The Explorer's SAML pane can follow an
  app's sign-on link ([`content/samlRequest.ts`](../src/content/samlRequest.ts)). It is its
  own action because `makeApiRequest` parses a body only for JSON. The page is fetched inside
  the content script and **only the base64 `SAMLResponse` crosses back**: never the HTML, a
  fragment of it or a header, and a failure is reported without the URL. It runs the same
  same-origin and normalisation guards and sender validation as every other fetch, and takes
  a path only: the panel strips Okta's absolute `appLinks` URL to `pathname + search` and
  refuses any link off the org's origin (`ssoPathFrom`). It stays off the scheduler because
  it is a user-initiated page load, never looped or batched. It is not a read: it mints a real
  assertion and records an app sign-on in the org's System Log, which the UI states before the
  control that causes it ([`api-explorer.md`](./api-explorer.md)). `FEATURE_FLAGS.explorer`
  and `FEATURE_FLAGS.samlTracer` are both `false` in `src/sidepanel/featureFlags.ts`, so no
  screen in the built panel sends this action today; the content-script handler still ships
  and answers it.

---

## 5. API fetch boundary

Enforced at the single fetch choke point,
[`content/apiRequest.ts`](../src/content/apiRequest.ts) (`handleMakeApiRequest`):

- **Same-origin path guard.** `isSameOriginPath(endpoint)` rejects non-strings, anything not
  starting with a single `/`, and `//host`, then re-parses `new URL(endpoint, window.location.origin)`
  and requires the origin to match the current Okta page. It is a second, independent copy of
  the background's check. The request URL is always `window.location.origin + endpoint`; the
  origin is never taken from the message.
- **Path-normalisation guard.** `isNormalizedPath(endpoint)`
  ([`shared/utils/apiPath.ts`](../src/shared/utils/apiPath.ts)) requires the path to survive
  a parse unchanged (`new URL(path, origin).pathname === path`). The URL is built by
  concatenation, so `/api/v1/../admin/users` would otherwise be same-origin and fetch the
  admin console. The query string is left as assembled, because Okta's `search` and `filter`
  expressions carry spaces and quotes that a round trip would reject.
- **HTTP-method allow-list.** `ALLOWED_METHODS = {GET, POST, PUT, PATCH, DELETE}`. There is
  deliberately no path allow-list; the two path guards and the method list are the whole
  contract.
- **Response-header allow-list.** Only six headers cross the message boundary back to the
  background: `FORWARDED_RESPONSE_HEADERS` = `link`, `x-rate-limit-limit`,
  `x-rate-limit-remaining`, `x-rate-limit-reset`, `x-total-count`, `x-okta-request-id`,
  projected by `collectForwardedHeaders`. Each has a named consumer, and adding a key means
  naming one: the rate-limit trio feeds `rateLimitDetector.parseHeaders`; `link` drives every
  paginated walk; `x-total-count` feeds `syncMeta.readTotalCount` and the app-assignment count
  probe; `x-okta-request-id` is recorded for this panel's own writes so Activity can name this
  panel as the actor. The failure arm carries the bag too, because a 429's reset and remaining
  headers are the only statement of when the scheduler may resume. Pinned by
  `content/apiRequest.test.ts` ("forwarded response headers").
- **Okta's error causes (failure arm only).** `oktaErrorCauses` (`shared/schemas/okta.ts`)
  keeps at most `OKTA_ERROR_CAUSES_MAX` (5) `errorCauses[].errorSummary` strings of at most
  `OKTA_ERROR_TEXT_MAX` (300) characters; anything off-shape yields none. The side panel
  re-validates (`readOktaRejection`). Okta can echo the admin's filter back in this text, so
  it renders as React-escaped text only and is never logged.
- **XSRF token isolation.** `getXsrfToken()` reads `#_xsrfToken` from the page DOM at fetch
  time and sets the `X-Okta-Xsrftoken` header only when present. It is never written to
  `chrome.storage`, IndexedDB or `localStorage`, never returned across a message, and never
  logged; only a `{ present: boolean }` flag is logged. A regression test asserts the token
  never reaches logged output ([`content/index.test.ts`](../src/content/index.test.ts)).

---

## 6. Input validation & injection defenses

- **Boundary validation (zod).** [`shared/schemas/okta.ts`](../src/shared/schemas/okta.ts)
  defines the schemas. `parseOkta()` throws on failure and logs only each issue's `path` and
  `code`, never the received value. Single-entity reads and writes validate strictly; list,
  search and membership responses go through `parseOktaList()`, which drops and logs
  malformed items (counts only). Every Okta response is untrusted and is validated before any
  field is read or branched on. The content script passes a scheduled request's JSON through
  untouched, and the side panel validates it where it is read. The compiler holds that line:
  `data` on the scheduler's result is typed `unknown`, and `fetchAllPages` requires a schema.
  `oktaUserSchema` and `oktaAppUserSchema` (app-assignment rows) strip the keys they do not
  name, because Okta returns `credentials.password` and `credentials.recovery_question` on a
  user's `credentials` object.
- **The content script's own handlers validate too.** `handleGetPolicyInfo` validates
  `GET /api/v1/policies/{id}` with `oktaPolicyListItemSchema`, and `handleGetAppInfo`
  validates `GET /api/v1/apps/{id}` with `oktaAppListItemSchema`
  ([`content/index.ts`](../src/content/index.ts)). A validation miss degrades to the
  URL/DOM-derived data. The app read happens only when the DOM heading came up empty.
- **No dynamic code execution.** Rule expressions are end-user-authored, so untrusted.
  [`jsep`](https://github.com/EricSmekens/jsep), pinned exactly at `1.4.0` with no transitive
  dependencies, builds an AST (syntax tree) only. [`shared/ruleEvaluator.ts`](../src/shared/ruleEvaluator.ts)
  walks that AST against an explicit allow-list of operators, Okta EL functions
  (`SUPPORTED_FUNCTIONS`), unary minus on numeric literals, `?:` conditionals, and
  `user.<attribute>` reads (dotted, or computed with a string-literal key). Anything outside
  that grammar is reported `unevaluable`, never approximated. The gate is an AST walk, not a
  substring scan; `checkRuleNodeSupport()` is the same walk `tryEvaluateRuleExpression`
  applies. Parsing is capped at 4096 characters, and expression text is never logged
  (literals can carry tenant PII), only a reason code. Production code has zero
  `eval`/`new Function`/string-`setTimeout`/`innerHTML`/`document.write`/
  `dangerouslySetInnerHTML`, and the manifest pins `script-src 'self'; object-src 'self'`.
  Evaluating libraries (`jse-eval`, `expression-eval`) are rejected because they execute
  arbitrary JS semantics.
- **Tenant regexes never reach `RegExp`.** `isMemberOfGroupNameRegex`'s pattern is
  tenant-authored, so [`shared/rules/safeRegex.ts`](../src/shared/rules/safeRegex.ts)
  (ADR-0002) evaluates it: a hand-written pattern parser, a Thompson NFA (a state machine), and a simultaneous
  state simulation with no backtracking. `new RegExp` is never called on tenant text. Caps on
  pattern length, input length, NFA state count and total step budget apply, and every guard
  failure is a structured decline (`unsupported-syntax`, `parse-error`, `pattern-too-long`,
  `input-too-long`, `too-many-states`, `step-budget-exceeded`, `internal-error`) collapsed
  into `unevaluable` with reason `regex-unsupported-syntax` or `regex-too-complex`. Changes to
  `safeRegex.ts` and its adversarial test corpus need a security review.
- **"Cannot evaluate" is never reported as "does not match."**
  `tryEvaluateRuleExpression()` returns `match | no-match | unevaluable` using three-valued
  logic, so an unresolved operand poisons only the sub-expressions that depend on it. These
  answers drive membership attribution, so conflating the two would present a confidently
  wrong access answer. Group-membership functions (`isMemberOfGroup*`, including the regex
  one) resolve only when the caller supplies the user's complete group list
  (`RuleGroupContext`); `app.*` context is always `unevaluable`.
- **A failed load is never reported as an attribution.** A user's groups classified against a
  rule list that could not be fetched would all look like exactly known manual adds, so
  `hooks/useUserMemberships` reports "could not obtain the rules" as unclassified. The org
  snapshot holds the same line. A walk that stops throws a `PaginatedFetchError` carrying the
  failing page's HTTP status ([`shared/utils/oktaPagination.ts`](../src/shared/utils/oktaPagination.ts)),
  the status reaches per-collection sync metadata, and Home tells a 401/403 from any other
  failure instead of rendering a partial walk as a complete org. A later success clears an
  earlier failure, and the status is an integer, never a response body. A collection the
  snapshot never walked yields "nobody asked", never "no rows".
  `shared/membership/attributionParity.test.ts` pins where the group view's Okta-asserted
  attribution and the user view's heuristic may differ.
- **Okta-origin validation.** `isOktaUrl()` in
  [`shared/utils/oktaUrl.ts`](../src/shared/utils/oktaUrl.ts) parses the hostname with
  `new URL`, requires `https:`, and matches a hardcoded domain list by exact or dot-suffix
  equality. Unit tests reject `okta.com.evil.com`, `evilokta.com` and non-HTTPS URLs.
- **CSV and export injection.** `escapeCSV()` in
  [`shared/utils/csvUtils.ts`](../src/shared/utils/csvUtils.ts) applies RFC 4180 quoting and
  a formula guard (a string starting with `= + - @ tab CR` gets a leading quote). `generateCSV()`
  routes every cell and header through it, and every export path builds its output via
  `generateCSV`/`downloadCSV`.
- **XSS-safe rendering.** Rendering relies on React's escaping. External Okta links use
  [`OpenInOktaLink`](../src/sidepanel/components/shared/OpenInOktaLink.tsx): a validated
  origin and ID, `target="_blank" rel="noopener noreferrer"`, and `null` if unbuildable.
  `oktaAdminEntityUrl` builds a link only from an origin that parses as an Okta org and an id
  that is one URL-safe path segment, and the panel keeps the tab's origin only when
  `oktaOriginOf` accepts it.

---

## 7. Data handling, storage, logging & manifest

- **Least-privilege manifest.** [`manifest.json`](../manifest.json) scopes content-script
  `matches` and `host_permissions` to `*.okta.com`, `*.oktapreview.com` and
  `*.okta-emea.com`, with no `<all_urls>`, and pins an explicit `content_security_policy`.
  The seven `permissions` each map to a real consumer:
  - `storage`: `chrome.storage.local` (undo history, working set, saved collections,
    saved Activity views, selected tab, two first-run flags), `chrome.storage.session` (the request log, the Rules
    tab's state and the rate-limit memo, all memory only) and one install-time
    `chrome.storage.sync` write (`version`, `operationDelay`) that nothing reads.
  - `sidePanel`: `chrome.sidePanel.open`, from the toolbar click and the context menu.
  - `contextMenus`: one "Open Unbound for Okta" page item, limited by `documentUrlPatterns`
    to the three Okta domains.
  - `notifications`: the one notice shown when the toolbar icon is clicked on a non-Okta page.
  - `activeTab`: the toolbar-click flow reads the active tab's URL on non-Okta pages, which
    host permissions do not cover.
  - `alarms`: the daily audit-retention and undo-history sweep, the hourly tab-state cleanup and the periodic
    org-snapshot attempt.
  - `scripting`: used in exactly one place,
    [`reinjectContentScripts.ts`](../src/background/reinjectContentScripts.ts), to re-inject
    the content scripts into already-open Okta tabs after an install or update. The script
    files and the tab query's match patterns both come from
    `chrome.runtime.getManifest().content_scripts`, so injection can never reach a tab the
    manifest does not already match. No code string is injected, failures are per-tab and
    non-fatal, and only tab ids and outcomes are logged.
- **No secrets at rest.** No credential, cookie, session or XSRF value is written to any
  storage API. `chrome.storage.local` holds the items in the `storage` row above;
  `chrome.storage.session` holds the request log, the Rules tab's state and one rate-limit
  integer per org; IndexedDB holds the audit trail, export presets, profile display config
  and org snapshot.
- **TTL'd and bounded caches.**
  - [`entityCache`](../src/sidepanel/cache/entityCache.ts) is in memory, with a 5-minute
    default TTL and a separate `MAX_ENTRIES` (500) bound. Expired entries are evicted first,
    then least-recently-read, never a key with a live subscriber or in-flight fetch. It holds
    the org's group rules per origin (`cacheKeys.orgRules`).
  - The Rules tab keeps the rule list it last loaded, match expressions included, in
    `chrome.storage.session` under `tab_state_rules` (`shared/tabState/`). It is never
    written to disk. It expires 30 minutes after the tab was last visited and is gone when
    the browser closes.
  - The org snapshot is IndexedDB-backed and not TTL'd: it is reconciled by walk-and-sweep,
    and whether it needs a TTL or a clear-on-sign-out is an open question. Its collections
    are `groups`, `apps`, `rules` and `appGroups`
    ([`shared/snapshot/types.ts`](../src/shared/snapshot/types.ts)), so it holds no user rows,
    emails or profiles. Every row is validated and keyed by org origin, but the schemas keep
    fields they do not name, so an app row holds Okta's whole app object
    ([risk 3](./security-risks.md#risk-3-the-org-snapshot-stores-each-apps-whole-okta-object)).
- **Undo history** ([`shared/undoManager.ts`](../src/shared/undoManager.ts)) is capped at 50
  runs, `MAX_RUN_ENTRIES` (100) entries a run and `MAX_UNDO_ENTRIES` (200) in all. An entry
  without a `runId` is its own run, only membership entries share one, and the stored
  `maxSize` is clamped to 50 on read, so at most 50 profile entries are held.
  - A single-user profile-update entry carries the **prior and new values** of the attributes
    it touched. Prior values are kept for the first `MAX_CAPTURED_ATTRIBUTES` (25) attributes,
    and every value is bounded at `MAX_CAPTURED_VALUE_CHARS` (1024). An over-cap value is omitted entirely rather than truncated, since
    a prefix is still PII (personal data) with none of the restore utility, and the change is
    then marked unrestorable.
  - A bulk profile-set entry carries one prior value per user, for at most
    `MAX_CAPTURED_COHORT` (100) users and `MAX_CAPTURED_BULK_VALUE_CHARS` (256) characters
    each. A run over the cohort cap is refused before it writes.
  - A bulk membership entry carries every user's id and a display name for the first
    `MAX_CAPTURED_COHORT` users. It carries no email.
  - `UPDATE_RULE_CONDITION` entries carry a rule's name, target group ids and full match
    expression before and after the edit ([`shared/undoTypes.ts`](../src/shared/undoTypes.ts)).
    The audit trail's `update_rule_condition` and `create_rule` rows have no expression field.
  - An entry older than `UNDO_RETENTION_DAYS` (30) is left out of every read and removed
    from storage by the daily cleanup alarm
    ([risk 2](./security-risks.md#risk-2-undo-history-holds-prior-profile-values)).
- **Audit trail** ([`shared/storage/auditStore.ts`](../src/shared/storage/auditStore.ts)):
  90-day retention (the default `getSettings` returns; no screen writes another), pruned by
  the daily `auditRetentionCleanup` alarm in `background/index.ts`. The store supports
  disabling the trail (`updateSettings`) and a full purge (`clearAllLogs`), but no screen
  calls either, and no screen displays the trail.
- **Credential fields** (password, credentials, recovery Q/A) are excluded from rendering by
  `EXCLUDED_PROFILE_FIELDS` ([`shared/utils/profileFields.ts`](../src/shared/utils/profileFields.ts)),
  matched by name without regard to case or underscores, and the same set is refused at the write
  boundary: `assertNoExcludedKeys` throws before any
  profile patch is scheduled, so no caller can reach the endpoint with a credential key and
  none can be captured for undo.
- **API request log (bounded and redacted).**
  [`shared/requestLog.ts`](../src/shared/requestLog.ts) persists a rolling log of every
  settled Okta request to `chrome.storage.session` under `apiRequestLog`, captured in the
  scheduler so it sees side-panel and background traffic. Session storage is memory only, so
  the log is never on disk and is gone when the browser closes. Endpoints pass through
  `redactEndpoint` ([`shared/utils/redact.ts`](../src/shared/utils/redact.ts)) before they
  reach storage: each path segment and query value is percent-decoded, then Okta-id-shaped,
  email-shaped and phone-shaped substrings become placeholders. The log holds at most 50
  entries (`MAX_REQUEST_LOG_SIZE`), a batch of any size taking one slot; a stored `maxSize`
  can lower that cap and never raise it. An entry holds at most `MAX_LOGGED_ENDPOINTS` (20)
  distinct endpoints of at most 512 characters, with truncation declared, plus a reason,
  method, counts and timings; no request or response body is recorded. Redaction is
  pattern-based and cannot catch unstructured PII with no matching shape
  ([risk 4](./security-risks.md#risk-4-request-log-redaction-works-by-pattern)). So a
  request whose query is wholly admin-typed is scheduled with
  `logQuery: false` (`MakeApiRequestOptions` → `scheduleApiRequest` → `QueuedRequest` →
  `recordRequest`) and stored as its redacted path plus `?<withheld>`. The rule preview's two
  searches (`useOktaApi/rulePreviewReads.ts`) set it on every page, `next` links included,
  because Okta's `next` links echo the `search=` value; bulk targets, the Export engine and
  the Activity reads set it too.
- **Rule builder group scope (memory only, bounded).**
  [`useGroupScopedPreview.ts`](../src/sidepanel/hooks/useGroupScopedPreview.ts) previews a
  rule condition over the members of a group the reader picks
  ([ADR-0015](./adr/0015-rule-preview-population.md)). Each member row is validated with
  `oktaUserSchema`, then reduced before it is held
  ([`scopeProjection.heldMember`](../src/shared/rules/builder/preview/scopeProjection.ts)). A
  group of `FULL_PROFILE_CEILING` (10,000) members or fewer keeps each member's whole profile
  plus id, status and the account dates. A larger group, or one whose count Okta does not
  report, keeps id, status, the account dates, `login`, `email`, `firstName`, `lastName`,
  `displayName` and only the profile attributes the condition reads. `credentials`,
  `managedBy`, `_links` and `_embedded` are never held, and a group above `MAX_SCOPED_MEMBERS`
  (100,000) is refused before its walk. Members live only in that hook's React state, never in
  `entityCache`, IndexedDB or `chrome.storage`, and its logs carry stop codes, the mode and
  counts, never a user field or group name. Held groups are dropped when the builder rung
  (its screen inside the Rules tab) unmounts or the org origin changes.
- **Rule builder preview users (memory only).**
  [`useRulePreview.ts`](../src/sidepanel/hooks/useRulePreview.ts) holds the users its
  candidate search or the referenced group rosters returned only in that hook's React state,
  and its logs carry counts and outcome codes only. A result is dropped when the org origin,
  condition, targets or rule changes, and when the builder rung unmounts. The case-variants
  lint ([`lintCopy.ts`](../src/sidepanel/components/rules/builder/lintCopy.ts)) prints
  attribute values from those users on screen, each cut at `VARIANT_VALUE_MAX_CHARS` (60).
  They are never logged, stored or exported.
- **Working set (Home).** [`shared/storage/workingSetStore.ts`](../src/shared/storage/workingSetStore.ts)
  persists pinned and recently-viewed entities in one `chrome.storage.local` key, scoped by
  org origin so an admin working across two orgs never sees one org's names in the other.
  Each entry holds only an id, a display name, an optional pane and a timestamp. `recent` is
  capped at 5 per org and expires after 14 days; `pinned` is capped at 20 and does not expire.
- **Selection basket (memory only, never written to disk).**
  [`selectionStore.ts`](../src/sidepanel/selection/selectionStore.ts) (the users, groups and
  rules you tick as you browse) is deliberately not persisted. The working set is bounded at twenty rows per org; a basket has no such bound, and
  `chrome.storage` is plaintext with no TTL. A cohort worth keeping is saved as a
  named collection.
- **Saved collections.** [`collectionStore.ts`](../src/sidepanel/selection/collectionStore.ts)
  persists named cohorts in one `chrome.storage.local` key, with `workingSetStore`'s
  `{ version, origins }` envelope and untrusted-input `normalizeFile`, scoped by org origin. A
  row holds a `SelectionKind`, an id and optionally a display name. Only users can carry a
  name, because the snapshot holds no user rows and each name costs its own request; the admin
  decides per save (`Remember display names`). No email, status, profile or member list is
  stored. The caps are 20 collections per org and 2,000 rows each, enforced in the writer and
  re-applied on read; an over-cap save is refused whole. There is no TTL, so the worst case is
  40,000 display names in plaintext per org, registered as
  [risk 1](./security-risks.md#risk-1-data-on-disk-is-not-encrypted) and argued in
  [ADR-0006](./adr/0006-saved-collections.md).
- **Saved Activity views.** [`savedViewStore.ts`](../src/sidepanel/activity/savedViewStore.ts)
  keeps saved filters in one `chrome.storage.local` key, `okta_unbound_activity_views`, in the
  `{ version, origins }` envelope, read only through `select(file, origin)`. A view holds enums, a range preset, entity ids and
  event type codes that pass `activityScope`'s patterns. Never a name, search text, IP,
  country, time window or event. Caps: 20 views per org, 25 values per facet side, applied on
  write and on read; an over-cap save is refused whole. Last-used carries no ids and
  expires in 30 days; a saved view does not expire. Argued in
  [ADR-0036](./adr/0036-activity-saved-views-store-enums-and-ids.md).
- **Activity events and recorded request ids (memory only, session only).** The Activity
  panes ([`activity.md`](./activity.md)) render System Log events, which carry IP addresses,
  approximate geolocation, user agents and session ids. They live in the reading hook's React
  state and are discarded when the pane unmounts or the panel closes. They are never written
  to `chrome.storage`, IndexedDB or the entity cache, never exported (there is no Activity
  CSV), and never logged: `activityOperations` logs the scope kind and outcome only and passes
  `logQuery: false`, so the request log records `/api/v1/logs?<withheld>`. The one way event
  content leaves the panel is _Copy event JSON_, which puts one whole event on the clipboard.
  The other reads the Activity pictures make on request are React state only and never
  cached, and the org report is keyed on the
  connected tab and origin. `systemLogCapabilities` is a memory-only per-origin map.
  The request ids of this panel's own writes live in a module-level `Set` in
  `sidepanel/activity/recordedRequestIds.ts`, capped at 5,000 and gone with the panel. A pivot
  id (transaction or session) is pattern-checked before it goes into a filter.
- **Session-scoped rate-limit memo.**
  [`rateLimitThreshold.ts`](../src/background/rateLimitThreshold.ts) stores one integer (or
  `null`) per org in `chrome.storage.session` under `rateLimitThreshold:<origin>`: the org's
  warning threshold, learned by one `GET /api/v1/rate-limit-settings/warning-threshold` per
  org per browser session through the normal scheduler path. A failure is memoised too, so a
  non-super-admin's 403 costs one request. Session storage dies with the browser, and the key
  holds no tenant data.
- **Logging discipline.** [`shared/utils/logger.ts`](../src/shared/utils/logger.ts) emits
  `debug` and `info` only in dev builds; `no-console` is an ESLint `error` with the logger as
  the only exception. Fetch call sites log path (query stripped), method, and
  `hasBody`/`present` booleans, never tokens, bodies or PII. A `catch` in the content
  script or in `useOktaTabContext` logs a fixed string, never the caught error, because a
  validation error can echo field values.
- **Secrets hygiene.** No real secrets, org URLs or tokens appear in source, tests, fixtures
  or docs. Placeholders are obviously fake (`00gFAKE…`, `*@example.com`).

---

## 8. Residual risks & known gaps

The findings register is [`security-risks.md`](./security-risks.md). It lists each risk that remains
with its severity, why it remains, what limits it and what covers the rest, then the
reproducible checks a reviewer can run and how to report a vulnerability.
