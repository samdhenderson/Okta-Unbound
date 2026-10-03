import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import SelectionSummaryButton from './SelectionSummaryButton';

/**
 * The activation gate: a mouse click or a key press opens on the first go, a
 * touch tap discloses the breakdown first and opens on the second. The static
 * renders (null at zero, the accessible-name sentence) are covered by the
 * co-located stories.
 */
const renderControl = () => {
  const onOpen = vi.fn();
  render(
    <>
      <SelectionSummaryButton counts={{ user: 3, group: 1 }} total={4} onOpen={onOpen} />
      <a href="#elsewhere">elsewhere</a>
    </>,
  );
  const button = screen.getByRole('button', { name: '3 users and 1 group selected' });
  return { onOpen, button };
};

const tap = (user: ReturnType<typeof userEvent.setup>, target: Element) =>
  user.pointer([{ keys: '[TouchA]', target }]);

describe('SelectionSummaryButton activation', () => {
  it('opens on the first mouse click', async () => {
    const user = userEvent.setup();
    const { onOpen, button } = renderControl();
    await user.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('opens on the first key press', async () => {
    const user = userEvent.setup();
    const { onOpen, button } = renderControl();
    button.focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('discloses on the first tap and opens on the second', async () => {
    const user = userEvent.setup();
    const { onOpen, button } = renderControl();
    await tap(user, button);
    expect(onOpen).not.toHaveBeenCalled();
    await tap(user, button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('re-arms the tap gate once focus leaves the control', async () => {
    const user = userEvent.setup();
    const { onOpen, button } = renderControl();
    await tap(user, button);
    await user.tab();
    expect(button).not.toHaveFocus();
    await tap(user, button);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('does not let an earlier tap gate a later key press', async () => {
    const user = userEvent.setup();
    const { onOpen, button } = renderControl();
    await tap(user, button);
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
