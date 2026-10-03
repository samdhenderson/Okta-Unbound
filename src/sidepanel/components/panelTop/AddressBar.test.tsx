/**
 * The address bar's behaviour: the section label goes up only while an entity is
 * open, a long trail collapses its middle but keeps both ends navigable, and the
 * id copies and confirms in place. Rendering and axe live in the stories.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AddressBar, { type AddressCrumb } from './AddressBar';

/** After `userEvent.setup()`, which installs its own clipboard stub. */
const stubClipboard = (writeText: ReturnType<typeof vi.fn>): ReturnType<typeof vi.fn> => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
};

const crumb = (label: string): AddressCrumb => ({ key: label, label, onSelect: vi.fn() });

describe('AddressBar', () => {
  it('makes the section label a way back up while an entity is open', async () => {
    const user = userEvent.setup();
    const onSectionClick = vi.fn();
    render(
      <AddressBar
        section="Groups"
        onSectionClick={onSectionClick}
        name="engineering.all"
        id="00gFAKEeng00001"
        session="Live"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Groups' }));
    expect(onSectionClick).toHaveBeenCalledOnce();
    expect(screen.getByText('engineering.all')).toHaveAttribute('aria-current', 'page');
  });

  it('renders the section as the current page, not a control, at its root', () => {
    render(<AddressBar section="Groups" onSectionClick={vi.fn()} session="Live" />);
    expect(screen.queryByRole('button', { name: 'Groups' })).not.toBeInTheDocument();
    expect(screen.getByText('Groups')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: /copy id/i })).not.toBeInTheDocument();
  });

  it('collapses a long trail to its ends, each still a way back', async () => {
    const user = userEvent.setup();
    const trail = [crumb('Sales'), crumb('EMEA'), crumb('Benelux'), crumb('Antwerp')];
    render(<AddressBar section="Groups" crumbs={trail} name="Jane Doe" session="Live" />);

    expect(screen.queryByRole('button', { name: 'EMEA' })).not.toBeInTheDocument();
    expect(screen.getByText('2 more levels')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sales' }));
    await user.click(screen.getByRole('button', { name: 'Antwerp' }));
    expect(trail[0].onSelect).toHaveBeenCalledOnce();
    expect(trail[3].onSelect).toHaveBeenCalledOnce();
  });

  it('copies the id and confirms in place', async () => {
    const user = userEvent.setup();
    const writeText = stubClipboard(vi.fn().mockResolvedValue(undefined));
    render(
      <AddressBar section="Groups" name="engineering.all" id="00gFAKEeng00001" session="Live" />,
    );

    await user.click(screen.getByRole('button', { name: 'Copy id 00gFAKEeng00001' }));
    expect(writeText).toHaveBeenCalledWith('00gFAKEeng00001');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });
});
