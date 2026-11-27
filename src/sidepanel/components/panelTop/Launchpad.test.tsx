import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Launchpad, { type LaunchpadProps } from './Launchpad';
import { TAB_DEFS } from '../../tabs';
import type { LaunchpadResultGroup } from './launchpadModel';

// jsdom loads no stylesheet, so motion reads as off unless a test switches it on.
const motion = vi.hoisted(() => ({ available: false, reduced: false }));
vi.mock('../../theme/motion', () => ({
  motionAvailable: () => motion.available,
  readDurationMs: (name: string) =>
    motion.available ? ({ '--dur-quick': 140, '--dur-instant': 80 }[name] ?? null) : null,
}));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => motion.reduced }));

// Go to lists every section, Selection included (ADR-0027).
const SECTIONS = TAB_DEFS;

const resultGroups: LaunchpadResultGroup[] = [
  {
    id: 'group',
    label: 'Groups',
    count: { kind: 'all', n: 2 },
    items: [
      { type: 'entity', entity: { kind: 'group', id: '00gFAKE001', name: 'engineering.all' } },
      { type: 'entity', entity: { kind: 'group', id: '00gFAKE002', name: 'engineering.oncall' } },
    ],
  },
  {
    id: 'user',
    label: 'Users',
    count: { kind: 'all', n: 1 },
    items: [{ type: 'entity', entity: { kind: 'user', id: '00uFAKE001', name: 'Eng Lead' } }],
  },
];

function launchpadProps(overrides: Partial<LaunchpadProps> = {}): LaunchpadProps {
  return {
    open: true,
    org: 'example.okta.com',
    sessionKind: 'live',
    sessionLine: 'Signed in · Super admin',
    query: '',
    onQueryChange: vi.fn(),
    searching: false,
    resultGroups: [],
    searchStatus: 'idle',
    highlightIndex: 0,
    onMoveHighlight: vi.fn(),
    onClose: vi.fn(),
    sections: SECTIONS,
    currentSection: 'groups',
    onSelectSection: vi.fn(),
    actionsLabel: 'engineering.all',
    actions: [{ id: 'copy-link', label: 'Copy console link', icon: 'link', run: vi.fn() }],
    recents: [],
    onOpenEntity: vi.fn(),
    commands: [],
    minChars: 3,
    ...overrides,
  };
}

function renderLaunchpad(overrides: Partial<LaunchpadProps> = {}) {
  const props = launchpadProps(overrides);
  render(<Launchpad {...props} />);
  return props;
}

/** Render open, then close it; returns the surface as it was when open. */
function renderThenClose() {
  const props = launchpadProps();
  const { rerender } = render(<Launchpad {...props} />);
  const surface = screen.getByRole('menu').closest<HTMLElement>('[data-state]');
  if (!surface) throw new Error('No launchpad surface');
  expect(surface).toHaveAttribute('data-state', 'open');
  rerender(<Launchpad {...props} open={false} />);
  return surface;
}

describe('Launchpad launch view', () => {
  it('moves focus from the field into the items and back with the arrows', async () => {
    const user = userEvent.setup();
    renderLaunchpad();
    const field = screen.getByRole('searchbox', { name: 'Search Okta' });
    field.focus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Home' })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Users' })).toHaveFocus();

    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Copy console link' })).toHaveFocus();

    await user.keyboard('{Home}{ArrowUp}');
    expect(field).toHaveFocus();
  });

  it('keeps every item out of the tab order', () => {
    renderLaunchpad();
    for (const item of screen.getAllByRole('menuitem')) {
      expect(item).toHaveAttribute('tabindex', '-1');
    }
  });

  it('goes to a section and closes', async () => {
    const user = userEvent.setup();
    const props = renderLaunchpad();
    await user.click(screen.getByRole('menuitem', { name: 'Rules' }));
    expect(props.onSelectSection).toHaveBeenCalledWith('rules');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('labels the actions group with the entity', () => {
    renderLaunchpad();
    expect(screen.getByRole('group', { name: 'engineering.all' })).toBeInTheDocument();
  });

  it('omits the actions group when no action is wired', () => {
    renderLaunchpad({ actions: [] });
    expect(screen.queryByRole('group', { name: 'engineering.all' })).not.toBeInTheDocument();
  });

  it('offers the Okta tab entity and brings it into the panel', async () => {
    const user = userEvent.setup();
    const onShowHere = vi.fn();
    const props = renderLaunchpad({ offer: { name: 'Sales-EMEA', onShowHere } });
    await user.click(screen.getByRole('menuitem', { name: 'Show Sales-EMEA here' }));
    expect(onShowHere).toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalled();
  });

  it('closes on Escape from anywhere inside', async () => {
    const user = userEvent.setup();
    const props = renderLaunchpad();
    screen.getByRole('searchbox', { name: 'Search Okta' }).focus();
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when Tab leaves either end of the surface, and not between its stops', async () => {
    const user = userEvent.setup();
    const props = renderLaunchpad();
    screen.getByRole('button', { name: 'Close' }).focus();
    await user.tab();
    expect(screen.getByRole('searchbox', { name: 'Search Okta' })).toHaveFocus();
    expect(props.onClose).not.toHaveBeenCalled();
    await user.tab();
    expect(props.onClose).toHaveBeenCalledTimes(1);
    screen.getByRole('button', { name: 'Close' }).focus();
    await user.tab({ shift: true });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('renders nothing while closed', () => {
    renderLaunchpad({ open: false });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('Launchpad close', () => {
  afterEach(() => {
    motion.available = false;
    motion.reduced = false;
    vi.useRealTimers();
  });

  it('stays mounted and inert with data-state=closing until its own animation ends', () => {
    motion.available = true;
    const surface = renderThenClose();

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(surface).toHaveAttribute('data-state', 'closing');
    expect(surface).toHaveAttribute('inert');

    // An item's animation ending bubbles up, and does not end the hold.
    fireEvent.animationEnd(screen.getByRole('menuitem', { name: 'Home' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.animationEnd(surface);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('unmounts on the fallback timer when no animationend arrives', () => {
    vi.useFakeTimers();
    motion.available = true;
    renderThenClose();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(140 + 80));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('unmounts at once under reduced motion', () => {
    motion.available = true;
    motion.reduced = true;
    renderThenClose();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('unmounts at once when motion is unavailable', () => {
    renderThenClose();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('Launchpad search mode', () => {
  it('moves the highlight across all rows while the caret stays in the field', async () => {
    const user = userEvent.setup();
    const props = renderLaunchpad({ searching: true, query: 'eng', resultGroups });
    const field = screen.getByRole('searchbox', { name: 'Search Okta' });
    field.focus();
    await user.keyboard('{ArrowDown}');
    expect(props.onMoveHighlight).toHaveBeenCalledWith(1, 3);
    await user.keyboard('{ArrowUp}');
    expect(props.onMoveHighlight).toHaveBeenCalledWith(-1, 3);
    expect(field).toHaveFocus();
  });

  it('announces the highlighted row', () => {
    renderLaunchpad({ searching: true, query: 'eng', resultGroups, highlightIndex: 2 });
    expect(screen.getByRole('status')).toHaveTextContent('Eng Lead, User, 3 of 3');
  });

  it('opens the highlighted row on Enter and closes', async () => {
    const user = userEvent.setup();
    const props = renderLaunchpad({
      searching: true,
      query: 'eng',
      resultGroups,
      highlightIndex: 1,
    });
    screen.getByRole('searchbox', { name: 'Search Okta' }).focus();
    await user.keyboard('{Enter}');
    expect(props.onOpenEntity).toHaveBeenCalledWith(expect.objectContaining({ id: '00gFAKE002' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it('resolves an id on Enter when there is no row to open', async () => {
    const user = userEvent.setup();
    const onSubmitId = vi.fn();
    renderLaunchpad({
      searching: true,
      query: '00gFAKEeng00001',
      searchStatus: 'id-ready',
      onSubmitId,
    });
    expect(screen.getByText('Press Enter to look up this id.')).toBeInTheDocument();
    screen.getByRole('searchbox', { name: 'Search Okta' }).focus();
    await user.keyboard('{Enter}');
    expect(onSubmitId).toHaveBeenCalled();
  });

  it('tags the open entity and the Okta tab entity', () => {
    renderLaunchpad({
      searching: true,
      query: 'eng',
      resultGroups,
      currentEntityKey: 'group:00gFAKE001',
      oktaEntityKey: 'user:00uFAKE001',
    });
    expect(screen.getByRole('menuitem', { name: /engineering\.all/ })).toHaveTextContent(
      'Open now',
    );
    expect(screen.getByRole('menuitem', { name: /Eng Lead/ })).toHaveTextContent('On Okta tab');
    expect(screen.getByRole('menuitem', { name: /engineering\.oncall/ })).toHaveTextContent(
      'Group',
    );
  });

  it('states the first rows of a full page rather than a total', () => {
    renderLaunchpad({
      searching: true,
      query: 'eng',
      resultGroups: [{ ...resultGroups[0], count: { kind: 'first', n: 20 } }],
    });
    const groups = screen.getByRole('group', { name: 'Groups' });
    expect(within(groups).getByText('First 20')).toBeInTheDocument();
  });

  it('says nothing matched and offers Okta search once the search settles empty', async () => {
    const user = userEvent.setup();
    const onSearchOkta = vi.fn();
    renderLaunchpad({ searching: true, query: 'zzz', searchStatus: 'settled', onSearchOkta });
    expect(screen.getByText("Nothing in the panel's index matches “zzz”.")).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Search Okta directly' }));
    expect(onSearchOkta).toHaveBeenCalledWith('zzz');
  });

  it('does not claim nothing matched while the search is still running', () => {
    renderLaunchpad({ searching: true, query: 'zzz', searchStatus: 'searching' });
    expect(screen.queryByText(/Nothing in the panel/)).not.toBeInTheDocument();
    expect(screen.getByText('Searching the org')).toBeInTheDocument();
  });

  it('names a refused source beneath the results', () => {
    renderLaunchpad({
      searching: true,
      query: 'eng',
      searchStatus: 'settled',
      resultGroups,
      sourceNotes: [{ source: 'policy', outcome: 'forbidden' }],
    });
    expect(screen.getByText('Policies: not readable with your role')).toBeInTheDocument();
  });

  it('says nothing about a source that answered', () => {
    renderLaunchpad({
      searching: true,
      query: 'eng',
      searchStatus: 'settled',
      resultGroups,
      sourceNotes: [],
    });
    expect(screen.queryByText(/^Policies:/)).not.toBeInTheDocument();
  });

  it('names a failed source with its own line', () => {
    renderLaunchpad({
      searching: true,
      query: 'eng',
      searchStatus: 'settled',
      resultGroups,
      sourceNotes: [{ source: 'policy', outcome: 'failed' }],
    });
    expect(screen.getByText('Policies: could not be read')).toBeInTheDocument();
  });

  it('asks for more characters below the search floor', () => {
    renderLaunchpad({ searching: true, query: 'en', searchStatus: 'below-floor' });
    expect(screen.getByText('Type 3 characters to search the org.')).toBeInTheDocument();
  });
});
