# Security: residual risks & verification

The risks that remain in Unbound for Okta today, written for a reviewer deciding whether to
approve it. Each risk says why it remains, what limits it in code, and what covers the rest.
The second half gives the commands and tests that reproduce the claims. The posture itself
(trust model, threat model and controls) is in [`security.md`](./security.md). Unfamiliar
word? See the [glossary](./README.md#glossary).

**Status:** point-in-time, re-verified against source on **2026-12-06**; symbols are cited
by name because line numbers drift.

A finding that was fixed is not listed here. Its control is described in
[`security.md`](./security.md), and the repository history holds the change.

---

## 1. Residual risks

None of these exposes a credential or an Okta session. The extension stores neither.

| #   | Severity | Risk                                                                                                                                 | Status   |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| 1   | Low      | [Data on disk is not encrypted](#risk-1-data-on-disk-is-not-encrypted)                                                               | Accepted |
| 2   | Low      | [Undo history holds prior profile values](#risk-2-undo-history-holds-prior-profile-values)                                           | Accepted |
| 3   | Low      | [The org snapshot stores each app's whole Okta object](#risk-3-the-org-snapshot-stores-each-apps-whole-okta-object)                  | Open     |
| 4   | Low      | [Request-log redaction works by pattern](#risk-4-request-log-redaction-works-by-pattern)                                             | Accepted |
| 5   | Info     | [Text copied to the clipboard is not spreadsheet-safe](#risk-5-text-copied-to-the-clipboard-is-not-spreadsheet-safe)                 | Accepted |
| 6   | Info     | [A script on an Okta page can tell the extension is installed](#risk-6-a-script-on-an-okta-page-can-tell-the-extension-is-installed) | Accepted |
| 7   | Info     | [An encoded slash in a path is left for Okta to interpret](#risk-7-an-encoded-slash-in-a-path-is-left-for-okta-to-interpret)         | Accepted |

### Risk 1: Data on disk is not encrypted

`chrome.storage.local` and IndexedDB (the browser's built-in database) are plaintext, so
anyone who can read the browser profile can read what the extension keeps there.

**What is on disk.**

- **Saved collections** ([`collectionStore.ts`](../src/sidepanel/selection/collectionStore.ts)),
  the largest store of names. A collection is a named list you save from the selection
  basket. The caps are 20 collections per org and 2,000 rows per collection, with no time
  limit and no limit on the number of orgs. A row is a kind and an id. A user row also keeps
  one display name while **Remember display names** is ticked, which it is by default. The
  worst case is 40,000 display names per org. Names for groups, rules, apps and policies are
  never written ([ADR-0006](./adr/0006-saved-collections.md)).
- **Undo history**: see [risk 2](#risk-2-undo-history-holds-prior-profile-values).
- **Org snapshot**: the org's groups, apps, group rules and app-to-group assignments, with
  no user rows and no time limit. See
  [risk 3](#risk-3-the-org-snapshot-stores-each-apps-whole-okta-object).
- **Audit trail** ([`auditStore.ts`](../src/shared/storage/auditStore.ts)): one row per
  write the panel made, holding the acting admin's email address, the group's id and name,
  the ids of the users affected and counts. Rows are removed after 90 days. There is no cap
  on the number of rows.
- **Export presets** ([`presetStore.ts`](../src/shared/storage/presetStore.ts)): a name, a
  column list and the filter text the admin typed, kept until the admin deletes the preset.
  There is no cap and no time limit.
- **Working set** ([`workingSetStore.ts`](../src/shared/storage/workingSetStore.ts)): per
  org, up to 20 pinned entities and 5 recent ones (14 days), each an id and a display name.
- The selected tab, two first-run flags and the profile display configuration.

**What is never on disk.** No password, cookie, session or XSRF value is written to any
storage. The request log, the Rules tab's saved state and the rate-limit memo are held in
`chrome.storage.session`, which is memory only and is cleared when the browser closes. The
selection basket, Activity events and rule-preview users are held in the panel's memory only.

**Why it remains.** Chrome gives an extension no encrypted storage. A key the extension
generated would sit in the same profile as the data, so it would not stop anyone who can
read that profile.

**What limits it.** The caps and time limits above are enforced by the code that writes
each store and applied again on read. A saved collection keeps a display name for a user row
only, a rule the store itself enforces.

**What covers the rest.** Full-disk encryption on the admin's device (FileVault, BitLocker)
and the device management an organization already applies to an admin workstation.
Removing the extension deletes its storage.

### Risk 2: Undo history holds prior profile values

To put a profile change back, the History tab has to keep the value that was there before.
[`shared/undoManager.ts`](../src/shared/undoManager.ts) keeps it in plaintext
`chrome.storage.local`.

**What limits it.**

- An entry older than `UNDO_RETENTION_DAYS` (30) is left out of every read and removed from
  storage by a daily background cleanup.
- The history holds at most `MAX_UNDO_SIZE` (50) runs and `MAX_UNDO_ENTRIES` (200) entries.
- A single-user profile entry holds the new value of each attribute the edit touched and
  the prior value of the first `MAX_CAPTURED_ATTRIBUTES` (25), each value up to
  `MAX_CAPTURED_VALUE_CHARS` (1024) characters, plus the user's name and login. A value over the cap is left out whole and
  the change is marked as one that cannot be undone. A value is never truncated.
- A bulk profile entry holds one prior value per user, for up to `MAX_CAPTURED_COHORT` (100)
  users and `MAX_CAPTURED_BULK_VALUE_CHARS` (256) characters each, and the one value the run
  set. A run over the cohort cap is refused before it writes.
- A bulk membership entry holds the id of every user and a display name for the first 100. A
  single-user membership entry holds the user's id, name and email address.
- A rule entry holds the rule's name, target group ids and condition before and after.
- The attributes named in `EXCLUDED_PROFILE_FIELDS` (password, credentials, and the
  security and recovery question and answer) are refused before any profile write
  (`assertNoExcludedKeys`), so none can be captured.
- Undoing a profile change writes a new entry holding the same two values, with its own
  30 days.

**Why it remains.** An undo that can restore a value has to hold that value.

**What covers the rest.** **Clear** on the History tab removes every entry at once. The
disk-level controls in [risk 1](#risk-1-data-on-disk-is-not-encrypted) apply.

### Risk 3: The org snapshot stores each app's whole Okta object

The org snapshot ([`orgSnapshotStore.ts`](../src/shared/snapshot/orgSnapshotStore.ts)) is
the copy of the org's groups, apps, group rules and app-to-group assignments that lets the
panel answer without re-reading Okta. Each row is validated, but the schemas keep fields
they do not name, so an app row is stored as Okta's list response returned it, including
the app's `settings` and `credentials` blocks. The snapshot has no time limit and is not
cleared on sign-out.

**What limits it.** The snapshot holds no user rows, emails or profiles. Rows are keyed by
org origin, and each sync removes the rows Okta no longer returns.

**Why it is open.** The panel reads a small part of each row. Storing only that part is
planned work: at least one reader takes a field from the stored app object through an
untyped path, so every reader has to be listed before the stored shape is narrowed.

**What covers the rest.** The disk-level controls in
[risk 1](#risk-1-data-on-disk-is-not-encrypted).

### Risk 4: Request-log redaction works by pattern

The History tab's request log records the endpoint of each Okta request. Before an endpoint
is stored, [`redactEndpoint`](../src/shared/utils/redact.ts) decodes each path segment and
query value, then replaces email addresses, phone numbers and Okta-id-shaped tokens with
placeholders. Text with no such shape is kept as typed: a surname, a city or a department
in a search.

**What limits it.** The log is held in `chrome.storage.session`, so it is never written to
disk and is gone when the browser closes. It holds 50 entries, 20 endpoints per entry and
512 characters per endpoint, and no request or response body. A request whose query is
wholly admin-typed (the rule preview, bulk targets, the Export engine, Activity) is recorded
by its path alone.

**Why it remains.** A redactor that works by shape cannot recognise free text.

**What covers the rest.** **Clear** on the History tab empties the log. Treat a copied log
as safe to share with a colleague, and review it before sending it outside the organization.

### Risk 5: Text copied to the clipboard is not spreadsheet-safe

**Copy members** and the breakdown's copy button put names, emails and attribute values on
the clipboard as plain text. A value that begins with `=`, pasted into a spreadsheet, is
evaluated as a formula. Names and profile attributes can be set by the people they describe.

**What limits it.** Every CSV export is guarded: `escapeCSV` prefixes a cell that starts
with `=`, `+`, `-`, `@`, a tab or a carriage return.

**Why it remains.** The same prefix on clipboard text would corrupt ordinary values, such
as a phone number that starts with `+`, wherever they were pasted.

**What covers the rest.** Use **Export** for anything bound for a spreadsheet.

### Risk 6: A script on an Okta page can tell the extension is installed

The build tool (`@crxjs/vite-plugin`) adds a `web_accessible_resources` entry to the built
manifest listing the content script's code files for the three Okta domains. A script
running on an Okta page can request one of those files and learn that the extension is
present.

**What limits it.** The files hold the extension's own code and no tenant data or secret.
Only pages on the three Okta domains can request them.

**Why it remains.** The plugin version in use always emits the entry and has no option to
remove it.

**What covers the rest.** The pages that can see it are Okta's own.

### Risk 7: An encoded slash in a path is left for Okta to interpret

The content script refuses a request path that changes when parsed, which stops `..` and
its encoded form `%2e%2e` from reaching another part of the origin
([`shared/utils/apiPath.ts`](../src/shared/utils/apiPath.ts)). An encoded slash (`%2f`)
does not change when parsed, so it passes, and how the server treats it is Okta's decision.

**What limits it.** The request can only go to the Okta origin of the admin's own tab, with
the admin's own session, and only the side panel can ask for one: a message from a tab or
from another extension is rejected.

**Why it remains.** Okta ids and search values can legitimately contain encoded characters,
so the guard cannot refuse them all.

**What covers the rest.** The admin's Okta permissions bound every request, as they do in
the Admin Console.

---

## 2. How to verify independently

A reviewer can reproduce the core claims without trusting this document:

- **No external message surface:** `grep -rn "externally_connectable\|onMessageExternal" src manifest.json` prints nothing.
- **No dynamic execution or HTML injection:** `grep -rn "eval(\|new Function\|dangerouslySetInnerHTML\|innerHTML\|document.write" src --exclude='*.test.*' --exclude='*.stories.*'` prints three hits, all in comments (`ruleEvaluator.ts`, `SamlXmlTree.tsx`, `decodeSaml.ts`).
- **No secrets:** `grep -rn "SSWS \|Bearer \|Authorization" src` prints nothing.
- **XSRF (the request-forgery token Okta's page carries) never stored or logged:** read `getXsrfToken` in [`content/apiRequest.ts`](../src/content/apiRequest.ts), and run the regression test in [`content/index.test.ts`](../src/content/index.test.ts) ("never passes the XSRF token or a request/response body to the logger"). It watches every console level.
- **No Okta response is read before it is validated:** `data` on `RequestSuccess` and `RequestFailure` in [`shared/scheduler/types.ts`](../src/shared/scheduler/types.ts) is typed `unknown`, and `schema` is required in `FetchAllPagesOptions` ([`shared/utils/oktaPagination.ts`](../src/shared/utils/oktaPagination.ts)), so a read that skips validation fails `npm run type-check`.
- **Only six response headers leave the page context:** read `FORWARDED_RESPONSE_HEADERS` and `collectForwardedHeaders` in [`content/apiRequest.ts`](../src/content/apiRequest.ts). The "forwarded response headers" cases in [`content/apiRequest.test.ts`](../src/content/apiRequest.test.ts) assert the rest of the bag is dropped.
- **`scripting` has one call site:** `grep -rn "chrome.scripting" src --exclude='*.test.*'` finds only [`background/reinjectContentScripts.ts`](../src/background/reinjectContentScripts.ts), whose targets come from `chrome.runtime.getManifest()`.
- **No credentials or tokens at rest:** `grep -rn "storage\.\(local\|sync\|session\)\.set" src --exclude='*.test.*' --exclude='*.stories.*'` shows what is written. To `local`: the selected tab, undo history, the working set, saved collections and two first-run flags. To `session` (memory only): the request log, the Rules tab's state and one integer rate-limit threshold. To `sync`: the install-time `version`/`operationDelay` write. The audit trail, export presets, profile display config and org snapshot are IndexedDB.
- **No credential key can be written or captured:** read `assertNoExcludedKeys` in [`useOktaApi/profileOperations.ts`](../src/sidepanel/hooks/useOktaApi/profileOperations.ts) and the caps in [`shared/undoManager.ts`](../src/shared/undoManager.ts); both have unit tests.
- **Quality gates (checks that must pass):** every pull request runs the checks in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml): lint, type-check, the coverage gate, the production build and the Storybook story tests.

[`SECURITY.md`](../SECURITY.md) at the repo root is the reporting policy and says what is in
scope. The rationale for each control is in the module header of the file that implements it.

---

## 3. Reporting a vulnerability

Report suspected vulnerabilities privately through a
[GitHub security advisory](https://github.com/samdhenderson/Okta-Unbound/security/advisories/new)
rather than a public issue, with reproduction steps and the affected version.
[`../SECURITY.md`](../SECURITY.md) is the full policy.
