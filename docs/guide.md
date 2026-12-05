# The user guide

The guide is a second extension page, `src/guide/index.html`, listed as a Vite
input in `vite.config.ts` and never declared in the manifest. It is reached
through `chrome.runtime.getURL` from three places, all of them outside the guide
itself:

- the background service worker on a fresh install (`#/welcome`) and on an
  update that crosses a `major.minor` boundary (`#/roadmap`, decided by
  `src/background/guideOnUpdate.ts`; a patch release opens nothing);
- the launchpad's "Open the user guide" command (the Panel group, and search);
- the last row on Home (`src/sidepanel/components/home/GuideLinkRow.tsx`) and
  Home's first-run invitation above its tasks.

The one chrome-bound fact about the guide, its URL, lives in
`src/shared/guide.ts`. The guide never imports that module. The rationale for
this shape is `docs/adr/0011-user-guide-is-a-chrome-free-page-of-leaf-components.md`.

## Chrome-free

Nothing under `src/guide/` names `chrome.`, and nothing it imports reaches the
extension runtime. The reason is a later deploy: the same page is meant to ship
as a public static site, and a page that touches `chrome.*` cannot.

Two enforcements, because each sees something the other cannot:

1. **The ESLint override** for `src/guide/**` in `eslint.config.js` makes the
   `chrome` global an error. It sees only the guide's own files.
2. **`src/guide/frameRule.test.ts`** walks every runtime import from
   `src/guide` (skipping `import type`, `.css` and `.json`) and fails on the
   first module that is the API facade, the scheduler, the entity cache, the
   snapshot store, a `shared/storage/` store, `shared/guide.ts`, or any module
   outside the guide whose code names `chrome.`. The failure prints the import
   chain that led there.

Storybook proves nothing here: its alias swaps the facade for a spy, so a
component that fetches renders fine in a story and fetches for real inside the
installed page. Trust the test only.

## The hosted guide

The same source ships twice. `vite.config.ts` builds it into the extension
package; `vite.guide.config.ts` builds it as a plain static site, which
`.github/workflows/deploy-pages.yml` copies to `/guide/` on the docs site beside
the component explorer. `npm run build-guide` writes `guide-static/`;
`npm run guide` serves it with HMR.

Three things make the web build different, and only three:

- **No `crx()`.** There is no manifest and no extension. The config is written
  out rather than subtracted from `vite.config.ts`, which is the opposite of
  what `.storybook/main.ts` does, because Storybook auto-merges the app config
  and cannot opt out.
- **`base: './'`.** The bundle is agnostic about the path it is served from, so
  the workflow is the only thing that decides it is `/guide/`. Relative URLs are
  safe here because the hash router never moves the document.
- **`root: src/guide`, and the cost of it.** Tailwind v4 detects sources by
  scanning Vite's `root`, so this build would scan only the guide and drop every
  utility that lives in the leaf components the frames render. `@source '../'`
  in `src/sidepanel/tailwind.css` is what prevents that. Measured with the line
  removed, the stylesheet falls from 90 KB to 59 KB and the page comes out half
  styled, with every gate still green.

### What may differ between the two copies

**The install link, and nothing else.** `src/guide/host.ts` is the only module
that reads the flag, and exactly two components read `IS_HOSTED_GUIDE`:
`shell/Dock` (through its `install` prop, so `Dock.stories.tsx` can render the
hosted foot and axe can review it) and the Open the Panel band in
`chapters/welcome.tsx`, which is the one place the shared copy is actively wrong
for a reader who may not have the extension.

Nothing else may branch on it: not copy, not a fixture, not a frame, not a
status, not a motion decision, not another link. A chapter that reads
differently on the web reads differently in the panel too, and the fix for that
is to rewrite the sentence for both.

An unset flag means `extension`, so a build that forgets it ships the copy that
claims less; `src/guide/host.test.ts` pins that default. The flag decides what
is _rendered_, not what is bundled: `InstallCta` is still present in the
extension's guide chunk, it is simply never reached. Nothing about the address
is secret, so that costs a kilobyte rather than a claim.

## The frame rule

A scene shows the real product: a **leaf component** from
`src/sidepanel/components/**` fed **static fixtures**, never the facade, never
a hook that fetches. A frame may hold local state so a reader can open a row or
a modal; a handler that would write goes to a `noop`.

When the component you want is forbidden, use its presentational child (the
row, the card, the section) or hand the same data to shared primitives. Do not
add a mock, a seam, a context provider, or a `chrome.` reference to get past
the gate. If nothing pure exists for a scene, ship the `Stage` with a short
placeholder paragraph and a `TODO(frame): <what you needed>` comment above it.

Fixtures come from `src/sidepanel/demo/`, so every frame in the guide shows the
same org. Every id is obviously fake (`00gFAKE...`), every email is
`@example.com`.

Check it with `npx vitest run src/guide/frameRule.test.ts`.

## The registries

- `src/guide/chapters.ts` is the table of contents: the `ChapterId` union,
  reading order, each chapter's title, one-line question, and the show's
  `headline` and `subline`. The URL hash is a chapter id (`#/rules`); an
  unknown hash opens `welcome`.

  **The contents are flat.** One chapter per tab, and no chapter under a
  chapter. A tab with a second job worth explaining gets another scene on its
  own page, not an indented row: Users carries the qualification and profile
  scenes (`chapters/parts/userProfile.tsx`), Groups carries the health ones
  (`chapters/parts/groupHealth.tsx`), Rules carries the rule builder's
  (`chapters/parts/ruleBuilder.tsx`, a rung rather than a tab). A parts module
  exports `Scene`s and nothing else (its pure data may sit beside it, as
  `parts/ruleBuilderFixtures.ts` does); the chapter renders them as siblings of
  its own, so each still gets a band and a row in the dock. A frame whose copy
  states what the panel withholds reads the same typed facts the panel does
  (`ruleConditionFacts`, the save gate), so recording a fact rewrites the guide
  too.

- `src/guide/status.ts` is how settled each chapter's subject is. Every
  chapter's chip and the roadmap chapter both read it, so they cannot
  disagree. The two bookend chapters (`welcome`, `roadmap`) are about the
  guide, not a feature, and carry no standing.
- `src/guide/chapters/index.ts` maps id to a lazily loaded component. It is
  keyed by `ChapterId`, so a chapter with no component is a type error.

`src/guide/chapters.test.ts` pins the registry: unique ids, a title of four
words or fewer in Title Case, the hash parser, and a `note` on everything not
shipped.

### Adding a chapter

1. Add the entry to `CHAPTERS` in `src/guide/chapters.ts` (and the id to
   `ChapterId`), in reading order.
2. Add its standing to `CHAPTER_STANDING` in `src/guide/status.ts`.
3. Write `src/guide/chapters/<id>.tsx`, a default-exported `React.FC`:
   `ChapterPage` at the root with its `show`, then two to four `Scene`s and
   nothing between them. Copy `src/guide/chapters/welcome.tsx` for the show and
   `src/guide/chapters/users.tsx` for the scenes. Headline, title, question,
   chip, feedback link and the continue band come from the registries; you do
   not write them.
4. Add one line to `src/guide/chapters/index.ts`.
5. Write `src/guide/chapters/<id>.stories.tsx` under `Guide/Chapters/<id>`,
   using `withGuideShell('<id>')` and `CHAPTER_PARAMETERS` from
   `src/guide/chapters/chapterStory.tsx`: a `Default`, plus one story with a
   `play` per poke-able interaction. Axe-clean, like every story.

Then run the frame rule test, the story file, and `copy.test.ts`.

## Shows

Every chapter opens as a show: one screen with the headline on the left and
the panel on a lit stage on the right, stepping through three to five poses
("beats") once the stage is half in view. The reader scenes follow below and
arrive as they are scrolled to. The kit is `src/guide/show/`:

- `Show` is the band. It reads the headline and chip from the registries and
  takes only `beats` (caption and `hold`, a multiple of `--dur-tell`) and a
  render function from beat index to the stage's contents.
- `useShowPlayer` starts the sequence from an `IntersectionObserver` on the
  stage and steps beats on a timer. Every no-motion path (`motion.ts`'s gate,
  the OS preference, no observer) lands on the last beat at once, so the
  still is also the fallback and a story under `data-motion="off"` is
  deterministic. A show plays once per mount; scrolling never replays it.
- `motion.ts` is the one gate and the one clock for the guide. Durations are
  read from computed style (`readDurToken`), never mirrored as numbers.
- `Assemble` lands pieces one at a time; `useTyped` types a string into a
  real input; `.guide-wipe` reveals a value a component would snap.
- The lit stage is `inert`: a show is watched, the reader scenes are the
  poke-able frames. A beat may open a modal without stealing focus.
- `useRevealOnView` (shell) holds a reader scene's entrances until it is
  reached, under the same gate.
- A show with no `stageLabel` has no frame at all, and takes two screens
  rather than one: the title alone, then the pieces alone, each a snap point,
  each fitted by `FitBox` (`align="start"`, so both hold the same left edge
  however far a short window scales the pieces down). The welcome overture is
  that shape. The pieces are a screen below the fold on first paint, so their
  cascade is held on `data-show-state="waiting"` until `useShowPlayer` sees
  them; `awaitShow` brings the band into view before it waits.
- The overture takes a third screen, by passing `opening` to `Show`: a greeting
  the reader lands on, then the title card, then the contents. The title is
  worth watching and a reader who lands on it has already spent it, so the
  greeting goes first and the card plays when it is scrolled to.

### The title card

`show/KeysTitle.tsx` draws the overture's title, with `show/keysFrame.ts` for
the part of the arithmetic that is the guide's rather than the handoff's (which
part of the film's space a given window sees, how large a film unit may be
drawn, and where the passage goes under it): the mark as 18 keys, arriving
as a track that descends the right of the mark's place and is taken up one key
at a time by the right spoke as the ring rolls; on the frame the ring closes it
unfurls into the Unbound U (the panel's ring → U wave); the U slides left and
the lockup lands beside it, "Unbound" with "for Okta" under it at half size in
neutral-600; then the U curls back into the ring (the panel's U → ring timing)
and the ring leaves as a railroad shed from its bottom spoke, taking "for Okta"
with it, and "Unbound" moves to the middle over the passage.

`show/keysGeometry.ts` is the arithmetic. The roll is transcribed from the
title animation's design handoff; the U, the ring-slot mapping,
the polar blend, the key morph and the tween's easings are imported from
`sidepanel/components/shared/unboundGeometry.ts`, never restated, and scaled
into the film's 1920x1080 space by one adapter (`toFilm`, factor `UNIT`). Its
header states four invariants (18 keys always; track pitch equal to the ring's
arc pitch; no rotation discontinuity at a join, a detach or any hand-over
between the roll and the tween; the settled pose is the panel's U, scaled) and
`keysGeometry.test.ts` pins each. **The closed ring is Okta's logo and is
never held**: it exists for the one frame the arrival hands to the unfurl and
the one frame the curl hands to the railroad. The still, the settled pose and
the reduced-motion frame are the U.

Five things about it are guide decisions rather than the handoff's:

- **It is the one clock driven piece here.** A roll has to be sampled
  continuously, so it runs a frame loop where everything else is a CSS entrance
  on a token delay. The loop exists only while the card is in view.
- **Its clock's unit is `--dur-tell`**, read through `readDurToken`, and its
  scenes are whole multiples of one. Arrive is seven, which is what
  `--guide-overture` already budgets for the overture's assembly. The panel's
  tween is timed in seconds, and `TELLS_PER_HANDOFF_SECOND` (2, the ratio the
  shipped 500ms tell draws) is the one conversion: the unfurl is 2.35 tells,
  the curl 1.3.
- **Its easings are not the `--ease-*` tokens.** Four curves come with the
  roll handoff, paired so the roll reads as one object, and they are named in
  `keysGeometry.ts` for the token role each stands in for. This is the same
  licence `useCountUp` takes. The tween's back-out and smoothstep are the
  panel's own, imported.
- **It has a ceiling, and its passage is measured from what it drew.** The
  frame takes the box's proportions so the card fills it, which means everything
  in it is drawn at the box's height over a film frame and grows for as long as
  the window does. `keysFrame.ts` is that arithmetic: past `MAX_UNIT` screen
  pixels per film unit the frame grows instead of the picture, so the extra room
  a large window has becomes air around the title. The card then publishes the
  two numbers the stylesheet cannot work out, `--guide-card-mid` and
  `--guide-card-drop`, and the passage is placed from them. Neither is an
  optimisation: the card's box is not its band's box (a width plus an intrinsic
  ratio over-constrains the block insets, so the browser drops `bottom`), and the
  card's lowest ink is the U's bowl rather than the lockup. Place the passage at
  a constant `rem` below the band's own `50%`, as it once was, and it lands on
  the mark at every wide size. The card also takes a `max-height` of the room its
  insets ask for, or it cannot be shorter than the window is wide and pushes its
  own passage off a short screen.

- **It is a wide screen treatment**, shown from `64rem`. Its composition is the
  mark with the lockup beside it in a landscape frame, which a phone cannot
  hold at a legible size; narrow, the heading is plain display type, and the
  mark stands above it (below).

Every no-motion path lands on the settled U with the lockup beside it, and so
does the first paint where nothing is going to move, so the still is the
finished picture.

**Where a clock is coming, the first frame is the run's first pose, not the
still.** A clock driven piece has two right first frames and which one it is
depends on whether the clock will run at all, so `motion.willAnimate` is that
one answer and a layout effect paints from it, before the browser paints
anything. Painting the still in both cases is what made the overture's mark
arrive whole and then vanish to build itself; painting nothing at all leaves a
frame of untransformed markup, which for these two is eighteen keys stacked at
the glyph's origin. Scrolling away mid run returns to that first pose rather
than settling, and teardown cancels the clock without repainting, because the
pose belongs to the layout effect.

**Narrow gets the mark, not nothing.** `show/KeysMark.tsx` is shown below
`64rem` and hidden from it, directly opposite the card, and it draws the
arrival and the unfurl into the U at the centre the mark settles on:
`arrivalAt`, which is the card's own first two scenes with `centreAt` taken
out. Same sweep, same cue, same easing, same wave, pinned once in
`keysGeometry.test.ts` — one object at two aspect ratios, not two animations.
What portrait drops is everything the lockup needed: the slide left, the words,
and the railroad that cleared the stage.

Two rules hold it there:

- **It draws no text.** The card once shipped an `IndexSizeError` to every
  phone by measuring SVG text in a subtree the browser was not drawing; this
  one measures nothing at all, so that class of bug cannot recur here.
- **The breakpoint lives in the stylesheet, and both components always
  mount.** A `display: none` element never intersects, so the hidden one's
  `IntersectionObserver` never starts its clock. CSS hiding is not unmounting,
  which is the other half of the same lesson: an effect still runs in a subtree
  nobody can see.

### The shell

Wide (from `lg`), the contents are a white sidebar the full height of the
window, flush to the left edge and closed by one rule on its right: the shape
the Okta admin console's own nav has, so the guide reads as part of the same
product. It is `lg:w-72`, wide enough that the longest chapter title fits on
one line: narrower and the rows overflow sideways and the list grows a
horizontal scrollbar. The title block heads it, the chapter rows scroll
inside it, and the source link sits at its foot.

Narrow, the same nav is a frosted strip along the bottom edge. It floats a
step in from that edge, and on a handset that edge is where the home indicator
lives, so the step and the column's own bottom padding both add
`env(safe-area-inset-bottom)`. `viewport-fit=cover` in `src/guide/index.html`
is what makes that a real number rather than `0px`. Twelve
chapters do not fit a phone, so the strip scrolls horizontally, with the
scrollbar suppressed and a mask fading the glyphs at each end to say there is
more; the current chapter is scrolled into it on mount. The names go with the
scroll, since a tooltip standing above its row cannot survive a scroll
container's clip, so narrow the strip is glyphs plus each row's `aria-label`.

### Sections, headings and frames

Everything a chapter says is under a heading a reader can jump to. There are
two kinds of section and no third:

- **`Scene`** is a feature: heading, `intro`, the panel, the numbered `legend`,
  and an `outro` for what is left to say once the reader has the frame. Prose
  that leads into a feature is that scene's `intro`; prose that follows from it
  is its `outro`. A bare paragraph between two scenes gets no heading, no row
  in the contents and a screen of its own to be stranded on, so there are none.
- **`Band`** is the same contract minus the panel, for a section with nothing
  to show (how to open the panel, what is in the guide, an invitation to file
  an issue). Both register with `sceneRegistry`, so both are listed under the
  current chapter in the dock.

Guide copy names the entity: a user, a group, a rule, an app. It never uses a
personal name or a gendered pronoun for the subject, so a line reads "See why a
user is in each group" and not a sentence about a named person. The title leads
the chapter, and nothing sits over it as a headline. A promise-style line (what
the reader will be able to do) is not a headline above the title: it appears
inside the page, as an example. Existing chapters predate this rule and are
revised when next edited. `chapters.test.ts` still pins each chapter title to
four words or fewer in Title Case, and the chapter registry's `question` field is
where a chapter's question goes.

**A frame is the exception, not the default.** `Stage` draws its box only when
given a `label` (a `Scene` passes `stageLabel`), and a border with a title
strip around a piece of the panel is chrome the panel does not have: it reads
as a screenshot where the page means "this is the thing". Two cases earn it:

1. the show's lit stage, which is the product held up to be looked at; and
2. a scene whose frame does work a bare column cannot: a `Modal` opened inside
   needs a containing block to be centred in (`contain: layout`).

The launchpad does not earn one: it is positioned inside the panel top it
overlays, so a frame showing it open gives it a floor tall enough to open into
(`parts/panelTop`) and no box.

Everywhere else the fixture stands bare on the page at the panel's own width,
with the marker gutter kept so the numbered dots still land beside it.

### One feature per screen

Wide (from `lg`), a chapter is a stack of screens: the show is one, each
scene is one, the continue footer is one, each sized to the viewport less the
gap between them. Narrow, the bands flow, because a scene stacks its frame
above its legend.

The page snaps `y mandatory`, so it never comes to rest between two features
and never waits until it is close enough before it moves. Two conditions open
it, and they are the same query that gives each band a screen, because every
part of it depends on the rest. **Width**: narrow a scene stacks its frame
above its legend and the bands flow, so one feature per screen is not in force
and the snap has nothing to align to. Bands of arbitrary height that are still
mandatory snap targets is the shape that takes a flick on a touch screen and
returns it to where it started, which reads as a page that will not scroll.
**Height**: below `44rem` a window cannot hold a feature in a screen, and a
band sized to one anyway overflows the room it was given. Outside that query
the page simply flows.

What makes the snap work where it does apply is what the snap points are. `ChapterPage` groups
the body into **bands**, and a band is the whole feature: a component child
(`Scene`, or a chapter's own wrapper around one) closes a band, and the plain
markup before it is the prose that introduces it. So the stops are the show,
each band, and the continue footer, each one screen, with nothing between two
of them to be stranded in. Snap on every block instead and a reader lands on
a lone connective sentence with the feature it introduces off screen, which
is what the first cut of this did. A chapter that is prose all the way down
(the roadmap) is one band, taller than the screen, scrolled through a line at
a time by the rule the spec gives for a snap area larger than the snapport.

`scroll-snap-stop: always`, which keeps a flick carrying past a feature, lives
in that query with everything else.

**The gesture's direction moves the page, not its size.** The snap alone is not
enough, because the spec's rule for it is to take the _nearest_ point when a
gesture ends, and on a page whose points are a screen apart that is measured in
Chromium at 1920x1080 as: one wheel tick of anything up to 400px is pulled back
to where it started, 540px is the first that advances, and twelve 60px ticks
120ms apart, 720px of plain intent, never leave the first section at all. A
reader scrolling on is thrown back to the section they were leaving, which is
the defect. `y proximity` was measured as the cheap alternative and is worse:
the slow ticks still fail and a flick comes to rest between two features.

So `shell/useSectionStepping` takes the gesture. A gesture with nothing left to
scroll inside its own section moves to the adjacent point however small it was,
and a section taller than the screen (the roadmap's one band) keeps its own
scrolling until its far edge. Wheel, touch and the keys all follow that one rule,
and one gesture is one step: a flick is dozens of events, so the page is held
until they stop for a quiet period.

Three things are load bearing here. **The stylesheet still owns the boundary** —
the hook reads the root's computed `scroll-snap-type` and does nothing when it
reads `none`, so the `64rem`/`44rem` query above is stated once and narrow, short
and Storybook (which loads no `guide.css`) are excluded for free. **The snap stays
on under it**, because the positions the hook scrolls to come from the same rule,
so the two cannot disagree, and everything the hook does not touch (a scrollbar
drag, find in page, the dock's `scrollIntoView`, a resnap on resize) is still
snapped. **A gesture that belongs to something else is never taken** — browser
zoom, a text field, and any scrollable ancestor with room left in that direction,
found by measuring overflow rather than by a list of selectors, since the same box
scrolls or does not depending on what is in it.

Leaving the overture is the one step taken instantly rather than smoothly. The
dock forms out of the contents as the reader leaves that screen and reconstructs
each row's pose from how far the page has travelled, sampled once, so a scroll
still in flight would leave the rows chasing a moving target.

The arithmetic is separate from the listeners (`shell/sectionSteps`) and pure,
which is the only way any of it is testable: jsdom does no layout, so a rule that
had to read the page could not be tested at all, and the listeners are checked by
hand against a build.

**A band is given a floor, never a fixed height**, and keeps its own
`padding-block`. A band handed exactly one screen that holds more than fits
overflows a centred column out of both ends, and the end that leaves first is
the top, taking the heading with it.

**Everything the page scrolls to keeps a scroll margin, at every width.** The
snap is one caller and it is wide only; the other is the dock's feature links,
which `scrollIntoView` to a scene whatever the window is, and a heading taken to
the top of the viewport with nothing above it reads as cut off rather than
arrived at. `--guide-band-gap` is defined on `:root` for the same reason: it was
once declared only inside the wide query, and a rule outside that query reading
an undefined length is a dropped declaration, not a smaller gap.

A frame never has to be scrolled through either. It keeps its own honest
height (a scene with an open modal really is that tall) and `FitBox` scales it down
to the room its band has (`useFitToView` writes `--guide-fit`), so a reader
reaches the rest of the product without moving inside the frame. The scale is a transform, so the frame's measured height never
moves and the fit cannot feed back on itself; below half size the frame
overflows instead, because smaller than that it cannot be read.

Beats are real leaf components under the frame rule, fed the same fixtures
as the reader scenes; a beat changes which props are live. A component with
an uncontrolled disclosure is opened by remounting it with `defaultExpanded`.
Values that belong together count together (`useCountUp`): a percentage
never reaches 100 beside an ETA that still has seconds left.

Stories: plays query through `readerCanvas` (the show's still renders the
same fixtures as the scenes), and a motion-on story awaits `awaitShow` before
it looks. The headless runner loads no motion scale, so shows there render
their still at once.

### Storyboards

| Chapter   | Beats                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| welcome   | no frame, three screens: a greeting the reader lands on · the title card, which plays when it is scrolled to (`show/KeysTitle.tsx`, or `show/KeysMark.tsx` narrow) · then the contents alone, the dock's own rows drawn at 1.4x, landing one at a time · scroll off that screen and every row travels to the rail as one formation, glyph pivoting on glyph, while the row it left leaves the page on the same frame (`Dock.formFromRail`); the dock's chrome arrives once they land |
| home      | Home lists its tasks by kind, the Okta tab's chip offering Priya · Use here: every Users row takes her name · on Groups, the task that involves her rises under her name                                                                                                                                                                                                                                                                                                             |
| users     | "Ama" types into `UserSearchBar` · hits cascade in `UserSearchResults` · four `GroupMembershipRow`s land · the ambiguous VPN row opens, both candidate rules visible                                                                                                                                                                                                                                                                                                                 |
| groups    | three group rows · the Engineering row expands its preview · the group opens onto Members · `MemberSourceMeter` wipes in and the sum line counts                                                                                                                                                                                                                                                                                                                                     |
| apps      | inventory rows land · a `GroupAppRow` expands its push mapping · four `UserAppRow`s land with their source chips                                                                                                                                                                                                                                                                                                                                                                     |
| rules     | three `RuleCard`s · the person pill flips Tomas to Amara and both `ClauseLedger`s re-evaluate · `RuleImpactModal` opens · its rows cascade                                                                                                                                                                                                                                                                                                                                           |
| policies  | policy card closed · it opens and `PolicyRulesList` cascades · `EmptyState` "Okta said no" rises                                                                                                                                                                                                                                                                                                                                                                                     |
| export    | `EntityPicker` · the filter types into `ExportFilterBox` and the match count counts up · two columns tick on in `ColumnPicker` · `ExportPreviewTable` rises                                                                                                                                                                                                                                                                                                                          |
| history   | three rows · the profile row expands · `AuditLogUndoModal` opens · `ActivityBarView` progresses 35% to 100%, every figure counted together                                                                                                                                                                                                                                                                                                                                           |
| selection | "Nothing ticked" · four users and a group tick in, `SelectionPane` rows cascade, the summary counts per kind · `VerbList` rises · `VerbRunner` confirm with its preflight lines cascading                                                                                                                                                                                                                                                                                            |
| launchpad | Home under the panel top · `Launchpad` opens over it, the Menu button grown into its sections · three letters in the field, the searching line holds · result groups cascade, each heading counting its rows                                                                                                                                                                                                                                                                         |
| roadmap   | type only: headline · status pills count in · entries cascade                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Status vocabulary

`ChapterStatus` is `shipped`, `capped`, `in-progress`, `unresolved`. It mirrors
the tab map in `docs/product.md`; when that table moves, `status.ts` moves with
it. The chip and the roadmap branch on the status value, never on
`STATUS_LABEL`, which is copy and can be rewritten freely (`docs/claims.md`).

## Copy voice

Warm but brief, second person, say what the reader does and what they see.
Name things the way the panel names them. No marketing words.

**No em dashes and no en dashes**, anywhere under `src/guide/` or
`src/sidepanel/components/welcome/`, comments and fixture text included.
`src/guide/copy.test.ts` scans every `.ts`, `.tsx`, `.css` and `.md` file
there for U+2013 and U+2014 and names the file and line of each hit. Use a
comma, a colon, a full stop, or parentheses.

Certainty is mentioned only in passing. If a frame shows an absent value or a
deduced badge, one clause ("the panel says so rather than picking one") is the
most it gets; the guide does not lecture about `docs/claims.md`.

## The first-run welcome

There is no welcome screen and no greeting: the shell renders at once, the panel
top's intro plays once, and a new reader is welcomed on Home by one strip above
the tasks (`src/sidepanel/components/home/GuideInvite.tsx`): "Home lists what
the panel can do in your Okta org, by kind. The user guide walks through every
section.", with **Open the user guide** and **Dismiss**. Two flags, read by
`src/sidepanel/hooks/useFirstRun.ts`, because they record two different acts:

- **The intro played** (`src/shared/storage/greetingStore.ts`, under the key the
  retired greeting wrote, so a reader who has seen the show is not shown it
  again) — the panel's act. The panel top's intro plays once, and the flag is
  written when it reaches rest: played through, skipped, or at rest from the
  start under reduced motion (ADR-0012).
- **The invitation answered** (`src/shared/storage/welcomeStore.ts`, the key
  the old welcome screen wrote, so an earlier dismissal carries over) — the
  reader's act. The invitation stays above Home's tasks until its own buttons
  answer it: open the guide, or dismiss it. Closing the panel or connecting to
  an org does not count.

Each flag is three-valued: `unknown` until its storage read lands, and neither
the intro nor the invitation is shown in that window, so nothing flashes on a
guess.

The launchpad's "Replay the welcome" command clears both flags and switches to
Home: the intro plays again and the invitation returns.

## Links

The guide links to two destinations, GitHub and the Chrome Web Store listing.
Every address comes from `package.json` (`homepage`, `bugs.url`,
`chromeWebStoreId`) through `src/shared/githubLinks.ts` and
`src/shared/storeLinks.ts`, so the guide has no address of its own to go stale.
The store link is shown only by the hosted build, above the source link at the
dock's foot. (`README.md` states the store URL three times in prose, which
Markdown cannot read from `package.json`; those are the known duplicates.) `src/guide/links.ts` adds the
per-chapter new-issue link (title prefilled with the chapter) and the
`EXTERNAL_LINK_PROPS` every outbound anchor spreads (`target="_blank"`,
`rel="noopener noreferrer"`). `src/guide/links.test.ts` pins all three.
