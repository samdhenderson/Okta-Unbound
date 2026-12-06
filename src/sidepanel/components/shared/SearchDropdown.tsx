/**
 * @module sidepanel/components/shared/SearchDropdown
 * @description A generic search input with a live results dropdown and a selected-item summary
 * state.
 *
 * @remarks
 * - It is fully controlled and presentational: the caller owns query state, async searching and
 *   the results array. It is generic over the result type `T`, and `renderResult` /
 *   `renderSelected` project each item to UI.
 * - The results panel is an ordinary block in flow, not an `absolute` overlay. A consumer inside
 *   a {@link module:sidepanel/components/shared/Modal} would be clipped at the modal body's
 *   `overflow-y-auto` padding box, which no z-index reaches past. Consumers must therefore
 *   tolerate content below the field moving down while results are open.
 *
 * @see docs/components.md
 */
import React, { useRef } from 'react';
import AlertMessage from './AlertMessage';
import ReadFailureAlert from './ReadFailureAlert';
import type { ReadFailure } from '../../../shared/readFailure';
import Input from './Input';
import IconButton from './IconButton';
import LoadingSpinner from './LoadingSpinner';
import Icon from '../shared/Icon';

interface SearchDropdownProps<T> {
  placeholder?: string;
  /** Controlled query text. */
  query: string;
  /** Called with the new query on each keystroke. */
  onQueryChange: (q: string) => void;
  /** When true, shows a spinner in the field (search in flight). */
  isSearching: boolean;
  /** Result items to render in the dropdown. */
  results: T[];
  /** Whether the results dropdown is visible (also requires non-empty `results`). */
  showDropdown: boolean;
  /** Called when a result is clicked. */
  onSelect: (item: T) => void;
  /** Renders a single result row. */
  renderResult: (item: T) => React.ReactNode;
  /**
   * Stable React key for a result. Defaults to the array index, which is only
   * safe while the list is append-only. Pass this whenever results re-order
   * between keystrokes (i.e. for anything backed by a live type-ahead).
   */
  getKey?: (item: T) => string;
  /** Currently selected item; when set (with `renderSelected`) the picker shows its summary state instead of the input. */
  selectedItem?: T | null;
  /** Renders the selected item's summary; required to show the selected state. */
  renderSelected?: (item: T) => React.ReactNode;
  /** Clears the query or selection; renders the clear affordance when provided. */
  onClear?: () => void;
  disabled?: boolean;
  /** Optional field label. */
  label?: string;
  /**
   * Accessible name for the search field when no visible `label` names it;
   * forwarded to `Input`'s `ariaLabel`.
   */
  ariaLabel?: string;
  /** Optional helper text below the field. */
  hint?: string;
  /**
   * Inline error for a failed *search*, rendered as a danger `AlertMessage`
   * between the field and the results. A failed downstream action (an add, a
   * save) is the caller's to render; this slot describes the type-ahead only.
   */
  error?: string | null;
  /**
   * Why the search failed, as a reason code. Rendered through `ReadFailureAlert`
   * (what failed, why, and Retry when retrying can help) and preferred over
   * `error`, whose text a caller may have taken from Okta.
   */
  failure?: ReadFailure | null;
  /** Re-runs the search; offered as Retry for a retryable {@link failure}. */
  onRetry?: () => void;
}

/**
 * Reusable search input with dropdown results.
 * Handles the UI for searching and selecting items.
 *
 * @example
 * ```tsx
 * <SearchDropdown
 *   label="Source User"
 *   placeholder="Search by name or email..."
 *   query={userSearch.query}
 *   onQueryChange={userSearch.setQuery}
 *   isSearching={userSearch.isSearching}
 *   results={userSearch.results}
 *   showDropdown={userSearch.showDropdown}
 *   onSelect={userSearch.selectItem}
 *   selectedItem={userSearch.selectedItem}
 *   onClear={userSearch.clearSearch}
 *   renderResult={(user) => (
 *     <div>
 *       <div className="font-medium">{user.firstName} {user.lastName}</div>
 *       <div className="text-sm text-neutral-500">{user.email}</div>
 *     </div>
 *   )}
 *   renderSelected={(user) => (
 *     <div className="flex items-center gap-2">
 *       <span>{user.firstName} {user.lastName}</span>
 *       <span className="text-neutral-500">{user.email}</span>
 *     </div>
 *   )}
 * />
 * ```
 */
function SearchDropdown<T>({
  placeholder = 'Search...',
  query,
  onQueryChange,
  isSearching,
  results,
  showDropdown,
  onSelect,
  renderResult,
  getKey,
  selectedItem,
  renderSelected,
  onClear,
  disabled = false,
  label,
  ariaLabel,
  hint,
  error,
  failure,
  onRetry,
}: SearchDropdownProps<T>) {
  const inputRef = useRef<HTMLInputElement>(null);

  if (selectedItem && renderSelected) {
    return (
      <div className="space-y-1">
        {label && <label className="block text-sm font-medium text-neutral-700">{label}</label>}
        <div className="flex items-center justify-between p-3 bg-neutral-50 border border-neutral-200 rounded-md">
          <div className="flex-1 min-w-0">{renderSelected(selectedItem)}</div>
          {onClear && (
            <IconButton
              label="Clear selection"
              onClick={onClear}
              variant="ghost"
              size="sm"
              className="ml-2 rounded-full hover:bg-neutral-200"
            >
              <Icon type="close" size="md" />
            </IconButton>
          )}
        </div>
        {hint && <p className="text-xs text-neutral-500">{hint}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {label && <label className="block text-sm font-medium text-neutral-700">{label}</label>}
      <Input
        inputRef={inputRef}
        type="text"
        value={query}
        onChange={onQueryChange}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        disabled={disabled}
        size="md"
        icon={<Icon type="search" size="md" className="text-neutral-400" />}
        trailing={
          <>
            {isSearching && <LoadingSpinner size="sm" />}
            {!isSearching && query && onClear && (
              <IconButton label="Clear search" onClick={onClear} variant="ghost" size="sm">
                <Icon type="close" size="md" />
              </IconButton>
            )}
          </>
        }
        trailingInteractive={!isSearching && !!query && !!onClear}
      />

      {failure ? (
        <ReadFailureAlert
          subject="The search did not finish."
          failure={failure}
          onRetry={onRetry}
        />
      ) : (
        error && <AlertMessage message={{ text: error, type: 'danger' }} />
      )}

      {/* Results, in flow. The panel keeps its own bounded height and scroller so a
          200-hit search cannot outgrow its host. */}
      {showDropdown && results.length > 0 && (
        <div className="mt-1 bg-white border border-neutral-200 rounded-md shadow-sm max-h-60 overflow-y-auto scrollable-list">
          {results.map((item, index) => (
            <button
              key={getKey ? getKey(item) : index}
              type="button"
              /* A wide list row, not a button-weight target, so it takes the
                 subtle press scale. */
              className="press press-subtle w-full px-4 py-3 text-left hover:bg-neutral-50 border-b border-neutral-100 last:border-b-0 transition-colors"
              onClick={() => onSelect(item)}
            >
              {renderResult(item)}
            </button>
          ))}
        </div>
      )}
      {hint && <p className="text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

export default SearchDropdown;
