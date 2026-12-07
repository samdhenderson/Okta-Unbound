# Docs

Each doc here has one job. Find the row that matches your task and read that doc;
you rarely need more than one or two. `CONTRIBUTING.md` links the doc that owns each rule.

<!-- doc-tables:start. Generated from docs/site.manifest.json: edit the manifest, then run `node .storybook/scripts/gen-doc-pages.mjs --write-readme`. -->

## Product and system

| Doc                                          | Read it when you are…                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------- |
| [product.md](./product.md)                   | Scoping a feature, adding a tab, or judging whether a write verb earns it |
| [claims.md](./claims.md)                     | Putting a worked-out fact on screen, or writing any user-facing copy      |
| [architecture.md](./architecture.md)         | Understanding the message-passing pipeline, contexts, or `useOktaApi/`    |
| [scheduler.md](./scheduler.md)               | Touching rate limits, concurrency, the plan ledger, or 401 handling       |
| [state-management.md](./state-management.md) | Deciding hook vs context vs local state, or splitting a component         |

## Security

| Doc                                      | Read it when you are…                                             |
| ---------------------------------------- | ----------------------------------------------------------------- |
| [security.md](./security.md)             | Reviewing the trust model, threat model, or the boundary controls |
| [security-risks.md](./security-risks.md) | Looking up a residual risk, or verifying the posture yourself     |
| [SECURITY.md](../SECURITY.md)            | Reporting a vulnerability, or checking which versions get fixes   |
| [PRIVACY.md](../PRIVACY.md)              | Checking what data the extension reads, stores, and never sends   |

## Interface

| Doc                                                  | Read it when you are…                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| [design-system.md](./design-system.md)               | Touching colors, typography, spacing roles, or density                          |
| [components.md](./components.md)                     | Building or using a shared or feature component                                 |
| [component-primitives.md](./component-primitives.md) | Looking up a primitive's props, card and list-row chrome, or a list's controls  |
| [action-bars.md](./action-bars.md)                   | Placing a verb, ranking `primary`, or touching a strip                          |
| [selection-verbs.md](./selection-verbs.md)           | Adding a basket verb or any bulk write: the write flow, its confirm, its result |
| [page-shell.md](./page-shell.md)                     | Working on the shell, the panel top, Back, sticky bands, or the view stack      |
| [ux-guidelines.md](./ux-guidelines.md)               | Working on modals, accessibility, or loading, empty and error states            |
| [motion.md](./motion.md)                             | Touching durations, easings, reduced motion, or a scroll-driven choreography    |
| [activity.md](./activity.md)                         | Changing an Activity pane, its attribution, timeline or pivots                  |
| [rule-builder.md](./rule-builder.md)                 | Changing the rule builder, its preview, or its pending Okta fact checks         |
| [rule-expression.md](./rule-expression.md)           | Touching the Okta EL function catalog, its surfaces, or the expression tree     |
| [api-explorer.md](./api-explorer.md)                 | Touching the Explorer's endpoint catalog, its path field, or hole filling       |
| [guide.md](./guide.md)                               | Adding or changing a user-guide chapter, the hosted build, or first-run         |

## Contributing

| Doc                                              | Read it when you are…                                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| [development.md](./development.md)               | Dealing with logging, secrets, `any`, build, lint, CI, releases, dead code                   |
| [testing.md](./testing.md)                       | Writing, fixing, or removing tests                                                           |
| [component-explorer.md](./component-explorer.md) | Running Storybook, writing a story, or touching viewports and the sidebar                    |
| [docs-site.md](./docs-site.md)                   | Changing the manifest, the generators, the Internals build, the glossary or the site's theme |

## Features and roadmap

| Doc                                            | Read it when you are…                                           |
| ---------------------------------------------- | --------------------------------------------------------------- |
| [features.md](./features.md)                   | Recording what exists, or a feature's status                    |
| [home-feature-list.md](./home-feature-list.md) | Adding, removing or changing a feature: Home's list must follow |
| [features-plan.md](./features-plan.md)         | Scoping or picking up new feature work                          |
| [adr/](./adr/README.md)                        | Writing down a decision whose reasoning must outlive it         |

<!-- doc-tables:end -->

## Glossary

Words the docs use in a way a newcomer would not guess. Where a word also has an
everyday or conflicting meaning, the entry says so.

### Parts of the screen

- **band**: A bar that stays pinned while the page scrolls under it: the page header, the action strip, the activity bar, the export footer ([page-shell.md](./page-shell.md)).
- **chrome**: The fixed frame around the content: the panel top, the Menu button, Refresh. It is not the Chrome browser, though the extension runs in that and `chrome.*` calls are the browser's API. On a card or row it means the border and hover styling, apart from the contents ([page-shell.md](./page-shell.md)).
- **dock, docked**: The action strip scrolling up to the page header and merging with it into one pinned surface ([action-bars.md](./action-bars.md)). The "run dock" is different: the activity bar's list of background writes.
- **launchpad**: The full-width menu opened by the Menu button or ⌘K. It lists every section, searches groups, users, apps, rules and policies, and has Jump back for recent entities ([page-shell.md](./page-shell.md)).
- **pane**: One labelled part of a rung's body, such as a user's Groups, Apps or Profile pane ([components.md](./components.md)).
- **panel top**: The fixed area above the scroller: the path line with Back, the Menu button, the Okta context pill, Selection and Refresh ([page-shell.md](./page-shell.md)).
- **rung**: One screen inside a tab, a list or one entity's detail page. Two other uses: in `claims.md`, a step in the fixed order of evidence an attribution claim tries; and `--sp-rung`, the gap between stacked cards.
- **scroller**: The one scrolling region under the panel top, which sits outside it ([page-shell.md](./page-shell.md)).
- **spine**: A vertical column of tabs. The launchpad's spine is the Menu button grown down into every section. Home's spine is its column of task kinds ([component-primitives.md](./component-primitives.md)).
- **sticky**: Held in place while content scrolls under it.
- **strip**: The `ActionBar`, the row of verbs under a page header. Not the tab strip (a row of tabs) or the intro strip (the first-run intro) ([action-bars.md](./action-bars.md)).
- **surface**: Three uses. A place something appears on screen ("every surface: row, header, filter pill"). A painted layer, such as the gray canvas or a white card ([component-primitives.md](./component-primitives.md)). A place Okta accepts an expression, such as a group rule's condition ([rule-expression.md](./rule-expression.md)).
- **view stack**: How a tab remembers where you are. Drilling in pushes a view and Back pops it. There is no URL router ([page-shell.md](./page-shell.md)).

### Words this project uses in its own way

- **basket**: The users, groups and rules you tick as you browse. It follows you across tabs and shows as Selection in the panel top ([selection-verbs.md](./selection-verbs.md)).
- **bucket**: How the scheduler groups requests for rate limits: `/api/v1/` plus the path's first segment ([scheduler.md](./scheduler.md)).
- **cohort**: The set of entities one run acts on together, such as a group's filtered members. It can be built for one run without touching your basket ([selection-verbs.md](./selection-verbs.md)).
- **descriptor**: Plain data telling the UI what to draw, with no JSX. An `ActionDescriptor` is one verb on the strip ([action-bars.md](./action-bars.md)). An entity descriptor (`groupIdentity`) feeds a `PageHeader` ([page-shell.md](./page-shell.md)). An export descriptor defines one export's fields and filter.
- **gate**: A check that decides whether something may happen. In a hook, gating on `isActive` means doing nothing while the tab is hidden. In the scheduler, a rate-limit gate holds a bucket's requests back ([scheduler.md](./scheduler.md)). In CI, a check that must pass.
- **hedge**: A qualifier such as "probably", or a `?` on a label. The panel asserts or withholds and never hedges ([claims.md](./claims.md)).
- **hole**: A `{name}` placeholder in an API path template, such as `{groupId}` ([api-explorer.md](./api-explorer.md)).
- **plan**: In the scheduler, the request budget an operation declares before spending it ([scheduler.md](./scheduler.md)). Elsewhere, `features-plan.md` is the backlog, and `CONTRIBUTING.md` asks for a short plan before a risky change.
- **preflight**: The read a verb makes before it writes, so the confirm can quote what the write will change ([selection-verbs.md](./selection-verbs.md)).
- **register**: Three uses. The selection register is the action strip's second row, for verbs on what you ticked ([action-bars.md](./action-bars.md)). The feature register is `features.md`. The muted register is the italic `neutral-600` look of text saying the app does not know something ([design-system.md](./design-system.md)).
- **roster**: The people in a group, as its Members pane lists them ([home-feature-list.md](./home-feature-list.md)).
- **snapshot**: The org snapshot, the background's saved copy of the org's groups, apps, rules and app-group assignments, which the panel reads without new requests ([architecture.md](./architecture.md)).
- **tier**: Two uses. In an action strip, the region behind **More**, for verbs with no undo and scoped exports ([action-bars.md](./action-bars.md)). In `product.md`, the three kinds of feature value: Explain, Unbind and Table stakes.
- **verb**: An action the panel offers on an entity or the basket, such as Add, Deactivate or Check user ([action-bars.md](./action-bars.md)).
- **walk**: A read that follows Okta's pages to the end of a list, such as every member of a group ([scheduler.md](./scheduler.md)). In `check:dock` the word is ordinary: visiting each page.
- **withheld**: Three uses. A claim the panel declines to make, with the absence and its reason named ([claims.md](./claims.md)). A feature status: built, deliberately not offered yet ([features.md](./features.md)). A logged request path whose query is replaced with `?<withheld>`.

### Design system, extension and tooling terms

- **advisory, blocking**: A blocking check fails CI and stops a merge. An advisory one (`continue-on-error`) reports and stops nothing: `knip` and `knip:production` ([development.md](./development.md)). The scheduler's plan ledger is "advisory" in another sense: its estimates never hold a request back.
- **autodocs**: The Storybook tag that builds a component's docs page from its stories ([component-explorer.md](./component-explorer.md)).
- **axe**: An automated accessibility checker. A violation fails a story, but the story runner loads no Tailwind, so it cannot judge contrast ([design-system.md](./design-system.md)).
- **barrel**: `components/shared/index.ts`, the one place shared components are imported from ([components.md](./components.md)).
- **boundary, the**: Where Okta's data is checked before the rest of the code sees it: the content script, with zod ([development.md](./development.md)). The scheduler's "message boundary" is the hop between contexts.
- **content script**: Code Chrome injects into Okta pages. It holds the live Okta session, so it is the only place that calls Okta ([architecture.md](./architecture.md)).
- **CSP**: Content Security Policy, the manifest setting that limits what code the extension may run ([security.md](./security.md)).
- **density**: How tight the spacing is: compact, default or comfortable, derived from panel width and never chosen ([design-system.md](./design-system.md)). `ListRow`'s `density` prop is a different thing: it picks the row or the card padding role, with the values `row` and `card`.
- **eyebrow**: The small uppercase label above a section ([design-system.md](./design-system.md)).
- **glyph**: An icon from the `Icon` registry. "Glyph only" means no text label.
- **knip**: A tool that finds unused files, exports and dependencies ([development.md](./development.md)).
- **MV3**: Manifest Version 3, the version of Chrome's extension rules this extension targets.
- **PII**: Personally identifiable information, such as names and emails. It is never logged ([security.md](./security.md)).
- **play function**: Code in a story that interacts with the component and asserts. Without one, a story checks only that it renders and passes axe ([testing.md](./testing.md)).
- **primitive**: A shared component such as `Button`, `ListRow` or `Tabs` ([component-primitives.md](./component-primitives.md)).
- **side panel**: Chrome's side panel, where the extension's UI lives. "The panel" means that UI ([design-system.md](./design-system.md)).
- **skeleton**: A gray placeholder shaped like content still loading ([motion.md](./motion.md)).
- **story**: A Storybook example of one component in one state. It is also a test: it must render and be axe-clean ([component-explorer.md](./component-explorer.md)).
- **token**: A design token is a named value in `tailwind.css`: a color, a spacing role, a duration ([design-system.md](./design-system.md)). An XSRF token is a security value. A cancellation token is the signal that stops a running operation ([scheduler.md](./scheduler.md)).
- **XSRF**: A request-forgery token Okta's page carries. The content script reads it at fetch time and never stores, messages or logs it ([architecture.md](./architecture.md)).
- **zod**: The TypeScript library that validates Okta responses at the boundary ([development.md](./development.md)).

### Okta terms

- **deprovisioned**: The Okta user status `DEPROVISIONED`, which the Admin Console labels Deactivated. Group rules skip these users ([features.md](./features.md)).
- **dialect**: Okta EL comes in two, Classic and OIE. The surface fixes which: group rules take Classic syntax even in an Identity Engine org ([rule-expression.md](./rule-expression.md)).
- **EL, SpEL**: Okta Expression Language is the small language in group rule conditions, mappings, claims and policies. It is based on a subset of SpEL, the Spring Expression Language ([rule-expression.md](./rule-expression.md)).
- **group rule**: A sentence about people: whoever matches its condition goes into its target groups ([rule-builder.md](./rule-builder.md)).
- **IdP**: Identity provider, an external system that vouches for a person's sign-in. Okta can route users to one by domain.
- **OIE**: Okta Identity Engine, one of the two engines an org can run. The other is called Classic.
- **profile mastering, profile source**: When something other than Okta owns a user's attribute, that app is its profile source. The panel reads it off the app row carrying `features: PROFILE_MASTERING` ([claims.md](./claims.md)).
- **SAML**: An XML sign-on standard. The API Explorer's SAML pane decodes a `SAMLResponse` and says what it claims ([api-explorer.md](./api-explorer.md)).
- **System Log**: Okta's record of events, which answers what happened and when. Okta keeps 90 days of it. It is not the panel's own History ([activity.md](./activity.md)).

### General engineering and accessibility terms

- **a11y**: Short for accessibility: whether people using a keyboard or a screen reader can use the panel.
- **accessible name**: The label a screen reader announces for a control.
- **ADR**: Architecture decision record. A short document that keeps the reasoning behind one decision ([adr/](./adr/README.md)).
- **ARIA**: Attributes in the markup that tell a screen reader what an element is and what state it is in.
- **chip, pill**: A small rounded label. A chip shows a value, and a pill is one you can press, such as a filter.
- **combobox**: A text field with a pop-up list of options.
- **cursor**: A marker Okta returns with one page of results that says where the next page starts.
- **debounce**: Wait until typing pauses before acting, so one search runs and not one per keystroke.
- **entity**: One thing in an Okta org that the panel can open: a user, group, app, rule or policy.
- **fan-out**: One action that becomes many requests, such as one call per user in a group ([scheduler.md](./scheduler.md)).
- **feature flag**: A switch in the code that keeps an unfinished section out of the build (`src/sidepanel/featureFlags.ts`).
- **fixture**: Made-up data a test or story runs against.
- **hairline**: A one-pixel line.
- **headless**: A browser run by a script with no window on screen.
- **jsdom**: The simulated browser that unit tests run in. It has no layout, so it cannot see sizes or positions.
- **leaf component**: A component at the bottom of the tree that only draws what it is given.
- **memoised**: Computed once and reused until its inputs change.
- **mounted**: A React component that is currently part of the page, whether or not it is visible.
- **Odyssey**: Okta's design system. The panel borrows its colours and spacing as tokens ([design-system.md](./design-system.md)).
- **roving focus**: A keyboard pattern where Tab reaches a group of controls once and the arrow keys move within it.
- **scheduler**: The part of the extension that queues every Okta request and keeps the panel inside Okta's rate limits ([scheduler.md](./scheduler.md)).
- **service worker**: The extension's background script. Chrome starts and stops it as needed, so it cannot hold state in memory for long.
- **stacking context**: The browser's rule for which layer draws on top of which.
- **working set**: The entities you pinned or recently viewed on Home ([security.md](./security.md)).

## Keeping the docs small

A doc that is short enough to read in one sitting is one somebody can keep true.
`npm run lint:rules` fails a doc that passes its word limit. The limit is 3,200
words, counted the way `wc -w` counts. Three reference docs have a higher limit
because each is one lookup table that would be harder to use in pieces:
`features.md`, `component-primitives.md` and `security.md`. The limits are in
`scripts/rule-exceptions.json`.

When a doc reaches its limit, cut before you split. History, incidents and
rejected options belong in an ADR, and detail a reader can see by opening the
file belongs in the file.

New prose in this repo uses no em dashes. The voice is first-hand and specific,
with little jargon.
