/**
 * Folders that are pages: a sidebar folder with an overview page
 * opens its overview page when its name is pressed, and the arrow beside it still
 * opens and closes it. See docs/docs-site.md, "A folder that is a page".
 * @module
 */
import React, { useEffect, useRef } from 'react';
import { useStorybookState } from 'storybook/manager-api';
import type { API } from 'storybook/manager-api';

declare global {
  interface Window {
    __FOLDER_PAGES__?: Record<string, string>;
  }
}

/** Sidebar folder id → the entry id of its overview page, set by `main.ts`. */
const PAGES = window.__FOLDER_PAGES__ ?? {};

interface SidebarItem {
  id: string;
  name: string;
  type: string;
}

const FolderLabel: React.FC<{ item: SidebarItem; page: string; api: API }> = ({
  item,
  page,
  api,
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const current = useStorybookState().storyId === page;

  useEffect(() => {
    const row = ref.current?.closest('button');
    if (!row) return undefined;
    // Capture phase, so a press on the name of an open folder can stop here and leave it open.
    const onClick = (event: MouseEvent) => {
      const onName = ref.current?.contains(event.target as Node) ?? false;
      // `detail` is 0 for a click made by Enter or Space.
      if (!onName && event.detail !== 0) return;
      api.selectStory(page);
      if (row.getAttribute('aria-expanded') === 'true') event.stopPropagation();
    };
    row.addEventListener('click', onClick, true);
    return () => row.removeEventListener('click', onClick, true);
  }, [api, page]);

  return (
    <span ref={ref} data-folder-page={current ? 'current' : 'idle'}>
      {item.name}
    </span>
  );
};

/** `sidebar.renderLabel`: a folder with an overview page gets a name that opens it. */
export function renderLabel(item: SidebarItem, api: API): React.ReactNode {
  const page = item.type === 'group' ? PAGES[item.id] : undefined;
  return page ? <FolderLabel item={item} page={page} api={api} /> : item.name;
}
