/**
 * @module docsite/internals/useEntryState
 * @description Which entries on a module page are expanded, and which one a link landed on.
 * @see docs/docs-site.md
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasDetail } from './entryDetail';
import { currentHash, navigateDocs } from './navigation';
import type { Entry } from './types';

export interface EntryState {
  isOpen: (anchor: string) => boolean;
  toggle: (anchor: string) => void;
  expandAll: () => void;
  collapseAll: () => void;
  /** The anchor a link landed on, shown even when its visibility is off. */
  revealed: string | null;
  /** Expand the entry owning `anchor`, show it, and scroll to it. */
  reveal: (anchor: string) => void;
}

/** The entry that owns `anchor`: itself, or the entry a member anchor extends. */
const ownerOf = (entries: Entry[], anchor: string) =>
  entries.find((e) => e.anchor === anchor) ??
  entries.find((e) => anchor.startsWith(`${e.anchor}-`)) ??
  null;

/** The anchor the page was opened at, when it names an entry here. */
const landing = (entries: Entry[]) => {
  const hash = currentHash();
  const owner = hash ? ownerOf(entries, hash) : null;
  return owner ? { anchor: hash, owner } : null;
};

const scrollTo = (anchor: string) =>
  window.requestAnimationFrame(() =>
    document.getElementById(anchor)?.scrollIntoView({ block: 'start' }),
  );

export function useEntryState(entries: Entry[]): EntryState {
  // A page opened from a link (`…--docs#e-name`) starts with that entry open and shown.
  const [initial] = useState(() => landing(entries));
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(initial && hasDetail(initial.owner) ? [initial.owner.anchor] : []),
  );
  const [revealed, setRevealed] = useState<string | null>(initial?.anchor ?? null);
  const expandable = useMemo(() => entries.filter(hasDetail).map((e) => e.anchor), [entries]);

  const toggle = useCallback((anchor: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(anchor)) next.delete(anchor);
      else next.add(anchor);
      return next;
    });
  }, []);

  const land = useCallback(
    (anchor: string) => {
      const owner = ownerOf(entries, anchor);
      if (!owner) return false;
      setRevealed(anchor);
      if (hasDetail(owner)) setOpen((prev) => new Set(prev).add(owner.anchor));
      // After the reveal renders: the target may have been hidden or collapsed.
      scrollTo(anchor);
      return true;
    },
    [entries],
  );

  const reveal = useCallback(
    (anchor: string) => {
      if (land(anchor)) navigateDocs(`#${anchor}`);
    },
    [land],
  );

  // Storybook scrolls to the hash before a hidden entry is shown; scroll again once it is.
  useEffect(() => {
    if (initial) scrollTo(initial.anchor);
  }, [initial]);

  return {
    isOpen: (anchor) => open.has(anchor),
    toggle,
    expandAll: () => setOpen(new Set(expandable)),
    collapseAll: () => setOpen(new Set()),
    revealed,
    reveal,
  };
}
