import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DocHeader from './DocHeader';

const pages = Array.from({ length: 9 }, (_, index) => ({
  title: `shared/scheduler/module${index}`,
  id: `internals-module${index}`,
}));

describe('DocHeader', () => {
  it('frames a doc summary as the work the page is for', () => {
    render(
      <DocHeader group="Product and system" summary="Touching rate limits and 401 handling" />,
    );
    expect(
      screen.getByText('Read it when you are touching rate limits and 401 handling.'),
    ).toBeInTheDocument();
  });

  it('shows a decision record’s summary plain, beside its status', () => {
    render(<DocHeader group="Decisions" summary="Use a linear-time matcher" status="Accepted" />);
    expect(screen.getByText('Use a linear-time matcher')).toBeInTheDocument();
    expect(screen.getByText('Accepted')).toBeInTheDocument();
    expect(screen.queryByText(/Read it when/)).not.toBeInTheDocument();
  });

  it('folds a long implemented-in list and unfolds it on request', async () => {
    const user = userEvent.setup();
    render(<DocHeader group="Product and system" implementedIn={pages} />);
    expect(screen.getAllByRole('link', { name: /module/ })).toHaveLength(6);

    await user.click(screen.getByRole('button', { name: 'Show 3 more' }));
    expect(screen.getAllByRole('link', { name: /module/ })).toHaveLength(9);
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});
