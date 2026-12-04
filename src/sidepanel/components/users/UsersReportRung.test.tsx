/**
 * Unit tests for the Users tab's report rung: a new org drops what was read for
 * the last one. Retargeted from the retired `UsersTroubleSection`, assertion by
 * assertion — the rung is where the report is mounted now.
 */
import { describe, it, expect, vi } from 'vitest';
import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UsersReportRung from './UsersReportRung';

vi.mock('../../hooks/useOktaApi', () => ({
  useOktaApi: () => ({
    readLogQueries: vi.fn(async () => [
      { key: 'sign-in-trouble', answer: { outcome: 'read', value: { events: [], next: null } } },
    ]),
  }),
}));

const props = { targetTabId: 1, onScreen: true, viewRef: createRef<HTMLDivElement>() };
const READ = { name: 'Read today’s refusals and lockouts' };

describe('UsersReportRung', () => {
  it('starts the report over when the org changes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<UsersReportRung {...props} oktaOrigin="https://a.example.com" />);
    await user.click(screen.getByRole('button', READ));
    expect(await screen.findByText(/No one was refused or locked out/)).toBeInTheDocument();
    rerender(<UsersReportRung {...props} oktaOrigin="https://b.example.com" />);
    expect(screen.getByRole('button', READ)).toBeInTheDocument();
    expect(screen.queryByText(/No one was refused or locked out/)).toBeNull();
  });
});
