/**
 * @module sidepanel/components/users/UserSearchResults
 * @description Clickable list of user search results with status badges, and the
 * checkbox that turns a sequence of searches into one cohort.
 *
 * ## The heading is a label, not a headline
 *
 * The block used to open with an `<h3 className="text-lg font-semibold">Search
 * Results</h3>` beside a `px-3 py-1 bg-neutral-100` count pill — two elements
 * saying one thing, and the pair outweighed the `PageHeader` title sitting
 * directly above it. Both are replaced by a single quiet
 * {@link sidepanel/components/shared/Eyebrow} reading `"{n} matches"`. It is
 * rendered as a `div` rather than a heading on purpose: the count labels the
 * region, it does not title a section, and re-entering it into the document
 * outline under the page's `<h1>` is what made it look like a headline in the
 * first place.
 *
 * ## Rows are two lines at `compact`
 *
 * Each row is {@link sidepanel/components/shared/ListRow} at `compact` density
 * (ADR-0029). It used to be a `<div onClick>` with no role, no `tabIndex` and no
 * focus ring, so a keyboard user could not reach a search result at all.
 *
 * The third line (`Login:` in mono) is gone. A login duplicated the email in
 * every real case, so it cost a third line per row to restate the second one.
 * The interior otherwise follows the row typography contract in
 * `docs/design-system.md`, whose sized primary line fixed a title that carried
 * no size class at all and rendered at 16px beside every peer row's 14px.
 *
 * The status mark is the shared {@link sidepanel/components/shared/Badge}. This
 * file previously carried its own `VARIANT_CLASSES` palette — one of three
 * hand-rolled copies of the recipe ADR-0030 had already moved into `Badge`.
 * `BadgeVariant` is a superset of `UserStatusVariant`, so `userStatusVariant()`
 * drops straight into `variant` with no mapping layer between them.
 *
 * ## Why the row is a `StretchedButton` and no longer `as="button"`
 *
 * The row's whole-card click target used to be `ListRow as="button"`, which was
 * safe while the interior was text and a status mark. It stopped being safe the
 * moment the row grew a checkbox: a `<button>` cannot legally contain another
 * control, and axe reports it as `nested-interactive` — a defect for anyone
 * driving the panel by keyboard or screen reader, not a lint nit. So the row
 * becomes a plain `relative` card with an invisible full-bleed
 * {@link sidepanel/components/shared/StretchedButton} over it, exactly as
 * `groups/GroupListItem` does, and the checkbox sits above that overlay on the
 * `relative z-10` escape hatch the overlay's contract requires.
 *
 * The overlay's accessible name is the same string on every row, so it carries
 * `describedBy` pointing at that row's name — a screen reader announces "View
 * user details, Ada Lovelace". What the row *does* differs by host (the Users
 * rung opens a profile; the comparison flow picks the second user), so the label
 * is {@link UserSearchResultsProps.actionLabel} rather than a constant that
 * would be wrong on one of them.
 *
 * ## Why a search result is worth ticking
 *
 * `searchUsers` is one unpaginated `q=` query capped at twenty rows, so this
 * surface can never hand back a whole cohort and there is deliberately no
 * Select-all here — there is no filtered set to say "all of these" about. The
 * job it does support is the one no other surface can: a team that has no group
 * yet. The admin searches for people **one at a time**, ticks each, and the
 * basket accumulates across searches into the set a group then gets created
 * around.
 *
 * That works because the basket is keyed by `{kind, id}` and lives outside this
 * list (see {@link module:sidepanel/selection/selectionStore}): a tick is a
 * property of the person, not of the result set that happened to be on screen
 * when it was made, so the next query wiping these rows takes nothing with it.
 * This component holds no selection state of its own for the same reason — it is
 * handed {@link UserSearchResultsProps.selectedIds} and reports ticks upward.
 *
 * `onToggleSelect` absent ⇒ **no checkbox at all**, the rule ADR-0039 states for
 * every unwired verb: the comparison flow assembles no cohort, so it draws no
 * control for one. The checkbox treatment is `GroupListItem`'s, through the
 * shared {@link module:sidepanel/components/shared/revealOnHover} string —
 * revealed on hover or `:focus-within`, permanently on touch, and
 * unconditionally while ticked, because a pick that faded out as the reader
 * scrolled past it is a pick they can no longer see they made.
 *
 * The row list uses `.rise-in-stagger` (a wrapper class, not a per-row index prop)
 * so results feel like they land one after another rather than appearing as one
 * block — see `hooks/useStaggerReveal` for the scroll-triggered cascade.
 */
import React from 'react';
import { useStaggerReveal } from '../../hooks/useStaggerReveal';
import type { OktaUser } from '../../../shared/types';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import {
  Badge,
  Checkbox,
  Eyebrow,
  ListRow,
  REVEAL_ON_HOVER,
  StretchedButton,
  userStatusVariant,
} from '../shared';

/** Props for {@link UserSearchResults}. */
interface UserSearchResultsProps {
  /** Matching users to render; an empty array renders nothing. */
  results: OktaUser[];
  /** Invoked with the chosen user when a result row is clicked. */
  onSelectUser: (user: OktaUser) => void;
  /**
   * Which users sit in the selection basket. Ids rather than rows on purpose:
   * the set routinely names people ticked in an *earlier* search who are no
   * longer among `results`, and a row draws itself ticked whenever its id is
   * here. Absent ⇒ no row is ticked.
   */
  selectedIds?: ReadonlySet<string>;
  /**
   * Tick or untick one result, called with that user's id. **Omitted means no
   * checkbox is rendered at all** (ADR-0039) — the comparison flow picks a
   * single user and assembles no cohort.
   */
  onToggleSelect?: (userId: string) => void;
  /**
   * Accessible name for the whole-row click target, describing what activating a
   * result does on *this* host. Defaults to `'View user details'`, which is what
   * the Users rung does; the comparison flow passes its own.
   */
  actionLabel?: string;
}

/**
 * Displays a list of user search results as compact rows — each one a whole-row
 * click target, and optionally a checkbox that adds the user to the selection
 * basket. Renders nothing when there are no results.
 */
const UserSearchResults: React.FC<UserSearchResultsProps> = ({
  results,
  onSelectUser,
  selectedIds,
  onToggleSelect,
  actionLabel = 'View user details',
}) => {
  const setStaggerRef = useStaggerReveal();

  if (results.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2 animate-rise-in">
      <Eyebrow as="div">
        {results.length} {results.length === 1 ? 'match' : 'matches'}
      </Eyebrow>
      <div ref={setStaggerRef} className="space-y-(--sp-rung) rise-in-stagger">
        {results.map((user) => {
          const name = userDisplayName(user);
          const selected = selectedIds?.has(user.id) ?? false;
          const nameId = `user-result-name-${user.id}`;

          return (
            // `relative` scopes the stretched overlay to this card, and
            // `group/row` is the marker `REVEAL_ON_HOVER` is written against —
            // `ListRow` owns every other piece of the chrome.
            <ListRow
              key={user.id}
              density="compact"
              state={selected ? 'selected' : 'default'}
              className="group/row relative"
            >
              <StretchedButton
                label={actionLabel}
                describedBy={nameId}
                onClick={() => onSelectUser(user)}
              />

              <div className="flex items-center gap-(--sp-inline)">
                {onToggleSelect && (
                  <div
                    className={`relative z-10 flex items-center ${selected ? '' : REVEAL_ON_HOVER}`}
                  >
                    <Checkbox
                      checked={selected}
                      onChange={() => onToggleSelect(user.id)}
                      // Named, because a column of bare "Select" boxes tells a
                      // screen-reader user nothing about which row they are on.
                      aria-label={`Select ${name}`}
                    />
                  </div>
                )}

                <div className="flex-1 min-w-0 text-left">
                  <h4
                    id={nameId}
                    className="truncate text-sm font-semibold text-neutral-900 group-hover/row:text-primary-text transition-colors duration-(--dur-instant)"
                  >
                    {name}
                  </h4>
                  <div className="truncate text-xs text-neutral-600">{user.profile.email}</div>
                </div>

                <Badge variant={userStatusVariant(user.status)} className="shrink-0">
                  {user.status}
                </Badge>
              </div>
            </ListRow>
          );
        })}
      </div>
    </div>
  );
};

export default UserSearchResults;
