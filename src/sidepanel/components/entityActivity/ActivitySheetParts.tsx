/**
 * @module sidepanel/components/entityActivity/ActivitySheetParts
 * @description The small pieces the detail sheet's sections share: a titled section, a
 * label-and-value row, the stated absence and the value-menu trigger.
 *
 * @remarks
 * - Pure render. Every value is tenant data, rendered as escaped text.
 *
 * @see docs/activity.md
 */
import React, { useId } from 'react';
import { IconButton } from '../shared';
import Icon from '../shared/Icon';
import type { FacetKey } from '../../activity/activityFilterModel';
import type { OktaAdminTarget } from '../../../shared/utils/oktaUrl';

/**
 * Opens the shared row value menu for one value; the menu itself belongs to the caller.
 * `okta` is the entity's Admin Console target, offered in the menu as *Open in Okta*.
 */
export type ValueMenuHandler = (
  facet: FacetKey,
  value: string,
  label: string,
  anchor: HTMLElement,
  okta?: OktaAdminTarget | null,
) => void;

/** One titled section of the sheet. */
export const SheetSection: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-1 pt-(--sp-inline)">
      <h3 id={headingId} className="text-xs font-semibold text-neutral-600">
        {title}
      </h3>
      {children}
    </section>
  );
};

/** A label-and-value list. */
export const SheetFacts: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-sm">{children}</dl>
);

/** One row of a {@link SheetFacts} list. */
export const SheetFact: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <>
    <dt className="text-xs text-neutral-600">{label}</dt>
    <dd className="m-0 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 wrap-anywhere text-neutral-900">
      {children}
    </dd>
  </>
);

/** The house words for a field the event lacked, in the non-answer register. */
export const NotLogged: React.FC = () => (
  <span className="italic text-neutral-600">Not logged</span>
);

/** The trigger for the shared value menu; renders nothing without a handler or a safe value. */
export const ValueMenuButton: React.FC<{
  facet: FacetKey | null;
  value: string | null;
  label: string;
  okta?: OktaAdminTarget | null;
  onValueMenu?: ValueMenuHandler;
}> = ({ facet, value, label, okta, onValueMenu }) => {
  if (!onValueMenu || !facet || !value) return null;
  return (
    <IconButton
      label={`More actions for ${label}`}
      variant="subtle"
      hasPopup="menu"
      className="shrink-0"
      onClick={(e) => onValueMenu(facet, value, label, e.currentTarget, okta)}
    >
      <Icon type="more" size="sm" />
    </IconButton>
  );
};
