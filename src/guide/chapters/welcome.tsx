/**
 * @module guide/chapters/welcome
 * @description The opening chapter: the overture, how to open the panel, what it is for, and
 * where the rest of the guide goes.
 *
 * @remarks
 * - A bookend chapter, so it carries no status chip.
 * - The overture is the one show with no frame, and it takes three screens: a greeting, the
 *   title card saying what the panel is, and the contents. The contents stand on the canvas as
 *   the dock's own rows drawn large, landing one at a time on the same left edge the title held.
 *   Scroll off that screen and those rows travel to the edge and are the dock
 *   (`Dock.formFromRail`), so the nav is never introduced: it is the thing the reader was just
 *   reading, moved.
 * - Nothing in a frame here wears chrome the panel does not wear: the panel top is its own
 *   white band, so it is not wrapped in a card. Every piece is the real component fed local
 *   state, under the frame rule (`docs/guide.md`): nothing here, or anything it imports,
 *   reaches the API, storage, or `chrome`.
 * - One reader scene shows the top of the panel, poke-able: the path field, the Menu button at
 *   its right, and the launchpad open over them with the button grown down into its list of
 *   sections (`parts/panelTop`). Choosing a section closes the launchpad and the path line
 *   takes the section's name. The section count the copy quotes is read from the launchpad's own
 *   list, and the contents list from the chapter registry, so neither can drift from the panel
 *   or the dock.
 * - The scene ties its markers to their legend rows: hovering (or tabbing into) the marked
 *   panel top tints its sentence in the legend and halos its dot, and hovering the sentence
 *   rings the frame. The link is local state in this file, so the shell's `Marker` and `Legend`
 *   contracts stay as they are. Nothing in the tie moves: a ring and a tint, on the instant
 *   duration, and the dot never changes place.
 *
 * @see docs/guide.md
 */
import React, { createContext, useContext, useMemo, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Band from '../shell/Band';
import InstallCta from '../shell/InstallCta';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import Headline from '../show/Headline';
import KeysTitle from '../show/KeysTitle';
import KeysMark from '../show/KeysMark';
import { CHAPTERS, chapterById, hashFor } from '../chapters';
import { IS_HOSTED_GUIDE } from '../host';
import Icon from '../../sidepanel/components/shared/Icon';
import { LAUNCHPAD_SECTIONS } from '../../sidepanel/components/panelTop/launchpadModel';
import { GuidePanelTop } from './parts/panelTop';
import { sectionLabel, type GuidePlace } from './parts/panelTopFixtures';

const noop = () => {};

const NUMBER_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** How many sections the Menu button lists, as a word. Counted, never typed into the copy. */
const GO_TO_COUNT = NUMBER_WORD[LAUNCHPAD_SECTIONS.length] ?? String(LAUNCHPAD_SECTIONS.length);

/* ------------------------------------------------------------------------ */
/* The marker-to-legend tie                                                  */
/* ------------------------------------------------------------------------ */

interface HotState {
  hot: number | null;
  setHot: React.Dispatch<React.SetStateAction<number | null>>;
}

const HotContext = createContext<HotState>({ hot: null, setHot: noop });

/** Holds which marker (by number) the reader is on, for one scene. */
const HotScope: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hot, setHot] = useState<number | null>(null);
  const value = useMemo(() => ({ hot, setHot }), [hot]);
  return <HotContext.Provider value={value}>{children}</HotContext.Provider>;
};

/** Pointer and focus handlers that mark `n` hot while the reader is on it. */
function useHot(n: number) {
  const { hot, setHot } = useContext(HotContext);
  return {
    isHot: hot === n,
    handlers: {
      onPointerEnter: () => setHot(n),
      onPointerLeave: () => setHot((current) => (current === n ? null : current)),
      onFocus: () => setHot(n),
      onBlur: (event: React.FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setHot((current) => (current === n ? null : current));
        }
      },
    },
  };
}

/**
 * The framed side of the tie. Goes directly inside a `Marker`, so the shell's
 * dot is its next sibling: when hot, the wrapper rings itself and the dot grows
 * a halo, both on the instant duration. The dot's place never changes.
 */
const HotTarget: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => {
  const { isHot, handlers } = useHot(n);
  return (
    <div
      data-guide-target={n}
      data-hot={isHot || undefined}
      className="ring-primary-highlight ring-offset-1 ring-offset-canvas transition-shadow duration-(--dur-instant) ease-(--ease-standard) data-hot:ring-2 [&+span]:transition-shadow [&+span]:duration-(--dur-instant) [&[data-hot]+span]:ring-4 [&[data-hot]+span]:ring-primary-highlight"
      {...handlers}
    >
      {children}
    </div>
  );
};

/** The legend side of the tie: the sentence tints when its marker is hot. */
const HotText: React.FC<{ n: number; children: React.ReactNode }> = ({ n, children }) => {
  const { isHot, handlers } = useHot(n);
  return (
    <span
      data-guide-legend={n}
      data-hot={isHot || undefined}
      className="-mx-1.5 -my-0.5 block rounded px-1.5 py-0.5 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-hot:bg-primary-light"
      {...handlers}
    >
      {children}
    </span>
  );
};

/* ------------------------------------------------------------------------ */
/* The panel top scene                                                       */
/* ------------------------------------------------------------------------ */

/** Where the scene opens: Home, the section a first-time reader lands on. */
const HOME: GuidePlace = { section: 'home' };

/** The readout's sentence for a place. */
function placeLine(place: GuidePlace): React.ReactNode {
  const section = sectionLabel(place.section);
  if (!place.entity) {
    return (
      <>
        <span className="font-medium text-neutral-900">{section}</span> is on screen, and the
        address says so.
      </>
    );
  }
  return (
    <>
      <span className="font-medium text-neutral-900">{place.entity.name}</span> is open in {section}
      .
    </>
  );
}

/**
 * The panel top, poke-able, with a readout under it that names the place on
 * screen. The launchpad is open as the reader arrives; a pick closes it and
 * moves the path line. The frame holds a floor tall enough for the open
 * launchpad, so opening it never moves the readout. The readout keeps its line
 * box too; only its words change, and they rise in on each change.
 */
const PanelTopScene: React.FC = () => {
  const [place, setPlace] = useState<GuidePlace>(HOME);
  const key = place.entity?.id ?? place.section;
  return (
    <div className="flex flex-col gap-2">
      <Marker n={1} align="top">
        <HotTarget n={1}>
          <div className="min-h-[540px]">
            <GuidePanelTop initial={HOME} openOnMount onPlaceChange={setPlace} />
          </div>
        </HotTarget>
      </Marker>
      <p className="mt-1 h-5 text-xs leading-5 text-neutral-600" aria-live="polite">
        <span key={key} className="inline-block animate-rise-in">
          {placeLine(place)}
        </span>
      </p>
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* The overture                                                              */
/* ------------------------------------------------------------------------ */

/**
 * The contents, with a screen to themselves. The overture has no frame on
 * purpose: what it shows is not the product in a box but the guide's own map,
 * and a reader meeting it for the first time should meet the sections before
 * the chrome around them.
 *
 * This is the dock, before the dock exists: the same rows, the same glyphs,
 * drawn at 1.4x. Every measurement
 * below is that multiple of the dock's own: a 28px glyph becomes 40, a 10px
 * gap becomes 14, a 14px name becomes 20. That is what makes the flight an
 * identity rather than a cross-fade: when the reader scrolls off this screen
 * each dock row is animated from the pose of the row here
 * (`Dock.formFromRail`, which finds them by `data-guide-seat` and matches the
 * title), so the thing that was being read is the thing that arrives in the
 * rail. The row here goes at the same instant, because a row is in one place
 * at a time.
 *
 * Hidden from assistive technology, all of it: this is a picture of the
 * contents, and the contents themselves are a real list of links further
 * down, with the dock as a second copy. A third would be twelve more tab
 * stops to the same twelve places.
 */
const SEAT = 'flex items-center gap-3.5 py-2';

const GLYPH = 'flex shrink-0 items-center justify-center rounded-lg';

const Contents: React.FC = () => (
  <div aria-hidden="true">
    <Assemble as="ul" selector="[data-guide-seat]" className="flex flex-col">
      {CHAPTERS.map((def) => {
        // Welcome is the chapter being read, so it wears the tint its dock
        // row wears. One point of colour in the column, and it is a fact, not
        // an accent: it says where you are.
        const current = def.id === 'welcome';
        return (
          <li key={def.id} data-guide-tile>
            <span data-guide-seat={def.title} className={SEAT}>
              <span
                data-overture-glyph
                className={`${GLYPH} h-10 w-10 ${
                  current ? 'bg-primary-light text-primary-text' : 'text-neutral-500'
                }`}
              >
                <Icon type={def.icon} size="lg" />
              </span>
              <span
                className={`text-xl leading-6 tracking-tight ${
                  current ? 'font-semibold text-neutral-900' : 'text-neutral-700'
                }`}
              >
                {def.title}
              </span>
            </span>
          </li>
        );
      })}
    </Assemble>
  </div>
);

const WELCOME = chapterById('welcome');

/**
 * What the card resolves into. The animation sends the lockup's byline off with
 * the track and leaves the name standing; this is the paragraph that says what
 * that name is, so it belongs to the title screen rather than to the band below
 * it, which is about opening the panel and not about what the panel is.
 */
const LEAD_IN = (
  <p className="text-base leading-7 text-pretty text-neutral-800">
    Unbound for Okta is a side panel that sits beside the Okta admin console. It answers the
    questions the console makes you work for: why does this person have this, who breaks if I change
    it, prove it, and now fix it. You never leave the page you are on.
  </p>
);

/**
 * The screen a reader lands on. Type only: a greeting, what the panel is, and
 * an invitation to scroll. Both sentences come from the registry, so the first
 * thing a reader is told cannot drift from what the dock and the contents say
 * about the same chapter.
 *
 * It exists so the title card does not open the guide. A card that plays on
 * arrival is spent before anyone is looking at it; one screen down, it plays
 * when the reader gets there.
 */
const Greeting: React.FC = () => (
  <div className="flex flex-col gap-8">
    <p className="guide-eyebrow text-sm text-neutral-600">Unbound for Okta user guide</p>
    <Headline size="hero" text={WELCOME.title} subline={WELCOME.subline} />
    <p
      className="guide-subline flex items-center gap-1.5 text-sm text-neutral-500"
      style={{ '--guide-i': 3 } as React.CSSProperties}
    >
      Scroll to begin
      <Icon type="chevron-down" size="sm" className="shrink-0" />
    </p>
  </div>
);

/**
 * The overture, across three screens: the greeting, the title card, then the
 * contents alone. Two beats, and the rows land one at a time once the last
 * screen is reached, so the cascade happens in front of the reader rather than
 * a screen above them. Glyph and name travel together, because a row is one
 * object, the same object that flies to the rail.
 */
const OVERTURE: ShowSpec = {
  hero: true,
  opening: {
    greeting: <Greeting />,
    card: <KeysTitle passage={LEAD_IN} />,
    mark: <KeysMark />,
  },
  beats: [
    {
      caption: 'Every section of the panel, and every page of this guide.',
      hold: 4,
    },
    { caption: 'Scroll. They move to the edge and stay with you.' },
  ],
  render: () => <Contents />,
};

/* ------------------------------------------------------------------------ */
/* The chapter                                                               */
/* ------------------------------------------------------------------------ */

/** Every chapter after this one, in reading order. */
const contents = CHAPTERS.filter((def) => def.id !== 'welcome');

const PROSE = 'max-w-(--guide-prose-w) text-sm leading-relaxed text-neutral-700';
const LEAD = 'max-w-(--guide-prose-w) text-base leading-7 text-neutral-800';

/**
 * A row in the contents list: title and question on one target, with the
 * response layer of the shell's prev/next links.
 */
const CONTENTS_LINK =
  'press-subtle -mx-3 flex flex-col gap-0.5 rounded-md px-3 py-2 no-underline transition-colors duration-(--dur-instant) hover:bg-neutral-100 active:bg-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

const WelcomeChapter: React.FC = () => (
  <ChapterPage id="welcome" show={OVERTURE}>
    <Band title="Open the Panel">
      <p className={LEAD}>
        Pin the extension from the puzzle-piece menu in the toolbar, then click its icon. Or
        right-click anywhere on an Okta admin page and choose <strong>Open Unbound for Okta</strong>
        .
      </p>
      <p className={PROSE}>
        The panel reads the Okta admin tab in front of it and stays open while you move between tabs
        in that window. It works through the session you are already signed in with, so there is no
        token to paste and nothing of yours is stored.
      </p>
      {/*
       * The one place the shared copy is wrong for a web reader: it tells them
       * to open a panel they may not have. Inside the Band, not beside it, so
       * the hosted build has the same bands and the same snap points as the
       * extension build (`ChapterPage` closes a band on a component child).
       */}
      {IS_HOSTED_GUIDE ? <InstallCta variant="band" /> : null}
    </Band>

    <HotScope>
      <Scene
        title="Navigating Unbound"
        intro="The top of the panel, live, with the launchpad open over it. Choose a section from the column under the Menu button, or press the button to open the launchpad again."
        legend={[
          {
            text: (
              <HotText n={1}>
                The Menu button at the top right opens the launchpad, growing down into a column of
                all {GO_TO_COUNT} sections with the one on screen shaded. Choose one and the path
                beside the button takes its name, then the name of whatever you open there. Once you
                have moved, Back at the start of the path names the place before and takes you
                there, even in another section.
              </HotText>
            ),
          },
        ]}
        outro={
          <>
            Command K on a Mac, or Ctrl K everywhere else, opens the same launchpad with the caret
            in its search field. The blue pill under the path is your Okta tab: it says whether the
            panel is live, and when the Okta tab moves to something else it offers Show here until
            you take it or dismiss it. Selection is in the column under the Menu button as well as
            behind the count beside Refresh, which appears once you tick something; with nothing
            ticked it opens on your saved Collections.
          </>
        }
      >
        <PanelTopScene />
      </Scene>
    </HotScope>

    <Band title="Contents">
      <p className={PROSE}>
        One chapter per section, in the order the panel lists them, each built around the one
        question that section answers. Open any of them now, or take them in order from the
        contents.
      </p>
      <ol className="flex max-w-(--guide-prose-w) flex-col gap-1">
        {contents.map((def) => (
          <li key={def.id}>
            <a href={hashFor(def.id)} className={CONTENTS_LINK}>
              <span className="text-sm font-medium text-primary">{def.title}</span>
              <span className="text-sm leading-snug text-neutral-600">{def.question}</span>
            </a>
          </li>
        ))}
      </ol>
    </Band>
  </ChapterPage>
);

export default WelcomeChapter;
