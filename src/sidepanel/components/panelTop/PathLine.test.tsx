/**
 * The path field's behaviour: the section label goes up only while an entity is
 * open, a trail past one level folds the rest into a menu whose every level is still
 * a way back, the id copies and confirms in place, and Back is named for where it
 * goes and omitted when there is nowhere to go. With the section switcher, the label
 * opens it instead: a row goes back to where its tab was left, and its up-a-level glyph (↰)
 * to the section's root. Rendering and axe live in the stories.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PathLine, { type PathCrumb } from './PathLine';
import type { SwitcherRow } from './sectionSwitcherModel';

/** After `userEvent.setup()`, which installs its own clipboard stub. */
const stubClipboard = (writeText: ReturnType<typeof vi.fn>): ReturnType<typeof vi.fn> => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
};

const crumb = (label: string): PathCrumb => ({ key: label, label, onSelect: vi.fn() });

describe('PathLine', () => {
  it('makes the section label a way back up while an entity is open', async () => {
    const user = userEvent.setup();
    const onSectionClick = vi.fn();
    render(
      <PathLine
        section="Groups"
        onSectionClick={onSectionClick}
        name="engineering.all"
        id="00gFAKEeng00001"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Groups' }));
    expect(onSectionClick).toHaveBeenCalledOnce();
    expect(screen.getByText('engineering.all')).toHaveAttribute('aria-current', 'page');
  });

  it('renders the section as the current page, not a control, at its root', () => {
    render(<PathLine section="Groups" onSectionClick={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Groups' })).not.toBeInTheDocument();
    expect(screen.getByText('Groups')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: /copy id/i })).not.toBeInTheDocument();
  });

  it('keeps one level on show and folds the rest, the shown level still a way back', async () => {
    const user = userEvent.setup();
    const trail = [crumb('Sales'), crumb('EMEA'), crumb('Benelux'), crumb('Antwerp')];
    render(<PathLine section="Groups" crumbs={trail} name="Jane Doe" />);

    expect(screen.queryByRole('button', { name: 'EMEA' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Antwerp' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 more levels' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sales' }));
    expect(trail[0].onSelect).toHaveBeenCalledOnce();
  });

  it('shows a single level without folding it', () => {
    render(<PathLine section="Groups" crumbs={[crumb('Sales')]} name="Jane Doe" />);
    expect(screen.getByRole('button', { name: 'Sales' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more level/ })).not.toBeInTheDocument();
  });

  it('lists the hidden levels in order in a menu, each going back to its level', async () => {
    const user = userEvent.setup();
    const trail = [crumb('Sales'), crumb('EMEA'), crumb('Benelux'), crumb('Antwerp')];
    render(<PathLine section="Groups" crumbs={trail} name="Jane Doe" />);

    const more = screen.getByRole('button', { name: '3 more levels' });
    expect(more).toHaveAttribute('aria-haspopup', 'menu');
    await user.click(more);

    const menu = screen.getByRole('menu', { name: 'Hidden levels' });
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['EMEA', 'Benelux', 'Antwerp']);

    await user.click(items[2]);
    expect(trail[3].onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu', { name: 'Hidden levels' })).not.toBeInTheDocument();
  });

  it('copies the id and confirms in place', async () => {
    const user = userEvent.setup();
    const writeText = stubClipboard(vi.fn().mockResolvedValue(undefined));
    render(<PathLine section="Groups" name="engineering.all" id="00gFAKEeng00001" />);

    await user.click(screen.getByRole('button', { name: 'Copy ID' }));
    expect(writeText).toHaveBeenCalledWith('00gFAKEeng00001');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('names Back for where it goes, and goes there', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(
      <PathLine
        section="Groups"
        name="engineering.all"
        back={{ label: 'Amara Okonkwo', onBack }}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Back to Amara Okonkwo' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('omits Back when there is nowhere to go back to', () => {
    render(<PathLine section="Groups" name="engineering.all" back={null} />);
    expect(screen.queryByRole('button', { name: /^Back to/ })).not.toBeInTheDocument();
  });
});

describe('PathLine with the section switcher', () => {
  const rows: SwitcherRow[] = [
    { tabId: 'home', label: 'Home', icon: 'home', place: null, isCurrent: false },
    { tabId: 'users', label: 'Users', icon: 'user', place: 'Amara Okonkwo', isCurrent: true },
    { tabId: 'groups', label: 'Groups', icon: 'users', place: null, isCurrent: false },
    { tabId: 'apps', label: 'Apps', icon: 'app', place: 'Payroll Portal', isCurrent: false },
  ];
  const renderSwitcher = () => {
    const switcher = { rows, onGoToRoot: vi.fn(), onResume: vi.fn() };
    const onSectionClick = vi.fn();
    render(
      <PathLine
        section="Users"
        onSectionClick={onSectionClick}
        switcher={switcher}
        name="Amara Okonkwo"
        id="00uFAKEamara001"
      />,
    );
    return { switcher, onSectionClick };
  };

  it('opens from the section label instead of going up', async () => {
    const user = userEvent.setup();
    const { onSectionClick } = renderSwitcher();
    const trigger = screen.getByRole('button', { name: 'Users: switch section' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(onSectionClick).not.toHaveBeenCalled();
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
  });

  it('resumes a section from its row, and goes to its list from the up-a-level glyph (↰)', async () => {
    const user = userEvent.setup();
    const { switcher } = renderSwitcher();
    await user.click(screen.getByRole('button', { name: 'Users: switch section' }));

    await user.click(screen.getByRole('button', { name: 'Apps, Payroll Portal' }));
    expect(switcher.onResume).toHaveBeenCalledWith('apps');
    expect(switcher.onGoToRoot).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Users: switch section' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    await user.click(screen.getByRole('button', { name: 'Users: switch section' }));
    await user.click(
      screen.getByRole('button', { name: 'Close Payroll Portal and go to the Apps list' }),
    );
    expect(switcher.onGoToRoot).toHaveBeenCalledWith('apps');
  });

  it('sends a section with nothing open to its list from the row, with no second control', async () => {
    const user = userEvent.setup();
    const { switcher } = renderSwitcher();
    await user.click(screen.getByRole('button', { name: 'Users: switch section' }));

    const groups = screen.getByRole('button', { name: 'Groups, nothing open' });
    expect(within(groups.closest('li') as HTMLElement).getAllByRole('button')).toHaveLength(1);
    await user.click(groups);
    expect(switcher.onGoToRoot).toHaveBeenCalledWith('groups');
    expect(switcher.onResume).not.toHaveBeenCalled();
  });

  it('marks the current section as the location, with only its way up to act on', async () => {
    const user = userEvent.setup();
    renderSwitcher();
    await user.click(screen.getByRole('button', { name: 'Users: switch section' }));

    const sections = screen.getByRole('navigation', { name: 'Sections' });
    const current = within(sections).getByText('Users').closest('[aria-current]');
    expect(current).toHaveAttribute('aria-current', 'location');
    const row = current?.closest('li') as HTMLElement;
    expect(
      within(row)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Close Amara Okonkwo and go to the Users list']);
  });

  it('starts on the top row, and moves across rows and controls with the arrows', async () => {
    const user = userEvent.setup();
    renderSwitcher();
    await user.click(screen.getByRole('button', { name: 'Users: switch section' }));

    expect(screen.getByRole('button', { name: 'Home, nothing open' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(
      screen.getByRole('button', { name: 'Close Amara Okonkwo and go to the Users list' }),
    ).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('button', { name: 'Apps, Payroll Portal' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(
      screen.getByRole('button', { name: 'Close Payroll Portal and go to the Apps list' }),
    ).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(screen.getByRole('button', { name: 'Home, nothing open' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('button', { name: 'Apps, Payroll Portal' })).toHaveFocus();
  });

  it('closes on Escape and hands focus back to the label', async () => {
    const user = userEvent.setup();
    renderSwitcher();
    const trigger = screen.getByRole('button', { name: 'Users: switch section' });
    await user.click(trigger);

    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });
});
