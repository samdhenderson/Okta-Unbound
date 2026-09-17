/**
 * @module sidepanel/components/users/UserSearchResults
 * @description Clickable list of user search results with status badges, and the
 * checkbox that turns a sequence of searches into one cohort.
 *
 * The match count is a quiet {@link sidepanel/components/shared/Eyebrow} rendered
 * as a `div`: it labels the region rather than titling a section, so it stays out
 * of the document outline under the page's `<h1>`. Rows are `ListRow` at `compact`
 * density.
 *
 * **The count line never states a total it does not have.** One search fetches one
 * capped page, so `results.length` is the number of rows on screen and not the
 * number of people who match. When
 * {@link UserSearchResultsProps.truncated} says Okta held rows back, the line says
 * so and claims no total; otherwise the page *is* the answer and the count is
 * stated flat (`docs/claims.md`).
 *
 * The row's click target is a full-bleed
 * {@link sidepanel/components/shared/StretchedButton}, not `as="button"`: a
 * `<button>` cannot legally contain the checkbox, which axe reports as
 * `nested-interactive`. The checkbox sits above the overlay on `relative z-10`.
 * The overlay's name is {@link UserSearchResultsProps.actionLabel} because what
 * the row does differs by host.
 *
 * `searchUsers` is one query capped at twenty rows, so there is no Select-all
 * here. The basket is keyed by `{kind, id}` and lives outside this
 * list (see {@link module:sidepanel/selection/selectionStore}), so the next query
 * wiping these rows takes nothing with it; this component holds no selection
 * state of its own. `onToggleSelect` absent ⇒ no checkbox at all.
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
  /**
   * Whether Okta has more matches than `results` holds — its own answer, read
   * from the search response's `Link` header. Required rather than defaulted:
   * a host that has not worked out the truth would otherwise silently publish
   * "these are all of them", which is the defect this prop exists to end.
   */
  truncated: boolean;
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
   * checkbox is rendered at all** — the comparison flow picks a single user and
   * assembles no cohort.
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
  truncated,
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
        {/*
          Two statements, never a hedged one. Untruncated, the count is the whole
          truth. Truncated, the only honest facts are how many rows are here and
          that there are more — so both are said and no total is invented.
        */}
        {truncated
          ? `Showing the first ${results.length} matches — narrow the search to see the rest`
          : `${results.length} ${results.length === 1 ? 'match' : 'matches'}`}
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
