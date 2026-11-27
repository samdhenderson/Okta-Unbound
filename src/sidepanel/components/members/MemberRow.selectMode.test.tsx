/**
 * The per-row remove and Select mode: while a tap ticks the row, the row offers
 * no remove control (the selection bar is the way to act); Done brings it back.
 * Driven through the real `useSelectMode` + `SelectModeScope`, not a stubbed flag.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MemberRow from './MemberRow';
import SelectModeScope from '../shared/SelectModeScope';
import { useSelectMode } from '../shared/selectMode';
import type { OktaUser } from '../../../shared/types';

const user: OktaUser = {
  id: '00uFAKEROW00000001',
  status: 'ACTIVE',
  profile: {
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    login: 'ada@example.com',
  },
};

const Harness: React.FC<{ selectable?: boolean }> = ({ selectable = true }) => {
  const mode = useSelectMode();
  return (
    <SelectModeScope mode={mode}>
      <button type="button" onClick={mode.toggle}>
        {mode.active ? 'Done' : 'Select'}
      </button>
      <MemberRow
        user={user}
        mfa={undefined}
        mfaScanned={false}
        expanded={false}
        onToggle={() => undefined}
        onRemove={vi.fn()}
        onToggleSelect={selectable ? vi.fn() : undefined}
      />
    </SelectModeScope>
  );
};

const REMOVE = { name: 'Remove Ada Lovelace from this group' };

describe('MemberRow in Select mode', () => {
  it('omits the remove control while the mode is on and restores it on Done', async () => {
    const reader = userEvent.setup();
    render(<Harness />);
    expect(screen.getByRole('button', REMOVE)).toBeInTheDocument();

    await reader.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.queryByRole('button', REMOVE)).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Select Ada Lovelace' })).toBeInTheDocument();

    await reader.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', REMOVE)).toBeInTheDocument();
  });

  it('keeps the remove control on a row that cannot be ticked', async () => {
    const reader = userEvent.setup();
    render(<Harness selectable={false} />);
    await reader.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.getByRole('button', REMOVE)).toBeInTheDocument();
  });
});
