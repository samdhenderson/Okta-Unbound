/**
 * @module sidepanel/components/rules/RulesListActionBar
 * @description The rules-list rung's action strip.
 *
 * The three analysis surfaces — duplicate conditions, the current group's
 * relations, and the stat tiles — are inline panels this strip toggles; the
 * search field is its `subRow`, and the filter chips live behind that field's
 * `FilterToggle`.
 *
 * **`primary` is constant.** This rung has no acting verb (the enumeration is
 * spelled out above the descriptor array), so its one whole-rung export —
 * *Export rules* — holds `primary` and stays in the row, and a host that does
 * not wire the export gets no `primary` at all. Emphasis never moves with which
 * panel is open: an `ActionDescriptor` carries no `aria-pressed`, so a colour
 * wash would state the panel's state to nobody.
 *
 * All three panel toggles start in the tier on **frequency**: reading rules is
 * the common act, and auditing duplicates should not spend row width at 360px.
 *
 * **No verb without an object.** A panel toggle whose panel would be empty is
 * omitted, not disabled. *This group* is the careful case: its object is the
 * detected group, not the relations, because *"no loaded rule assigns users to
 * this group"* is the most interesting answer the panel gives. *Export rules*
 * fetches its own rows, so it is live whether or not anything loaded here.
 *
 * The initial load lives in `RulesListPanel`'s empty state, which still offers
 * **Load Rules** when the on-open fetch failed or never ran.
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';

/** Which inline analysis panel (if any) is open below the bar. */
export type RulesPanel = 'none' | 'duplicates' | 'currentGroup' | 'stats';

/** Props for {@link RulesListActionBar}. */
interface RulesListActionBarProps {
  /**
   * The rung's search field and filter toggle, rendered inside the band directly beneath
   * the verbs. It is here rather than above the strip so the two dock as one surface, and
   * so the **More** tier opens below the field rather than between the verbs and the
   * thing they filter.
   */
  search?: React.ReactNode;
  /** Whether any rules are loaded. Gates *Stats*, whose object is the loaded list. */
  hasRules: boolean;
  /** Number of duplicate-condition clusters found. Below 1 the *Duplicates* verb is omitted. */
  duplicateClusterCount: number;
  /**
   * Whether a group is detected on the Okta page. This — not the relation count — is what
   * the *This group* verb acts on: with no group there is no question, and with one there
   * is always an answer, including the informative empty one.
   */
  hasCurrentGroup: boolean;
  /** Distinct rules related to that group. Rides the label when above zero; never gates the verb. */
  currentGroupRelationCount: number;
  /** Which analysis panel is open; its trigger says `Hide …` and is pinned into the row. */
  activePanel: RulesPanel;
  /** Toggles the given panel open/closed. */
  onTogglePanel: (panel: RulesPanel) => void;
  /**
   * Opens the Export tab on the Group Rules descriptor, and holds this rung's
   * `primary`. Omitted when not wired, in which case the rung has no `primary`.
   */
  onExportRules?: () => void;
}

/**
 * The rules-list action strip.
 *
 * @example
 * ```tsx
 * <RulesListActionBar
 *   search={<RulesSearchRow … />}
 *   hasRules={rules.length > 0}
 *   duplicateClusterCount={mergeableClusters.length}
 *   hasCurrentGroup={Boolean(currentGroupId)}
 *   currentGroupRelationCount={currentGroupRelationCount}
 *   activePanel={activePanel}
 *   onTogglePanel={togglePanel}
 *   onExportRules={onExportRules}
 * />
 * ```
 */
const RulesListActionBar: React.FC<RulesListActionBarProps> = ({
  search,
  hasRules,
  duplicateClusterCount,
  hasCurrentGroup,
  currentGroupRelationCount,
  activePanel,
  onTogglePanel,
  onExportRules,
}) => {
  /**
   * An analysis-panel trigger. It states its own state: closed it names what it will
   * show and how much of it there is, open it names the way back. `pinned` while open so
   * the closer cannot overflow behind **More**.
   */
  const panelAction = (
    panel: Exclude<RulesPanel, 'none'>,
    closedLabel: string,
    openLabel: string,
    icon: ActionDescriptor['icon'],
    title: string,
  ): ActionDescriptor => {
    const open = activePanel === panel;
    return {
      id: panel,
      label: open ? openLabel : closedLabel,
      icon,
      onClick: () => onTogglePanel(panel),
      priority: open ? 'pinned' : 'tier',
      title,
    };
  };

  /*
    `Export rules` holds `primary` because this rung offers no acting verb whose
    object is the whole page. The candidates and what each fails on:

    | Candidate                                     | Fails                                        |
    | --------------------------------------------- | -------------------------------------------- |
    | Search field, `Filters (N)`, the filter chips | object is the filter, not the rung           |
    | `Duplicates (N)`, `This group (N)`, `Stats`   | read-only panel toggles; they never commit   |
    | `Merge` (inside the duplicates panel)         | object is one duplicate cluster              |
    | A rule card, `View` (relations panel)         | object is one rule, and it navigates         |
    | Activate / Deactivate / Preview impact        | declared on `RuleActionBar`, the detail rung |

    If the rung later grows one — a *Create rule*, say — that verb takes `primary`
    in the same change and `Export rules` moves to `priority: 'tier'`.
  */
  const actions: ActionDescriptor[] = [
    ...(onExportRules
      ? [
          {
            id: 'export-rules',
            label: 'Export rules',
            icon: 'download',
            variant: 'primary',
            onClick: onExportRules,
            title: 'Export every group rule as CSV (opens the Export tab with a column picker)',
          } satisfies ActionDescriptor,
        ]
      : []),

    /*
      Behind **More** from the start, all three, on frequency. Each is omitted
      outright when its panel would have nothing in it.
    */
    ...(duplicateClusterCount > 0
      ? [
          panelAction(
            'duplicates',
            `Duplicates (${duplicateClusterCount})`,
            'Hide duplicates',
            'link',
            `${duplicateClusterCount} set${duplicateClusterCount === 1 ? '' : 's'} of rules share an identical condition`,
          ),
        ]
      : []),
    ...(hasCurrentGroup
      ? [
          panelAction(
            'currentGroup',
            currentGroupRelationCount > 0
              ? `This group (${currentGroupRelationCount})`
              : 'This group',
            'Hide this group',
            'users',
            'Rules that feed, or refer to, the group open in the Okta tab',
          ),
        ]
      : []),
    ...(hasRules
      ? [
          panelAction(
            'stats',
            'Stats',
            'Hide stats',
            'chart',
            'Totals for the loaded rules: active, inactive, conflicting',
          ),
        ]
      : []),
  ];

  return (
    <ActionBar
      ariaLabel="Actions for the rules list"
      actions={actions}
      subRow={search}
      testId="rules-list-action-bar"
    />
  );
};

export default RulesListActionBar;
