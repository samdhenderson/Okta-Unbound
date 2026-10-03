/**
 * The fold is held by pointer *or* focus, and released only when both let go —
 * otherwise a keyboard reader parked on "Show here" would watch the countdown
 * run out the moment the pointer drifted away. Closed, it is unreachable.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HandoffFold from './HandoffFold';

describe('HandoffFold', () => {
  it('stays held while focused, even after the pointer leaves', () => {
    const onHoverChange = vi.fn();
    render(
      <HandoffFold
        open
        name="Sales-EMEA"
        paused={false}
        onShowHere={vi.fn()}
        onHoverChange={onHoverChange}
      />,
    );
    const group = screen.getByRole('group', { name: 'Okta tab offer' });
    const button = screen.getByRole('button', { name: 'Show here' });

    fireEvent.mouseEnter(group);
    fireEvent.focus(button);
    fireEvent.mouseLeave(group);
    expect(onHoverChange).toHaveBeenLastCalledWith(true);

    fireEvent.blur(button);
    expect(onHoverChange).toHaveBeenLastCalledWith(false);
  });

  it('says the countdown is held', () => {
    render(
      <HandoffFold open name="Sales-EMEA" paused onShowHere={vi.fn()} onHoverChange={vi.fn()} />,
    );
    expect(screen.getByText('Paused · Okta tab is on')).toBeInTheDocument();
  });

  it('is out of reach while closed', () => {
    render(
      <HandoffFold
        open={false}
        name="Sales-EMEA"
        paused={false}
        onShowHere={vi.fn()}
        onHoverChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Show here' })).not.toBeInTheDocument();
  });
});
