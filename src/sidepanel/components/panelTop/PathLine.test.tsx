/**
 * The path field's behaviour: the section label goes up only while an entity is
 * open, a trail past one level folds the rest into a menu whose every level is still
 * a way back, the id copies and confirms in place, and Back is named for where it
 * goes and omitted when there is nowhere to go. Rendering and axe live in the stories.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PathLine, { type PathCrumb } from './PathLine';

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
