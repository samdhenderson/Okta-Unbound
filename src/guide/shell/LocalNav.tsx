/**
 * @module guide/shell/LocalNav
 * @description The chapter's own bar: its name, its sections, and how far through it the reader
 * is, held at the top of the reading column.
 *
 * @remarks
 * - The contents (`Dock`) list chapters and nothing else. The current chapter's sections live
 *   here, in one line that scrolls sideways when it outgrows the bar, so the bar's height
 *   never depends on how many sections a chapter has.
 * - A section link scrolls to its scene and the hash stays on the chapter. The lit link
 *   follows the scroll (`sceneRegistry`) and is kept in view inside the bar without moving
 *   the page.
 * - It publishes its measured height as `--guide-top` on the root: the offset every pinned
 *   piece of the page sits under and the scroll margin every link lands with.
 * - The line along its foot fills with the page's progress, written as `--guide-page-p` from
 *   a passive scroll listener, so it moves every frame without a render.
 *
 * @see docs/guide.md
 */
import React, { useEffect, useRef } from 'react';
import { chapterById, type ChapterId } from '../chapters';
import Icon from '../../sidepanel/components/shared/Icon';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { useSceneRegistry } from './sceneRegistry';

export interface LocalNavProps {
  chapter: ChapterId;
}

const LINK =
  'guide-localnav-link shrink-0 rounded-full px-3 py-1 text-sm whitespace-nowrap no-underline transition-colors duration-(--dur-instant) ease-(--ease-standard) focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

const LocalNav: React.FC<LocalNavProps> = ({ chapter }) => {
  const def = chapterById(chapter);
  const { scenes, active } = useSceneRegistry();
  const reduced = useReducedMotion();
  const bar = useRef<HTMLElement | null>(null);
  const strip = useRef<globalThis.HTMLOListElement | null>(null);

  // Publish the bar's height for everything that pins under it.
  useEffect(() => {
    const node = bar.current;
    if (!node) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--guide-top', `${node.offsetHeight}px`);
    publish();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(publish) : null;
    observer?.observe(node);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--guide-top');
    };
  }, []);

  // The page's progress, along the bar's foot.
  useEffect(() => {
    const node = bar.current;
    if (!node) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      const p = room > 0 ? Math.min(1, Math.max(0, window.scrollY / room)) : 0;
      node.style.setProperty('--guide-page-p', p.toFixed(4));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [chapter]);

  // Keep the lit section in view inside the strip, never by moving the page.
  useEffect(() => {
    const list = strip.current;
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    const link = list.querySelector<HTMLElement>(`[href="#${active}"]`);
    if (!link) return;
    const left = link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2;
    list.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });
  }, [active, reduced]);

  const goTo = (event: React.MouseEvent<globalThis.HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    const target = document.getElementById(id);
    if (!target) return;
    // The window only: `scrollIntoView` also scrolls every ancestor that can,
    // which lurches the shell. The section's own scroll margin is the offset.
    const margin = parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0;
    const top = window.scrollY + target.getBoundingClientRect().top - margin;
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <nav ref={bar} aria-label={`${def.title} sections`} className="guide-localnav">
      <div className="flex items-center gap-3 py-2.5">
        <p className="flex shrink-0 items-center gap-2 text-sm font-semibold text-neutral-900">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 items-center justify-center rounded-md bg-primary-light text-primary-text"
          >
            <Icon type={def.icon} size="xs" />
          </span>
          <span className="hidden sm:inline">{def.title}</span>
        </p>
        <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-neutral-300 sm:block" />
        <ol ref={strip} className="guide-localnav-list flex min-w-0 flex-1 items-center gap-1">
          {scenes.map((scene, index) => (
            <li key={scene.id} style={{ '--guide-i': index } as React.CSSProperties}>
              <a
                href={`#${scene.id}`}
                aria-current={active === scene.id ? 'location' : undefined}
                className={LINK}
                onClick={(event) => goTo(event, scene.id)}
              >
                {scene.title}
              </a>
            </li>
          ))}
        </ol>
      </div>
      <div aria-hidden="true" className="guide-localnav-progress" />
    </nav>
  );
};

export default LocalNav;
