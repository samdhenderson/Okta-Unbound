import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const emit = vi.fn();
vi.mock('storybook/preview-api', () => ({
  addons: { getChannel: () => ({ emit }) },
}));

import SiteLink from './SiteLink';

describe('SiteLink', () => {
  beforeEach(() => emit.mockClear());

  it('points at the docs page and anchor', () => {
    render(
      <SiteLink id="documentation-scheduler" anchor="one-bar-one-cancel">
        Scheduler
      </SiteLink>,
    );
    expect(screen.getByRole('link', { name: 'Scheduler' })).toHaveAttribute(
      'href',
      '?path=/docs/documentation-scheduler--docs#one-bar-one-cancel',
    );
  });

  it('sends a plain click to the manager and does not follow the href itself', async () => {
    const user = userEvent.setup();
    render(<SiteLink id="documentation-scheduler">Scheduler</SiteLink>);
    await user.click(screen.getByRole('link', { name: 'Scheduler' }));
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0][1]).toBe('?path=/docs/documentation-scheduler--docs');
  });

  it('leaves a modified click to the browser', async () => {
    const user = userEvent.setup();
    // jsdom cannot navigate; swallow the browser's own follow so the test stays quiet.
    const swallow = (event: Event) => event.preventDefault();
    document.addEventListener('click', swallow);
    render(<SiteLink id="documentation-scheduler">Scheduler</SiteLink>);
    await user.keyboard('{Control>}');
    await user.click(screen.getByRole('link', { name: 'Scheduler' }));
    document.removeEventListener('click', swallow);
    expect(emit).not.toHaveBeenCalled();
  });
});
