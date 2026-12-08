# Docs site

Unfamiliar word? See the [glossary](./README.md#glossary).

The static Storybook build is the whole documentation site: the stories, the `docs/*.md`
specs, the decision records and a generated code reference (the sidebar's Code folder and
Symbol index, called Internals in the generators). The sidebar tree is under
[Sidebar taxonomy](./component-explorer.md#sidebar-taxonomy), and running Storybook is in
[component-explorer.md](./component-explorer.md). Two generators write to `.storybook/generated/`
(gitignored), and `docs/site.manifest.json` is the one file that describes the site's
structure. Edit the source, never a generated page.

## The manifest and `gen-doc-pages.mjs`

The manifest holds `groups` (id, sidebar `section`, title, summary) in sidebar order,
`docs` (`src`, `slug`, `title`, `group`, `summary`) in reading order, `adr`, `glossary`
and `internals`. A doc's `summary` completes "Read it when you are…". It feeds the page
header, the listings on Start here and the tables in `docs/README.md`.

**To add a doc, add a `docs` entry.** `src` may be a root file such as `SECURITY.md`.
The generator fails on a `docs/*.md` file (README excepted) with no entry, an unknown
group and a duplicate slug. It writes one MDX wrapper per doc and per decision record
under `.storybook/generated/docs/site/`, the Glossary page, and `glossary.json`,
`site-links.json` and `site-map.json`. A wrapper imports the markdown with `?raw`. A
record's title comes from its H1, its status from its `Status:` line and its summary
from the Decision column of `docs/adr/README.md`.

**Links are rewritten** by `.storybook/lib/doc-links.mjs`. A link to another doc becomes
a Storybook docs URL, with its heading anchor. A link to a repo file becomes a GitHub
link on `main`. A link to `docs/README.md` lands on Start here, and its Glossary section
on the Glossary page. A link the generator finds dead is drawn as plain text.

Flags:

- `--strict` fails on a dead link or anchor (a record's dead link only warns).
  `build-storybook` passes it.
- `--check` is `npm run lint:doc-links`, a CI step. It is strict, writes nothing, and
  also fails when the manifest and the README disagree.
- `--write-readme` rewrites the doc tables in `docs/README.md` between its
  `doc-tables` markers from the manifest, one table per group. The glossary and the
  rest of the README are hand-written.
- `--terms <file>` writes every glossary match, to review the matching policy.

## A folder that is a page

A sidebar folder can have a page of its own. Pressing the folder's name opens that page
and unfolds the folder; the arrow beside the name folds it without leaving the page you
are on. Not every folder has one: the folder opts in.

- **A doc group** opts in with `"overview": true` on its `groups` entry. The generator
  writes the page: the group's title and summary, then its pages with their summaries.
  A doc page's breadcrumb then links to it.
- **Decisions** has the same flag on `adr.group`. Its page is `docs/adr/README.md`.
- **A Code folder** always has one: its `Overview`, with the filter over its modules.

`main.ts` reads the folders from `site-map.json` and `internals-map.json` and hands the
manager a folder-to-page map. `.storybook/folder-pages.tsx` is the sidebar's
`renderLabel`: it draws the folder's name, opens the page on a press or on Enter, and
marks the folder as the current page. The page's own sidebar row is hidden, because the
folder stands in for it. Changing which folders are pages needs a dev-server restart.

## Page chrome

A doc page is a `DocHeader` (breadcrumb from Start here, the title, and the summary, or
a record's status badge and decision), the markdown in `DocMarkdown`, and a `DocFooter`
(next page in the group as a card, previous as a link). `DocHeader` also takes an
`implementedIn` list of Internals pages, which the generator does not pass. Start
here is `.storybook/docs/StartHere.mdx`: its prose, the `PipelineDiagram` (the four
stages of a request, each linked to its doc) and `DocGroups` (every group with its page
summaries; the decisions start folded). `SiteLink` links between pages: a plain
`<a href>` inside the preview iframe does not move the manager, so a click goes to the
manager over the channel.

## The Internals build

`npm run docs` runs TypeDoc, whose entry points are in `typedoc.json`, to
a model in `.storybook/generated/api/`. `gen-internals.mjs` then reads that model and
each source file with the TypeScript compiler API, for the file-local declarations
TypeDoc does not see, the signatures and the import graph. It writes one page per
module (`Reference/Code/<stage>/<folder>/<module>`), an `Overview` per folder, and the A-Z
`Reference/Symbol index`. A module of only interfaces, type aliases and enums is titled "(data shapes)" and sorts
first in its folder.

`internals.stages` in the manifest places each file: the longest matching `prefix`
gives its stage, folder and `explainedIn`, the doc shown as "Part of" when the file's
header names no `@see docs/…` of its own. `internals.barrels` lists re-export-only
files, which get no page. A page's checkbox shows private and internal members, and
the choice is kept in `localStorage` across pages. The run fails on a source file with
no stage, a TypeDoc module with no source, a duplicate id, a re-export-only file that
is not a barrel and a `{@link}` that resolves to nothing. A link to a symbol outside the
entry points, such as a component, opens its source on GitHub.

## Theme and brand

`theme.ts` is the site's one Storybook theme, light only. `manager.ts` and the preview's
`docs.theme` both use it. `main.ts` reads the named values from
`src/sidepanel/tailwind.css` with `scripts/lib/tokens.mjs` and writes them into the
manager and preview heads as `window.__SITE_TOKENS__` and as `:root` variables, because
`theme.ts` is bundled for the browser and cannot read a file. `docs.css` reads the
variables. A missing token fails at config time, and `lint:rules` refuses a raw hex
anywhere in `.storybook/` outside its `scripts/` tooling. `docs.css` sets each docs page as a white card on the app's
canvas grey, scoped to `.sbdocs-content` and the page rail so stories are untouched.
`manager-head.html` holds the favicon and the touch-ups the theme object cannot reach,
which hook only Storybook's `data-*` attributes and never its generated class names.

`staticDirs` serve `assets/brand/` at `/brand/` and `src/sidepanel/fonts/` at `/fonts/`,
so the manager sets in the panel's Inter and Roboto Mono. The sidebar logo is
`assets/brand/unbound-lockup.png`, rendered by
`node scripts/render-store-promos.mjs --lockup` and committed.

## The glossary

Definitions live only in the Glossary section of `docs/README.md`: `##` category
headings, then one line per entry, `- **term**: definition`. `**a, b**` gives an entry two
terms (a trailing "the", "a" or "an" only orders it). A definition ends with a closing
owner link, `([page.md](./page.md))`, naming the page that explains the term, and holds
no other link. The generator fails on a line of another shape, a duplicate term, and an
owner that is not a page.

The matching policy is the manifest's `glossary` block:

- `skip.everywhere`: terms never marked.
- `skip.onPage`: terms not marked on one page, keyed by file.
- `skip.inPhrase`: phrases whose term is not marked.
- `forms`: plurals and inflections, by term.
- `matchCase`: terms matched only as the glossary writes them.

A term is matched as a whole word in any case. It is marked once per `h2` section, not
on a page its entry cites as owner, and not in code, headings, links or table headers.
A term followed by a parenthesis is glossed in place and uses up the section's mark
unmarked. A marked term shows its definition on hover and focus, and the Glossary page
lists the pages that explain and use each entry. A policy entry that names no term
fails `lint:doc-links`.

## Deploy

`.github/workflows/deploy-pages.yml` builds the explorer and the user guide
(`npm run build-guide`, copied under `storybook-static/guide/`) from one commit and
deploys them to this repository's GitHub Pages, with one `.nojekyll` at the root. The
site is at https://samdhenderson.github.io/Okta-Unbound/ and the guide at `/guide/`.
It uses `actions/configure-pages`, `actions/upload-pages-artifact` and
`actions/deploy-pages`, and needs Pages set to the "GitHub Actions" source in the
repository settings. The workflow also runs `src/guide/frameRule.test.ts` as its
gate ([guide.md](./guide.md#the-hosted-guide)). Assets are content-hashed, but a page
loaded just after a deploy can reference a chunk the deploy already replaced and render
blank; a hard reload fixes it.
