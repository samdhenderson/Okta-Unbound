# Feature register

What the app does today, feature by feature, including features that are
disabled, withheld or half-built. [features-plan.md](./features-plan.md) is the
backlog of what to build. An entry here is a feature, something the app can do. A
task is something an admin wants done, a row on Home that leads to a feature, and
one feature can serve several tasks.

Unfamiliar word? See the [glossary](./README.md#glossary). Words the entries
use: a tab is one of the panel's sections, such as Home or Users. A page is one
entity's detail screen, and a pane is one labelled part of a page's body. A verb
is an action the panel offers, such as Add or Deactivate. The Spine is Home's
column of task kinds, and a chooser is the picker a Home row opens to ask which
user, group or app. A roster is a group's people, as its Members pane lists
them. Deprovisioned is the Okta user status the Admin Console labels
Deactivated. The register here is this document, not the action strip's
selection register.

## Statuses

- **Shipped**: works as intended.
- **Needs refinement**: works, with a known rough edge or a doc or label mismatch.
- **Half-finished**: part of the feature is missing or leads nowhere.
- **Withheld**: built, deliberately not offered yet.
- **Disabled**: flagged off in the build (`src/sidepanel/featureFlags.ts`).

## Keeping it current

When a feature's behaviour or status changes, edit its entry and the table below
in the same change. Disabled and Withheld entries live only under **Disabled and
withheld**; move an entry in or out when its status changes. The same change
updates the task rows on Home that lead to the feature
([home-feature-list.md](./home-feature-list.md)).

## Features that are not plainly Shipped

Every feature not listed here is Shipped. Each entry's **Gaps** say what is missing.

| Feature                                                            | Status           |
| ------------------------------------------------------------------ | ---------------- |
| [Paste an id](#paste-an-id)                                        | Needs refinement |
| [Pin](#pin)                                                        | Needs refinement |
| [Tasks by kind](#tasks-by-kind)                                    | Needs refinement |
| [Use the Okta tab's page on Home](#use-the-okta-tabs-page-on-home) | Needs refinement |
| [A person's activity](#a-persons-activity)                         | Needs refinement |
| [Refused or locked out today](#refused-or-locked-out-today)        | Needs refinement |
| [Compare groups](#compare-groups)                                  | Needs refinement |
| [Group changes](#group-changes)                                    | Needs refinement |
| [App page](#app-page)                                              | Half-finished    |
| [Follow the Okta tab to an app](#follow-the-okta-tab-to-an-app)    | Half-finished    |
| [Who changed an app](#who-changed-an-app)                          | Needs refinement |
| [Build a group rule](#build-a-group-rule)                          | Needs refinement |
| [Members a rule alone holds](#members-a-rule-alone-holds)          | Needs refinement |
| [Read policy expressions](#read-policy-expressions)                | Needs refinement |
| [App assignment exports](#app-assignment-exports)                  | Needs refinement |
| [Filter an export](#filter-an-export)                              | Needs refinement |
| [History and undo](#history-and-undo)                              | Needs refinement |
| [Select apps and policies](#select-apps-and-policies)              | Half-finished    |
| [Search from the menu](#search-from-the-menu)                      | Needs refinement |
| [User guide](#user-guide)                                          | Needs refinement |
| [API Explorer](#api-explorer)                                      | Disabled         |
| [SAML tracer](#saml-tracer)                                        | Disabled         |
| [Audit trail](#audit-trail)                                        | Withheld         |
| [Rule preview: who would leave](#rule-preview-who-would-leave)     | Withheld         |
| [Save a changed rule condition](#save-a-changed-rule-condition)    | Withheld         |
| [Withheld group-name previews](#withheld-group-name-previews)      | Withheld         |

## Home

### Paste an id

**Status:** Needs refinement
**Where:** Home tab, search box at the top, drawn only while the panel can reach Okta

- Paste a group, user, app or rule id and land on it.
- Type three or more characters of a name to search groups and users.
- With no Okta tab, a signed-out session or a tab that does not answer, the search is not drawn and a typed query is cleared.

**Gaps**

- `searchGroups` and `searchUsers` return an empty list on a failed request, so the failure reads "Nothing matched". The failure is named, with Retry, only when every searched kind rejects.

**Code:** `src/sidepanel/components/home/JumpBar.tsx`, `src/sidepanel/hooks/useJumpResolver.ts`

### Pin

**Status:** Needs refinement
**Where:** Menu, Pin to working set; Home tab, Pinned

- Pin the user, group, app or rule page you have open from the Menu. The Menu is the one place to pin.
- Home lists your pins; open one, or unpin it and take the unpin back.

**Gaps**

- With no Okta tab, Home shows no pins, because pins are stored per org origin.

**Code:** `src/sidepanel/hooks/useWorkingSet.ts`, `src/sidepanel/components/home/pinned/PinnedCard.tsx`

### Tasks by kind

**Status:** Needs refinement
**Where:** Home tab, under the search box (Spine)

- Lists the tasks an admin can get done by kind: Users, Groups, Apps, Rules and Policies down the left edge, the chosen kind's tasks beside them.
- Each row leads in one press to the page, pane, check or verb that does it, stopping only at that feature's own confirm. A line under the list says nothing changes in Okta until that confirm.
- A row with nothing to act on asks which entity: the Okta tab's page first, then pins of that kind, then a search. A task between two entities asks for both.

**Gaps**

- Tasks whose destination has no entry point are left out: Export, History and Undo, the Rules list's duplicates, member sources by rule.
- A chooser's group or user search that fails resolves empty and reads "The search returned no groups" (the same `searchGroups` and `searchUsers` behaviour as Paste an id).

**Code:** `src/sidepanel/components/home/spine/taskRegistry.ts`, `src/sidepanel/components/home/spine/TaskSpine.tsx`

### Use the Okta tab's page on Home

**Status:** Needs refinement
**Where:** Home tab, the chip at the foot of Spine's kinds

- Offers the user or group the Okta tab is on; nothing is read until **Use here**.
- Use here makes it Home's subject: every task of its kind takes its name, and the other kinds lift the tasks that involve it under "With" its name. A group's member count is read once, so roster tasks state their exact cost.
- **Open page**, **Stop using**, and **Use instead** once the Okta tab moves on. Closing the Okta tab or changing org releases the subject.

**Gaps**

- A real app page is not detected, so no app is offered.
- A page name the content script could not read is offered as "Unknown".

**Code:** `src/sidepanel/hooks/useHomeSubject.ts`, `src/sidepanel/components/home/spine/SubjectFoot.tsx`

## Users

### A person's activity

**Status:** Needs refinement
**Where:** Users tab, user page, Activity pane

- Shows what was done to a person (groups, apps, status, account, factors) and who or what did it: a person, the person themself, a group rule, Okta Workflows, an API token, Okta, or this panel.
- Also shows their sign-ins, the apps they opened, lockouts, and everything they did to anyone (Done by).
- Each view opens on a picture; selecting a mark reads its events in place, and picture and list follow each other. Investigations open everything by one actor, request or session, at the range of the pane they came from, and draw a histogram of events over time: landed against refused, the unread part hatched, a range you select narrows the list, and zoom reads nothing more.
- The opening read covers the chosen range and kind, up to 3 pages (3,000 events), stoppable from the activity bar. **Read 3 more pages** goes on from where it stopped.
- Search the events read (people, apps, addresses, types), and narrow them by actor, person, group, app, kind, event type, outcome, address or country, each included or excluded. **Refused** (failed or denied by Okta), **Admin changes** and **Sign-in trouble** are one press. Save a filter as a view; saved views and the last range and kind are kept in this browser, by org, and hold no names, searches or addresses. A refused event leads its row and says what was attempted; a landed event of a type that matters is marked **Notable**.
- Opening an event shows its detail in a sheet at the pane's foot: outcome and Okta's reason, the actor and why it was named so, the targets, the source, Okta's verdicts, and links into Okta. From it, filter to or away from a value, or open that request, session or actor's events.
- About opens on access rewind: the groups and apps the person had just before and just after the latest change, each marked against today and tickable into the selection. It is withheld when today's list has not loaded, the changes do not reach back, or the two disagree. **Latest group removals** selects the newest run of removals, ready for Add to groups.
- Sign-ins shows devices and sign-ins on one clock, with "two places within minutes" stated as a finding. Done by lists what the person changed, each item openable.
- Session-only: events are held in memory and discarded with the panel.

**Gaps**

- The Workflows actor class is unchecked against a real Workflows event, and the pictures against a real org.
- An app named in an event has no Okta link: its Admin Console route needs the app type, which an event lacks.

**Code:** `src/sidepanel/components/users/UserActivityPane.tsx`, `src/sidepanel/components/entityActivity/EntityActivitySection.tsx`

### A person's apps

**Status:** Shipped
**Where:** Users tab, user page, Apps pane

- Shows every app a person can open and the group that grants each one.

**Code:** `src/sidepanel/components/users/UserAppsList.tsx`, `src/sidepanel/components/users/appSourceSummary.ts`

### Add a person to a group

**Status:** Shipped
**Where:** Users tab, user page, Add group

- Search for a group and add the person after a confirm.
- History records the add; it cannot be undone from there.

**Code:** `src/sidepanel/components/users/AddToGroupModal.tsx`, `src/sidepanel/hooks/useAddToGroup.ts`

### Check a rule against a person

**Status:** Shipped
**Where:** Users tab, user page, Check rule

- Shows whether a rule would pick a person up. Costs no requests.

**Code:** `src/sidepanel/components/qualification/RuleUserReport.tsx`, `src/sidepanel/components/qualification/RulePickerModal.tsx`

### Check group membership

**Status:** Shipped
**Where:** Users tab, user page, Check group

- Shows why a person is in a group, or not. A check opened without the group's type reads the group once, by id, before assessing, and says if it could not.

**Code:** `src/sidepanel/components/users/UserQualificationSurface.tsx`, `src/sidepanel/components/qualification/GroupUserReport.tsx`

### Compare two users page

**Status:** Shipped
**Where:** Users tab, user page, Compare; Home tab, the Users task Compare two users

- Shows the groups and apps one user has and the other does not, why each difference exists and what would fix it.
- Add a missing group from the list.

**Code:** `src/sidepanel/components/users/UserComparisonView.tsx`, `src/sidepanel/components/users/comparison/ComparisonDiffTab.tsx`

### Confirm a membership with Okta

**Status:** Shipped
**Where:** Users tab, user page, Groups pane, inside a row

- Asks Okta for its own answer about one membership, one request per press.

**Code:** `src/sidepanel/components/users/GroupMembershipsListProof.tsx`

### Customize the profile display

**Status:** Shipped
**Where:** Users tab, user page, Profile pane, gear

- Choose which profile attributes show and in what order.

**Code:** `src/sidepanel/components/users/ProfileDisplayEditor.tsx`, `src/shared/storage/profileDisplayStore.ts`

### Edit a profile

**Status:** Shipped
**Where:** Users tab, user page, Profile pane, Edit

- Change profile attributes and save them after a confirm.
- Take the change back from History.

**Code:** `src/sidepanel/components/users/UserProfilePane.tsx`, `src/sidepanel/components/users/ProfileSaveModal.tsx`

### Fields your rules read

**Status:** Shipped
**Where:** Users tab, user page, Profile pane

- Shows which of a person's profile fields your rules depend on.

**Code:** `src/sidepanel/components/users/profileRuleReads.ts`, `src/sidepanel/components/users/UserProfileAttributeList.tsx`

### Find a user

**Status:** Shipped
**Where:** Users tab

- Search by name, login or email (two or more characters) and open a person from the results.

**Code:** `src/sidepanel/components/users/UserSearchBar.tsx`, `src/sidepanel/components/users/UserSearchResults.tsx`

### Group membership sources

**Status:** Shipped
**Where:** Users tab, user page, Groups pane

- Shows what put a person in each group: a rule, a direct add, or an app.

**Code:** `src/sidepanel/components/users/GroupMembershipsList.tsx`, `src/sidepanel/components/users/membershipVerdict.ts`

### Preview a profile change

**Status:** Shipped
**Where:** Users tab, user page, Profile pane, saving an edit

- Shows which groups a person would gain or lose before you save. Costs no requests.

**Code:** `src/sidepanel/components/users/BlastRadiusReport.tsx`, `src/sidepanel/hooks/useBlastRadius.ts`

### Set a password

**Status:** Shipped
**Where:** Users tab, user page, More

- Send a reset email, set a password you choose, or set a one-time password.

**Code:** `src/sidepanel/components/users/passwordModes.ts`, `src/sidepanel/components/users/PasswordChangeFields.tsx`

### Refused or locked out today

**Status:** Needs refinement
**Where:** Users tab, its own page: the search strip's **View refusals and lockouts**

- Finds who was refused or locked out today, org-wide, counted as people per fifteen minutes.
- States what two or more of them share (an address, a reason, a device, or a password changed in the hour before their first refusal), never a cause. Each person's Activity opens in one press, with its **Refused** view one press away.
- Read on request, one page at a time back to midnight, each read's cost stated. Held in memory only, and dropped when you go back to the search.

**Gaps**

- One day's volume is unchecked in a real org, and narrowing to a group's members is not built.

**Code:** `src/sidepanel/components/entityActivity/trouble/SignInTroubleReport.tsx`, `src/sidepanel/components/users/UsersReportRung.tsx`

### Suspend and unsuspend

**Status:** Shipped
**Where:** Users tab, user page, More

- Suspend an active person or unsuspend a suspended one, after a confirm.

**Code:** `src/sidepanel/components/users/UserLifecycleActions.tsx`, `src/sidepanel/hooks/useUserLifecycleActions.ts`

## Groups

### Act on ticked members

**Status:** Shipped
**Where:** Groups tab, group page, Members pane, Select

- Tick members, then set an attribute on them, or remove them from the group (behind More).

**Code:** `src/sidepanel/components/groups/detail/groupSelectionBar.ts`, `src/sidepanel/components/groups/detail/GroupRemoveTicked.tsx`

### Add members from a pasted list

**Status:** Shipped
**Where:** Groups tab, group page, Add

- Search for a person and add them, or paste up to 200 logins or emails.
- Shows who was not found before anything is added.

**Code:** `src/sidepanel/components/groups/detail/AddGroupMemberModal.tsx`, `src/sidepanel/hooks/bulkTargets.ts`

### Bulk-edit filtered members

**Status:** Shipped
**Where:** Groups tab, group page, More

- Set one attribute on up to 100 members you filtered, and see every change before it is written.

**Code:** `src/sidepanel/components/groups/detail/useGroupCohortVerb.ts`, `src/shared/undoManager.ts`

### Compare groups

**Status:** Needs refinement
**Where:** Groups tab, Compare on the list (tick 2 to 5) or on a group page

- Compares two to five groups: each group's unique and shared member counts, the pairwise overlap for three or more, and a CSV download.

**Gaps**

- The guide's Groups chapter says the comparison shows "which rules explain the difference"; the page shows counts only (`src/guide/chapters/groups.tsx`).

**Code:** `src/sidepanel/components/groups/compare/GroupComparisonView.tsx`, `src/sidepanel/components/groups/compare/GroupComparisonResults.tsx`

### Copy the member list

**Status:** Shipped
**Where:** Groups tab, group page, Members pane

- Copy the members as names, emails, usernames or "name <email>", one per line.

**Code:** `src/sidepanel/components/members/CopyMembersModal.tsx`

### Dormant members

**Status:** Shipped
**Where:** Groups tab, group page, Members pane, filters

- List members who have not signed in within a period you pick, or never have.

**Code:** `src/sidepanel/components/members/LastLoginFilterPills.tsx`, `src/sidepanel/components/members/lastLoginFilter.ts`

### Find a group

**Status:** Shipped
**Where:** Groups tab

- Search groups by name, filter the list and open a group.

**Code:** `src/sidepanel/components/groups/GroupSearchBar.tsx`, `src/sidepanel/components/groups/groupFilters.ts`

### Group changes

**Status:** Needs refinement
**Where:** Groups tab, group page, Activity pane

- Shows who joined or left a group, its app assignments and its own changes, and the person, rule, Okta Workflows flow or API token behind each. A rule's run of adds folds into one row ("14 people added").
- Same picture, search, filters, saved views, event detail, investigations and 3-page read as a person's activity. Opens on who came in and who left, by what moved them, and lists people added and removed three or more times. Rules and people open their page, and people tick into the selection.
- Session-only.

**Gaps**

- The Workflows actor class is unchecked against a real Workflows event, and the pictures against a real org.

**Code:** `src/sidepanel/components/groups/detail/GroupDetailView.tsx`, `src/sidepanel/components/entityActivity/EntityActivitySection.tsx`

### Group breakdown

**Status:** Shipped
**Where:** Groups tab, group page, Insights pane, Attribute spread; Home tab, the Groups task Gain insight into group makeup

- Shows how a group's members split by profile value.

**Code:** `src/sidepanel/components/groups/detail/AttributeSpreadSection.tsx`, `src/sidepanel/components/groups/detail/attributeSpread.ts`

### Group members

**Status:** Shipped
**Where:** Groups tab, group page, Members pane

- Shows who is in a group and what put each person there; search and filter the roster.

**Code:** `src/sidepanel/components/groups/detail/GroupMembersSection.tsx`, `src/sidepanel/components/members/MemberExplorer.tsx`

### Member sources

**Status:** Shipped
**Where:** Groups tab, group page, Members pane

- Shows how many members a rule added and which rule, and who was added directly.

**Code:** `src/sidepanel/components/groups/detail/MemberSourceMeter.tsx`, `src/sidepanel/components/members/MemberSourceFilterBar.tsx`

### MFA coverage

**Status:** Shipped
**Where:** Groups tab, group page, Insights pane

- Shows which members of a group have no MFA, after a scan you start. The scan's confirm states its cost: one request per member, nothing changed in Okta.
- A member whose factors Okta did not return is left out of the counts, and their row reads "Factors not read" where a read member with none reads "No MFA".
- A link can open Insights at MFA coverage with the confirm showing; the scan never runs from a link.

**Code:** `src/sidepanel/components/groups/detail/GroupMfaCoverageSection.tsx`, `src/sidepanel/components/members/MfaScanButton.tsx`

### Remove a member

**Status:** Shipped
**Where:** Groups tab, group page, Members pane, a member row

- Remove one person from the group after a confirm.
- History records the removal; it cannot be undone from there.

**Code:** `src/sidepanel/components/members/MemberRow.tsx`, `src/sidepanel/components/groups/detail/GroupMembersSection.tsx`

### Remove deprovisioned members

**Status:** Shipped
**Where:** Groups tab, group page, More (offered when the loaded roster holds deprovisioned members)

- Remove every deprovisioned member from the group in one run.

**Code:** `src/sidepanel/components/groups/detail/useRemoveDeprovisioned.ts`, `src/sidepanel/selection/verbs/groupCleanupVerb.ts`

### Rules around a group

**Status:** Shipped
**Where:** Groups tab, group page, Rules pane

- Shows the rules that fill the group and the rules that read it in a condition.

**Code:** `src/sidepanel/components/groups/detail/GroupRulesSection.tsx`

### What a group grants

**Status:** Shipped
**Where:** Groups tab, group page, Access pane

- Shows the apps a group assigns, the admin roles it carries, and where it is pushed.

**Code:** `src/sidepanel/components/groups/detail/GroupAccessSection.tsx`, `src/sidepanel/components/groups/detail/GroupPushSection.tsx`

## Apps

### App page

**Status:** Half-finished
**Where:** Apps tab, app page

- Opens an app onto Access, Profiles and Activity panes, and opens the app in Okta from the path line.

**Gaps**

- The page strip has no verb: `AppActionBar` declares none (no activate, assign or unassign is wired).
- No export is offered from the page; App Users and App Groups exports live in the Export tab only.
- The "Check user" verb the entity grammar names for an app page is not built.

**Code:** `src/sidepanel/components/apps/detail/AppDetailView.tsx`, `src/sidepanel/components/apps/detail/AppActionBar.tsx`

### Assignments a group could hold

**Status:** Shipped
**Where:** Apps tab, app page, Profiles pane

- Scans an app's individual assignments, shows which a group already covers or is one group away from, and adds the people to that group.
- A link can open an app on Profiles with the scan started; Home's row does, and its chooser states the scan's pace.

**Code:** `src/sidepanel/components/apps/profiles/ProfilesPane.tsx`, `src/sidepanel/components/apps/profiles/FitGroupsSection.tsx`

### Find an app

**Status:** Shipped
**Where:** Apps tab

- Search applications, filter by status or group push, sort the list and open an app.

**Code:** `src/sidepanel/components/apps/AppsToolbar.tsx`, `src/sidepanel/components/apps/AppsFilterPanel.tsx`

### Follow the Okta tab to an app

**Status:** Half-finished
**Where:** Home tab, an Apps task's chooser

- Offers the app the live Okta tab is on first in an Apps task's chooser. Home's subject is a user or a group, so an app is never offered as one.

**Gaps**

- `extractAppIdFromUrl` reads the app type key where the id is, so a real `/admin/app/{type}/instance/{id}` page yields "Not on an app page" and no app entity reaches Home.

**Code:** `src/content/pageContext.ts`, `src/sidepanel/App.tsx`

### Who changed an app

**Status:** Needs refinement
**Where:** Apps tab, app page, Activity pane

- Shows who or what changed an app's assignments, status or settings, within the System Log's 90 days. Same picture, search, filters, saved views, event detail, investigations and 3-page read as a person's activity.
- Opens on who has it and who uses it: a read of the window's sign-ins and a walk of who it is assigned to (1 request per 200 people), each on request and held in memory only. People are set against each other (assigned and not seen opening it, opened while not assigned, refused), each openable and tickable. A not-seen row says whether the app is assigned directly or through a group.

**Gaps**

- Has vs uses is unchecked in a real org.

**Code:** `src/sidepanel/components/apps/detail/AppDetailView.tsx`, `src/sidepanel/components/entityActivity/EntityActivitySection.tsx`

### Who gets an app

**Status:** Shipped
**Where:** Apps tab, app page, Access pane

- Shows which groups assign an app in priority order, problems in how it is assigned, and a count of who has it.

**Code:** `src/sidepanel/components/apps/detail/AppAccessPane.tsx`, `src/sidepanel/components/apps/detail/AccessHealthChecks.tsx`

## Rules

### Build a group rule

**Status:** Needs refinement
**Where:** Groups tab, group page, More, Create feeding rule; Rules tab; Home, Build a group rule

- Start a rule with the group already chosen, write the condition in blocks or text, and preview who it would add before it is created.
- Create it, or create and activate it.

**Gaps**

- The builder opened on an existing rule can draft a changed condition but cannot save it (see Save a changed rule condition).

**Code:** `src/sidepanel/components/rules/builder/RuleBuilderView.tsx`, `src/sidepanel/components/rules/builder/ruleBuilderSave.ts`

### Change a rule's target groups

**Status:** Shipped
**Where:** Rules tab, rule page, Then add to groups, Edit groups

- Add or remove the groups a rule fills, or move a target group to another rule. Undo from History.

**Code:** `src/sidepanel/components/rules/RuleTargetsEditor.tsx`, `src/sidepanel/components/rules/useRuleTargetMove.ts`

### Check a user against a rule

**Status:** Shipped
**Where:** Rules tab, rule page, Check user

- Checks one person against a rule, clause by clause. A link can open the rule with the check already run.

**Code:** `src/sidepanel/components/rules/RuleUserCheckSection.tsx`, `src/sidepanel/components/qualification/UserPickerModal.tsx`

### Find a rule

**Status:** Shipped
**Where:** Rules tab

- Shows rule totals (total, active, inactive, conflicts); search, filter by status, sort and open a rule.

**Code:** `src/sidepanel/components/rules/RulesListPanel.tsx`, `src/sidepanel/components/rules/RulesStatsGrid.tsx`

### Find duplicate rules

**Status:** Shipped
**Where:** Rules tab, View duplicates

- Shows rules that do the same thing and lets you review a merge of one set into a single rule.
- The merged-away rules are deleted without `removeUsers`, so their members stay in the groups (`deleteGroupRule` in `src/sidepanel/hooks/useOktaApi/ruleWrites.ts`).
- Merging is recorded in History and cannot be undone from there.

**Code:** `src/sidepanel/components/rules/DuplicatesRung.tsx`, `src/sidepanel/components/rules/RuleDuplicatesView.tsx`

### Members a rule alone holds

**Status:** Needs refinement
**Where:** Rules tab, rule page, Preview impact

- Shows the members no other active rule assigns to this rule's target groups. It says nothing about what turning the rule off does to them: Okta does not document that.
- A link can open the rule with the preview started, on a rule with target groups.

**Gaps**

- The rule page's button reads "Preview impact", but it measures who no other rule assigns, not an outcome Okta documents for deactivating.

**Code:** `src/sidepanel/components/RuleImpactModal.tsx`, `src/sidepanel/hooks/useRuleImpact.ts`

### Read a rule

**Status:** Shipped
**Where:** Rules tab, rule page

- Shows the rule's condition, the groups it adds to, and the conflicts it has.

**Code:** `src/sidepanel/components/rules/RuleDetailView.tsx`, `src/sidepanel/components/rules/RuleConditionSection.tsx`

### Turn a rule on or off

**Status:** Shipped
**Where:** Rules tab, rule page, More

- Activate or deactivate a rule after a confirm. Deactivating stops the rule assigning users, and only an inactive rule can be edited.
- History records it; it cannot be undone from there.

**Code:** `src/sidepanel/components/rules/RuleLifecycleActions.tsx`, `src/sidepanel/hooks/useRuleLifecycle.ts`

## Policies

### Draft a sign-in expression

**Status:** Shipped
**Where:** Policies tab, policy page, a rule with a custom expression

- Edit a copy of an app sign-in expression in the sentence editor or as text, and copy the text. Nothing is written to Okta.

**Code:** `src/sidepanel/components/policies/CustomExpressionDraft.tsx`

### Find a policy

**Status:** Shipped
**Where:** Policies tab

- Browse authentication policies; filter and open one.

**Code:** `src/sidepanel/components/policies/PoliciesListPanel.tsx`, `src/sidepanel/components/policies/policyFilters.ts`

### Read policy expressions

**Status:** Needs refinement
**Where:** Policies tab, policy page

- Reads a policy's rules in evaluation order, and a sign-in policy's custom expressions as sentences.

**Gaps**

- What a rule checks beyond the expression, and what it then demands (device, factors, session length), is not shown; the guide says so (`src/guide/chapters/policies.tsx`).

**Code:** `src/sidepanel/components/policies/PolicyDetailView.tsx`, `src/sidepanel/components/policies/PolicyRulesList.tsx`

## Export

### App assignment exports

**Status:** Needs refinement
**Where:** Export tab, Inside one group or app, App Users and App Groups

- Lists who is assigned an app and which groups grant it.

**Gaps**

- Reachable only from the Export tab; the app page offers no export.

**Code:** `src/sidepanel/export/descriptors/appUsers.ts`, `src/sidepanel/export/descriptors/appGroups.ts`

### Export anything

**Status:** Shipped
**Where:** Export tab

- Download users, groups, rules, apps, policies, devices, network zones or identity providers as CSV.
- Pick the columns and save them as a preset.

**Code:** `src/sidepanel/components/export/ExportTab.tsx`, `src/sidepanel/components/export/ColumnPicker.tsx`

### Export group members

**Status:** Shipped
**Where:** Groups tab, group page, More, Export members; Export tab

- Download a group's members as CSV.

**Code:** `src/sidepanel/export/descriptors/groupMemberships.ts`, `src/sidepanel/components/groups/detail/GroupActionBar.tsx`

### Export ticked users or groups

**Status:** Shipped
**Where:** Export tab, From your selection

- Download the users or groups you ticked, or every membership of the ticked groups, one row per group and member.
- The entries are absent from the hub unless the selection holds that kind.

**Code:** `src/sidepanel/export/fromSelection.ts`, `src/sidepanel/export/descriptors/groups.ts`

### Filter an export

**Status:** Needs refinement
**Where:** Export tab, Users, Groups, Devices, Apps

- Filter users, groups or devices by conditions before you download, and see the filter as Okta receives it. Apps take a plain search field.

**Gaps**

- The Users export cannot filter on last sign-in: `lastLogin` is not a documented Okta search property, so it is withheld.

**Code:** `src/sidepanel/components/export/FilterBuilder.tsx`, `src/sidepanel/export/filter/compile.ts`

### No-request reports

**Status:** Shipped
**Where:** Export tab, Reports

- Empty groups nothing fills; app access no rule maintains; app access with no membership change in 6 months.

**Code:** `src/sidepanel/export/descriptors/orgReports.ts`, `src/sidepanel/export/orgReportSource.ts`

## History

### History and undo

**Status:** Needs refinement
**Where:** History tab, Actions view

- Shows what you changed, grouped into runs (the last 50 runs are kept); search them, or show only the undoable or failed ones.
- Undo a profile edit, a bulk profile edit, a rule target edit or a rule condition edit.

**Gaps**

- Group adds and removes (single and bulk), rule on and off, rule merge and password change are recorded and marked not undoable.
- Rule creation and exports are written to the audit trail only and never appear in History.
- The section is named History; its page header reads "Audit Log" (`src/sidepanel/App.tsx`).

**Code:** `src/sidepanel/components/AuditLogViewer.tsx`, `src/sidepanel/hooks/useUndoAction.ts`

### Request log

**Status:** Shipped
**Where:** History tab, Requests view

- Shows every request the panel sent.

**Code:** `src/sidepanel/components/AuditLogViewer.tsx`, `src/shared/requestLog.ts`

## Selection

### Bulk actions

**Status:** Shipped
**Where:** Selection tab, Actions

- Add to groups, remove from groups, or set a profile attribute.
- Remove inactive members from ticked groups; turn ticked rules on or off.

**Code:** `src/sidepanel/selection/verbs/definitions/membership.ts`, `src/sidepanel/selection/verbs/definitions/profile.ts`

### Run results

**Status:** Shipped
**Where:** Every write run; History, a finished run

- Shows why each item a write skipped was not changed, stops a run in progress, and downloads the run's results as CSV.
- Reopen a finished run's results from History.

**Code:** `src/sidepanel/components/selection/run/RunOutcome.tsx`, `src/sidepanel/components/activity/StopRunModal.tsx`

### Saved collections

**Status:** Shipped
**Where:** Selection tab, Saved collections; Menu, Selection

- Save a selection under a name, load it back, rename it or forget it.

**Code:** `src/sidepanel/components/selection/CollectionsSection.tsx`, `src/sidepanel/selection/collectionStore.ts`

### Select apps and policies

**Status:** Half-finished
**Where:** Apps tab and Policies tab, Select

- Tick apps or policies into the selection, count them, list them in the Selection pane, and save them in a collection.

**Gaps**

- No basket verb takes an app or a policy (every `needs` in `selection/verbs/definitions` names user, group or rule), and no from-selection export accepts them.

**Code:** `src/sidepanel/components/apps/AppsListPanel.tsx`, `src/sidepanel/components/policies/PoliciesListPanel.tsx`

### Selection reports

**Status:** Shipped
**Where:** Selection tab, Reports

- Shows members several groups share, MFA coverage across groups, and what ticked rules hold up.

**Code:** `src/sidepanel/selection/verbs/definitions/reports.ts`, `src/sidepanel/components/selection/panes/ReportsPane.tsx`

### Tick rows into a selection

**Status:** Shipped
**Where:** Select button on Users results, group lists, group members, a user's groups and apps, rules, apps and policies

- Press Select on a list, then tick people, groups or rules; Select all shown adds the visible rows.
- The selection follows you across tabs and shows its count in the panel top.
- Ticked apps and policies are accepted and then lead nowhere (see Select apps and policies).

**Code:** `src/sidepanel/components/shared/ListSelectionControls.tsx`, `src/sidepanel/selection/selectionStore.ts`

### Turn a selection into another

**Status:** Shipped
**Where:** Selection tab, Actions

- Add the members of ticked groups, the groups ticked rules feed or read in their conditions, or the rules upstream of ticked rules.

**Code:** `src/sidepanel/selection/verbs/definitions/converters.ts`

## Panel top and navigation

### Activity bar

**Status:** Shipped
**Where:** Bottom of the panel

- Shows request status and rate-limit headroom, and each running operation with a way to stop it.

**Code:** `src/sidepanel/components/ActivityBar.tsx`, `src/sidepanel/components/activity/OperationRow.tsx`

### Connection status

**Status:** Shipped
**Where:** Panel top, status pill; connection banner

- Shows whether the panel is live, signed out or rate limited. Sign in from the panel; failed loads reload on their own.

**Code:** `src/sidepanel/components/panelTop/OktaContext.tsx`, `src/sidepanel/components/panelTop/connectionBannerModel.ts`

### Go back

**Status:** Shipped
**Where:** Panel top, path line, Back

- Return to the page you left, in any section, and see where Back goes before you press it.

**Code:** `src/sidepanel/components/panelTop/PathLine.tsx`, `src/sidepanel/hooks/usePanelHistory.ts`

### Switch section

**Status:** Shipped
**Where:** Panel top, path line, the section label

- See every section and where you left each one, then go to a section's list or straight back to the page you left there.

**Code:** `src/sidepanel/components/panelTop/SectionSwitcher.tsx`, `src/sidepanel/components/panelTop/sectionSwitcherModel.ts`

### Jump anywhere

**Status:** Shipped
**Where:** Menu button; ⌘K (Ctrl+K on Windows and Linux)

- Opens Go to, which reaches any section including Selection, and searches groups, users, apps, rules and policies.

**Code:** `src/sidepanel/components/panelTop/Launchpad.tsx`, `src/sidepanel/components/panelTop/LaunchpadSpine.tsx`

### Jump back

**Status:** Shipped
**Where:** Menu, Jump back

- Return to a recently opened entity.

**Code:** `src/sidepanel/components/panelTop/LaunchpadLaunchView.tsx`

### Open in Okta and copy link

**Status:** Shipped
**Where:** Menu, entity actions

- Open the page you are on in the Okta admin console, or copy its console link.

**Code:** `src/sidepanel/components/panelTop/useLaunchpadChrome.ts`, `src/shared/utils/oktaUrl.ts`

### Open the Okta tab's page here

**Status:** Shipped
**Where:** Panel top status pill; Menu, "Okta tab is on" with Show here

- Offers the entity the Okta tab is on and opens it in the panel with one press.

**Code:** `src/sidepanel/components/panelTop/useHandoffOffer.ts`, `src/sidepanel/components/panelTop/LaunchpadLaunchView.tsx`

### Refresh a page

**Status:** Shipped
**Where:** Panel top, Refresh

- Reloads the reads of the page on screen (Apps, Rules and Policies register a refresh).

**Code:** `src/sidepanel/hooks/useRefreshSubject.ts`

### Search from the menu

**Status:** Needs refinement
**Where:** Menu, search field

- Type a name to find a group, user, app, rule or policy and open it.

**Gaps**

- A name search for groups or users that fails returns an empty list, so it reads as no match. The failure is named only when every searched kind rejects, and only Policies names its own refusal.

**Code:** `src/sidepanel/components/panelTop/useLaunchpadSearch.ts`, `src/sidepanel/components/panelTop/LaunchpadResults.tsx`

## Guide

### First-run welcome

**Status:** Shipped
**Where:** A guide tab on install; the panel top and Home on first open

- Opens the guide's Welcome chapter on install and plays the panel top's intro once.
- Offers the user guide above Home's tasks until the reader opens or dismisses it.

**Code:** `src/sidepanel/hooks/useFirstRun.ts`, `src/sidepanel/components/home/GuideInvite.tsx`

### User guide

**Status:** Needs refinement
**Where:** Home tab, User guide link; a tab in the browser

- A chapter per section, plus a welcome and a roadmap, opened from Home.

**Gaps**

- The panel opens the guide at Welcome or Roadmap only (`GuideEntryChapter`); no screen links to a chapter.
- The Groups chapter promises rules in the group comparison, which shows counts only (see Compare groups).

**Code:** `src/guide/chapters.ts`, `src/guide/status.ts`

## Disabled and withheld

### API Explorer

**Status:** Disabled
**Where:** Would be a tab reached from Go to and ⌘K

- Would call any Okta endpoint from a catalog or typed path and show the response.

**Gaps**

- `FEATURE_FLAGS.explorer` is `false`: the tab is absent from Go to, ⌘K and the tab list, and a saved Explorer tab restores to Home.

**Code:** `src/sidepanel/featureFlags.ts`, `src/sidepanel/components/ApiExplorerTab.tsx`

### SAML tracer

**Status:** Disabled
**Where:** Would be a pane inside the API Explorer

- Would read a SAML sign-in exchange.

**Gaps**

- `FEATURE_FLAGS.samlTracer` is `false`, and the pane lives inside the Explorer, which is also off.

**Code:** `src/sidepanel/featureFlags.ts`, `src/sidepanel/saml`

### Audit trail

**Status:** Withheld
**Where:** No screen

- Every rule edit, merge, lifecycle change, export and cleanup run is written to an IndexedDB trail kept for 90 days.

**Gaps**

- No surface shows, exports, purges or sets the retention of the trail; History shows the undo history instead, a different store.
- Nothing else writes to it. A Selection run that adds or removes group members, a profile edit and a user lifecycle change are recorded in History only.

**Code:** `src/shared/storage/auditStore.ts`, `src/background/index.ts`

### Rule preview: who would leave

**Status:** Withheld
**Where:** Rules tab, rule builder, preview tiles

- Would state how many current members a changed condition removes.

**Gaps**

- The "Would leave" tile is withheld while `conditionEditRemovesNonMatching` is pending; the tile states why instead of a number.

**Code:** `src/sidepanel/components/rules/builder/preview/previewCopy.ts`, `src/shared/rules/ruleConditionFacts.ts`

### Save a changed rule condition

**Status:** Withheld
**Where:** Rules tab, rule page, Draft condition

- Drafts a changed condition on an existing rule in the builder, and copies the expression.

**Gaps**

- The entry reads "Draft condition", not "Edit condition", and Save is omitted, until `putAcceptsExpressionChange` is verified against a live org. New rules are not affected: Create works.

**Code:** `src/sidepanel/components/rules/builder/ruleBuilderSave.ts`, `src/shared/rules/ruleConditionFacts.ts`

### Withheld group-name previews

**Status:** Withheld
**Where:** Rules tab, rule builder, preview

- Would preview who a condition adds when it names groups by name (`isMemberOfGroupName` and kin).

**Gaps**

- The preview withholds those clauses until Okta's group search is verified to cover every group type (`groupSearchCoversEveryType` is pending).

**Code:** `src/shared/rules/builder/preview/candidateSearch.ts`, `src/shared/rules/ruleConditionFacts.ts`
