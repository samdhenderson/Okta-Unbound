# UI copy

## Who decides

`docs/claims.md` owns what the panel may say, the vocabulary, and the "Voice"
rules for on-screen claims. Read it first. This file covers only how a string
should sound once `docs/claims.md` is satisfied.

A UI string is product behaviour. In review mode you propose a replacement. You
apply one only when the session's task is to change that string. Either way,
search tests and stories for the old text before you finish, and check Home's
rows (`docs/home-feature-list.md`) if the string names a feature.

## The voice

The reader is an Okta admin in the middle of a task. Use the words they would
use with a colleague. Say what happened, and say what they can do next when
there is something to do. Keep it short enough to read in a glance at a narrow
side panel.

Two strings already do this well:

- `src/sidepanel/components/policies/PoliciesListPanel.tsx:91`: "Okta refused
  the read. An admin role with policy read access can list app authentication
  policies; this one cannot, so the panel has nothing to show."
- `src/sidepanel/components/entityActivity/EntityActivityPane.tsx:225`: "Okta
  did not answer the read, so no activity is shown."

Each names who did what in plain words, and each ends on what the admin is
looking at.

Some habits that help:

- Use Okta's words and the panel's own labels. If a word comes from the code
  ("verdict", "walk", "rung"), an admin has not met it.
- If the string needs a term an admin might not know, say what it means in the
  same sentence.
- One idea per sentence. A hint under a button can be two short sentences.
- End a full sentence with a full stop.

## The tells that show up here

- **The em dash as a connector.** Split the sentence.
- **Internal vocabulary.** Words from type names and specs that reached the
  screen.
- **Filler adjectives and adverbs.** "Advanced", "actually", "meaningful".
- **The panel talking about itself.** A string that explains the panel's
  principles when the admin wanted the result.

## Before and after

### A dash joining two thoughts

Before, `src/sidepanel/components/groups/detail/groupDetailView/GroupDetailViewOverlays.tsx`:

> Reads the user and their groups — two requests, writes nothing.

After:

> Reads the user and their groups. Two requests, and nothing is written.

Before, `src/sidepanel/components/groups/detail/GroupPushSection.tsx:44`:

> Push mappings were not loaded for this group — reload the groups list to
> check.

After:

> Push mappings were not loaded for this group. Reload the groups list to
> check.

### Internal vocabulary

Before, `src/sidepanel/components/users/BlastRadiusReport.tsx:246`:

> No group rule's verdict about this user moves under this edit, so no
> membership is predicted to change.

After:

> This edit changes no group rule's result for this user, so no membership is
> predicted to change.

Before, `src/sidepanel/components/groups/compare/GroupComparisonView.tsx:56`:

> A group's members could not be read, so no overlap is shown: figures from some
> of the groups would understate every one of them.

After:

> A group's members could not be read, so no overlap is shown. Figures from only
> some of the groups would all be too low.

### Filler

Before, `src/sidepanel/components/groups/GroupsListPanel.tsx:269`:

> Try a different search term or load all groups for advanced filtering

After:

> Try a different search term, or load all groups to filter them.

Before, `src/sidepanel/components/groups/detail/GroupAccessSection.tsx:113`:

> What membership in this group actually gives a member.

After:

> What membership in this group gives a member.

## Things to check before you propose a string

- The word for each concept matches the "One word per concept" table in
  `docs/claims.md`.
- A number in the string is one the app knows. If the old string had a count,
  the new one has the same count.
- You have not turned a named absence into something softer. "Could not be
  read" and "not loaded" are different facts, and `docs/claims.md` explains why
  each keeps its own words.
