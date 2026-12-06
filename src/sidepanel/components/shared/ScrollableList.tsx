/**
 * @module sidepanel/components/shared/ScrollableList
 * @description An independently scrollable list container with built-in loading and empty
 * states.
 *
 * @remarks
 * - It renders a {@link LoadingSpinner} while `loading`, the `emptyState` node when it has no
 *   children, and otherwise a scroll region (its own scrollbar) that by default flex-grows to
 *   fill available space so surrounding chrome stays visible.
 * - A caller whose loading state has a known shape (a list of rows, a stat grid) can pass a
 *   `Skeleton` (`shared/Skeleton`) via the `skeleton` prop instead of the default spinner.
 * - All three states occupy the same box. The caller's `className`, `maxHeight` and flex
 *   behaviour apply to the loading and empty branches exactly as they do to the populated one,
 *   so a placeholder stands where the rows will and nothing shifts when content resolves. Only
 *   the overflow rule differs (see `boxClasses`).
 *
 * @see docs/components.md
 */
import React from 'react';
import LoadingSpinner from './LoadingSpinner';

interface ScrollableListProps {
  /** The list items to render */
  children: React.ReactNode;
  /** Additional CSS classes for the container */
  className?: string;
  /** Content to show when there are no children */
  emptyState?: React.ReactNode;
  /** Shows loading spinner when true */
  loading?: boolean;
  /** Custom message for loading state */
  loadingMessage?: string;
  /**
   * Optional known-shape placeholder (typically a `Skeleton`) rendered instead of
   * the default {@link LoadingSpinner} while `loading` is true. Additive and
   * opt-in: when omitted, the spinner path is unchanged.
   */
  skeleton?: React.ReactNode;
  /** Optional explicit max-height (e.g., "400px", "50vh") */
  maxHeight?: string;
  /** If true (default), uses flex-grow to fill remaining space */
  fillAvailable?: boolean;
  /**
   * If true (default), the populated branch is its own scroll box. Pass `false`
   * where the list is meant to scroll the page instead, as in a rung that gave up
   * its nested scroller so its sticky bands can dock (`GroupsListPanel`). The
   * loading and empty branches never scrolled and are unaffected.
   *
   * A nested scroller costs: nothing outside it can be `sticky` against the page,
   * an inner scrollbar sits beside the outer one, and the box needs a height from
   * somewhere. Reach for one only when the list must stay put while something
   * beside it scrolls.
   */
  scrolls?: boolean;
  /**
   * Optional ref on the scrolling element itself. Only attached in the populated
   * state, so a consumer that reads `scrollTop` must tolerate `null`. See
   * {@link sidepanel/hooks/useScrollPreservation.useScrollPreservation}.
   */
  scrollRef?: React.Ref<HTMLDivElement>;
  /** Test ID for testing */
  testId?: string;
}

/**
 * A scrollable list container that provides its own scrollbar, so a list can
 * scroll independently of the page and keep surrounding chrome visible.
 */
const ScrollableList: React.FC<ScrollableListProps> = ({
  children,
  className = '',
  emptyState,
  loading = false,
  loadingMessage = 'Loading...',
  maxHeight,
  fillAvailable = true,
  scrolls = true,
  skeleton,
  scrollRef,
  testId,
}) => {
  const childArray = React.Children.toArray(children);
  const isEmpty = childArray.length === 0;

  /**
   * The box every state shares: the caller's `className`, its flex behaviour, and
   * its `maxHeight`. Only the leading overflow rule and the contents differ, so
   * nothing shifts when content resolves. Height parity is not the goal; box
   * parity is.
   */
  const boxClasses = (leading: string) =>
    [leading, fillAvailable ? 'flex-1 min-h-0' : '', className].filter(Boolean).join(' ');

  /**
   * The reserved scrollbar channel (`.scrollable-list` carries
   * `scrollbar-gutter: stable`), applied to every branch that can ever have one so
   * a spinner replaced by rows does not jump sideways. Gated on `scrolls` because
   * a list the page scrolls has no scrollbar of its own on any branch.
   */
  const gutter = scrolls ? 'scrollable-list' : '';

  const containerStyle: React.CSSProperties | undefined = maxHeight ? { maxHeight } : undefined;

  // `overflow-hidden` rather than `overflow-y-auto`: a placeholder must not offer
  // a scrollbar that leads nowhere, and a `maxHeight` must still clip it.
  if (loading) {
    return (
      <div
        className={boxClasses(`overflow-hidden ${gutter}`.trim())}
        style={containerStyle}
        data-testid={testId}
      >
        {skeleton ?? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="2xl" message={loadingMessage} centered />
          </div>
        )}
      </div>
    );
  }

  if (isEmpty && emptyState) {
    return (
      <div
        className={boxClasses(`overflow-hidden ${gutter}`.trim())}
        style={containerStyle}
        data-testid={testId}
      >
        {emptyState}
      </div>
    );
  }

  if (isEmpty) {
    return null;
  }

  return (
    <div
      ref={scrollRef}
      // With `scrolls={false}` the box keeps its class names and its ref and
      // simply lets the page scroll it.
      className={boxClasses(scrolls ? `overflow-y-auto ${gutter}` : '')}
      style={containerStyle}
      data-testid={testId}
    >
      <div className="space-y-3">{children}</div>
    </div>
  );
};

export default ScrollableList;
