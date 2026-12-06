/**
 * @module sidepanel/components/users/UserProfilePane
 * @description The Profile pane of the user detail rung: every attribute of the user's profile,
 * in the admin's own categories and order, with the rules that read them marked.
 *
 * @remarks
 * - Attributes are the evidence group rules read to grant access, so a `{n} rules` chip sits
 *   beside any value a currently granting rule consults (`profileRuleReads`), and the header
 *   counts "read by rules that grant access" beside the plain attribute count.
 * - That whole axis withholds when `ruleReads` is `undefined` (nothing consulted the rules)
 *   rather than rendering the `0` and the empty filter result an empty map would give. There are
 *   no chips and no count in the header, and the `Used by rules` pill is stood down: focusable
 *   still, carrying the reason as its accessible description.
 * - It renders and holds no configuration: `attributes` and `config` arrive as props, and the
 *   save confirmation is mounted by {@link module:sidepanel/components/users/UserDetailPanel}.
 *   `Save` only calls {@link ProfileEditControls.onSave}. The pane is editable when the rung
 *   hands it {@link UserProfilePaneProps.edit} and {@link UserProfilePaneProps.cells}; the draft,
 *   diff and write live in {@link module:sidepanel/hooks/useProfileEdit}.
 * - Display customization renders `ProfileDisplayEditor` here, in place of the section list. The
 *   editor owns a local draft and hands the whole config back through
 *   {@link ProfileDisplayCustomizeControls.onCommit} on Done. That makes value-editing and
 *   display-customizing mutually exclusive, since both take over the same rows.
 * - Grouping lives in `profileAttributeBlocks`, so this file holds state and chrome only.
 * - Filter text and pill are local state. Panes are hidden rather than unmounted, so a filter
 *   typed here survives a trip to another pane and back.
 */
import React, { useMemo, useState } from 'react';
import { Badge, EmptyState, Eyebrow, FilterPill, IconButton, Input, Skeleton } from '../shared';
import Icon from '../shared/Icon';
import type { ProfileDisplayConfig } from '../../../shared/storage/profileDisplayStore';
import type { AttributeDescriptor } from './profileAttributes';
import { buildAttributeBlocks } from './profileAttributeBlocks';
import type { ProfileRuleReads } from './profileRuleReads';
import UserProfileAttributeList from './UserProfileAttributeList';
import UserProfilePaneHeader, {
  type ProfileDisplayCustomizeControls,
  type ProfileEditControls,
} from './UserProfilePaneHeader';
import ProfileDisplayEditor from './ProfileDisplayEditor';
import type { AttributeEditCell } from '../../hooks/useProfileEdit';

/** Props for {@link UserProfilePane}. */
export interface UserProfilePaneProps {
  /**
   * Every attribute of this user's profile from `allProfileAttributes`, empty
   * ones included, already filtered for security-sensitive keys.
   */
  attributes: readonly AttributeDescriptor[];
  /** The admin's reconciled display configuration from `useProfileDisplayConfig`. */
  config: ProfileDisplayConfig;
  /**
   * Attribute Okta name → the names of the rules that read it *and* currently
   * grant this user access. Attributes absent from the map carry no chip.
   *
   * `undefined` means **no rule was consulted**: the org rule inventory or this
   * user's memberships never arrived. The pane then renders no chips, drops the
   * rule-read count from its header and stands the `Used by rules` pill down, rather
   * than showing the `0`/empty list an empty map would produce.
   */
  ruleReads: ProfileRuleReads | undefined;
  /**
   * The display-customization mode flag and verbs. Absent renders no gear and
   * no editor, as on a surface that does not offer customization at all.
   */
  customize?: ProfileDisplayCustomizeControls;
  /** Render placeholders instead of the list while the profile/schema loads. */
  isLoading?: boolean;
  /**
   * The pane-level edit verbs and the state deciding which of them show. Absent on
   * a surface that does not offer editing at all.
   */
  edit?: ProfileEditControls;
  /**
   * Attribute Okta name → its edit cell, from `useProfileEdit`. Empty outside
   * edit mode, so it may be passed unconditionally; an attribute without a cell
   * renders read-only.
   */
  cells?: Readonly<Record<string, AttributeEditCell>>;
}

/** `1 field` / `4 fields`. */
function fieldCountLabel(count: number): string {
  return count === 1 ? '1 field' : `${count} fields`;
}

/**
 * The user's profile attributes, grouped the way this admin reads profiles, with
 * the rules that read them marked.
 */
const UserProfilePane: React.FC<UserProfilePaneProps> = ({
  attributes,
  config,
  ruleReads,
  customize,
  isLoading = false,
  edit,
  cells,
}) => {
  const [filter, setFilter] = useState('');
  const [onlyRuleRead, setOnlyRuleRead] = useState(false);

  const isCustomizing = customize?.isCustomizing ?? false;

  /**
   * Whether the rules were consulted at all. With no map there is nothing to
   * filter *by*, so the pill stands down and its state is ignored, since a filter that
   * silently matched nothing would read as "no attribute is read by a rule".
   * Derived rather than reset into state, so the pill comes back pressed if the
   * admin had it on when the inventory finally lands.
   */
  const canFilterByRuleRead = ruleReads !== undefined;
  const isOnlyRuleRead = onlyRuleRead && canFilterByRuleRead;

  /**
   * Entering customize mode drops the `Used by rules` pill: an editor scoped to
   * the attributes some rule reads could not file the rest. The text filter is
   * carried in, where it is a *find*: the editor honours it and disables its drag
   * handles while it is set.
   */
  const beginCustomizing = (): void => {
    setOnlyRuleRead(false);
    customize?.onBegin();
  };

  const blocks = useMemo(
    () =>
      buildAttributeBlocks(attributes, config, ruleReads, { filter, onlyRuleRead: isOnlyRuleRead }),
    [attributes, config, ruleReads, filter, isOnlyRuleRead],
  );

  const shown = blocks.reduce((sum, block) => sum + block.attributes.length, 0);
  const total = new Set(attributes.map((attribute) => attribute.name)).size;
  // Omitted, not zeroed, when no rule was consulted: `0 read by rules` is a
  // statement about this profile that nothing established.
  const readCount = ruleReads
    ? blocks.reduce(
        (sum, block) =>
          sum + block.attributes.filter((attribute) => ruleReads[attribute.name]?.length).length,
        0,
      )
    : undefined;

  // Omitted, not disabled, on a surface with no customization wired.
  const configureActions = customize
    ? [{ label: 'Configure display', onClick: beginCustomizing, variant: 'secondary' as const }]
    : undefined;

  const isFiltered = filter.trim() !== '' || isOnlyRuleRead;
  const clearFilters = (): void => {
    setFilter('');
    setOnlyRuleRead(false);
  };

  return (
    <div>
      <UserProfilePaneHeader
        shown={shown}
        total={total}
        ruleReadCount={readCount}
        customize={customize && { ...customize, onBegin: beginCustomizing }}
        edit={edit}
      />

      <div className="px-(--sp-card) pb-(--sp-card) space-y-(--sp-field)">
        <Input
          size="sm"
          value={filter}
          onChange={setFilter}
          placeholder="Filter attributes…"
          ariaLabel="Filter attributes"
          icon={<Icon type="search" size="sm" />}
          trailingInteractive
          trailing={
            filter ? (
              <IconButton
                label="Clear attribute filter"
                variant="ghost"
                size="sm"
                onClick={() => setFilter('')}
              >
                <Icon type="close" size="sm" />
              </IconButton>
            ) : undefined
          }
        />
        <div className="flex flex-wrap gap-(--sp-inline)">
          <FilterPill active={!isOnlyRuleRead} onClick={() => setOnlyRuleRead(false)}>
            All attributes
          </FilterPill>
          <FilterPill
            active={isOnlyRuleRead}
            onClick={() => setOnlyRuleRead(true)}
            // `unavailableReason`, not `disabled`: the pill's label does not say
            // why it is standing down, so it has to stay focusable to say it.
            unavailableReason={
              canFilterByRuleRead
                ? undefined
                : 'The group rules have not been read, so which attributes they use is unknown.'
            }
          >
            Used by rules
          </FilterPill>
        </div>
      </div>

      {isCustomizing && customize ? (
        // The whole of customize mode is one component: the draft, the drag
        // machine and the option strip all belong to the editor.
        <ProfileDisplayEditor
          attributes={attributes}
          config={config}
          ruleReads={ruleReads}
          filter={filter}
          onCommit={customize.onCommit}
          onCancel={customize.onCancel}
        />
      ) : isLoading ? (
        <div className="px-(--sp-card) pb-(--sp-card)">
          <Skeleton variant="row" size="md" count={4} label="Loading profile attributes" />
        </div>
      ) : blocks.length === 0 ? (
        isFiltered ? (
          <EmptyState
            icon="search"
            title="No attributes match"
            description="Nothing in this profile matches the current filter."
            actions={[{ label: 'Clear filter', onClick: clearFilters, variant: 'secondary' }]}
          />
        ) : (
          <EmptyState
            icon="settings"
            title="No attributes to show"
            description="Every attribute is hidden, or empty on this user and set not to show."
            actions={configureActions}
          />
        )
      ) : (
        <div>
          {blocks.map((block) => (
            <section
              key={block.key}
              aria-label={block.name}
              className="border-t border-neutral-200 p-(--sp-card) first:border-t-0"
            >
              <div className="flex items-baseline justify-between gap-2 mb-2">
                <Eyebrow as="h3">{block.name}</Eyebrow>
                <Badge variant="neutral">{fieldCountLabel(block.attributes.length)}</Badge>
              </div>
              <UserProfileAttributeList
                attributes={block.attributes}
                layout={config.layout}
                showApiNames={config.showApiNames}
                showRuleChips={config.showRuleChips}
                ruleReads={ruleReads}
                cells={cells}
              />
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export default UserProfilePane;
