/**
 * @module guide/shell/Dock
 * @description The contents, as the panel's rail turned on its side.
 *
 * One row per chapter, each with the glyph the panel's own rail uses for that
 * tab, so the dock reads as the rail. Under the current chapter its features
 * (the scenes on the page) are listed and the one the reader is on is lit,
 * following the scroll through `sceneRegistry`. A feature link scrolls to
 * its scene; a chapter link is a plain anchor to the chapter hash, so the
 * browser's history does the paging.
 *
 * Wide: a white sidebar the full height of the window, closed by one rule on
 * its right, the way the Okta admin console's own nav is built. The rows
 * scroll inside it and the source link sits at its foot. Narrow: a strip
 * along the bottom edge, icons only, labels on hover.
 *
 * Motion: the rows cascade in through `useStaggerReveal`. On the welcome
 * chapter's first paint the dock instead waits out the overture, whose second
 * screen draws these same rows at 1.4x (`data-guide-seat`); when the reader
 * scrolls off that screen, each dock row is animated from the pose of its
 * counterpart there (a FLIP on the Web Animations API, on the motion tokens)
 * and that counterpart leaves the page on the same frame, so a row is only
 * ever in one place. The dock's own chrome, the title block and the rules
 * and the source link, arrives once the rows have landed, so the nav
 * assembles around them. A row with no counterpart cascades in behind.
 */
import React, { useEffect, useRef, useState } from 'react';
import pkg from '../../../package.json' with { type: 'json' };
import { CHAPTERS, type ChapterId, hashFor } from '../chapters';
import { EXTERNAL_LINK_PROPS, GITHUB_HOME_URL } from '../links';
import { IS_HOSTED_GUIDE } from '../host';
import InstallCta from './InstallCta';
import { motionAvailable, readDurToken } from '../show/motion';
import BrandMark from '../../sidepanel/components/shared/BrandMark';
import Icon from '../../sidepanel/components/shared/Icon';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { useStaggerReveal } from '../../sidepanel/hooks/useStaggerReveal';
import { useSceneRegistry } from './sceneRegistry';
import { useScrolled } from './useScrolled';

export interface DockProps {
  chapter: ChapterId;
  /**
   * Hold the dock back until the reader leaves the overture's contents
   * screen, then form it out of the rows standing there. Set on the welcome
   * chapter's first paint.
   */
  formsOnScroll?: boolean;
  /**
   * Offer the install link at the foot. Defaults to what the build is
   * (`guide/host`); a prop so a story can render the hosted foot, which is
   * otherwise unreachable outside the static site build.
   */
  install?: boolean;
}

const ROW =
  'guide-dock-row press-subtle flex items-center gap-2.5 rounded-md py-1.5 text-sm text-neutral-700 no-underline transition-colors duration-(--dur-instant) hover:bg-neutral-100 hover:text-neutral-900 active:bg-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

const FEATURE =
  'guide-dock-feature press-subtle block rounded-md py-1 pr-2 pl-3 text-xs leading-5 text-neutral-600 no-underline transition-colors duration-(--dur-instant) hover:bg-neutral-100 hover:text-neutral-900 active:bg-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

/** Scroll a feature into view; the hash stays on the chapter. */
function goTo(event: React.MouseEvent<HTMLAnchorElement>, id: string, reduced: boolean) {
  event.preventDefault();
  document.getElementById(id)?.scrollIntoView({
    block: 'start',
    behavior: reduced ? 'auto' : 'smooth',
  });
}

/**
 * Where the overture's rows stand, and the scroll position the page rests at
 * while the reader is looking at them.
 *
 * `leaveAt` is that position: the band's own place in the document, less the
 * scroll margin the snap leaves above it, plus whatever of the band does not
 * fit on the screen. Wide, a band is one screen and that is nothing; narrow,
 * the bands flow and a tall one is read by scrolling through it, so it is not
 * left until its foot has been reached.
 *
 * Everything the flight needs is derived from it: when to leave (the reader
 * has scrolled past it) and where from (a row's viewport position at rest is
 * its position now, corrected by how far the page has already travelled
 * beyond it). Correcting rather than reading rects live is what makes the
 * flight survive `scroll-snap: y mandatory`, which can throw the page most of
 * a screen before a scroll event is ever heard.
 */
function overtureBand(): { leaveAt: number } | null {
  const seat = document.querySelector<HTMLElement>('[data-guide-seat]');
  const band = seat?.closest<HTMLElement>('.guide-show');
  if (!band) return null;
  const margin = parseFloat(getComputedStyle(band).scrollMarginTop);
  const gap = Number.isFinite(margin) ? margin : 0;
  const rect = band.getBoundingClientRect();
  const viewport = window.innerHeight || document.documentElement.clientHeight;
  const settled = rect.top + window.scrollY - gap;
  return { leaveAt: settled + Math.max(0, rect.height + gap - viewport) };
}

/**
 * Move each dock row from the pose of the overture row with the same title,
 * and take that row off the page at the same instant. Rows with no counterpart
 * are left to the cascade. Returns whether anything moved.
 *
 * Not a cross-fade between two objects: the overture draws the dock's own
 * rows at 1.4x, so one FLIP per row carries the thing the reader was reading
 * into the rail. Three things make it read:
 *
 * - **The glyph is the pivot.** Both rows are full-width boxes in containers
 *   of different widths, so their box centres are not the same point; their
 *   glyphs are. The transform scales about the dock glyph's centre and
 *   translates glyph centre to glyph centre, which lands the two glyphs on
 *   each other exactly and fans the name out of it in proportion.
 * - **The travel is added back.** By the time a scroll event fires,
 *   `scroll-snap: y mandatory` may already have thrown the page most of a
 *   screen. Every row is put back to where it stood while the reader was
 *   looking at it, which is a moment ago (`overtureBand`).
 * - **The stagger is a formation, not a queue.** A step of a thirtieth of the
 *   duration puts half a row's travel between the first and the last, so the
 *   column reads as one body moving rather than a dozen separate flights.
 */
function formFromRail(list: HTMLElement): boolean {
  const seats = document.querySelectorAll<HTMLElement>('[data-guide-seat]');
  const frame = overtureBand();
  if (!seats.length || !frame) return false;
  const duration = readDurToken('--dur-tell');
  const easing = getComputedStyle(document.documentElement)
    .getPropertyValue('--ease-standard')
    .trim();
  if (!duration || !easing) return false;
  // How far the page has already carried the rows out of the pose the reader
  // last saw them in.
  const travelled = window.scrollY - frame.leaveAt;
  const step = duration / 30;
  let flew = false;
  // The list is the sidebar's scroll container, and a scroll container clips:
  // left alone it would swallow the first half of every row's travel and the
  // flight would only appear once each row had already arrived. Nothing can
  // scroll during the flight anyway, so the clip is lifted for its duration.
  const release = () => {
    list.style.overflow = '';
  };
  seats.forEach((seat, index) => {
    const title = seat.getAttribute('data-guide-seat');
    const from = seat.querySelector<HTMLElement>('[data-overture-glyph]');
    const to = list.querySelector<HTMLElement>(`[data-dock-glyph="${title}"]`);
    const row = to?.closest<HTMLElement>('a');
    if (!from || !to || !row) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    if (!a.height || !b.height) return;
    const scale = a.height / b.height;
    const box = row.getBoundingClientRect();
    const dx = a.left + a.width / 2 - (b.left + b.width / 2);
    const dy = a.top + travelled + a.height / 2 - (b.top + b.height / 2);
    row.style.transformOrigin = `${b.left + b.width / 2 - box.left}px ${
      b.top + b.height / 2 - box.top
    }px`;
    row
      .animate(
        [{ transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transform: 'none' }],
        { duration, easing, delay: index * step, fill: 'backwards' },
      )
      // The origin is only for the flight. Left behind it would pivot the
      // row's press response around its glyph instead of its centre.
      .addEventListener('finish', () => {
        row.style.transformOrigin = '';
      });
    flew = true;
  });
  // The rows are in the rail now, so they are no longer on the page they came
  // from: all of them, on the same frame, because a row is in one place at a
  // time. `data-flown` rather than a forwards fill, which would leave the row
  // a containing block for anything the overture ever puts over it.
  if (flew) {
    list.style.overflow = 'visible';
    // The last row to leave is the last to land, so its finish is the whole
    // flight's. A timer, not its `finish` event, so a row that never animates
    // (a tab in the background, an interrupted animation) still puts the
    // scroll container back.
    window.setTimeout(release, duration + seats.length * step + duration);
    document
      .querySelectorAll<HTMLElement>('[data-guide-tile]')
      .forEach((tile) => tile.setAttribute('data-flown', ''));
  }
  return flew;
}

const Dock: React.FC<DockProps> = ({
  chapter,
  formsOnScroll = false,
  install = IS_HOSTED_GUIDE,
}) => {
  // The cascade is the stagger hook's, except when the dock forms out of the
  // overture: then whole rows fly and the chrome follows (`guide.css`).
  const setRailRef = useStaggerReveal(!formsOnScroll);
  const listRef = useRef<HTMLOListElement | null>(null);
  const reduced = useReducedMotion();
  const scrolled = useScrolled(24);
  const { scenes, active } = useSceneRegistry();

  // Hold until the overture hands over, but only when there is one to form
  // out of; with no motion the dock is simply there.
  const [held, setHeld] = useState(() => formsOnScroll && !reduced && motionAvailable());

  // The overture is two screens, the title and then the contents. The dock is
  // the reader's reward for leaving the second of them: it holds while the
  // rows are still being looked at, and goes the instant the page moves off
  // that screen, so the flight is the answer to the scroll that caused it.
  useEffect(() => {
    if (!held) return;
    const read = () => {
      const frame = overtureBand();
      if (frame && window.scrollY > frame.leaveAt + 1) setHeld(false);
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, [held]);

  // The moment the hold lifts, form the dock out of the overture.
  const formed = useRef(false);
  useEffect(() => {
    if (held || !formsOnScroll || formed.current || !listRef.current) return;
    formed.current = true;
    if (reduced || !motionAvailable()) return;
    formFromRail(listRef.current);
  }, [held, formsOnScroll, reduced]);

  // Narrow the strip scrolls, so the chapter being read has to be brought
  // into it, or a reader who opens a late chapter finds the strip showing the
  // first seven and no sign that they are on one of the others.
  // Wide it never overflows sideways, and this does nothing.
  useEffect(() => {
    const list = listRef.current;
    if (!list || list.scrollWidth <= list.clientWidth) return;
    const row = list.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row) return;
    const seat = row.getBoundingClientRect();
    const strip = list.getBoundingClientRect();
    list.scrollLeft += seat.left - strip.left - (strip.width - seat.width) / 2;
  }, [chapter, held]);

  const attach = (node: HTMLOListElement | null) => {
    listRef.current = node;
    setRailRef(node);
  };

  return (
    <nav
      aria-label="Contents"
      className="guide-dock fixed inset-x-3 bottom-3 z-30 rounded-full border border-neutral-200 px-2 py-1.5 lg:static lg:inset-auto lg:flex lg:h-full lg:flex-col lg:rounded-none lg:border-t-0 lg:border-r lg:border-b-0 lg:border-l-0 lg:bg-white lg:px-4 lg:py-6"
      data-scrolled={scrolled || undefined}
      data-held={held || undefined}
      data-formed={(formsOnScroll && !held) || undefined}
    >
      <div className="guide-dock-chrome sr-only lg:not-sr-only lg:mb-5 lg:flex lg:flex-col lg:gap-0.5 lg:border-b lg:border-neutral-200 lg:px-2 lg:pb-4">
        <p className="mb-2 flex items-center gap-2.5">
          <BrandMark size="seal" colorway="primary" nudge={-1} decorative />
          <span className="flex flex-col">
            <span className="text-2xl leading-tight font-semibold tracking-tight text-neutral-900">
              Unbound
            </span>
            <span className="text-xs text-neutral-600">for Okta</span>
          </span>
        </p>
        <h1 className="text-base font-semibold tracking-tight text-neutral-900">User guide</h1>
        <p className="text-[11px] tabular-nums text-neutral-500">Version {pkg.version}</p>
      </div>
      <ol
        ref={attach}
        className="guide-dock-list rise-in-stagger flex items-center justify-between gap-0.5 lg:min-h-0 lg:flex-1 lg:flex-col lg:items-stretch lg:justify-start lg:overflow-x-hidden lg:overflow-y-auto"
        data-testid="guide-rail"
      >
        {CHAPTERS.map((def, index) => {
          const current = def.id === chapter;
          return (
            <li
              key={def.id}
              className="group relative"
              style={{ '--guide-i': index } as React.CSSProperties}
            >
              <a
                href={hashFor(def.id)}
                aria-current={current ? 'page' : undefined}
                aria-label={def.title}
                className={`${ROW} lg:pl-2 ${
                  current ? 'font-semibold text-neutral-900' : ''
                } px-1.5 lg:pr-2`}
              >
                <span
                  aria-hidden="true"
                  data-dock-glyph={def.title}
                  className={`guide-dock-glyph flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                    current ? 'bg-primary-light text-primary-text' : 'text-neutral-500'
                  }`}
                >
                  <Icon type={def.icon} size="sm" />
                </span>
                <span
                  aria-hidden="true"
                  className="guide-dock-label pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white lg:static lg:mb-0 lg:translate-x-0 lg:bg-transparent lg:px-0 lg:py-0 lg:text-sm lg:text-inherit"
                >
                  {def.title}
                </span>
              </a>
              {current && scenes.length ? (
                <ol className="guide-dock-features mt-0.5 mb-1.5 hidden flex-col gap-0.5 border-l border-neutral-200 lg:flex lg:ml-5.5 lg:pl-1.5">
                  {scenes.map((scene) => (
                    <li key={scene.id}>
                      <a
                        href={`#${scene.id}`}
                        aria-current={active === scene.id ? 'location' : undefined}
                        className={`${FEATURE} ${
                          active === scene.id ? 'font-medium text-primary-text' : ''
                        }`}
                        onClick={(event) => goTo(event, scene.id, reduced)}
                      >
                        {scene.title}
                      </a>
                    </li>
                  ))}
                </ol>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div className="guide-dock-chrome hidden lg:mt-auto lg:block lg:border-t lg:border-neutral-200 lg:pt-4">
        {install ? <InstallCta variant="rail" /> : null}
        <p className="px-2 text-[11px] text-neutral-500">
          <a
            href={GITHUB_HOME_URL}
            {...EXTERNAL_LINK_PROPS}
            className="rounded-sm underline-offset-2 hover:text-neutral-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Source and issues on GitHub
          </a>
        </p>
      </div>
    </nav>
  );
};

export default Dock;
