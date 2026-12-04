# Feature register

What exists in the app today, feature by feature, including features that are
disabled, withheld or half-built. This is the as-built record;
[features-plan.md](./features-plan.md) stays the backlog of what to build. Every
entry was read against the code on the date in its first **Changes** line; a
`D-NNN` or `I-NNN` in a **Gap** is the item in `DEBT.md` or `IMPROVEMENTS.md`
that owns the fix.

## Statuses

- **Shipped**: works as intended.
- **Needs refinement**: works, with a known rough edge or a doc or label mismatch.
- **Half-finished**: part of the feature is missing or leads nowhere.
- **Withheld**: built, deliberately not offered yet.
- **Disabled**: flagged off in the build.

## Keeping it current

When a feature's behaviour changes, add a dated line under its **Changes** and
update **Status** in both the entry and the index. One line each; keep it brief.
Disabled and Withheld entries live only under **Disabled and withheld**; move an
entry in or out of that section when its status changes. A new feature gets an
index row and an entry in its area. A change to a feature's status or behaviour
also updates the task rows on Home that lead to it, per
[home-feature-list.md](./home-feature-list.md). An entry is a feature, something
the app can do; a task is something an admin wants done, a row on Home, and one
feature can serve several tasks.

`node scripts/check-features-register.mjs` checks the register: index and entries
match, statuses agree and are one of the five, every entry has its fields, every
**Code** path exists, and Disabled and Withheld entries sit in the right section.
It is not wired into `package.json`, CI or a hook; run it by hand.

## Index

| Feature                                                            | Area                     | Status           | Needs                                        |
| ------------------------------------------------------------------ | ------------------------ | ---------------- | -------------------------------------------- |
| [Paste an id](#paste-an-id)                                        | Home                     | Needs refinement | Name search failure state                    |
| [Pin](#pin)                                                        | Home                     | Needs refinement | Pins without a tab                           |
| [Tasks by kind](#tasks-by-kind)                                    | Home                     | Needs refinement | Entry points for one-press-short rows        |
| [Use the Okta tab's page on Home](#use-the-okta-tabs-page-on-home) | Home                     | Needs refinement | App pages; "Unknown" names                   |
| [A person's activity](#a-persons-activity)                         | Users                    | Needs refinement | Real-org check of the pictures               |
| [A person's apps](#a-persons-apps)                                 | Users                    | Shipped          | None                                         |
| [Add a person to a group](#add-a-person-to-a-group)                | Users                    | Shipped          | None                                         |
| [Check a rule against a person](#check-a-rule-against-a-person)    | Users                    | Shipped          | None                                         |
| [Check group membership](#check-group-membership)                  | Users                    | Shipped          | None                                         |
| [Compare two users page](#compare-two-users-page)                  | Users                    | Shipped          | None                                         |
| [Confirm a membership with Okta](#confirm-a-membership-with-okta)  | Users                    | Shipped          | None                                         |
| [Customize the profile display](#customize-the-profile-display)    | Users                    | Shipped          | None                                         |
| [Edit a profile](#edit-a-profile)                                  | Users                    | Shipped          | None                                         |
| [Fields your rules read](#fields-your-rules-read)                  | Users                    | Shipped          | None                                         |
| [Find a user](#find-a-user)                                        | Users                    | Shipped          | None                                         |
| [Group membership sources](#group-membership-sources)              | Users                    | Shipped          | None                                         |
| [Preview a profile change](#preview-a-profile-change)              | Users                    | Shipped          | None                                         |
| [Set a password](#set-a-password)                                  | Users                    | Shipped          | None                                         |
| [Refused or locked out today](#refused-or-locked-out-today)        | Users                    | Needs refinement | Real-org volume check; narrow to a group     |
| [Suspend and unsuspend](#suspend-and-unsuspend)                    | Users                    | Shipped          | None                                         |
| [Act on ticked members](#act-on-ticked-members)                    | Groups                   | Shipped          | None                                         |
| [Add members from a pasted list](#add-members-from-a-pasted-list)  | Groups                   | Shipped          | None                                         |
| [Bulk-edit filtered members](#bulk-edit-filtered-members)          | Groups                   | Shipped          | None                                         |
| [Compare groups](#compare-groups)                                  | Groups                   | Needs refinement | Guide promise; counts only                   |
| [Copy the member list](#copy-the-member-list)                      | Groups                   | Shipped          | None                                         |
| [Dormant members](#dormant-members)                                | Groups                   | Shipped          | None                                         |
| [Find a group](#find-a-group)                                      | Groups                   | Shipped          | None                                         |
| [Group changes](#group-changes)                                    | Groups                   | Needs refinement | Real-org check of the pictures               |
| [Group breakdown](#group-breakdown)                                | Groups                   | Shipped          | None                                         |
| [Group members](#group-members)                                    | Groups                   | Shipped          | None                                         |
| [Member sources](#member-sources)                                  | Groups                   | Shipped          | None                                         |
| [MFA coverage](#mfa-coverage)                                      | Groups                   | Shipped          | None                                         |
| [Remove a member](#remove-a-member)                                | Groups                   | Shipped          | None                                         |
| [Remove deprovisioned members](#remove-deprovisioned-members)      | Groups                   | Shipped          | None                                         |
| [Rules around a group](#rules-around-a-group)                      | Groups                   | Shipped          | None                                         |
| [What a group grants](#what-a-group-grants)                        | Groups                   | Shipped          | None                                         |
| [App page](#app-page)                                              | Apps                     | Half-finished    | Verbs; export entry; Check user              |
| [Assignments a group could hold](#assignments-a-group-could-hold)  | Apps                     | Shipped          | None                                         |
| [Find an app](#find-an-app)                                        | Apps                     | Shipped          | None                                         |
| [Follow the Okta tab to an app](#follow-the-okta-tab-to-an-app)    | Apps                     | Half-finished    | App page detection                           |
| [Who changed an app](#who-changed-an-app)                          | Apps                     | Needs refinement | Real-org check of has vs uses                |
| [Who gets an app](#who-gets-an-app)                                | Apps                     | Shipped          | None                                         |
| [Build a group rule](#build-a-group-rule)                          | Rules                    | Needs refinement | Existing rule condition is draft only        |
| [Change a rule's target groups](#change-a-rules-target-groups)     | Rules                    | Shipped          | None                                         |
| [Check a user against a rule](#check-a-user-against-a-rule)        | Rules                    | Shipped          | None                                         |
| [Find a rule](#find-a-rule)                                        | Rules                    | Shipped          | None                                         |
| [Find duplicate rules](#find-duplicate-rules)                      | Rules                    | Shipped          | None                                         |
| [Members a rule alone holds](#members-a-rule-alone-holds)          | Rules                    | Needs refinement | Button label                                 |
| [Read a rule](#read-a-rule)                                        | Rules                    | Shipped          | None                                         |
| [Rule preview: who would leave](#rule-preview-who-would-leave)     | Rules                    | Withheld         | Verify Okta removal timing                   |
| [Save a changed rule condition](#save-a-changed-rule-condition)    | Rules                    | Withheld         | Verify Okta PUT behaviour                    |
| [Turn a rule on or off](#turn-a-rule-on-or-off)                    | Rules                    | Shipped          | None                                         |
| [Withheld group-name previews](#withheld-group-name-previews)      | Rules                    | Withheld         | Verify Okta group search                     |
| [Draft a sign-in expression](#draft-a-sign-in-expression)          | Policies                 | Shipped          | None                                         |
| [Find a policy](#find-a-policy)                                    | Policies                 | Shipped          | None                                         |
| [Read policy expressions](#read-policy-expressions)                | Policies                 | Needs refinement | Other rule conditions not shown              |
| [App assignment exports](#app-assignment-exports)                  | Export                   | Needs refinement | Not offered from the app page                |
| [Export anything](#export-anything)                                | Export                   | Shipped          | None                                         |
| [Export group members](#export-group-members)                      | Export                   | Shipped          | None                                         |
| [Export ticked users or groups](#export-ticked-users-or-groups)    | Export                   | Shipped          | None                                         |
| [Filter an export](#filter-an-export)                              | Export                   | Needs refinement | Last sign-in filter                          |
| [No-request reports](#no-request-reports)                          | Export                   | Shipped          | None                                         |
| [Audit trail](#audit-trail)                                        | History                  | Withheld         | Decide: viewer or retire (D-211)             |
| [History and undo](#history-and-undo)                              | History                  | Needs refinement | Page title; undo coverage; audit-only writes |
| [Request log](#request-log)                                        | History                  | Shipped          | None                                         |
| [Bulk actions](#bulk-actions)                                      | Selection                | Shipped          | None                                         |
| [Run results](#run-results)                                        | Selection                | Shipped          | None                                         |
| [Saved collections](#saved-collections)                            | Selection                | Shipped          | None                                         |
| [Select apps and policies](#select-apps-and-policies)              | Selection                | Half-finished    | A verb or export for apps and policies       |
| [Selection reports](#selection-reports)                            | Selection                | Shipped          | None                                         |
| [Tick rows into a selection](#tick-rows-into-a-selection)          | Selection                | Shipped          | None                                         |
| [Turn a selection into another](#turn-a-selection-into-another)    | Selection                | Shipped          | None                                         |
| [Activity bar](#activity-bar)                                      | Panel top and navigation | Shipped          | None                                         |
| [API Explorer](#api-explorer)                                      | Panel top and navigation | Disabled         | Flip `explorer` to ship                      |
| [Connection status](#connection-status)                            | Panel top and navigation | Shipped          | None                                         |
| [Go back](#go-back)                                                | Panel top and navigation | Shipped          | None                                         |
| [Jump anywhere](#jump-anywhere)                                    | Panel top and navigation | Shipped          | None                                         |
| [Jump back](#jump-back)                                            | Panel top and navigation | Shipped          | None                                         |
| [Open in Okta and copy link](#open-in-okta-and-copy-link)          | Panel top and navigation | Shipped          | None                                         |
| [Open the Okta tab's page here](#open-the-okta-tabs-page-here)     | Panel top and navigation | Shipped          | None                                         |
| [Refresh a page](#refresh-a-page)                                  | Panel top and navigation | Shipped          | None                                         |
| [SAML tracer](#saml-tracer)                                        | Panel top and navigation | Disabled         | Flip `samlTracer`; needs the Explorer        |
| [Search from the menu](#search-from-the-menu)                      | Panel top and navigation | Needs refinement | Failed search reads as no match              |
| [First-run welcome](#first-run-welcome)                            | Guide                    | Shipped          | None                                         |
| [User guide](#user-guide)                                          | Guide                    | Needs refinement | Stale status notes; comparison promise       |

## Home

### Paste an id

**Status:** Needs refinement
**Where:** Home tab, search box at the top, while the panel can reach Okta

**What it does**

- Paste an id from a ticket (group, user, app or rule) and land on it.
- Type three or more characters of a name to search groups and users.
- With no Okta tab, the session signed out or the tab not answering, the search is not drawn, and a query typed before the session ended is cleared with it.

**Gaps**

- A name search that fails (401, 403, 429) reads "Nothing matched" (D-213).

**Code:** `src/sidepanel/components/home/JumpBar.tsx`, `src/sidepanel/hooks/useJumpResolver.ts`
**Changes**

- 2026-11-27: register created.
- 2026-11-28: the placeholder reads "Search by name, email or id, or choose a task below"; the field's name, "Search groups and users by name or email, or paste an id", states what a name search covers.
- 2026-11-30: the search is not drawn while Home cannot reach Okta; focus it held moves to the selected kind (D-212).

### Pin

**Status:** Needs refinement
**Where:** Menu, Pin to working set; Home tab, Pinned

**What it does**

- Pin the user, group, app or rule page you have open from the Menu. The Menu is the one place to pin.
- See your pins listed on Home; open one, or unpin it and take the unpin back.

**Gaps**

- With no Okta tab, Home shows no pins, because pins are stored per org origin (D-215).

**Code:** `src/sidepanel/hooks/useWorkingSet.ts`, `src/sidepanel/components/home/pinned/PinnedCard.tsx`, `src/shared/storage/workingSetStore.ts`
**Changes**

- 2026-11-27: register created.
- 2026-11-28: the concierge's Pin card is retired with the concierge; pins of a kind are offered in that kind's task chooser.
- 2026-11-30: Home stays without a pin control by decision; the Menu is where pinning happens and Home lists the pins (D-216).

### Tasks by kind

**Status:** Needs refinement
**Where:** Home tab, under the search box (Spine)

**What it does**

- List the tasks an admin can get done, by kind: Users, Groups, Apps, Rules and Policies down the left edge, the chosen kind's tasks beside them. Each task row leads to the feature that does it, the most direct one where several could.
- Open the page, pane or check that answers a task in one press.
- Ask which entity a task is about, when nothing answers it yet: the Okta tab's page first, then pins of that kind, then a search.
- Say under the list that nothing changes in Okta until a confirm on the page a task opens.

**Gaps**

- Several tasks land one press short, and say which press in their second line, until their page takes a pane or a check from a link: Check group, Check user, Check rule, Edit groups, Preview impact, Activity, Profiles, MFA coverage, Draft a change.
- Tasks whose destination has no entry point are left out: Export, History and Undo, the Rules list's duplicates, member sources by rule.
- A chooser's group or user search that fails resolves empty, and reads "The search returned no groups" rather than naming the failure (D-213).

**Code:** `src/sidepanel/components/home/spine/taskRegistry.ts`, `src/sidepanel/components/home/spine/TaskSpine.tsx`, `src/sidepanel/components/home/spine/KindChooser.tsx`, `src/sidepanel/hooks/useHomeTasks.ts`
**Changes**

- 2026-11-28: added; replaces the Home concierge's greeting and three questions, retired.
- 2026-12-02: Home's Ask card is retired and its code deleted. Compare two users opens a user page for Compare (with a user in use, a chooser for the second user opens Compare with both); Gain insight into group makeup opens the group's Insights pane. Rows with no destination outside Ask are gone: Check app access (the user's Apps pane is View apps and their sources), Find users by attribute, Compare two users on an app (it never scoped to an app) and Draft a rule from a description (Build a group rule covers it). Earlier questions went with the card. The two outcomes no page answers yet are in `features-plan.md`.
- 2026-12-03: Compare two users asks for both users in place — the row's chooser asks for the first, then, under the same row, for the second (never offering the first again) — and opens Compare with both. The chooser can now ask for two picks.
- 2026-12-03: every row lands on the feature itself. Two-entity tasks ask for both in the row's chooser (Check group membership, Check a user against a rule, Check a user's membership, Check a rule against a user); page verbs open already under way (Edit groups, Preview impact, the Profiles scan); View app changes opens Activity; MFA coverage opens at the scan's confirm. A chooser note states what a press reads. No row says "Then press".
- 2026-12-03: Users gains "Find who was refused or locked out today", ranked last with the other evidence row (View a user's activity). It lands on the report's one read, and is not listed while a person is in use on Users, where every row is about that person.
- 2026-12-04: "Find who was refused or locked out today" lands on the report's own page on Users, no longer under the search results; the row's wording is unchanged.

### Use the Okta tab's page on Home

**Status:** Needs refinement
**Where:** Home tab, the chip at the foot of Spine's kinds

**What it does**

- Offer the user or group the Okta tab is on; nothing is read until Use here.
- Use here makes it Home's subject: every task of its kind takes its name, and the other kinds lift the tasks that involve it under "With" its name. A group's member count is read once, so its roster tasks state their exact cost.
- Open page, Stop using, and Use instead once the Okta tab moves to another user or group. Closing the Okta tab or changing org releases it.

**Gaps**

- A real app page is not detected, so no app is offered (D-214).
- A page name the content script could not read is offered as "Unknown" (D-218).

**Code:** `src/sidepanel/hooks/useHomeSubject.ts`, `src/sidepanel/components/home/spine/SubjectFoot.tsx`, `src/sidepanel/components/home/spine/SubjectPopover.tsx`
**Changes**

- 2026-11-28: added; the group member count read moved from every group page to Use here.

## Users

### A person's activity

**Status:** Needs refinement
**Where:** Users tab, user page, Activity pane

**What it does**

- See what was done to a person — groups, apps, status, account, factors — and who or what did it: a person, the person themself, a group rule, Okta Workflows, an API token, Okta, or this panel.
- See their sign-ins, the apps they opened and when, and lockouts.
- See everything they did, to anyone (Done by).
- Select any mark or cluster on the picture to read its events in place; the list marks the row holding it, a row pointed at rings its mark, and opening a row selects it on the picture. Show in list, Show on picture and Only this day in the list move between the two on request.
- Open everything by one actor, in one request, or in one session, over a preset or an exact window.
- Opens on every event in the chosen range and kind, up to 3 pages (3,000 events), read as one walk drawn page by page and stoppable from the activity bar; past that, Read 3 more pages goes on from where it stopped. Choosing a kind reads again, asking Okta for that kind alone.
- About opens on access rewind, with the latest group or app change selected: around it, the groups and apps the person had just before and just after, each marked against today, each one press from its page and tickable into the selection; withheld when today's list has not loaded, the changes do not reach back, or the two disagree. Before the latest change shows what a deactivated person had.
- About's Latest group removals selects the newest run of group removals, every removed group marked Removed here, ready to select for Add to groups.
- Sign-ins opens on devices and sign-ins on one clock: background clients as stretches of check-ins with where from, each day of check-ins read on request, and "two places within minutes" stated as a finding.
- Done by opens on what the person changed, and lists the people, groups, apps, and rules, policies and settings it named, what the selected mark names first: each opens its page, and people, groups and apps tick into the selection. A group carries its member count from the org snapshot, and the apps it grants today, one read on request, each opening its page.

**Code:** `src/sidepanel/components/users/UserActivityPane.tsx`, `src/sidepanel/components/entityActivity/EntityActivitySection.tsx`, `src/sidepanel/activity/actorAttribution.ts`
**Changes**

- 2026-12-03: added. Session-only: events are held in memory and discarded with the panel. Needs refinement until the Workflows chip is checked against a real Workflows event.
- 2026-12-03: each view opens on a picture: access rewind (About), devices and sign-ins (Sign-ins), what it reached (Done by). Background check-ins are left out of the main read and read a day at a time. Needs refinement until the pictures are checked in a real org.
- 2026-12-04: the picture selects a stop (a mark, or marks too close to tell apart) and reads it under the plot; picture and list follow each other. The timeline toggle is gone wherever a picture is drawn. About's lists are history lists: openable, tickable rows marked then and today. Done by, Sign-ins, a group's and an app's readouts are unchanged apart from following the selection.
- 2026-12-04: Done by's readout became history lists (People, Groups, Apps, Rules, policies and settings), openable and tickable, with Named here for what the selected mark names.
- 2026-12-04: opens on the range and kind the controls name, up to 3 pages, instead of one page; Read 3 more pages replaces Show older events and Read the rest of the window; a kind is asked of Okta. ADR 0032.

### A person's apps

**Status:** Shipped
**Where:** Users tab, user page, Apps pane

**What it does**

- See every app a person can open.
- See the group that grants each one.

**Code:** `src/sidepanel/components/users/UserAppsList.tsx`, `src/sidepanel/components/users/appSourceSummary.ts`
**Changes**

- 2026-11-27: register created.

### Add a person to a group

**Status:** Shipped
**Where:** Users tab, user page, Add group

**What it does**

- Search for a group and add the person after a confirm.
- History records the add; it cannot be undone from there.

**Code:** `src/sidepanel/components/users/AddToGroupModal.tsx`, `src/sidepanel/hooks/useAddToGroup.ts`
**Changes**

- 2026-11-27: register created.

### Check a rule against a person

**Status:** Shipped
**Where:** Users tab, user page, Check rule

**What it does**

- See whether a rule would pick a person up.
- Costs no requests.

**Code:** `src/sidepanel/components/qualification/RuleUserReport.tsx`, `src/sidepanel/components/qualification/RulePickerModal.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-12-03: Home's Check a user against a rule picks the user and the rule and opens this check.

### Check group membership

**Status:** Shipped
**Where:** Users tab, user page, Check group

**What it does**

- See why a person is in a group, or not.

**Code:** `src/sidepanel/components/users/UserQualificationSurface.tsx`, `src/sidepanel/components/qualification/GroupUserReport.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-12-03: a check forwarded without the group's type (Home picks a group by name) reads the group once, by id, before assessing; the section says it is reading, or why it could not check (no such group, read failed, type not reported). Home's rows open the check with both user and group chosen.

### Compare two users page

**Status:** Shipped
**Where:** Users tab, user page, Compare; Home tab, the Users task Compare two users

**What it does**

- See the groups and apps one has and the other does not.
- See why each difference exists and what would fix it.
- Add a missing group from the list.

**Code:** `src/sidepanel/components/users/UserComparisonView.tsx`, `src/sidepanel/components/users/comparison/ComparisonDiffTab.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-12-02: Home's Compare two users task leads here, in place of the retired Ask card; with a user in use, the second user is picked in the row's chooser.
- 2026-12-03: with no user in use, Home's row asks for both users and opens Compare with both, so the task no longer stops one press short.

### Confirm a membership with Okta

**Status:** Shipped
**Where:** Users tab, user page, Groups pane, inside a row

**What it does**

- Ask Okta for its own answer about one membership, one request per press.

**Code:** `src/sidepanel/components/users/GroupMembershipsListProof.tsx`
**Changes**

- 2026-11-27: register created.

### Customize the profile display

**Status:** Shipped
**Where:** Users tab, user page, Profile pane, gear

**What it does**

- Choose which profile attributes show and in what order.

**Code:** `src/sidepanel/components/users/ProfileDisplayEditor.tsx`, `src/shared/storage/profileDisplayStore.ts`
**Changes**

- 2026-11-27: register created.

### Edit a profile

**Status:** Shipped
**Where:** Users tab, user page, Profile pane, Edit

**What it does**

- Change profile attributes and save them after a confirm.
- Take the change back from History.

**Code:** `src/sidepanel/components/users/UserProfilePane.tsx`, `src/sidepanel/components/users/ProfileSaveModal.tsx`
**Changes**

- 2026-11-27: register created.

### Fields your rules read

**Status:** Shipped
**Where:** Users tab, user page, Profile pane

**What it does**

- See which of a person's profile fields your rules depend on.

**Code:** `src/sidepanel/components/users/profileRuleReads.ts`, `src/sidepanel/components/users/UserProfileAttributeList.tsx`
**Changes**

- 2026-11-27: register created.

### Find a user

**Status:** Shipped
**Where:** Users tab

**What it does**

- Search by name, login or email (two or more characters).
- Open a person from the results.

**Code:** `src/sidepanel/components/users/UserSearchBar.tsx`, `src/sidepanel/components/users/UserSearchResults.tsx`
**Changes**

- 2026-11-27: register created.

### Group membership sources

**Status:** Shipped
**Where:** Users tab, user page, Groups pane

**What it does**

- See what put a person in each group: a rule, a direct add, or an app.

**Code:** `src/sidepanel/components/users/GroupMembershipsList.tsx`, `src/sidepanel/components/users/membershipVerdict.ts`
**Changes**

- 2026-11-27: register created.

### Preview a profile change

**Status:** Shipped
**Where:** Users tab, user page, Profile pane, saving an edit

**What it does**

- See which groups a person would gain or lose before you save.
- Costs no requests.

**Code:** `src/sidepanel/components/users/BlastRadiusReport.tsx`, `src/sidepanel/hooks/useBlastRadius.ts`
**Changes**

- 2026-11-27: register created.

### Set a password

**Status:** Shipped
**Where:** Users tab, user page, More

**What it does**

- Send a reset email.
- Set a password you choose.
- Set a one-time password.

**Code:** `src/sidepanel/components/users/passwordModes.ts`, `src/sidepanel/components/users/PasswordChangeFields.tsx`
**Changes**

- 2026-11-27: register created.

### Refused or locked out today

**Status:** Needs refinement
**Where:** Users tab, its own page: the search strip's **View refusals and lockouts**

**What it does**

- Find who was refused or locked out today, org-wide: people refused at sign-in or MFA, or locked out, counted as people per fifteen minutes.
- State what two or more of them share: an address, a reason, a device, or a password changed in the hour before their first refusal — never a cause.
- Open each person's Activity in one press.
- Read on request, one page at a time back to midnight, each read's cost stated; held in memory only.

**Code:** `src/sidepanel/components/entityActivity/trouble/SignInTroubleReport.tsx`, `src/sidepanel/components/users/UsersReportRung.tsx`, `src/sidepanel/hooks/useUsersReportRung.ts`, `src/sidepanel/activity/digest/trouble.ts`
**Changes**

- 2026-12-03: added, with Home's "Find who was refused or locked out today". Needs refinement until one day's volume is checked in a real org, and narrowing to a group's members is built.
- 2026-12-04: moved from under the search results to a page of its own on the Users view stack, opened by the search strip's **View refusals and lockouts**; the search box moved into that strip, as on the other list tabs. Home's row lands on the page, one level under the search. What the report read is kept only while its page is open: going back to the search drops it.

### Suspend and unsuspend

**Status:** Shipped
**Where:** Users tab, user page, More

**What it does**

- Suspend an active person or unsuspend a suspended one, after a confirm.

**Code:** `src/sidepanel/components/users/UserLifecycleActions.tsx`, `src/sidepanel/hooks/useUserLifecycleActions.ts`
**Changes**

- 2026-11-27: register created.

## Groups

### Act on ticked members

**Status:** Shipped
**Where:** Groups tab, group page, Members pane, Select

**What it does**

- Tick members, then set an attribute on them.
- Remove them from that group, behind More.

**Code:** `src/sidepanel/components/groups/detail/groupSelectionBar.ts`, `src/sidepanel/components/groups/detail/GroupRemoveTicked.tsx`
**Changes**

- 2026-11-27: register created.

### Add members from a pasted list

**Status:** Shipped
**Where:** Groups tab, group page, Add

**What it does**

- Search for a person and add them, or paste up to 200 logins or emails.
- See who was not found before anything is added.

**Code:** `src/sidepanel/components/groups/detail/AddGroupMemberModal.tsx`, `src/sidepanel/hooks/bulkTargets.ts`
**Changes**

- 2026-11-27: register created.

### Bulk-edit filtered members

**Status:** Shipped
**Where:** Groups tab, group page, More

**What it does**

- Set one attribute on up to 100 members you filtered.
- See every change before it is written.

**Code:** `src/sidepanel/components/groups/detail/useGroupCohortVerb.ts`, `src/shared/undoManager.ts`
**Changes**

- 2026-11-27: register created.

### Compare groups

**Status:** Needs refinement
**Where:** Groups tab, Compare on the list (tick 2 to 5) or on a group page

**What it does**

- Compare two to five groups and see each group's unique and shared member counts.
- See the pairwise overlap for three or more groups.
- Download the result as CSV.

**Gaps**

- The guide's Groups chapter says the comparison shows "which rules explain the difference"; the page shows counts only (`src/guide/chapters/groups.tsx`).

**Code:** `src/sidepanel/components/groups/compare/GroupComparisonView.tsx`, `src/sidepanel/components/groups/compare/GroupComparisonResults.tsx`
**Changes**

- 2026-11-27: register created.

### Copy the member list

**Status:** Shipped
**Where:** Groups tab, group page, Members pane

**What it does**

- Copy the members as names, emails, usernames or "name <email>", one per line.

**Code:** `src/sidepanel/components/members/CopyMembersModal.tsx`
**Changes**

- 2026-11-27: register created.

### Dormant members

**Status:** Shipped
**Where:** Groups tab, group page, Members pane, filters

**What it does**

- List members who have not signed in within a period you pick.
- List members who have never signed in.

**Code:** `src/sidepanel/components/members/LastLoginFilterPills.tsx`, `src/sidepanel/components/members/lastLoginFilter.ts`
**Changes**

- 2026-11-27: register created.

### Find a group

**Status:** Shipped
**Where:** Groups tab

**What it does**

- Search groups by name and filter the list.
- Open a group from the list.

**Code:** `src/sidepanel/components/groups/GroupSearchBar.tsx`, `src/sidepanel/components/groups/groupFilters.ts`
**Changes**

- 2026-11-27: register created.

### Group changes

**Status:** Needs refinement
**Where:** Groups tab, group page, Activity pane

**What it does**

- See who joined or left a group, its app assignments and its own changes, and the person, rule, Okta Workflows flow or API token behind each.
- A rule's run of adds folds into one row ("14 people added").
- The same picture, filters and investigations as a person's activity.
- Opens on who came in and who left, by what moved them (rules, people, imports and Okta). Under it, the day under the playhead lists one row per cause, a rule or a person opening its page, and who was added and removed three or more times lists one row per person, each opening their page and tickable into the selection.

**Code:** `src/sidepanel/components/groups/detail/GroupDetailView.tsx`, `src/sidepanel/components/entityActivity/EntityActivitySection.tsx`
**Changes**

- 2026-12-03: added. Session-only. Needs refinement until the Workflows chip is checked against a real Workflows event.
- 2026-12-03: opens on who came in, who left, and why, with people in and out more than once.
- 2026-12-04: opens with the latest move selected; the picture and list follow each other, and the timeline toggle is gone.
- 2026-12-04: the day's moves and the people in and out are history lists: a cause's rule or person and each person in and out open their page, and people tick into the selection.
- 2026-12-04: opens on the range and kind the controls name, up to 3 pages; Read 3 more pages goes on; a kind is asked of Okta. ADR 0032.

### Group breakdown

**Status:** Shipped
**Where:** Groups tab, group page, Insights pane, Attribute spread; Home tab, the Groups task Gain insight into group makeup

**What it does**

- See how a group's members split by profile value.

**Code:** `src/sidepanel/components/groups/detail/AttributeSpreadSection.tsx`, `src/sidepanel/components/groups/detail/attributeSpread.ts`
**Changes**

- 2026-11-27: register created.
- 2026-12-02: Home's Gain insight into group makeup task leads here, in place of the retired Ask card.

### Group members

**Status:** Shipped
**Where:** Groups tab, group page, Members pane

**What it does**

- See who is in a group.
- See what put each person there.
- Search and filter the roster.

**Code:** `src/sidepanel/components/groups/detail/GroupMembersSection.tsx`, `src/sidepanel/components/members/MemberExplorer.tsx`
**Changes**

- 2026-11-27: register created.

### Member sources

**Status:** Shipped
**Where:** Groups tab, group page, Members pane

**What it does**

- See how many members a rule added, and which rule.
- See who was added directly.

**Code:** `src/sidepanel/components/groups/detail/MemberSourceMeter.tsx`, `src/sidepanel/components/members/MemberSourceFilterBar.tsx`
**Changes**

- 2026-11-27: register created.

### MFA coverage

**Status:** Shipped
**Where:** Groups tab, group page, Insights pane

**What it does**

- See which members of a group have no MFA, after a scan you start.

**Code:** `src/sidepanel/components/groups/detail/GroupMfaCoverageSection.tsx`, `src/sidepanel/components/members/MfaScanButton.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-12-03: a link can open a group's Insights at MFA coverage, open, with the roster loaded where the rung auto-loads it and the scan's confirm showing; the scan never runs from a link. The confirm now states its cost exactly: one request per member, nothing changed in Okta.

### Remove a member

**Status:** Shipped
**Where:** Groups tab, group page, Members pane, a member row

**What it does**

- Remove one person from the group after a confirm.
- History records the removal; it cannot be undone from there.

**Code:** `src/sidepanel/components/members/MemberRow.tsx`, `src/sidepanel/components/groups/detail/GroupMembersSection.tsx`
**Changes**

- 2026-11-27: register created.

### Remove deprovisioned members

**Status:** Shipped
**Where:** Groups tab, group page, More (offered when the loaded roster holds deprovisioned members)

**What it does**

- Remove every deprovisioned member from the group in one run.

**Code:** `src/sidepanel/components/groups/detail/useRemoveDeprovisioned.ts`, `src/sidepanel/selection/verbs/groupCleanupVerb.ts`
**Changes**

- 2026-11-27: register created.

### Rules around a group

**Status:** Shipped
**Where:** Groups tab, group page, Rules pane

**What it does**

- See the rules that fill the group.
- See the rules that read it in a condition.

**Code:** `src/sidepanel/components/groups/detail/GroupRulesSection.tsx`
**Changes**

- 2026-11-27: register created.

### What a group grants

**Status:** Shipped
**Where:** Groups tab, group page, Access pane

**What it does**

- See the apps it assigns.
- See the admin roles it carries.
- See where it is pushed.

**Code:** `src/sidepanel/components/groups/detail/GroupAccessSection.tsx`, `src/sidepanel/components/groups/detail/GroupPushSection.tsx`
**Changes**

- 2026-11-27: register created.

## Apps

### App page

**Status:** Half-finished
**Where:** Apps tab, app page

**What it does**

- Open an app onto Access, Profiles and Activity panes.
- Open the app in Okta from the path line.

**Gaps**

- The page strip has no verb: `AppActionBar` declares none (no activate, assign or unassign is wired).
- No export is offered from the page; App Users and App Groups exports live in the Export tab only.
- The "Check user" verb the entity grammar names for an app page is not built.
- The guide's status registry still says Apps has "not yet a detail page" (`src/guide/status.ts`).

**Code:** `src/sidepanel/components/apps/detail/AppDetailView.tsx`, `src/sidepanel/components/apps/detail/AppActionBar.tsx`, `src/sidepanel/components/AppsTab.tsx`
**Changes**

- 2026-11-27: register created.

### Assignments a group could hold

**Status:** Shipped
**Where:** Apps tab, app page, Profiles pane

**What it does**

- Scan an app's individual assignments.
- See which a group already covers, or is one group away from.
- Add the people to that group.

**Code:** `src/sidepanel/components/apps/profiles/ProfilesPane.tsx`, `src/sidepanel/components/apps/profiles/FitGroupsSection.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-12-03: a link can open an app on Profiles with the scan started where the offer is pressable; Home's row does, and its chooser states the scan's pace.

### Find an app

**Status:** Shipped
**Where:** Apps tab

**What it does**

- Search applications and filter by status or group push.
- Sort the list and open an app.

**Code:** `src/sidepanel/components/apps/AppsToolbar.tsx`, `src/sidepanel/components/apps/AppsFilterPanel.tsx`, `src/sidepanel/components/apps/appFilters.ts`
**Changes**

- 2026-11-27: register created.

### Follow the Okta tab to an app

**Status:** Half-finished
**Where:** Home tab, an Apps task's chooser

**What it does**

- Offer the app the live Okta tab is on first in an Apps task's chooser. Home's subject is a user or a group, so an app is never offered as one.

**Gaps**

- `extractAppIdFromUrl` reads the app type key where the id is, so a real `/admin/app/{type}/instance/{id}` page yields "Not on an app page" and no app entity reaches Home (D-214).

**Code:** `src/content/pageContext.ts`, `src/sidepanel/App.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-11-28: the concierge's app card is retired; the app would be offered in an Apps task's chooser.

### Who changed an app

**Status:** Needs refinement
**Where:** Apps tab, app page, Activity pane

**What it does**

- See who or what changed an app's assignments, status or settings, within the System Log's 90 days.
- The same picture, filters and investigations as a person's activity.
- Opens on who has it and who uses it: one read of the window's sign-ins and a walk of who it is assigned to (1 request per 200 people), each on request and held in memory only, set against each other as history lists — assigned and not seen opening it (each with how it is assigned), opened while not assigned, refused — every person opening their page and tickable into the selection.

**Code:** `src/sidepanel/components/apps/detail/AppDetailView.tsx`, `src/sidepanel/components/entityActivity/EntityActivityPane.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-12-03: a link can open an app on a named pane; Home's View app changes opens Activity.
- 2026-12-03: moved onto the shared Activity engine: typed actor chips, timeline, pivots, ranges.
- 2026-12-03: opens on who has it and who uses it. Needs refinement until checked in a real org.
- 2026-12-04: opens with the latest refusal (once sign-ins are read), sign-in or change selected; the timeline toggle is gone.
- 2026-12-04: has vs uses became history lists of people, openable and tickable; a not-seen row says whether the app is assigned to them directly or through a group.
- 2026-12-04: opens on the range and kind the controls name, up to 3 pages; Read 3 more pages goes on; a kind is asked of Okta. ADR 0032.

### Who gets an app

**Status:** Shipped
**Where:** Apps tab, app page, Access pane

**What it does**

- See which groups assign an app, in priority order.
- See problems in how it is assigned.
- Count the people who have it.

**Code:** `src/sidepanel/components/apps/detail/AppAccessPane.tsx`, `src/sidepanel/components/apps/detail/AccessHealthChecks.tsx`
**Changes**

- 2026-11-27: register created.

## Rules

### Build a group rule

**Status:** Needs refinement
**Where:** Groups tab, group page, More, Create feeding rule; Rules tab; Home, Draft a rule from a description

**What it does**

- Start a rule with the group already chosen.
- Write the condition in blocks or text.
- Preview who it would add before it is created.
- Create it, or create and activate it.

**Gaps**

- The builder opened on an existing rule can draft a changed condition but cannot save it (see Save a changed rule condition).

**Code:** `src/sidepanel/components/rules/builder/RuleBuilderView.tsx`, `src/sidepanel/components/rules/builder/ruleBuilderSave.ts`, `src/sidepanel/components/rules/builder/preview`
**Changes**

- 2026-11-27: register created.

### Change a rule's target groups

**Status:** Shipped
**Where:** Rules tab, rule page, Then add to groups, Edit groups

**What it does**

- Add or remove the groups a rule fills.
- Move a target group to another rule.
- Undo the change from History.

**Code:** `src/sidepanel/components/rules/RuleTargetsEditor.tsx`, `src/sidepanel/components/rules/useRuleTargetMove.ts`
**Changes**

- 2026-11-27: register created.
- 2026-12-03: a link can open a rule with Edit groups open, where the card offers it; Home's row does.

### Check a user against a rule

**Status:** Shipped
**Where:** Rules tab, rule page, Check user

**What it does**

- Check one person against a rule, clause by clause.

**Code:** `src/sidepanel/components/rules/RuleUserCheckSection.tsx`, `src/sidepanel/components/qualification/UserPickerModal.tsx`
**Changes**

- 2026-11-27: register created.
- 2026-12-03: a link can open a rule with Check user already run for a chosen user; Home's Check a rule against a user picks both and lands here.

### Find a rule

**Status:** Shipped
**Where:** Rules tab

**What it does**

- See rule totals: total, active, inactive, conflicts.
- Search, filter by status and sort the rules.
- Open a rule.

**Code:** `src/sidepanel/components/rules/RulesListPanel.tsx`, `src/sidepanel/components/rules/RulesStatsGrid.tsx`, `src/sidepanel/components/rules/ruleListFilters.ts`
**Changes**

- 2026-11-27: register created.

### Find duplicate rules

**Status:** Shipped
**Where:** Rules tab, View duplicates

**What it does**

- See rules that do the same thing.
- Review a merge of one set into a single rule.
- The merged-away rules are deleted without `removeUsers`, so their members stay in the groups (`src/sidepanel/hooks/useOktaApi/ruleWrites.ts`, `deleteGroupRule`).

**Gaps**

- Merging is recorded in History and cannot be undone from there.

**Code:** `src/sidepanel/components/rules/DuplicatesRung.tsx`, `src/sidepanel/components/rules/RuleDuplicatesView.tsx`, `src/sidepanel/hooks/useRuleMerge.ts`
**Changes**

- 2026-11-27: register created.

### Members a rule alone holds

**Status:** Needs refinement
**Where:** Rules tab, rule page, Preview impact

**What it does**

- View the members only this rule accounts for.
- They stay in the group if the rule is turned off; Okta removes nobody.

**Gaps**

- The rule page's button reads "Preview impact", which names an impact on membership that does not exist (I-071).

**Code:** `src/sidepanel/components/RuleImpactModal.tsx`, `src/sidepanel/hooks/useRuleImpact.ts`
**Changes**

- 2026-11-27: register created.
- 2026-11-27: renamed from "Preview turning a rule off"; deactivation removes nobody.
- 2026-12-03: a link can open a rule with Preview impact started, on a rule with target groups; Home's row does, and its chooser states what the preview reads.

### Read a rule

**Status:** Shipped
**Where:** Rules tab, rule page

**What it does**

- Read the rule's condition, the groups it adds to, and the conflicts it has.

**Code:** `src/sidepanel/components/rules/RuleDetailView.tsx`, `src/sidepanel/components/rules/RuleConditionSection.tsx`
**Changes**

- 2026-11-27: register created.

### Turn a rule on or off

**Status:** Shipped
**Where:** Rules tab, rule page, More

**What it does**

- Activate or deactivate a rule after a confirm.
- Deactivating removes nobody; members stay in the group, no longer explained by any rule.
- History records it; it cannot be undone from there.

**Code:** `src/sidepanel/components/rules/RuleLifecycleActions.tsx`, `src/sidepanel/hooks/useRuleLifecycle.ts`
**Changes**

- 2026-11-27: register created.

## Policies

### Draft a sign-in expression

**Status:** Shipped
**Where:** Policies tab, policy page, a rule with a custom expression

**What it does**

- Edit a copy of an app sign-in expression in the sentence editor or as text.
- Copy the text; nothing is written to Okta.

**Code:** `src/sidepanel/components/policies/CustomExpressionDraft.tsx`
**Changes**

- 2026-11-27: register created.

### Find a policy

**Status:** Shipped
**Where:** Policies tab

**What it does**

- Browse authentication policies; filter and open one.

**Code:** `src/sidepanel/components/policies/PoliciesListPanel.tsx`, `src/sidepanel/components/policies/policyFilters.ts`
**Changes**

- 2026-11-27: register created.

### Read policy expressions

**Status:** Needs refinement
**Where:** Policies tab, policy page

**What it does**

- Read a policy's rules in evaluation order.
- Read a sign-in policy's custom expressions as sentences.

**Gaps**

- What a rule checks beyond the expression, and what it then demands (device, factors, session length), is not shown; the guide says so (`src/guide/chapters/policies.tsx`).
- The guide's status registry still calls Policies "read-only cards" (`src/guide/status.ts`).

**Code:** `src/sidepanel/components/policies/PolicyDetailView.tsx`, `src/sidepanel/components/policies/PolicyRulesList.tsx`, `src/sidepanel/components/policies/PolicyRuleExpression.tsx`
**Changes**

- 2026-11-27: register created.

## Export

### App assignment exports

**Status:** Needs refinement
**Where:** Export tab, Inside one group or app, App Users and App Groups

**What it does**

- List who is assigned an app.
- List which groups grant it.

**Gaps**

- Reachable only from the Export tab; the app page offers no export.

**Code:** `src/sidepanel/export/descriptors/appUsers.ts`, `src/sidepanel/export/descriptors/appGroups.ts`
**Changes**

- 2026-11-27: register created.

### Export anything

**Status:** Shipped
**Where:** Export tab

**What it does**

- Download users, groups, rules, apps, policies, devices, network zones or identity providers as CSV.
- Pick the columns and save them as a preset.

**Code:** `src/sidepanel/components/export/ExportTab.tsx`, `src/sidepanel/components/export/ColumnPicker.tsx`, `src/sidepanel/components/export/PresetControls.tsx`
**Changes**

- 2026-11-27: register created.

### Export group members

**Status:** Shipped
**Where:** Groups tab, group page, More, Export members; Export tab

**What it does**

- Download a group's members as CSV.

**Code:** `src/sidepanel/export/descriptors/groupMemberships.ts`, `src/sidepanel/components/groups/detail/GroupActionBar.tsx`
**Changes**

- 2026-11-27: register created.

### Export ticked users or groups

**Status:** Shipped
**Where:** Export tab, From your selection

**What it does**

- Download the users or groups you ticked.
- Download every membership of the ticked groups, one row per group and member.

**Gaps**

- The entries are absent from the hub unless the selection holds that kind.

**Code:** `src/sidepanel/export/fromSelection.ts`, `src/sidepanel/export/descriptors/groups.ts`, `src/sidepanel/export/descriptors/users.ts`
**Changes**

- 2026-11-27: register created.

### Filter an export

**Status:** Needs refinement
**Where:** Export tab, Users, Groups, Devices, Apps

**What it does**

- Filter users, groups or devices by conditions before you download.
- See the filter as Okta receives it.
- Apps take a plain search field.

**Gaps**

- The Users export cannot filter on last sign-in (I-070).

**Code:** `src/sidepanel/components/export/FilterBuilder.tsx`, `src/sidepanel/export/filter/compile.ts`
**Changes**

- 2026-11-27: register created.

### No-request reports

**Status:** Shipped
**Where:** Export tab, Reports

**What it does**

- Empty groups nothing fills.
- App access no rule maintains.
- App access with no membership change in 6 months.

**Code:** `src/sidepanel/export/descriptors/orgReports.ts`, `src/sidepanel/export/orgReportSource.ts`
**Changes**

- 2026-11-27: register created.

## History

### History and undo

**Status:** Needs refinement
**Where:** History tab, Actions view

**What it does**

- See what you changed, grouped into runs (the last 50 runs are kept).
- Undo a profile edit, a bulk profile edit, a rule target edit or a rule condition edit.
- Search past changes, or show only the undoable or failed ones.

**Gaps**

- Group adds and removes (single and bulk), rule on and off, rule merge and password change are recorded and marked not undoable.
- Rule creation and exports are written to the audit trail only and never appear in History (D-211).
- The section is named History; its page header reads "Audit Log" (`App.tsx`).

**Code:** `src/sidepanel/components/AuditLogViewer.tsx`, `src/sidepanel/hooks/useUndoAction.ts`, `src/shared/reversibility.ts`
**Changes**

- 2026-11-27: register created.

### Request log

**Status:** Shipped
**Where:** History tab, Requests view

**What it does**

- See every request the panel sent.

**Code:** `src/sidepanel/components/AuditLogViewer.tsx`, `src/shared/requestLog.ts`
**Changes**

- 2026-11-27: register created.

## Selection

### Bulk actions

**Status:** Shipped
**Where:** Selection tab, Actions

**What it does**

- Add to groups, remove from groups, or set a profile attribute.
- Remove inactive members from ticked groups.
- Turn ticked rules on or off.

**Code:** `src/sidepanel/selection/verbs/definitions/membership.ts`, `src/sidepanel/selection/verbs/definitions/profile.ts`, `src/sidepanel/selection/verbs/definitions/rules.ts`
**Changes**

- 2026-11-27: register created.

### Run results

**Status:** Shipped
**Where:** Every write run; History, a finished run

**What it does**

- See why each item a write skipped was not changed.
- Stop a run in progress.
- Download the run's results as CSV.
- Reopen a finished run's results from History.

**Code:** `src/sidepanel/components/selection/run/RunOutcome.tsx`, `src/sidepanel/components/activity/StopRunModal.tsx`
**Changes**

- 2026-11-27: register created.

### Saved collections

**Status:** Shipped
**Where:** Selection tab, Saved collections; Menu, Selection

**What it does**

- Save a selection under a name, load it back, rename it or forget it.

**Code:** `src/sidepanel/components/selection/CollectionsSection.tsx`, `src/sidepanel/selection/collectionStore.ts`
**Changes**

- 2026-11-27: register created.

### Select apps and policies

**Status:** Half-finished
**Where:** Apps tab and Policies tab, Select

**What it does**

- Tick apps or policies into the selection, count them, list them in the Selection pane, and save them in a collection.

**Gaps**

- No basket verb takes an app or a policy (every `needs` in `selection/verbs/definitions` names user, group or rule), and no from-selection export accepts them.

**Code:** `src/sidepanel/components/apps/AppsListPanel.tsx`, `src/sidepanel/components/policies/PoliciesListPanel.tsx`, `src/sidepanel/selection/verbs/registry.ts`
**Changes**

- 2026-11-27: register created.

### Selection reports

**Status:** Shipped
**Where:** Selection tab, Reports

**What it does**

- See members several groups share.
- See MFA coverage across groups.
- See what ticked rules hold up.

**Code:** `src/sidepanel/selection/verbs/definitions/reports.ts`, `src/sidepanel/components/selection/panes/ReportsPane.tsx`
**Changes**

- 2026-11-27: register created.

### Tick rows into a selection

**Status:** Shipped
**Where:** Select button on Users results, group lists, group members, a user's groups and apps, rules, apps and policies

**What it does**

- Press Select on a list, then tick people, groups or rules; Select all shown adds the visible rows.
- The selection follows you across tabs and shows its count in the panel top.

**Gaps**

- Ticked apps and policies are accepted and then lead nowhere (see Select apps and policies).

**Code:** `src/sidepanel/components/shared/ListSelectionControls.tsx`, `src/sidepanel/selection/selectionStore.ts`
**Changes**

- 2026-11-27: register created.

### Turn a selection into another

**Status:** Shipped
**Where:** Selection tab, Actions

**What it does**

- Add the members of ticked groups.
- Add the groups ticked rules feed, or read in their conditions.
- Add the rules upstream of ticked rules.

**Code:** `src/sidepanel/selection/verbs/definitions/converters.ts`
**Changes**

- 2026-11-27: register created.

## Panel top and navigation

### Activity bar

**Status:** Shipped
**Where:** Bottom of the panel

**What it does**

- See request status and rate-limit headroom.
- See each running operation and stop it.

**Code:** `src/sidepanel/components/ActivityBar.tsx`, `src/sidepanel/components/activity/OperationRow.tsx`
**Changes**

- 2026-11-27: register created.

### Connection status

**Status:** Shipped
**Where:** Panel top, status pill; connection banner

**What it does**

- See whether the panel is live, signed out or rate limited.
- Sign in from the panel; failed loads reload on their own.

**Code:** `src/sidepanel/components/panelTop/OktaContext.tsx`, `src/sidepanel/components/panelTop/connectionBannerModel.ts`, `src/sidepanel/hooks/useReloadAfterSignIn.ts`
**Changes**

- 2026-11-27: register created.

### Go back

**Status:** Shipped
**Where:** Panel top, path line, Back

**What it does**

- Return to the page you left, in any section.
- See where Back goes before you press it.

**Code:** `src/sidepanel/components/panelTop/PathLine.tsx`, `src/sidepanel/hooks/usePanelHistory.ts`
**Changes**

- 2026-11-27: register created.

### Jump anywhere

**Status:** Shipped
**Where:** Menu button; ⌘K (Ctrl+K on Windows and Linux)

**What it does**

- Open Go to and reach any section, including Selection.
- Search from the menu across groups, users, apps, rules and policies.

**Code:** `src/sidepanel/components/panelTop/Launchpad.tsx`, `src/sidepanel/components/panelTop/LaunchpadSpine.tsx`, `src/sidepanel/hooks/useCommandPalette.ts`
**Changes**

- 2026-11-27: register created.

### Jump back

**Status:** Shipped
**Where:** Menu, Jump back

**What it does**

- Return to a recently opened entity.

**Code:** `src/sidepanel/components/panelTop/LaunchpadLaunchView.tsx`
**Changes**

- 2026-11-27: register created.

### Open in Okta and copy link

**Status:** Shipped
**Where:** Menu, entity actions

**What it does**

- Open the page you are on in the Okta admin console, or copy its console link.

**Code:** `src/sidepanel/components/panelTop/useLaunchpadChrome.ts`, `src/shared/utils/oktaUrl.ts`
**Changes**

- 2026-11-27: register created.

### Open the Okta tab's page here

**Status:** Shipped
**Where:** Panel top status pill; Menu, "Okta tab is on" with Show here

**What it does**

- Offer the entity the Okta tab is on, and open it in the panel with one press.

**Code:** `src/sidepanel/components/panelTop/useHandoffOffer.ts`, `src/sidepanel/components/panelTop/LaunchpadLaunchView.tsx`
**Changes**

- 2026-11-27: register created.

### Refresh a page

**Status:** Shipped
**Where:** Panel top, Refresh

**What it does**

- Reload the reads of the page on screen (Apps, Rules and Policies register a refresh).

**Code:** `src/sidepanel/hooks/useRefreshSubject.ts`
**Changes**

- 2026-11-27: register created.

### Search from the menu

**Status:** Needs refinement
**Where:** Menu, search field

**What it does**

- Type a name to find a group, user, app, rule or policy and open it.

**Gaps**

- A name search for groups or users that fails returns an empty list, so it reads as no match (D-213).

**Code:** `src/sidepanel/components/panelTop/useLaunchpadSearch.ts`, `src/sidepanel/components/panelTop/LaunchpadResults.tsx`
**Changes**

- 2026-11-27: register created.

## Guide

### First-run welcome

**Status:** Shipped
**Where:** A guide tab on install; the panel top and Home on first open

**What it does**

- Open the guide's Welcome chapter on install.
- Play the panel top's intro once.
- Offer the user guide above Home's tasks until the reader opens it or dismisses it.

**Code:** `src/sidepanel/hooks/useFirstRun.ts`, `src/sidepanel/components/home/GuideInvite.tsx`, `src/background/index.ts`
**Changes**

- 2026-11-27: register created.
- 2026-11-28: Home's typed greeting and orb retired; the invitation is reworded and sits above Spine.

### User guide

**Status:** Needs refinement
**Where:** Home tab, User guide link; a tab in the browser

**What it does**

- Read a chapter per section, plus a welcome and a roadmap.
- Open the guide from Home.

**Gaps**

- The panel opens the guide at Welcome or Roadmap only (`GuideEntryChapter`); no screen links to a chapter.
- The status registry says Apps has no detail page and Rules has none; both have one (`src/guide/status.ts`).
- The Groups chapter promises rules in the group comparison, which shows counts only (see Compare groups).

**Code:** `src/guide/chapters.ts`, `src/guide/status.ts`, `src/shared/guide.ts`
**Changes**

- 2026-11-27: register created.

## Disabled and withheld

### API Explorer

**Status:** Disabled
**Where:** Would be a tab reached from Go to and ⌘K

**What it does**

- Would call any Okta endpoint from a catalog or typed path and show the response.

**Gaps**

- `FEATURE_FLAGS.explorer` is `false`: the tab is absent from Go to, ⌘K and the tab list, a saved Explorer tab restores to Home, and `docs/api-explorer.md` still says it is reached from Go to.

**Code:** `src/sidepanel/featureFlags.ts`, `src/sidepanel/components/ApiExplorerTab.tsx`, `src/sidepanel/tabs.ts`
**Changes**

- 2026-11-27: register created.

### SAML tracer

**Status:** Disabled
**Where:** Would be a pane inside the API Explorer

**What it does**

- Would read a SAML sign-in exchange.

**Gaps**

- `FEATURE_FLAGS.samlTracer` is `false`, and the pane lives inside the Explorer, which is also off.

**Code:** `src/sidepanel/featureFlags.ts`, `src/sidepanel/saml`
**Changes**

- 2026-11-27: register created.

### Audit trail

**Status:** Withheld
**Where:** No screen

**What it does**

- Every rule edit, merge, lifecycle change, export and cleanup run is written to an IndexedDB trail kept for 90 days.

**Gaps**

- No surface shows, exports, purges or sets the retention of the trail; History shows the undo history instead, a different store (D-211, main).

**Code:** `src/shared/storage/auditStore.ts`, `src/background/index.ts`
**Changes**

- 2026-11-27: register created.

### Rule preview: who would leave

**Status:** Withheld
**Where:** Rules tab, rule builder, preview tiles

**What it does**

- Would state how many current members a changed condition removes.

**Gaps**

- The "Would leave" tile is withheld while `conditionEditRemovesNonMatching` is pending; the tile states why instead of a number.

**Code:** `src/sidepanel/components/rules/builder/preview/previewCopy.ts`, `src/shared/rules/ruleConditionFacts.ts`
**Changes**

- 2026-11-27: register created.

### Save a changed rule condition

**Status:** Withheld
**Where:** Rules tab, rule page, Draft condition

**What it does**

- Draft a changed condition on an existing rule in the builder, and copy the expression.

**Gaps**

- The entry reads "Draft condition", not "Edit condition", and Save is omitted, until `putAcceptsExpressionChange` is verified against a live org.
- New rules are not affected: Create works.

**Code:** `src/sidepanel/components/rules/builder/ruleBuilderSave.ts`, `src/shared/rules/ruleConditionFacts.ts`
**Changes**

- 2026-11-27: register created.

### Withheld group-name previews

**Status:** Withheld
**Where:** Rules tab, rule builder, preview

**What it does**

- Would preview who a condition adds when it names groups by name (`isMemberOfGroupName` and kin).

**Gaps**

- The preview withholds those clauses until Okta's group search is verified to cover every group type (`groupSearchCoversEveryType` is pending).

**Code:** `src/shared/rules/builder/preview/candidateSearch.ts`, `src/shared/rules/ruleConditionFacts.ts`
**Changes**

- 2026-11-27: register created.
