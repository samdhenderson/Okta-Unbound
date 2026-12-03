import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Tabs, { type TabItem } from './Tabs';
import { tabIdFor } from './tabIds';

const TABS: TabItem[] = [
  { key: 'account', label: 'Account' },
  { key: 'org', label: 'Org' },
  { key: 'custom', label: 'Custom', count: 7 },
];

describe('Tabs', () => {
  it('renders a tablist and marks the active tab with aria-selected', () => {
    render(<Tabs tabs={TABS} activeKey="org" onChange={vi.fn()} ariaLabel="Sections" />);
    expect(screen.getByRole('tablist', { name: 'Sections' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Org' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Account/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('gives only the active tab a tabIndex of 0 (roving tabindex)', () => {
    render(<Tabs tabs={TABS} activeKey="account" onChange={vi.fn()} />);
    expect(screen.getByRole('tab', { name: 'Account' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Org' })).toHaveAttribute('tabindex', '-1');
  });

  it('keeps one tab stop when activeKey matches no tab, without claiming a selection', () => {
    // Anchoring to the first tab is what keeps the tablist in the page's tab
    // order — WAI-ARIA's tabs pattern requires exactly one tab stop.
    render(<Tabs tabs={TABS} activeKey="not-a-tab" onChange={vi.fn()} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.filter((tab) => tab.getAttribute('tabindex') === '0')).toHaveLength(1);
    expect(tabs[0]).toHaveAttribute('tabindex', '0');
    // Focusable is not selected: announcing a selection here would name a
    // section the reader is not on.
    for (const tab of tabs) {
      expect(tab).toHaveAttribute('aria-selected', 'false');
    }
  });

  it('fires onChange with the tab key when clicked', async () => {
    const onChange = vi.fn();
    render(<Tabs tabs={TABS} activeKey="account" onChange={onChange} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Org' }));
    expect(onChange).toHaveBeenCalledWith('org');
  });

  it('renders the count badge when provided', () => {
    render(<Tabs tabs={TABS} activeKey="account" onChange={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /Custom/ })).toHaveTextContent('7');
  });

  it('moves selection with arrow keys and wraps at the ends', async () => {
    const onChange = vi.fn();
    render(<Tabs tabs={TABS} activeKey="account" onChange={onChange} />);
    const account = screen.getByRole('tab', { name: 'Account' });
    account.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('org');
    // From the first tab, ArrowLeft wraps to the last.
    account.focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('custom');
  });

  it('hides a nonzero-display count of 0 and shows it once there is something to report', () => {
    // A count that reports a *finding* rather than a size: "0 differences" is
    // nothing to report, so no pill. The same tab badges the moment it has one.
    const { rerender } = render(
      <Tabs
        tabs={[{ key: 'diff', label: 'Groups', count: 0, countDisplay: 'nonzero' }]}
        activeKey="diff"
        onChange={vi.fn()}
      />,
    );
    // The reserved slot is there (aria-hidden), but no pill: nothing is rendered
    // that reads as a count of differences.
    expect(within(screen.getByRole('tab', { name: 'Groups' })).queryByText('0')).toBeNull();

    rerender(
      <Tabs
        tabs={[{ key: 'diff', label: 'Groups', count: 3, countDisplay: 'nonzero' }]}
        activeKey="diff"
        onChange={vi.fn()}
      />,
    );
    expect(within(screen.getByRole('tab', { name: /Groups/ })).getByText('3')).toBeInTheDocument();
  });

  it('still badges a zero count by default, where zero is an answer', () => {
    render(
      <Tabs
        tabs={[{ key: 'size', label: 'Groups', count: 0 }]}
        activeKey="size"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('tab', { name: /Groups/ })).toHaveTextContent('0');
  });

  it('leaves a tab named by its label alone when it carries an icon', () => {
    // The glyph sits beside a visible label, so it is decorative — announcing it
    // would only repeat the tab's name.
    render(
      <Tabs
        tabs={[{ key: 'groups', label: 'Groups', icon: 'users' }]}
        activeKey="groups"
        onChange={vi.fn()}
        variant="underline"
      />,
    );
    expect(screen.getByRole('tab', { name: 'Groups' })).toBeInTheDocument();
  });

  it('keeps a tab that is unavailable in the tab order, says why, and does not select it', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <Tabs
        tabs={[
          { key: 'text', label: 'Text' },
          { key: 'visual', label: 'Visual', unavailableReason: 'Fix the text first.' },
        ]}
        activeKey="text"
        onChange={onChange}
      />,
    );
    const visual = screen.getByRole('tab', { name: 'Visual' });
    expect(visual).toHaveAttribute('aria-disabled', 'true');
    expect(visual).toHaveAccessibleDescription('Fix the text first.');
    await user.click(visual);
    screen.getByRole('tab', { name: 'Text' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(visual).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('icons variant keeps the tablist semantics and moves selection with the arrow keys', async () => {
    const onChange = vi.fn();
    const tabs: TabItem[] = [
      { key: 'a', label: 'Attributes', icon: 'user-list', tooltip: 'On an attribute' },
      { key: 'g', label: 'Groups', icon: 'users', tooltip: 'Membership' },
    ];
    render(
      <Tabs tabs={tabs} activeKey="a" onChange={onChange} variant="icons" ariaLabel="Kinds" />,
    );
    expect(screen.getByRole('tablist', { name: 'Kinds' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Attributes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    screen.getByRole('tab', { name: 'Attributes' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('g');
  });

  describe('spine variant', () => {
    const KINDS: TabItem[] = [
      { key: 'users', label: 'Users', icon: 'user' },
      { key: 'groups', label: 'Groups', icon: 'users' },
      { key: 'apps', label: 'Apps', icon: 'app' },
    ];

    it('is a vertical tablist whose tabs name the panel they control', () => {
      render(
        <>
          <p id="contract">Each task leads to the page that answers it.</p>
          <Tabs
            tabs={KINDS}
            activeKey="groups"
            onChange={() => {}}
            variant="spine"
            ariaLabel="Tasks by kind"
            ariaDescribedBy="contract"
            panelId="home-tasks"
          />
        </>,
      );
      const list = screen.getByRole('tablist', { name: 'Tasks by kind' });
      expect(list).toHaveAttribute('aria-orientation', 'vertical');
      expect(list).toHaveAccessibleDescription('Each task leads to the page that answers it.');
      const groups = screen.getByRole('tab', { name: 'Groups' });
      expect(groups).toHaveAttribute('id', tabIdFor('home-tasks', 'groups'));
      expect(groups).toHaveAttribute('aria-controls', 'home-tasks');
      expect(groups).toHaveAttribute('aria-selected', 'true');
      expect(groups).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('tabindex', '-1');
    });

    it('moves selection with Up, Down, Home and End, wrapping at the ends', async () => {
      const onChange = vi.fn();
      render(
        <Tabs tabs={KINDS} activeKey="users" onChange={onChange} variant="spine" ariaLabel="K" />,
      );
      screen.getByRole('tab', { name: 'Users' }).focus();
      await userEvent.keyboard('{ArrowDown}');
      expect(onChange).toHaveBeenLastCalledWith('groups');
      expect(screen.getByRole('tab', { name: 'Groups' })).toHaveFocus();
      await userEvent.keyboard('{End}');
      expect(onChange).toHaveBeenLastCalledWith('apps');
      await userEvent.keyboard('{ArrowDown}');
      expect(onChange).toHaveBeenLastCalledWith('users');
      await userEvent.keyboard('{ArrowUp}');
      expect(onChange).toHaveBeenLastCalledWith('apps');
      await userEvent.keyboard('{Home}');
      expect(onChange).toHaveBeenLastCalledWith('users');
    });

    it('renders the foot outside the tablist', () => {
      render(
        <Tabs
          tabs={KINDS}
          activeKey="users"
          onChange={() => {}}
          variant="spine"
          ariaLabel="K"
          foot={<button type="button">Okta tab</button>}
        />,
      );
      const foot = screen.getByRole('button', { name: 'Okta tab' });
      expect(within(screen.getByRole('tablist')).queryByRole('button')).toBeNull();
      expect(foot).toBeInTheDocument();
    });

    it('gives other variants no ids unless a panel is named', () => {
      render(<Tabs tabs={TABS} activeKey="account" onChange={() => {}} ariaLabel="S" />);
      expect(screen.getByRole('tab', { name: 'Account' })).not.toHaveAttribute('id');
      expect(screen.getByRole('tab', { name: 'Account' })).not.toHaveAttribute('aria-controls');
      expect(screen.getByRole('tablist')).not.toHaveAttribute('aria-orientation');
    });
  });
});
