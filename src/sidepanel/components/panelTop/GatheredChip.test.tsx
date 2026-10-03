/**
 * The gathered chip's one piece of logic: on touch, where there is no hover to
 * reveal the phrase first, the first tap only widens the chip and the second acts.
 * A mouse or keyboard press acts at once.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import GatheredChip from './GatheredChip';

const NAME = /Sales-EMEA · Show here/;

describe('GatheredChip', () => {
  it('acts on the first mouse click', async () => {
    const user = userEvent.setup();
    const onShowHere = vi.fn();
    render(<GatheredChip open name="Sales-EMEA" onShowHere={onShowHere} />);

    await user.click(screen.getByRole('button', { name: NAME }));
    expect(onShowHere).toHaveBeenCalledOnce();
  });

  it('acts on Enter from the keyboard', async () => {
    const user = userEvent.setup();
    const onShowHere = vi.fn();
    render(<GatheredChip open name="Sales-EMEA" onShowHere={onShowHere} />);

    await user.tab();
    await user.keyboard('{Enter}');
    expect(onShowHere).toHaveBeenCalledOnce();
  });

  it('widens on the first tap and acts on the second', () => {
    const onShowHere = vi.fn();
    render(<GatheredChip open name="Sales-EMEA" onShowHere={onShowHere} />);
    const chip = screen.getByRole('button', { name: NAME });
    const tap = () => {
      fireEvent.pointerDown(chip, { pointerType: 'touch' });
      fireEvent.click(chip);
    };

    tap();
    expect(onShowHere).not.toHaveBeenCalled();
    tap();
    expect(onShowHere).toHaveBeenCalledOnce();
  });

  it('is out of reach while closed', () => {
    render(<GatheredChip open={false} name="Sales-EMEA" onShowHere={vi.fn()} />);
    expect(screen.queryByRole('button', { name: NAME })).not.toBeInTheDocument();
  });
});
