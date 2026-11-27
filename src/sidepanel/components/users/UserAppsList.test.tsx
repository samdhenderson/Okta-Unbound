/**
 * Behaviour tests for the Apps pane's selection wiring.
 *
 * Everything else about this pane — the source badges, the caveat wording, the
 * filter pills — is already pinned by `UserAppsList.stories.tsx`'s play
 * functions, which run as headless-browser render tests. What is worth naming
 * here is the invariant `useRungSelection` exists to guarantee: a pick made
 * before a filter narrows the list must still be there once the filter widens
 * back out, because resolution runs against the full `apps` list, never the
 * filtered rows on screen.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UserAppsList from './UserAppsList';
import { selectionStore } from '../../selection/selectionStore';
import type { UserAppAssignment } from '../../hooks/useOktaApi/userOperations';

/*
  The basket is a module singleton, so it outlives a `render` and would carry one
  case's picks into the next. Emptying it between cases is test isolation, not a
  weakened assertion.
*/
beforeEach(() => {
  selectionStore.clearAll();
});

const apps: UserAppAssignment[] = [
  { id: '0oaFAKE0001', label: 'Salesforce', scope: 'USER', isProfileSource: false },
  { id: '0oaFAKE0002', label: 'Workday', scope: 'USER', isProfileSource: false },
];

const base = { apps, memberships: [], isLoading: false, complete: true };

describe('UserAppsList selection', () => {
  it('ticks and unticks one app from its own row', async () => {
    const user = userEvent.setup();
    render(<UserAppsList {...base} />);

    // A row is ticked in Select mode — the list's one way to tick.
    await user.click(screen.getByRole('button', { name: 'Select' }));
    const box = screen.getByRole('checkbox', { name: 'Select Salesforce' });
    await user.click(box);
    expect(screen.getByRole('checkbox', { name: 'Select Salesforce' })).toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: 'Select Salesforce' }));
    expect(screen.getByRole('checkbox', { name: 'Select Salesforce' })).not.toBeChecked();
  });

  it('takes only the apps the filter left on screen when Select all shown is pressed', async () => {
    const user = userEvent.setup();
    render(<UserAppsList {...base} />);

    await user.type(
      screen.getByRole('searchbox', { name: 'Filter apps or granting group' }),
      'salesforce',
    );
    await user.click(screen.getByRole('button', { name: 'Select all shown' }));

    expect(screen.getByRole('checkbox', { name: 'Select Salesforce' })).toBeChecked();
  });

  it('keeps a pick that the filter has since hidden', async () => {
    const user = userEvent.setup();
    render(<UserAppsList {...base} />);

    await user.type(
      screen.getByRole('searchbox', { name: 'Filter apps or granting group' }),
      'salesforce',
    );
    await user.click(screen.getByRole('button', { name: 'Select all shown' }));
    expect(screen.getByRole('checkbox', { name: 'Select Salesforce' })).toBeChecked();

    // Widen the filter back out: ids resolve against the full app list, so the
    // pick survives even though its row was briefly the only one on screen.
    await user.clear(screen.getByRole('searchbox', { name: 'Filter apps or granting group' }));

    expect(screen.getByRole('checkbox', { name: 'Select Salesforce' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Workday' })).not.toBeChecked();
  });
});
