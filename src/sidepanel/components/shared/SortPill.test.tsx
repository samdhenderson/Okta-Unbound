import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SortPill from './SortPill';

describe('SortPill', () => {
  it('exposes its label as the accessible name and reflects the active field as aria-pressed', () => {
    const { rerender } = render(
      <SortPill
        field="name"
        label="Name"
        activeField="status"
        descending={false}
        onToggle={vi.fn()}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Name' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    rerender(
      <SortPill
        field="name"
        label="Name"
        activeField="name"
        descending={false}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Name, sorted ascending' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('names the sort direction only when active', () => {
    const { rerender } = render(
      <SortPill
        field="name"
        label="Name"
        activeField="status"
        descending={false}
        onToggle={vi.fn()}
      />,
    );
    // Inactive: the name is the bare label.
    expect(screen.getByRole('button', { name: 'Name' })).toBeInTheDocument();

    rerender(
      <SortPill
        field="name"
        label="Name"
        activeField="name"
        descending={false}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Name, sorted ascending' })).toBeInTheDocument();

    rerender(
      <SortPill field="name" label="Name" activeField="name" descending onToggle={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Name, sorted descending' })).toBeInTheDocument();
  });

  it('states no direction for an order that has none', () => {
    render(
      <SortPill
        field="similarity"
        label="Group similar"
        activeField="similarity"
        onToggle={vi.fn()}
      />,
    );
    // Active, but neither direction is claimed — the accessible name is the bare label.
    expect(screen.getByRole('button', { name: 'Group similar' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('fires onToggle with its field when clicked', async () => {
    const onToggle = vi.fn();
    render(
      <SortPill
        field="status"
        label="Status"
        activeField="name"
        descending={false}
        onToggle={onToggle}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Status' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith('status');
  });
});
