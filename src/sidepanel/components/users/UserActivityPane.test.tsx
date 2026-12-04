/**
 * Unit tests for the user's Activity pane: a view is read the first time it is
 * chosen and kept after that, so switching back reads nothing.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UserActivityPane from './UserActivityPane';
import type { OktaUser } from '../../../shared/types';
import { readActivityOf } from '../entityActivity/entityActivity.fixtures';

const readActivity = vi.fn(readActivityOf([]));

vi.mock('../../hooks/useOktaApi', () => ({
  useOktaApi: () => ({
    readActivity,
    readLogQueries: vi.fn(async () => []),
    listGroupApps: vi.fn(),
  }),
}));

const ADA: OktaUser = {
  id: '00uFAKE1',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
  },
};

describe('UserActivityPane', () => {
  it('reads a view once, and switching back to it reads nothing', async () => {
    const user = userEvent.setup();
    render(<UserActivityPane user={ADA} targetTabId={1} oktaOrigin={null} isActive />);
    await waitFor(() => expect(readActivity).toHaveBeenCalledTimes(1));
    expect(readActivity.mock.calls[0][0].scope).toMatchObject({ by: 'user-about' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'signins');
    await waitFor(() => expect(readActivity).toHaveBeenCalledTimes(2));
    expect(readActivity.mock.calls[1][0].scope).toMatchObject({ by: 'user-signins' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'about');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(readActivity).toHaveBeenCalledTimes(2);
  });
});
