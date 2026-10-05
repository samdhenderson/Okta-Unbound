/**
 * @module sidepanel/components/panelTop/LaunchpadLaunchView
 * @description The launchpad before anything is typed: the Okta offer, **Go
 * to**, the entity actions, **Jump back** and the **Panel** commands.
 *
 * Go to is a grid of section tiles ({@link module:sidepanel/components/panelTop/LaunchpadGoTo})
 * and carries no visible eyebrow: the tiles say what they are, and the group
 * keeps "Go to" as its accessible name.
 *
 * Every item is a `menuitem` with `tabIndex={-1}` — the menu moves focus
 * between them — and drops in on the `.menu-cascade` stagger, indexed in
 * reading order so the cascade runs top to bottom.
 */
import React, { useId } from 'react';
import { Button, Eyebrow } from '../shared';
import { useOktaIntent } from '../../contexts/OktaIntentContext';
import LaunchpadGoTo from './LaunchpadGoTo';
import { LaunchpadEntityRow } from './LaunchpadRow';
import type {
  LaunchpadEntity,
  LaunchpadEntityKey,
  LaunchpadOffer,
  LaunchpadSection,
  LaunchpadVerb,
} from './launchpadModel';
import type { TabType } from '../../tabs';

/** Props for {@link LaunchpadLaunchView}. */
export interface LaunchpadLaunchViewProps {
  /** The Okta tab's entity when it differs from the panel's; omitted otherwise. */
  offer?: LaunchpadOffer | null;
  /** Sections for **Go to**. */
  sections: ReadonlyArray<LaunchpadSection>;
  /** The section on screen; Go to's highlight rests on it. */
  currentSection: TabType;
  /** Go to a section. */
  onSelectSection: (id: TabType) => void;
  /** Eyebrow over the actions: the entity's name, or the section's label at its root. */
  actionsLabel: string;
  /** Entity actions, each already wired. The group is omitted when empty. */
  actions: ReadonlyArray<LaunchpadVerb>;
  /** Up to three recently opened entities, current one excluded. */
  recents: ReadonlyArray<LaunchpadEntity>;
  /** Open a recent. */
  onOpenEntity: (entity: LaunchpadEntity) => void;
  /** Panel commands. The group is omitted when empty. */
  commands: ReadonlyArray<LaunchpadVerb>;
  /** The live Okta tab's entity, for a recent's "On Okta tab" tag. */
  oktaEntityKey?: LaunchpadEntityKey | null;
  /** Wrap a handler so choosing it also closes the menu. */
  pick: (run: () => void) => () => void;
}

/** Jump back shows at most this many entities. */
const MAX_RECENTS = 3;

/** One staggered cell. `--i` is the item's place in the cascade. */
const Cascade: React.FC<{ i: number; className?: string; children: React.ReactNode }> = ({
  i,
  className = '',
  children,
}) => (
  <div className={`menu-cascade ${className}`} style={{ '--i': i } as React.CSSProperties}>
    {children}
  </div>
);

/**
 * One entity action. A verb that opens an Okta tab reports hover and focus, so
 * the panel-top mark turns into the ring while it is pointed at.
 */
const ActionItem: React.FC<{ i: number; action: LaunchpadVerb; onClick: () => void }> = ({
  i,
  action,
  onClick,
}) => {
  const intent = useOktaIntent();
  return (
    <div
      className="menu-cascade flex min-w-0"
      style={{ '--i': i } as React.CSSProperties}
      {...(action.opensOkta ? intent : {})}
    >
      <Button
        variant="ghost"
        size="sm"
        icon={action.icon}
        role="menuitem"
        tabIndex={-1}
        onClick={onClick}
      >
        {action.label}
      </Button>
    </div>
  );
};

/** A labelled group of menu items. `hideLabel` names it for assistive tech only. */
const MenuGroup: React.FC<{ label: string; hideLabel?: boolean; children: React.ReactNode }> = ({
  label,
  hideLabel = false,
  children,
}) => {
  const id = useId();
  if (hideLabel) {
    return (
      <div role="group" aria-label={label} className="flex flex-col">
        {children}
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
      <Eyebrow as="div" id={id} className="truncate">
        {label}
      </Eyebrow>
      {children}
    </div>
  );
};

/** The launchpad's launch view. */
const LaunchpadLaunchView: React.FC<LaunchpadLaunchViewProps> = ({
  offer,
  sections,
  currentSection,
  onSelectSection,
  actionsLabel,
  actions,
  recents,
  onOpenEntity,
  commands,
  oktaEntityKey,
  pick,
}) => {
  const shownRecents = recents.slice(0, MAX_RECENTS);
  const actionsStart = sections.length;
  const recentsStart = actionsStart + actions.length;
  const commandsStart = recentsStart + shownRecents.length;

  return (
    <div className="flex flex-col gap-3.5">
      {offer && (
        <div role="group" aria-label="Okta tab" className="menu-cascade">
          <div className="flex items-center gap-2.5 rounded-md bg-primary-light py-2 pr-1.5 pl-3">
            <span className="min-w-0 flex-1 truncate text-xs text-primary-text">
              Okta tab is on <span className="font-semibold text-neutral-900">{offer.name}</span>
            </span>
            <Button
              variant="primary"
              size="sm"
              role="menuitem"
              tabIndex={-1}
              ariaLabel={`Show ${offer.name} here`}
              onClick={pick(offer.onShowHere)}
            >
              Show here
            </Button>
          </div>
        </div>
      )}

      <MenuGroup label="Go to" hideLabel>
        <LaunchpadGoTo
          sections={sections}
          currentSection={currentSection}
          onSelect={(id) => pick(() => onSelectSection(id))()}
        />
      </MenuGroup>

      {actions.length > 0 && (
        <MenuGroup label={actionsLabel}>
          <div className="-ml-1.5 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1">
            {actions.map((action, i) => (
              <ActionItem
                key={action.id}
                i={actionsStart + i}
                action={action}
                onClick={pick(action.run)}
              />
            ))}
          </div>
        </MenuGroup>
      )}

      {shownRecents.length > 0 && (
        <MenuGroup label="Jump back">
          <div className="-ml-1.5 space-y-3">
            {shownRecents.map((entity, i) => (
              <Cascade key={`${entity.kind}:${entity.id}`} i={recentsStart + i}>
                <LaunchpadEntityRow
                  entity={entity}
                  oktaEntityKey={oktaEntityKey}
                  onOpen={pick(() => onOpenEntity(entity))}
                />
              </Cascade>
            ))}
          </div>
        </MenuGroup>
      )}

      {commands.length > 0 && (
        <MenuGroup label="Panel">
          <div className="-ml-1.5 flex flex-wrap gap-1">
            {commands.map((command, i) => (
              <Cascade key={command.id} i={commandsStart + i}>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={command.icon}
                  role="menuitem"
                  tabIndex={-1}
                  onClick={pick(command.run)}
                >
                  {command.label}
                </Button>
              </Cascade>
            ))}
          </div>
        </MenuGroup>
      )}
    </div>
  );
};

export default LaunchpadLaunchView;
