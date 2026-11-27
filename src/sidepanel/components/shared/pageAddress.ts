/**
 * @module sidepanel/components/shared/pageAddress
 * @description Projects what a `PageHeader` already knows about its rung into the
 * {@link sidepanel/contexts/PanelAddressContext.PanelAddress} it publishes.
 *
 * Pure: the header passes its own props in, and the projection decides nothing a
 * tab did not already decide — the section label comes from `TAB_DEFS`, the
 * entity facts from the tab's identity descriptor, the trail from its view stack.
 */
import { TAB_DEFS, type TabType } from '../../tabs';
import type { PanelAddress } from '../../contexts/PanelAddressContext';
import type { EntityIdentityDescriptor } from './identityDescriptor';

/** One view-stack crumb, as `useViewStack`'s `trail` carries it. */
export interface PageAddressCrumb {
  /** Visible label. */
  label: string;
  /** Navigates back to this crumb; absent on the current one. */
  onSelect?: () => void;
  /** The crumb's stable key — the rung's identity in the stack. */
  key?: string;
  /** On the current crumb: puts the stack back as it is now (the panel's Back). */
  restore?: () => void;
}

/** The header props {@link pageAddress} reads. */
export interface PageAddressInput {
  /** The tab the header belongs to. */
  tabId: TabType;
  /** The rung's entity, when it describes one. */
  descriptor?: EntityIdentityDescriptor;
  /** The full view-stack trail, root-first, current last. */
  trail?: ReadonlyArray<PageAddressCrumb>;
  /** The header's subtitle; published as the blurb only on a rung with no entity. */
  subtitle?: string;
  /** The header's back handler. */
  onBack?: () => void;
}

/**
 * The address a header publishes, or `null` when its tab has no section in
 * `TAB_DEFS` (a flagged-off section is unreachable, so it has nothing to say).
 *
 * @param input - See {@link PageAddressInput}.
 */
export function pageAddress({
  tabId,
  descriptor,
  trail,
  subtitle,
  onBack,
}: PageAddressInput): PanelAddress | null {
  const section = TAB_DEFS.find((def) => def.id === tabId)?.label;
  if (section === undefined) return null;

  const idFact = descriptor?.rows.flat().find((fact) => fact.kind === 'id');
  const crumbs = trail ?? [];
  // Below the root the trail holds at least the root and the view on screen.
  const below = crumbs.length > 1;
  // The rung's identity in its stack: every crumb's key, root first. Absent for a
  // tab with no stack, whose place is the section itself.
  const place =
    crumbs.length > 0 ? crumbs.map((crumb, i) => crumb.key ?? `${i}`).join('/') : undefined;

  return {
    tabId,
    section,
    // The root crumb is the section itself and the last crumb is the view on
    // screen, so only the rungs strictly between them are trail.
    trail: crumbs.slice(1, -1).map((crumb) => ({ label: crumb.label, onSelect: crumb.onSelect })),
    name: descriptor?.name,
    current: below ? crumbs[crumbs.length - 1].label : undefined,
    id: idFact?.kind === 'id' ? idFact.value : undefined,
    link: descriptor?.link,
    blurb: descriptor ? undefined : subtitle,
    onUp: onBack,
    // The root crumb's own handler is the stack's pop-to-root.
    popToRoot: below ? crumbs[0].onSelect : undefined,
    place,
    restore: crumbs.at(-1)?.restore,
  };
}
