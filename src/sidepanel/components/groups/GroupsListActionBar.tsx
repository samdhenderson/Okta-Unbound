/**
 * @module sidepanel/components/groups/GroupsListActionBar
 * @description The groups-list rung's action strip — the ADR-0039 wrapper the
 * list rung was missing.
 *
 * It replaces `GroupSelectionBar`, which was ten `Button`s and a count laid out
 * by hand on a `bg-neutral-50` card. Three things were wrong with that, and only
 * the last one is cosmetic:
 *
 * 1. **It could not overflow.** Ten verbs need well past 700px of row; the panel
 *    opens at 480 and drags to 360. The row simply wrapped to three lines of
 *    buttons, and the least-used verbs took the same
 *    space as *Compare*. `ActionBar` measures each verb and re-splits the row as
 *    the panel is dragged, moving the tail behind **More** (ADR-0038).
 * 2. **Grey is the panel's disabled/inert wash.** Every other resting surface on
 *    the rung is white; a grey slab of controls above a white list read as a
 *    section that had been switched off.
 * 3. It was a fourth kind of box on a rung that already has a header, cards and
 *    rows.
 *
 * ## Two rows, because there were always two kinds of verb
 *
 * The strip declares a page-scoped `actions` row and a selection-scoped
 * `register`, and `ActionBar` renders the second as the band's last row on the
 * same white surface — no border, no rule, no divider, no wash. What tells the
 * two families apart is the controls: verbs are buttons at `sm`, selection
 * furniture is `link` at `xs`.
 *
 * The split is not decoration. *Export list* acts on the filter and is present in
 * every state; *Export (3)* acts on the ticked rows and is gone the moment they
 * are unticked. Sharing one row, those two were indistinguishable, and the row's
 * meaning changed under the pointer every time a checkbox moved.
 *
 * **The register shares its space, it does not stack.** It is passed
 * unconditionally, so at rest it still holds `Select all (M)` and is still a row.
 * Ticking the first checkbox adds controls to a row that already exists; nothing
 * below the band moves. A register that appeared on the first tick would push the
 * list down under the pointer that was ticking it, so the reader's next click
 * lands on the row beneath the one they meant.
 *
 * ## Where the counts went
 *
 * The old bar led with a `N of M selected` readout. **M** rides the verb that
 * offers to take it, *Select all (128)*, and **N** rides every verb scoped to it
 * — *Compare (3)*, *Export (3)* — because a count is only ever read
 * in order to decide whether to press something. The plain statement of both
 * belongs to `GroupsListPanel`'s own line beneath the list
 * (`Showing 128 of 214 · 3 selected`), which is the one place either number is
 * written as prose.
 *
 * ## Position one is a safety property
 *
 * Every control in the register except the selection control appears and
 * disappears with the selection size, so whatever sits first *changes as you tick
 * rows*. The first cut of this strip led with a consequential selection verb at
 * two selections — directly under the pointer that had just been pressing
 * `Select all`. The two selection controls lead instead, `Deselect all` first the
 * moment anything is ticked,
 * and both are `pinned` so the row wraps rather than overflowing them. Whatever
 * the selection size, the two leftmost controls cost at worst another click.
 * (ADR-0051 §2, which survives ADR-0061 and ADR-0068 untouched.)
 *
 * ## The search field lives in the band
 *
 * `subRow` puts it inside the strip, under the verbs. The rung used to freeze a
 * whole toolbar zone above a nested list scroller — search, filters, strip — so
 * nothing up there ever moved and the strip could not dock: a grey block bolted
 * to the top of the page while every other strip in the app merges into the
 * header as it parks. Now the rung scrolls in the panel's one scroller, the strip
 * is sticky like every other, and the search field docks with it (ADR-0051 §5).
 *
 * ## The rung no longer opens an inline panel
 *
 * *Cross-search* and *Bulk actions* were panel toggles: `ghost` descriptors that
 * showed and hid a panel below the band and stated their own state in their
 * label. Both have been retired, so the strip declares verbs only — every control
 * it renders either navigates, opens a modal, or performs an operation. The
 * toggle rules themselves survive in `docs/action-bars.md` and in
 * `RulesListActionBar`, which is now the app's only strip with a panel to open.
 */
import React from 'react';
import { ActionBar, type ActionDescriptor } from '../shared';

/** Props for {@link GroupsListActionBar}. */
interface GroupsListActionBarProps {
  /**
   * The rung's search field and filter toggle, rendered inside the band directly
   * beneath the verbs. It is here rather than above the strip so the two dock as
   * one surface: search stays reachable at any scroll offset, and the **More**
   * tier opens below it rather than between the verbs and the field they filter.
   */
  search?: React.ReactNode;
  /** Number of currently selected groups. */
  selectedCount: number;
  /** Number of groups after filtering — the *Select all* count and the export denominator. */
  filteredCount: number;
  /** Selects every filtered group. */
  onSelectAll: () => void;
  /** Clears the selection. */
  onDeselectAll: () => void;
  /** Opens the comparison modal (offered only for 2–5 selections). */
  onCompare: () => void;
  /** Exports the selected groups. */
  onExportSelection: () => void;
  /** Exports the current (filtered) groups list. */
  onExportGroupsList: () => void;
}

/**
 * The groups-list action strip.
 *
 * ## The blue button, and why it is still *Export list* (ADR-0068 §2, softened)
 *
 * ADR-0068 replaced "the rung's page-level verb" with a narrower test: `primary`
 * marks a verb that **acts** — its object is the whole page *and* pressing it
 * opens a modal or performs the operation.
 *
 * **This rung has no such verb.** Nothing this strip offers writes at all any
 * more: what is left navigates, opens a modal, or produces an export, and every
 * control scoped to the selection is a property of what you ticked rather than of
 * the page, absent entirely until something is ticked. Under §2 as first written
 * the honest answer would have been "no `primary` at all", which is a real answer
 * and not a gap to fill.
 *
 * The softened §2 admits the other one: **an export may hold `primary` on a rung
 * that has no acting verb** (a refresh still may not, ever). *Export list* is the
 * only control present in every state whose object is the thing the reader is
 * looking at, and with no acting verb to displace it there is nothing the fill is
 * being taken from. Every *other* export in the app — including *Export (N)* in
 * the register below — is `tier` under the flat rule.
 *
 * The Rules strip's old answer, a *Load* / *Refresh* verb, is not available here
 * and would not be allowed if it were: the Groups list loads on arrival, and a
 * refresh is never `primary`.
 *
 * Selection-scoped verbs (*Compare*, *Export (N)*, *Deselect*) are **omitted**
 * below their selection threshold rather than shipped disabled, per ADR-0039 — a
 * verb with nothing to act on is not a verb yet.
 *
 * ## The two deliberate disabled states, and what they say
 *
 * *Export list* acts on the filter, not the selection, so at zero filtered rows
 * it is a live, wired verb with an empty result — worth saying out loud rather
 * than making the control vanish (ADR-0051 §3).
 *
 * *Select all (M)* stays visible and disabled once everything is taken. It does
 * not swap to *Deselect all* and it does not disappear: a control that vanishes
 * at the boundary makes the boundary unreadable, and `(M)` is this strip's only
 * statement of how many rows the filter matches.
 *
 * Both carry the **reason** in their `title`, which is the button's accessible
 * description — "All 42 groups matching the filter are already selected", not a
 * restatement of the label. A disabled control with no explanation is worse than
 * an enabled one; it leaves the reader to guess which of two boundaries they are
 * standing on.
 *
 * @example
 * ```tsx
 * <GroupsListActionBar
 *   selectedCount={selected.size}
 *   filteredCount={filtered.length}
 *   {...handlers}
 * />
 * ```
 */
const GroupsListActionBar: React.FC<GroupsListActionBarProps> = ({
  search,
  selectedCount,
  filteredCount,
  onSelectAll,
  onDeselectAll,
  onCompare,
  onExportSelection,
  onExportGroupsList,
}) => {
  /*
    The page-scoped row: verbs whose object is the whole filtered rung.

    ADR-0068 §2's enumeration, which is the whole of the argument for `Export list`
    holding `primary`. Rule 2 is only available on a rung with **no acting verb**, and
    that is the easy thing to claim, so it is listed rather than asserted: every verb
    this rung offers in any state — every branch of the spreads below, plus every
    page-scoped verb it renders outside this strip — with the §1 question each one
    fails.

      Q1 — is its object the whole page?    Q2 — does pressing it act?

    | Candidate                                      | Fails                                    |
    | ---------------------------------------------- | ---------------------------------------- |
    | Search field, `Filters (N)`, the filter chips  | Q1 — their object is the filter, not the |
    |                                                | rung.                                    |
    | `Select all (M)`, `Deselect all`               | Q1 — furniture for the selection. They   |
    |                                                | change what is ticked, not the rung.     |
    | `Compare (N)`, `Export (N)`                    | Q1 — object is the ticked rows, and each |
    |                                                | is absent until something is ticked.     |
    | `Load All Groups` (the list panel's empty      | Q2 — a fetch, excluded from `primary`    |
    | state) and `Refresh`                           | absolutely, and not on this strip.       |
    | A group row, its checkbox, the row's `View`    | Q1 — object is one group, and it         |
    |                                                | navigates rather than acting.            |
    | `Export list`                                  | Nothing — Q1 passes (the whole filtered  |
    |                                                | list) and Q2 is the export case rule 2   |
    |                                                | exists for.                              |

    Nothing here acts on the whole rung, and nothing acting on the whole rung is
    rendered off the strip either. If the rung later grows one — a *Create group*, say
    — that verb takes `primary` in the same change and `Export list` moves to
    `priority: 'tier'` under rule 1.
  */
  const actions: ActionDescriptor[] = [
    {
      id: 'export-list',
      label: 'Export list',
      icon: 'download',
      variant: 'primary',
      onClick: onExportGroupsList,
      disabled: filteredCount === 0,
      title:
        filteredCount === 0
          ? 'No groups match the current filter, so there is nothing to export'
          : 'Export the current groups list as CSV',
    },
  ];

  /*
    The selection register: everything whose object is the ticked rows.

    Position one is always a selection control, and it is `pinned` so it can never
    be pushed out. This is a safety property, not a layout preference (ADR-0051
    §2): every other control here appears and disappears with the selection size,
    so whatever sits first changes as you tick rows. The first cut led with the
    merge verb, so the button under the pointer where `Select all` had been was the
    one that emptied groups; that verb has since been retired, but the rule it
    forced is what keeps any future one out of position one.
    First is `Deselect all` the moment anything is ticked and `Select all`
    when nothing is — two controls whose worst outcome is another click.
  */
  const registerActions: ActionDescriptor[] = [
    ...(selectedCount > 0
      ? [
          {
            id: 'deselect-all',
            label: 'Deselect all',
            variant: 'link' as const,
            onClick: onDeselectAll,
            priority: 'pinned' as const,
          },
        ]
      : []),
    {
      /*
        Always present, disabled rather than omitted once there is nothing left to
        take. It does **not** swap to `Deselect all` and it does not vanish: a
        control that disappears at the boundary makes the boundary unreadable, and
        `(M)` is this strip's only statement of how many rows the filter matches.

        A disabled control owes the reader the reason, so the `title` — which is
        the button's accessible description — says which of the two boundaries it
        is sitting on rather than restating the label.

        `link`, like `Deselect all`: these two are furniture for the selection —
        how many rows the filter matches, and how to stop ticking them — not verbs
        acting on it, and the bordered `secondary` of `Compare (N)` is what a verb
        looks like in this row. They were `ghost` while the register was a grey
        well, where a chromeless box was as quiet as anything could get; with the
        well gone, `ghost` would leave two boxes floating on white with no edge and
        no reason to be boxes at all.
      */
      id: 'select-all',
      label: `Select all (${filteredCount})`,
      variant: 'link',
      onClick: onSelectAll,
      disabled: filteredCount === 0 || selectedCount === filteredCount,
      title:
        filteredCount === 0
          ? 'No groups match the current filter'
          : selectedCount === filteredCount
            ? `All ${filteredCount} groups matching the filter are already selected`
            : 'Select every group the current filter matches',
      priority: 'pinned' as const,
    },
    ...(selectedCount >= 2 && selectedCount <= 5
      ? [
          {
            id: 'compare',
            label: `Compare (${selectedCount})`,
            icon: 'chart' as const,
            onClick: onCompare,
          },
        ]
      : []),

    /*
      Behind **More** from the start, under the flat export rule ADR-0068 gives.
      It spills into the strip's one tier — the register grows no disclosure of its
      own.

      ADR-0039's *other* reason for this tier, consequence, no longer has an
      occupant here: `Merge` was the one verb on this rung that changed entity
      state with no symmetric undo, and it has been retired. The rule still governs
      the tier — a future destructive verb starts here, not in the row — it simply
      has nothing to place today.

      The flat export rule, for `Export (N)`. ADR-0068 §2: an export descriptor is
      `tier` in every strip on every rung, because it does not produce a file in
      place — it forwards to the Export tab. `Export list` above is the one
      exception the softened §2 carves out, and only because it is this rung's
      `primary`.
    */
    ...(selectedCount > 0
      ? [
          {
            id: 'export-selection',
            label: `Export (${selectedCount})`,
            icon: 'download' as const,
            onClick: onExportSelection,
            priority: 'tier' as const,
          },
        ]
      : []),
  ];

  return (
    <ActionBar
      ariaLabel="Actions for the groups list"
      actions={actions}
      subRow={search}
      register={{ ariaLabel: 'Selection actions for the groups list', actions: registerActions }}
      testId="groups-list-action-bar"
    />
  );
};

export default GroupsListActionBar;
