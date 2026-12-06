/**
 * @module sidepanel/components/users/UserProfileAttributeList
 * @description Renders one block's worth of profile attributes in whichever of the three layouts
 * the admin chose: the label/value half of `UserProfilePane`.
 *
 * @remarks
 * - Values are never truncated. Every layout wraps (`break-words` plus `text-pretty`) and the
 *   value column takes whatever height it needs. A `truncate` here would be a regression, since
 *   the values most likely to overflow, such as a street address or a long login, are the ones an
 *   admin opened the profile to read.
 * - Edit mode is a swapped `<dd>`, not a second component. With a `cells` map the matching `<dd>`
 *   renders through {@link module:sidepanel/components/users/ProfileEditCell}, the same cell the
 *   Compare view uses. An attribute with no cell renders the read-only markup unchanged.
 */
import React from 'react';
import { Badge } from '../shared';
import ProfileEditCell from './ProfileEditCell';
import type { ProfileDisplayConfig } from '../../../shared/storage/profileDisplayStore';
import type { AttributeDescriptor } from './profileAttributes';
import type { ProfileRuleReads } from './profileRuleReads';
import type { AttributeEditCell } from '../../hooks/useProfileEdit';

/** The three presentations of an attribute list, from `ProfileDisplayConfig.layout`. */
export type ProfileAttributeLayout = ProfileDisplayConfig['layout'];

/** Props for {@link UserProfileAttributeList}. */
export interface UserProfileAttributeListProps {
  /** The attributes of one category block, already filtered and in display order. */
  attributes: readonly AttributeDescriptor[];
  /** Which presentation to render. */
  layout: ProfileAttributeLayout;
  /** Show the Okta attribute name (`department`, in mono) instead of its human label. */
  showApiNames: boolean;
  /** Whether the "read by rules" chips render at all. */
  showRuleChips: boolean;
  /**
   * Attribute Okta name → the rule names that read it. An attribute absent from
   * the map gets no chip, and `undefined` (no rule was consulted at all) gets no
   * chip anywhere, since a chip is a positive claim that a rule reads the value.
   */
  ruleReads: ProfileRuleReads | undefined;
  /**
   * Attribute Okta name → its edit cell, while the surface is editing. Absent, for
   * the map or for one attribute, is the read-only path. `useProfileEdit` returns
   * an empty map outside edit mode, so a caller may pass it unconditionally.
   */
  cells?: Readonly<Record<string, AttributeEditCell>>;
}

/**
 * Outer list box: the gap between fields, and the grid track in `grid`. `rows` vs.
 * `compact` is a content-density choice the admin makes in
 * `ProfileDisplayOptions`, so the two gaps must stay distinct.
 */
const listClasses: Record<ProfileAttributeLayout, string> = {
  rows: 'space-y-2',
  compact: 'space-y-1',
  // The 150px floor keeps two cards per line at the 360px panel width and lets
  // the grid grow when the panel is docked wider.
  grid: 'grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2',
};

/** One field's box. `rows`/`compact` are a label column beside a value column. */
const fieldClasses: Record<ProfileAttributeLayout, string> = {
  rows: 'flex gap-3',
  compact: 'flex gap-2',
  grid: 'rounded-md bg-canvas p-2',
};

/**
 * The label cell. `shrink-0` is what stops a long value from squeezing the labels
 * out of alignment down the block.
 */
const labelClasses: Record<ProfileAttributeLayout, string> = {
  rows: 'w-28 shrink-0',
  compact: 'w-24 shrink-0',
  grid: 'block mb-1',
};

/**
 * The value cell, also the flex line the rules chip shares with the value. One
 * gap for all three layouts: a value-to-chip pairing is the same role whichever
 * layout is chosen.
 */
const valueClasses: Record<ProfileAttributeLayout, string> = {
  rows: 'min-w-0 flex-1 flex flex-wrap items-center gap-(--sp-inline)',
  compact: 'min-w-0 flex-1 flex flex-wrap items-center gap-(--sp-inline)',
  grid: 'flex flex-wrap items-center gap-(--sp-inline)',
};

/** The field-label type recipe from the design system, label-above-value form. */
const LABEL_TYPE = 'text-xs font-medium text-neutral-600';

/** The value type recipe. `break-words`/`text-pretty` are the no-truncation contract. */
const VALUE_TYPE = 'min-w-0 break-words text-pretty text-sm font-medium text-neutral-900';

/** `1 rule` / `3 rules`. The chip never says "rules" for one. */
function ruleChipLabel(count: number): string {
  return count === 1 ? '1 rule' : `${count} rules`;
}

/**
 * One category block's attributes, laid out per the admin's chosen layout.
 * Rendered as a `<dl>` so each label is programmatically tied to its value.
 */
const UserProfileAttributeList: React.FC<UserProfileAttributeListProps> = ({
  attributes,
  layout,
  showApiNames,
  showRuleChips,
  ruleReads,
  cells,
}) => (
  <dl className={listClasses[layout]}>
    {attributes.map((attribute) => {
      const readers = ruleReads?.[attribute.name];
      const chip = showRuleChips && readers && readers.length > 0 ? readers : undefined;
      const cell = cells?.[attribute.name];

      return (
        <div key={attribute.key} className={fieldClasses[layout]}>
          <dt
            className={`${labelClasses[layout]} ${LABEL_TYPE} ${
              showApiNames ? 'font-mono break-words' : ''
            }`}
          >
            {showApiNames ? attribute.name : attribute.label}
          </dt>
          <dd className={valueClasses[layout]}>
            {cell ? (
              // `w-full` so a control fills the value column rather than
              // shrink-wrapping to the value it happens to hold.
              <div className="w-full min-w-0">
                <ProfileEditCell
                  attribute={attribute}
                  editability={cell.editability}
                  draft={cell.draft}
                  // A cell only exists while the surface is editing. Stated
                  // rather than inferred from `onChange`, which a locked
                  // attribute does not carry.
                  editing
                  onChange={cell.onChange}
                  invalid={cell.invalid}
                  mono={attribute.mono}
                />
              </div>
            ) : attribute.isEmpty ? (
              <span className="text-sm text-neutral-400" title="No value">
                —
              </span>
            ) : (
              <span className={`${VALUE_TYPE} ${attribute.mono ? 'font-mono' : ''}`}>
                {attribute.value}
              </span>
            )}
            {chip && (
              <Badge variant="primary" title={`Read by: ${chip.join(', ')}`}>
                {ruleChipLabel(chip.length)}
              </Badge>
            )}
          </dd>
        </div>
      );
    })}
  </dl>
);

export default UserProfileAttributeList;
