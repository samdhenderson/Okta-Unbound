/**
 * The spine's behaviour: every section in `TAB_DEFS` order with the one on screen
 * current, choosing a section goes there and closes, the arrows move through the
 * sections and wrap, Left crosses to the search field, Escape and Tab close, and a
 * closed spine keeps its sections out of reach. Rendering and axe live in the stories.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LaunchpadSpine, { type LaunchpadSpineProps } from './LaunchpadSpine';
import { resolvePanelTopMark } from './usePanelTopMark';
import { TAB_DEFS } from '../../tabs';

function renderSpine(overrides: Partial<LaunchpadSpineProps> = {}) {
  const props: LaunchpadSpineProps = {
    open: true,
    mark: resolvePanelTopMark({ menuOpen: true, introPhase: 'done' }),
    handlers: { onClick: vi.fn(), onKeyDown: vi.fn() },
    sections: TAB_DEFS,
    currentSection: 'groups',
    onSelectSection: vi.fn(),
    onClose: vi.fn(),
    onCrossToSearch: vi.fn(),
    ...overrides,
  };
  render(<LaunchpadSpine {...props} />);
  return props;
}

const goTo = () => screen.getByRole('menu', { name: 'Go to' });

describe('LaunchpadSpine', () => {
  it('lists every section in order, the one on screen current', () => {
    renderSpine();
    const items = within(goTo()).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(TAB_DEFS.map((def) => def.label));
    expect(within(goTo()).getByRole('menuitem', { name: 'Groups' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(goTo()).getByRole('menuitem', { name: 'Home' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('is opened by the Menu button, which names the list it controls', () => {
    renderSpine();
    const button = screen.getByRole('button', { name: 'Menu' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-controls', goTo().id);
  });

  it('goes to a section and closes', async () => {
    const user = userEvent.setup();
    const props = renderSpine();
    await user.click(screen.getByRole('menuitem', { name: 'Rules' }));
    expect(props.onSelectSection).toHaveBeenCalledWith('rules');
    expect(props.onClose).toHaveBeenCalled();
  });

  it.each(['{Enter}', ' '])('chooses the focused section on %j', async (key) => {
    const user = userEvent.setup();
    const props = renderSpine();
    within(goTo()).getByRole('menuitem', { name: 'Rules' }).focus();
    await user.keyboard(key);
    expect(props.onSelectSection).toHaveBeenCalledWith('rules');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('moves through the sections with the arrows, wrapping at both ends', async () => {
    const user = userEvent.setup();
    renderSpine();
    const first = screen.getByRole('menuitem', { name: TAB_DEFS[0].label });
    const last = screen.getByRole('menuitem', { name: TAB_DEFS[TAB_DEFS.length - 1].label });
    first.focus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: TAB_DEFS[1].label })).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(last).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(first).toHaveFocus();
    await user.keyboard('{End}');
    expect(last).toHaveFocus();
    await user.keyboard('{Home}');
    expect(first).toHaveFocus();
  });

  it('crosses to the search field on Left', async () => {
    const user = userEvent.setup();
    const props = renderSpine();
    screen.getByRole('menuitem', { name: 'Groups' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(props.onCrossToSearch).toHaveBeenCalledOnce();
  });

  it('closes on Escape and on Tab', async () => {
    const user = userEvent.setup();
    const props = renderSpine();
    screen.getByRole('menuitem', { name: 'Groups' }).focus();
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalledTimes(1);
    screen.getByRole('menuitem', { name: 'Groups' }).focus();
    await user.tab();
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps every section out of the tab order, and out of reach while closed', () => {
    renderSpine({ open: false });
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
    expect(goTo()).toHaveAttribute('inert');
    for (const item of within(goTo()).getAllByRole('menuitem')) {
      expect(item).toHaveAttribute('tabindex', '-1');
    }
  });
});
