# The user guide

The guide is a second extension page, `src/guide/index.html`, listed as a Vite input
in `vite.config.ts` and never declared in the manifest. Three things outside the guide
open it, through `chrome.runtime.getURL`:

- The background service worker (the extension's background process) opens it on a fresh install (`#/welcome`) and on an
  update that crosses a `major.minor` boundary (`#/roadmap`, decided by
  `src/background/guideOnUpdate.ts`). A patch release opens nothing.
- The launchpad's "Open the user guide" command (the launchpad is the full-width menu of sections).
- The last row on Home (`GuideLinkRow`) and Home's first-run invitation (`GuideInvite`).

The guide's URL, the one fact about it that is bound to the Chrome browser, lives in `src/shared/guide.ts`,
which the guide never imports
([ADR-0011](adr/0011-user-guide-is-a-chrome-free-page-of-leaf-components.md), an architecture
decision record; a leaf component sits at the bottom of the tree and takes its data as props).

Unfamiliar word? See the [glossary](./README.md#glossary).

## Chrome-free

Nothing under `src/guide/` names `chrome.` (the Chrome browser's extension API), and nothing it imports reaches the extension
runtime, because the same page ships as a public static site. Two checks enforce it:

1. **The ESLint override** for `src/guide/**` in `eslint.config.js` makes the `chrome`
   global an error. It sees only the guide's own files.
2. **`src/guide/frameRule.test.ts`** walks every runtime import from `src/guide`
   (skipping `import type`, `.css` and `.json`) and fails on the first module that is the
   API facade (the one hook the panel calls Okta through), the scheduler, the entity cache, the snapshot store, a `shared/storage/`
   store, `shared/guide.ts`, or any module outside the guide whose code names `chrome.`.
   It prints the import chain.

Storybook proves nothing here: its alias swaps the facade for a spy, so a component that
fetches renders fine in a story.

## The hosted guide

The same source ships twice. `vite.config.ts` builds it into the extension package, and
`vite.guide.config.ts` builds it as a static site that `.github/workflows/deploy-pages.yml`
copies to `/guide/` beside the component explorer (`npm run build-guide` writes
`guide-static/`). The web build differs in these ways and no others:

- **No `crx()`.** There is no manifest and no extension.
- **`base: './'`.** The workflow alone decides the bundle is served from `/guide/`.
- **`root: src/guide`.** Tailwind v4 scans Vite's `root`, which would drop every utility
  in the leaf components the frames render. `@source '../'` in
  `src/sidepanel/tailwind.css` prevents that; without it the page is half styled with
  every gate (CI check) green.

**What may differ between the two copies is the install link, and nothing else.**
`src/guide/host.ts` is the only module that reads the flag, and exactly two components
read `IS_HOSTED_GUIDE`: `shell/Dock` (through its `install` prop) and the Open the Panel
band (a full-width section of the guide, not the pinned bar the panel calls a band) in
`chapters/welcome.tsx`. Nothing else branches on it: not copy, a fixture, a
frame (the live panel component a scene shows), a status, motion or another link, so write each sentence for both copies. An unset flag
means `extension`, so a build that forgets it ships the copy that claims less
(`src/guide/host.test.ts` pins that).

## The frame rule

A scene shows the real product: a leaf component from `src/sidepanel/components/**` fed
static fixtures, never the facade and never a hook that fetches. A frame may hold local
state so a reader can open a row or a modal, and a handler that would write goes to a
`noop`.

When the component you want is forbidden, use its presentational child or hand the same
data to shared primitives (components such as `Button`). Do not add a mock, a seam (a point where
tests swap code in), a context provider or a `chrome.`
reference to get past the gate. If nothing pure exists, ship the `Stage` with a short
placeholder paragraph and a `TODO(frame): <what you needed>` comment.

Fixtures come from `src/sidepanel/demo/`, so every frame shows the same org. Every id is
obviously fake (`00gFAKE...`) and every email is `@example.com`.

## The registries

- `src/guide/chapters.ts` is the table of contents: the `ChapterId` union, reading order,
  and each chapter's title, `question`, and the show's `headline` and `subline`. The URL hash
  is a chapter id (`#/rules`), and an unknown hash opens `welcome`.
- `src/guide/status.ts` says how settled each chapter's subject is; the chip (a small status label) and the roadmap
  chapter read it. The two bookends (`welcome`, `roadmap`) carry no standing.
- `src/guide/chapters/index.ts` maps id to a lazily loaded component, so a chapter with no
  component is a type error.

`src/guide/chapters.test.ts` pins the registry: unique ids, a title of four words or fewer
in Title Case, and a `note` on everything not shipped.

**The contents are flat.** One chapter per tab, and no chapter under a chapter. A tab with
a second job gets another scene on its own page, from a parts module
(`chapters/parts/userProfile.tsx` is the reference). A parts module exports `Scene`s and
nothing else, and the chapter renders them as siblings of its own, so each still gets a link in
the chapter's bar. A frame whose copy
states what the panel withholds reads the same typed facts the panel does.

### Adding a chapter

1. Add the entry to `CHAPTERS` in `src/guide/chapters.ts` (and the id to `ChapterId`), in
   reading order.
2. Add its standing to `CHAPTER_STANDING` in `src/guide/status.ts`.
3. Write `src/guide/chapters/<id>.tsx`, a default-exported `React.FC`: `ChapterPage` at
   the root with its `show`, then two to four `Scene`s and nothing between them. Copy
   `chapters/welcome.tsx` for the show and `chapters/users.tsx` for the scenes.
4. Add one line to `src/guide/chapters/index.ts`.
5. Write `src/guide/chapters/<id>.stories.tsx` under `Components/User guide/Chapters/<Id>`, using
   `withGuideShell('<id>')` and `CHAPTER_PARAMETERS` from `chapters/chapterStory.tsx`: a
   `Default`, plus one story with a `play` per poke-able interaction. Axe-clean, like
   every story.

Then run `frameRule.test.ts`, the story file and `copy.test.ts`.

## Shows

Every chapter opens as a show: the headline beside the panel on a lit stage, stepping
through three to five poses ("beats"). The reader scenes follow. The kit is
`src/guide/show/`:

- `Show` reads the headline and chip from the registries and takes only `beats` (a
  caption and a `hold`, a multiple of `--dur-tell`) and a render function from beat
  index to the stage's contents. Beats are leaf components under the frame rule, fed the
  same fixtures as the reader scenes. An uncontrolled disclosure (an expandable section) is opened by remounting
  it with `defaultExpanded`.
- **On the page a framed show is scrubbed.** The band is a track one screen tall plus
  `--guide-beat-len` for each beat after the first, with the headline and stage pinned
  inside it. `useShowPlayer` maps the page's progress through the track to a beat, each
  beat owning a stretch proportional to its `hold`, so scrolling back rewinds the show.
- `BeatScrubber` under the stage carries the caption, a bar that fills with the progress
  (`--guide-show-p`) and one in-page link per beat.
- **The stylesheet switches scrubbing on**: `--guide-scrub: 1` on the track, which the
  hook reads. Where it reads nothing (reduced motion, Storybook) the show is one screen and
  the beats step on a timer from an `IntersectionObserver` (a browser API that reports when an element enters view) on the stage. Every no-motion
  path (`motion.ts`'s gate, the switch that decides whether motion plays; the OS
  preference; no observer) lands on the last beat at once, so a story under
  `data-motion="off"` is deterministic.
- `motion.ts` is the one gate and clock. Durations are read from computed style
  (`readDurToken`), never mirrored as numbers.
- `Assemble`, `useTyped`, `.guide-wipe` and `useCountUp` are the building blocks for what a
  beat animates.
- The lit stage is `inert` (not focusable or clickable): a show is watched, and the reader scenes are the poke-able
  frames.
- A show with no `stageLabel` has no frame and takes two screens, the title alone then
  the pieces alone, each fitted by `FitBox` (`align="start"`). The welcome overture is
  that shape, and passes `opening` for a third screen, a greeting before the title card.
  It is not scrubbed.

Stories query through `readerCanvas`, and a motion-on story awaits `awaitShow` before it
looks. The headless runner loads no motion scale, so shows there render their still.

### The title card

`show/KeysTitle.tsx` draws the overture's title from 18 keys: a rolling ring takes them
up one at a time, unfurls into the Unbound U, and the lockup lands beside it.
`show/keysGeometry.ts` is the arithmetic, and panel geometry from
`sidepanel/components/shared/unboundGeometry.ts` is imported, never restated. **The closed ring is Okta's logo and is never held.** The still, the settled
pose and the reduced-motion frame are the U.

- **It is the one clock-driven piece**, running a frame loop only while the card is in
  view. Its clock's unit is `--dur-tell`, and its scenes are whole multiples of one. Its
  roll easings are not the `--ease-*` tokens (named motion curves).
- **It has a ceiling.** Past `MAX_UNIT` screen pixels per film unit the frame grows
  instead of the picture, and the card publishes `--guide-card-mid` and
  `--guide-card-drop` so the passage is placed from what the card drew.
- **It is a wide-screen treatment**, shown from `64rem`. Narrow, `show/KeysMark.tsx`
  draws the arrival and the unfurl above a plain display headline.
- **Where a clock is coming, the first frame is the run's first pose, not the still.**
  `motion.willAnimate` decides which, and a layout effect paints from it. Painting
  nothing leaves 18 keys stacked at the glyph's origin.

- **It draws no text**, so it cannot fail by measuring SVG text in a subtree the browser is
  not drawing.
- **The breakpoint lives in the stylesheet and both components always mount.** A
  `display: none` element never intersects, so the hidden one's observer never starts its
  clock.

## The shell

From `lg` the contents (the dock, nothing to do with the action strip's dock) are a sidebar (`lg:w-72`, wide enough for the longest chapter title
on one line). Narrow, the same nav is a bar along the bottom edge that adds
`env(safe-area-inset-bottom)` to its offset (`viewport-fit=cover` in `src/guide/index.html`
makes that a real number). The room the bar covers is published as `--guide-dock-reserve`,
so a pinned piece stays clear of it.

**The dock lists chapters and nothing else**, so its rows never move under the pointer on
a chapter change. The current chapter's sections are in the chapter's own bar.

**The chapter's bar** (`shell/LocalNav`) is sticky at the top of the reading column at
every width: the chapter's name, its sections in one line (scrolling sideways when they
outgrow it) with the one being read lit, and a line along its foot that fills with the
page's progress. A section link scrolls to its scene and the hash stays on the chapter.
The bar publishes its measured height as `--guide-top`, the offset every pinned piece sits
under.

**Size follows the window.** The root font size is fluid (`guide.css`), and layout inside
the reading column answers to the column: `.guide-column` is a size container (`guide`).

**A chapter change is a page transition** where the browser has the View Transitions API
and motion is not reduced (`useHashRoute`). Every chapter's chunk is fetched while the
browser is idle after the first paint (`preloadChapters`). A change fetches the next chunk if
it is not in yet, then swaps synchronously inside the transition's update. A chunk already in is handed to
`lazy` as a thenable that settles synchronously, so the chapter renders without suspending. The update never waits on
an animation frame: the browser runs none until it returns, so such a wait stalls the page
until the transition times out. The dock decides once, on first paint, whether it forms out
of the overture, so leaving the welcome chapter never replays its entrance. After a change, focus
moves to the chapter (`#guide-chapter`) and the document title names it.

## Sections, headings and frames

Everything a chapter says is under a heading a reader can jump to. There are two kinds
of section:

- **`Scene`** is a feature: heading, `intro`, the panel, the numbered `legend`, and an
  `outro`. Prose that leads into a feature is its `intro` and prose that follows is its
  `outro`; a bare paragraph between scenes gets no heading and no row in the contents, so
  write none.
- **`Band`** is a section with nothing to show (how to open the panel, an invitation to
  file an issue). Both register with `sceneRegistry` and are listed in the chapter's bar.

**A step's number is printed once, in the legend.** `Marker` wraps the piece of the frame a
step is about and marks it as that step's spot (`data-guide-spot`); it draws nothing. The
step being read lights its spot (`Spotlight`): a ring around it, with the remainder of the
frame dimmed. The legend's other steps step back by colour, never by opacity, so they keep
their contrast.

**A frame is the exception.** `Stage` draws its box only when given a `label` (a `Scene`
passes `stageLabel`), because a border with a title bar is chrome (decorative frame around content) the panel does not
have. Two cases earn it: the show's lit stage, and a scene whose frame does work a bare
column cannot (a `Modal` opened inside needs `contain: layout`). Otherwise the fixture
stands bare at the panel's own width, with no marker gutter. `FitBox` scales a pinned frame
to the room its pin has (`useFitToView` writes `--guide-fit`), so a reader never scrolls
inside one. Below half size (or a box's own `--guide-fit-floor`) a frame too tall is cropped
at its box (`data-guide-cropped`). The floor binds height only: a frame too wide is always
scaled to the column.

## Scrolling

**The page scrolls natively, and nothing in the guide takes a scroll gesture**
([ADR-0033](adr/0033-the-guide-scrolls-natively.md)). There is no `scroll-snap-type` (CSS
that stops scrolling at set points) and no non-passive wheel, touch or key listener. Motion
follows the scroll, and every reading of it goes through `shell/useScrollProgress`: passive
listeners, folded into one `requestAnimationFrame`, attached only while the element is
within a screen of the viewport.

**A scene with more than one step is told by scrolling** (`useSceneSteps`). The step being
read is lit and spotlit. A scene's heading, intro, steps and outro are one rail
(`.guide-scene-rail`), so they pin together. What pins is measured, with no breakpoint, and
written on the scene as `data-pin`:

- **`both`**: side by side, the frame fits the screen at 0.72 of its natural size or more and
  the rail fits too. The frame and the rail both pin under the chapter's bar, the frame
  centred, and the scene is a track one screen tall plus `--guide-step-len` for each step
  after the first. How far the page is through it is the step being read, so the heading and
  every step stay on screen as long as the frame does.
- **`figure`**: the frame fits but the rail does not, or the scene is stacked. The frame pins,
  centred in the room under the chapter's bar, and the steps scroll past.
- **`steps`**: side by side, the frame is too tall to pin readably, so the rail pins and
  the frame scrolls past it.
- **`none`**: one step, reduced motion, or stacked with a frame too tall to pin. The scene
  flows.

Pointing at a step, or focus landing inside a spot, lights it whatever the scroll. Which
half pins is re-decided when the window changes, and when the frame changes size only
while the scene is off screen. The chapter's bar lights the section crossing a line 35% of
the way down the screen, because a pinned scene runs to several screens.

- **A resize keeps the reader's place** (`useKeepPlace`): a section and a fraction through
  it, restored after the window changes shape.
- **A scene never mounts a dialog open on page load**, because an open dialog takes focus.
  It opens on arrival (History's Undo), and `Modal` focuses with
  `preventScroll`, so the page never moves.
- **Entrances are tied to the scroll** where the browser has scroll timelines, on the guide
  page only (`data-guide-page`, set by `main.tsx`) and never under `data-motion="off"`.
  Every range ends inside `entry`, because the last piece on a page can never be scrolled
  to cover the screen. The figure only translates, because the spotlight is measured
  against the frame.
- **Everything the page scrolls to lands under the chapter's bar**, on a
  `scroll-margin-top` of `--guide-top` and a `scroll-margin-bottom` of
  `--guide-dock-reserve`. Never set `scroll-padding-top` on the root: it covers the sticky
  bar itself, and tabbing through the bar's links walks the page backwards. A section link
  calls `window.scrollTo`, never `scrollIntoView`, which scrolls every ancestor that can.

## Status vocabulary

`ChapterStatus` is `shipped`, `capped`, `in-progress` or `unresolved`. It mirrors the tab
map in `docs/product.md`; when that table moves, `status.ts` moves with it. The chip and the
roadmap branch on the status value, never on `STATUS_LABEL`, which is copy
([claims.md](./claims.md)).

## Copy voice

Warm but brief, second person, saying what the reader does and sees. Name things the way
the panel names them, with no marketing words. Copy names the entity (a user, a group, a
rule, an app) and never uses a personal name or a gendered pronoun for the subject. The
title leads the chapter, with no headline over it.

**No em dashes and no en dashes** anywhere under `src/guide/`, comments and fixture text
included. `src/guide/copy.test.ts` scans every `.ts`, `.tsx`, `.css` and `.md` file there
for U+2013 and U+2014 and names the file and line of each hit. Use a comma, a colon, a
full stop or parentheses.

Mention certainty only in passing: a frame that shows an absent value or a deduced badge
gets one clause.

## The first-run welcome

There is no welcome screen. The shell renders at once, the panel top's (the fixed area above the scroller) intro plays once,
and Home shows one invitation above the tasks (`GuideInvite`) with **Open the user guide** and
**Dismiss**. Two flags, read by
`src/sidepanel/hooks/useFirstRun.ts`, record two different acts:

- **The intro played** (`src/shared/storage/greetingStore.ts`) is the panel's act,
  written when the intro reaches rest: played through, skipped, or at rest from the start
  under reduced motion ([ADR-0012](adr/0012-the-concierge-greeting-is-the-one-decorative-motion.md)).
  Its storage key is the retired greeting's.
- **The invitation answered** (`src/shared/storage/welcomeStore.ts`) is the reader's act.
  Only its own buttons answer it; closing the panel or connecting to an org does not.
  Its key is the old welcome screen's.

Each flag is `unknown` until its storage read lands, and nothing shows until then. The launchpad's "Replay the welcome" command clears both
flags and switches to Home.

## Links

Every address comes from `package.json` (`homepage`, `bugs.url`, `chromeWebStoreId`) through
`src/shared/githubLinks.ts` and `src/shared/storeLinks.ts`. The store link shows only in the
hosted build. `src/guide/links.ts` adds the per-chapter new-issue link and the
`EXTERNAL_LINK_PROPS` every outbound anchor spreads (`target="_blank"`,
`rel="noopener noreferrer"`).
