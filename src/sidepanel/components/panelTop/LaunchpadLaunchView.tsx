/**
 * @module sidepanel/components/panelTop/LaunchpadLaunchView
 * @description The launchpad's column before anything is typed: the Okta offer,
 * the entity's actions, **Jump back** and the **Panel** commands. The sections
 * are not here — they are the spine beside the column
 * ({@link module:sidepanel/components/panelTop/LaunchpadSpine}).
 *
 * Every left edge sits on the column's own edge: an action's or a command's
 * hover wash starts where its eyebrow starts, with no negative margin, and its
 * content is inset by `--sp-row-x`. Jump back is one bordered list with its rows
 * divided, not a stack of cards.
 *
 * Every item is a `menuitem` with `tabIndex={-1}` — the menu moves focus between
 * them. Each group rises in on the `.menu-cascade` stagger, after the column's
 * org line and search field.
 */
import React, { useId } from 'react';
import { Button, Eyebrow, ListRow } from '../shared';
import Icon from '../shared/Icon';
import { useOktaIntent } from '../../contexts/OktaIntentContext';
import { LaunchpadEntityRow } from './LaunchpadRow';
import type {
  LaunchpadEntity,
  LaunchpadEntityKey,
  LaunchpadOffer,
  LaunchpadVerb,
} from './launchpadModel';

/** Props for {@link LaunchpadLaunchView}. */
export interface LaunchpadLaunchViewProps {
  /** The Okta tab's entity when it differs from the panel's; omitted otherwise. */
  offer?: LaunchpadOffer | null;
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

/** The column's org line and search field take cascade steps 0 and 1. */
const FIRST_GROUP_STEP = 2;

/**
 * One action or command: glyph and label on a flush row, in a cell that clips
 * the row's wash to rounded corners. A verb that opens an Okta tab reports hover
 * and focus, so the Okta context's ring lifts while it is pointed at.
 */
const VerbItem: React.FC<{ verb: LaunchpadVerb; onClick: () => void }> = ({ verb, onClick }) => {
  const intent = useOktaIntent();
  return (
    <div className="flex min-w-0 overflow-hidden rounded-md" {...(verb.opensOkta ? intent : {})}>
      <ListRow
        as="button"
        role="menuitem"
        tabIndex={-1}
        density="compact"
        frame="flush"
        onClick={onClick}
      >
        <span className="flex min-w-0 items-center gap-2 text-sm text-neutral-700">
          <Icon type={verb.icon} size="sm" className="shrink-0" />
          <span className="truncate">{verb.label}</span>
        </span>
      </ListRow>
    </div>
  );
};

/** A labelled group of menu items, rising in at cascade step `step`. */
const MenuGroup: React.FC<{ label: string; step: number; children: React.ReactNode }> = ({
  label,
  step,
  children,
}) => {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="menu-cascade flex flex-col gap-1.5"
      style={{ '--i': step } as React.CSSProperties}
    >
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
  actionsLabel,
  actions,
  recents,
  onOpenEntity,
  commands,
  oktaEntityKey,
  pick,
}) => {
  const shownRecents = recents.slice(0, MAX_RECENTS);
  let step = FIRST_GROUP_STEP;

  return (
    <>
      {offer && (
        <div
          role="group"
          aria-label="Okta tab"
          className="menu-cascade"
          style={{ '--i': step++ } as React.CSSProperties}
        >
          <div className="flex items-center gap-2.5 rounded-md bg-primary-light py-2 pr-1.5 pl-(--sp-row-x)">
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

      {actions.length > 0 && (
        <MenuGroup label={actionsLabel} step={step++}>
          <div className="grid grid-cols-2 gap-x-1 gap-y-0.5">
            {actions.map((action) => (
              <VerbItem key={action.id} verb={action} onClick={pick(action.run)} />
            ))}
          </div>
        </MenuGroup>
      )}

      {shownRecents.length > 0 && (
        <MenuGroup label="Jump back" step={step++}>
          <div className="overflow-hidden rounded-md border border-neutral-200">
            {shownRecents.map((entity) => (
              <LaunchpadEntityRow
                key={`${entity.kind}:${entity.id}`}
                entity={entity}
                oktaEntityKey={oktaEntityKey}
                frame="flush"
                onOpen={pick(() => onOpenEntity(entity))}
              />
            ))}
          </div>
        </MenuGroup>
      )}

      {commands.length > 0 && (
        <MenuGroup label="Panel" step={step++}>
          <div className="flex flex-wrap gap-x-1 gap-y-0.5">
            {commands.map((command) => (
              <VerbItem key={command.id} verb={command} onClick={pick(command.run)} />
            ))}
          </div>
        </MenuGroup>
      )}
    </>
  );
};

export default LaunchpadLaunchView;
