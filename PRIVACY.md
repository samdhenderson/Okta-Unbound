# Unbound for Okta Privacy Policy

**Effective Date:** September 9, 2026
**Last Updated:** September 9, 2026

## Overview

Unbound for Okta is a Chrome extension that provides group, user, application, and
rule management tools for Okta administrators. It runs entirely inside your
browser. It does not collect, transmit, or share any data with the developer,
with an analytics service, or with any other third party. The extension makes
exactly one kind of network request, and it goes to your own Okta org.

The extension does store a meaningful amount of your org's data on your own
machine, and some of that data is personal. This policy describes exactly what,
where, for how long, and how to get rid of it.

## Data Accessed

The extension reads the following from your own Okta tenant, using your existing
signed-in browser session:

- **User profile data.** Okta's base profile attributes — login, email, second
  email, first and last name, mobile phone, primary phone, street address, city,
  state, ZIP code, country code, department, title, manager, division,
  organization, cost center, employee number, user type, locale, time zone,
  gender pronouns — plus any custom attributes your org has defined on its user
  schema. Custom attributes are read as-is, so whatever your org has put there is
  what the extension reads.
- **Account state.** User status and the created, activated, status-changed, last
  login, last updated, and password-changed timestamps.
- **Credential material is deliberately excluded.** Okta returns password and
  recovery-question fields on some responses. These are stripped at the
  validation boundary before any code sees them, and the keys `password`,
  `credentials`, `securityQuestion`, `securityQuestionAnswer`, `recoveryQuestion`
  and `recoveryAnswer` are never displayed and can never be written.
- **MFA factors.** When you run an MFA scan on a group, the extension reads each
  member's enrolled factors (type, provider, status).
- **Group data.** Group names, descriptions, types, membership lists, member
  counts, and the org's group rules including their match expressions.
- **Application data.** The org's applications, their sign-on modes and
  provisioning features, which users are assigned to an app, and which groups an
  app pushes or sources.
- **Other org configuration.** Devices, network zones, authentication policies,
  and SAML/OIDC identity providers — read when you view or export them.
- **Website content.** The extension's content script reads the Okta admin
  console page you are on to extract the XSRF session token required for API
  authentication, and to detect which entity you are viewing (the ID comes from
  the page URL, the name from the page heading).

The extension reads the Okta System Log (`/api/v1/logs`) to fill the Activity panes
on user, group and app pages and the sign-in reports built on them. System Log
events carry the actor and target of each event, IP addresses, city, state and
country, user agents, and session IDs. Those events are held in the side panel's
memory only. They are gone when the panel closes, and they
are never written to Chrome storage or IndexedDB and never exported to CSV. The
request log records each read as `/api/v1/logs?<withheld>`, so the filter, which
can carry IDs, is not stored. The one way an event leaves the panel is the **Copy
event JSON** control, which puts one whole event on your system clipboard when you
click it.

## How Data Is Used

Everything the extension reads is used to render the side panel, to compute the
analyses it offers (rule impact, membership source breakdowns, MFA coverage, org
reports), to build the CSV files you ask it to export, and to carry out the
administrative operations described in the next section. None of it is used for
any other purpose, and none of it leaves your browser except back to your own
Okta org.

## Data Written Back to Okta

The extension is not read-only. When you take an action in the panel, it writes
to your Okta org. Every write is triggered by an explicit action you take in the
UI; nothing is written in the background or on a schedule. The complete set of
writes is:

- **Group membership.** Add a user to a group, and remove a user from a group —
  individually, in bulk, and as part of a group merge or a deprovisioned-user
  cleanup.
- **User profile attributes.** Editing a user's profile writes the changed
  attributes back to Okta. This modifies real user records in your directory.
  Security-sensitive keys (password, credentials, security and recovery
  questions) are refused by the extension and cannot be written through a profile
  edit.
- **User lifecycle.** Suspend a user, unsuspend a user, trigger a password
  reset, and set a password. The password reset asks Okta to send its
  password-reset email to that user. Setting a password sends the password you
  type to Okta, or asks Okta to generate a temporary one and shows it to you once.
  The extension does not store either value.
- **Group rules.** Create a rule, change a rule's name or target groups, activate
  a rule, deactivate a rule, and delete a rule. Merging rules saves the rule you
  keep in place, then deactivates and deletes the others.

The extension does **not** create or delete groups, does **not** change
application assignments, and does **not** modify policies, network zones, or
identity providers.

## Data Storage

All storage is local to your browser. Nothing is stored on any external server.
There are two storage areas: Chrome extension storage, and four IndexedDB
databases.

### Chrome extension storage

`chrome.storage.local` holds:

- The last-selected tab, and any collections you have saved. A collection is a
  name you typed and, for each saved entity, its kind (group, user, app, rule or
  policy) and Okta ID, filed under the Okta org it came from. A user's display
  name is stored only if you left **Remember display names** on when you saved;
  no name is stored for groups, apps, rules or policies, and no email, status,
  profile or member list is stored either way. Each org holds at most 20
  collections of at most 2,000 entries each, and a save over either limit is
  refused rather than truncated.
- Two true/false flags: whether the panel's first-run intro has played, and
  whether you have answered Home's invitation to the user guide.
- **The working set** — the entities you pinned or recently viewed on the Home
  tab, scoped per Okta org. Each entry is an ID, a display name, and a timestamp.
  No email, no status, no profile, no member lists.
- **Per-tab UI state:** the Rules tab's search text, filters and sort order, and
  the list of group rules it last loaded, including their match expressions, with
  a 30-minute lifetime.
- **The action history** — the 50 most recent runs of mutating actions you
  performed, with at most 100 entries in one run and 200 entries in all. Each
  entry records the affected user's ID, **email address**, and display name, the
  group ID and name, and, for a profile edit, the **previous and new value of
  every attribute changed**, so the edit can be undone. Those values are tenant
  personal data held in plaintext. The capture is deliberately bounded: values
  longer than 1,024 characters are dropped entirely rather than truncated, and at
  most 25 attributes per edit are captured. For a rule condition edit, the entry
  records the rule's ID and, before and after the edit, its name, target group
  IDs, and full **match expression** — tenant configuration that can name
  attribute values such as a department. A bulk profile edit is captured more
  tightly: it covers at most 100 users, records each user's ID and previous value
  with no name or email, and drops values longer than 256 characters. A rule
  merge records each deleted rule's ID, name, target group IDs and match
  expression. A run also keeps its
  outcome: whether it finished, how many items it covered and completed, and
  for up to 100 items that were not completed, the Okta IDs involved and a
  reason code. No name or email is kept in the outcome.
- **The API request log** — the newest 50 batches of Okta requests the extension
  made, with the reason for each batch. Endpoint strings are redacted before
  being written, because a search or filter query you typed can carry personal
  data. The rule builder's preview search is logged as its path only
  (`/api/v1/users?<withheld>`): its query is built from the condition values you
  typed, so it is never written, on any page of the search.

`chrome.storage.session` holds one derived rate-limit threshold per org. It is
discarded when the browser session ends.

`chrome.storage.sync` holds only the extension version and one default setting
(the delay between operations), written once at install. No org data is ever placed in synced storage.

### IndexedDB

The extension maintains four IndexedDB databases:

**1. `okta-unbound-audit` — the operation audit trail.** One record for
each of these operations the extension performs: remove deprovisioned users from a
group, export, activate rule, deactivate rule, edit a rule's target groups, merge rules,
edit a rule's condition, create a rule. No other operation writes to it. Adding or
removing group members from a selection, for example, is recorded in the action
history above and not here. Each record holds the action, the group
ID and name, the **email address of the admin who performed it**, the result, the
list of affected user **IDs** (not their emails), counts, timing, the number of
API requests made, and any error messages Okta returned. Affected users are
recorded by Okta ID to minimise the personal data retained; the acting admin is
recorded by email so the trail can name who did what. An audit record has no field
for a rule's match expression; the before/after expression of a condition edit
lives only in the action history above. The error messages are Okta's own
error summaries, stored as Okta returned them.

**2. `okta-unbound-snapshot` — the org inventory.** This is the largest store and
deserves to be described plainly. The extension maintains a local inventory of
your Okta org so the panel can answer questions without re-querying Okta every
time. It holds:

- every **group** in the org — name, description, type, member count, and source
  application;
- every **application** in the org, with its status and provisioning features;
- every **group rule** in the org, including its match expression;
- every **application-to-group assignment**.

It **does not** hold user records, and it **does not** hold group membership
lists — the largest and most personal collection in an org is deliberately not
persisted to disk.

Every row is keyed by the **Okta origin** it came from (for example
`https://yourcompany.okta.com`). If you administer more than one org, each org's
inventory is stored separately and only the org you are currently connected to is
read. A background process refreshes the inventory roughly every 15 minutes while
an Okta tab is open, and re-derives application-to-group assignments at most once
every 6 hours; refreshes replace and prune rather than accumulate, so entities
deleted in Okta are removed locally on the next full pass. The inventory has **no
expiry** — it persists until you remove the extension. It is never uploaded,
never synced across your Chrome profiles, and never transmitted anywhere.

**3. `okta-unbound-export` — export presets.** The column selections you save on
the Export tab: a preset name, the enabled column IDs, and, if you saved one, the
filter expression you typed. A filter expression is text you wrote and can
contain a name or an email address, which is why it is saved only inside an
explicit, individually deletable preset. The separate "last used columns" record
holds column IDs only and never a filter.

**4. `okta-unbound-profile-display` — profile layout preferences.** One record per
Okta org describing how you want user profiles laid out: your category names,
attribute ordering, which attributes are hidden, and display toggles. It stores
attribute **names**, never attribute **values**.

### Data held only in memory

Group member lists, individual user records, MFA factor scans, and search results
that the panel's tabs read are held in an in-memory cache for the life of the
side-panel session only, capped at 500 entries with a 5-minute freshness window.
They are never written to disk and are gone when the panel closes. The org's
group rules sit in the same cache, and they are also written to disk in the two
places described above: the Rules tab's state and the org inventory. The rule
builder's preview and its group scope do not use this cache; the two paragraphs
below say where their users are held.

When no search can narrow a rule condition, the rule builder offers **Preview
within a group**. You pick a group; the extension first reads that group's member
count, and when you press the read it reads the group's members into the side
panel's memory and checks each one against the condition. For a group of 10,000
members or fewer it holds each member's full profile, plus their id, status and
account dates (created, activated, last login and similar). For a larger group,
or one whose member count Okta does not report, it holds only their id, status,
account dates, login, email and name, plus the profile attributes the condition
reads. It never holds credentials, the `managedBy` field, or Okta's links and
embedded objects. It refuses groups of more than 100,000 members. Each group is
read once while the builder is open and reused after that. Those members are held
only by the open rule builder. They are not put in the cache above, not written
to Chrome storage, IndexedDB or any log, and are discarded when you close the
builder, when you switch to a different Okta org, or when the panel closes; a
read in progress stops when you switch to another tab of the panel. Like every request, the
read appears in the request log as its endpoint with identifiers redacted, and no
user data.

The rule builder's **preview** searches your org for the users a condition could
match, using the values you typed into the condition (a department, an email
address), or reads the rosters of the groups the condition names. For a
condition that names groups by name, the extension is built to also search your
org's groups for those names and read the members of at most 50 groups per name;
that search is switched off until a check on a live Okta org confirms it finds
every kind of group. Both searches appear in the request log as their path only,
with the query withheld, on every page, so the values you typed are not stored. The users the search or the rosters
return (identity, status and profile) are held only by the open rule builder.
They are not put in the cache above, not written to Chrome storage, IndexedDB or
any log, and are discarded when you change the condition text, when you close the
builder, when you switch to a different Okta org, or when the panel closes. The
builder's checks on a condition read those users, and their messages can show
attribute values from them on screen — for example, the other spellings of a
department that differ only in case, each cut to 60 characters. Those messages
are shown on screen only: they are never stored, logged, or exported.

## Data Transmission

The extension communicates only with your own Okta org domain — for example
`yourcompany.okta.com`, `yourcompany.oktapreview.com`, or
`yourcompany.okta-emea.com` — using your existing authenticated browser session.
There is exactly one network call site in the entire extension. It lives in the
content script, it rejects any endpoint that is not a same-origin path on the
Okta page you are on, and it permits only the HTTP methods GET, POST, PUT, PATCH
and DELETE.

The XSRF token is read fresh from the page's DOM at the moment each request is
sent. It is never stored, never passed between extension components, and never
logged.

No data is sent to any other domain, server, or third party. The extension
contains no analytics, no telemetry, no crash reporting, and no remote
configuration, and its content security policy forbids loading any remote script.

## Data Export

Exports are always CSV, and always require an explicit click. Nothing downloads
automatically.

The Export tab can produce CSV files for: users, groups, group memberships, group
rules, applications, application users, application groups, devices,
authentication policies, network zones, identity providers, and three org
cleanup reports. Outside the Export tab you can also export the filtered groups
list, a selection of groups (optionally with their member lists as a second
file), a group comparison result, and the results of a run.

Every cell written to a CSV is escaped per RFC 4180 and guarded against
spreadsheet formula injection.

The panel also offers explicit **copy to clipboard** controls — a group's member
list, a profile attribute breakdown, an entity ID, and one System Log event as
JSON. These place data on your system clipboard when you
click them.

Exported files and clipboard contents are on your machine and under your control;
the extension does not transmit them anywhere.

## Data Sharing

This extension does not sell, transfer, or share any data with third parties for
any purpose.

## Data Retention

Retention differs per store. What is actually true today:

| Data                                         | Retained                                                            |
| -------------------------------------------- | ------------------------------------------------------------------- |
| In-memory cache of what the tabs read        | 5 minutes, and gone when the side panel closes                      |
| Per-tab UI state (including the Rules list)  | 30 minutes; expired entries pruned hourly                           |
| Recently-viewed entities (working set)       | 14 days                                                             |
| Pinned entities (working set)                | Until you unpin them                                                |
| Saved collections, last-selected tab, flags  | Until you delete them                                               |
| Action history (with profile values)         | Newest 50 runs, 200 entries at most; older runs evicted             |
| API request log                              | Newest 50 batches; older batches evicted                            |
| Audit trail (IndexedDB)                      | 90 days; pruned by a daily background task                          |
| Org inventory snapshot (IndexedDB)           | Indefinitely, refreshed in place                                    |
| Export presets (IndexedDB)                   | Until you delete them                                               |
| Profile layout preferences (IndexedDB)       | Until you reset them                                                |
| In-memory caches (members, users, MFA scans) | Until the side panel closes                                         |
| Rule builder group scope (memory only)       | Until the builder closes or the org changes                         |
| Rule builder preview users (memory only)     | Until the condition changes, the builder closes, or the org changes |

An earlier version of this policy stated a blanket 24-hour expiry for locally
cached data. That was not accurate, and the table above replaces it.

### Clearing data

The controls available inside the extension are:

- **Clear History** in the audit view — deletes the action history (including
  captured profile values) and the API request log immediately.
- **Delete** on an export preset — deletes that preset.
- **Reset to default** in the profile display settings — deletes that org's
  layout preferences.
- **Unpin / Forget** on a Home tab entry — removes that working-set entry.
- **Delete collection** — removes a saved collection.

There is currently no in-app control that clears the IndexedDB audit trail or the
org inventory snapshot, and no single "delete everything" button. The audit trail
ages out at 90 days on its own; the org inventory does not age out. Data from an
org you previously connected to remains stored under that org's origin key.

**Removing the extension deletes all of it.** Uninstalling Unbound for Okta causes
Chrome to delete the extension's Chrome storage and all four of its IndexedDB
databases. That is the reliable way to remove everything the extension has stored.

## Permissions

The extension requests these Chrome permissions:

- **Host access to `*.okta.com`, `*.oktapreview.com`, `*.okta-emea.com`** and
  **`activeTab`** — to read the Okta admin page you are on and to make API calls
  to your org. No other host is requested, and none can be reached.
- **`scripting`** — solely to re-inject the extension's own content script into
  already-open Okta tabs after the extension is installed or updated, so you do
  not have to reload each tab manually. The files and target pages are read back
  from the extension's own manifest, so injection can never reach beyond the Okta
  pages already listed above, and no other code is ever injected.
- **`storage`** — for the local storage described above.
- **`sidePanel`** — to present the extension's interface.
- **`alarms`** — for three background maintenance tasks: pruning the audit trail
  daily, pruning expired tab state hourly, and refreshing the org inventory.
- **`contextMenus`** — for the right-click "Open Unbound for Okta" entry.
- **`notifications`** — for a single message shown when you click the extension
  icon while not on an Okta page.

## Changes to This Policy

Any changes to this privacy policy will be reflected in this document with an
updated "Last Updated" date.

## Contact

For questions or concerns about this privacy policy, please open an issue at:
https://github.com/samdhenderson/Okta-Unbound/issues
