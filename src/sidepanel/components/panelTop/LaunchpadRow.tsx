/**
 * @module sidepanel/components/panelTop/LaunchpadRow
 * @description One row in the launchpad, as a `ListRow` that is a `menuitem`: a Jump back entry,
 * a search result, or a matched panel command.
 *
 * @remarks
 * - `ListRow` takes the `role` and `tabIndex` a menu item needs, and the menu, not the row,
 *   owns the arrow keys, so the row needs no raw control of its own.
 *
 * @see docs/page-shell.md
 */
import React, { useEffect, useRef } from 'react';
import { ListRow, type ListRowFrame } from '../shared';
import Icon from '../shared/Icon';
import {
  entityKeyOf,
  KIND_TAG,
  type LaunchpadEntity,
  type LaunchpadEntityKey,
  type LaunchpadVerb,
} from './launchpadModel';

/** Props for the entity row. */
interface LaunchpadEntityRowProps {
  /** The entity the row opens. */
  entity: LaunchpadEntity;
  /** Whether the keyboard highlight is on this row (search mode). */
  highlighted?: boolean;
  /** The entity the panel shows, so its row can say "Open now". */
  currentEntityKey?: LaunchpadEntityKey | null;
  /** The live Okta tab's entity, so its row can say "On Okta tab". */
  oktaEntityKey?: LaunchpadEntityKey | null;
  /** Open the entity. The launchpad closes itself afterwards. */
  onOpen: () => void;
  /** `flush` inside Jump back's one bordered list; a card of its own otherwise. */
  frame?: ListRowFrame;
}

/** The right-edge tag: where this entity already is, else its type. */
function entityTag(
  entity: LaunchpadEntity,
  currentEntityKey: LaunchpadEntityKey | null | undefined,
  oktaEntityKey: LaunchpadEntityKey | null | undefined,
): { text: string; located: boolean } {
  const key = entityKeyOf(entity);
  if (key === currentEntityKey) return { text: 'Open now', located: true };
  if (key === oktaEntityKey) return { text: 'On Okta tab', located: true };
  return { text: KIND_TAG[entity.kind], located: false };
}

/**
 * Keep the highlighted row in view as the arrows move it. `scrollIntoView` is
 * absent in jsdom, so it is called only where it exists.
 */
function useScrollIntoViewWhen(active: boolean): React.RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);
  return ref;
}

/** An entity row: name, secondary line, and where-it-is tag. */
export const LaunchpadEntityRow: React.FC<LaunchpadEntityRowProps> = ({
  entity,
  highlighted = false,
  currentEntityKey,
  oktaEntityKey,
  onOpen,
  frame,
}) => {
  const ref = useScrollIntoViewWhen(highlighted);
  const tag = entityTag(entity, currentEntityKey, oktaEntityKey);
  return (
    <ListRow
      as="button"
      role="menuitem"
      tabIndex={-1}
      density="row"
      frame={frame}
      state={highlighted ? 'highlighted' : 'default'}
      onClick={onOpen}
      elementRef={ref}
      dataAttributes={{ 'data-entity-key': entityKeyOf(entity) }}
    >
      <span className="flex min-w-0 items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="line-clamp-2 break-words text-sm font-semibold text-neutral-900">
            {entity.name}
          </span>
          {entity.secondary && (
            <span className="truncate text-xs text-neutral-600" title={entity.secondary}>
              {entity.secondary}
            </span>
          )}
        </span>
        <span
          className={`shrink-0 text-xs ${tag.located ? 'text-primary-text' : 'text-neutral-600'}`}
        >
          {tag.text}
        </span>
      </span>
    </ListRow>
  );
};

/** Props for the command row. */
interface LaunchpadCommandRowProps {
  /** The command the row runs. */
  command: LaunchpadVerb;
  /** Whether the keyboard highlight is on this row. */
  highlighted?: boolean;
  /** Run the command. The launchpad closes itself afterwards. */
  onRun: () => void;
}

/** A panel command matched by search: glyph and label. */
export const LaunchpadCommandRow: React.FC<LaunchpadCommandRowProps> = ({
  command,
  highlighted = false,
  onRun,
}) => {
  const ref = useScrollIntoViewWhen(highlighted);
  return (
    <ListRow
      as="button"
      role="menuitem"
      tabIndex={-1}
      density="row"
      state={highlighted ? 'highlighted' : 'default'}
      onClick={onRun}
      elementRef={ref}
    >
      <span className="flex min-w-0 items-center gap-(--sp-inline)">
        <Icon type={command.icon} size="sm" className="shrink-0 text-neutral-600" />
        <span className="truncate text-sm font-semibold text-neutral-900">{command.label}</span>
      </span>
    </ListRow>
  );
};
