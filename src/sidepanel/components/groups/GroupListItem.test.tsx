/**
 * Behavior tests for the redesigned compact group row.
 *
 * The three things worth pinning here are the ones the redesign changed: the two
 * open affordances must stay distinguishable by accessible name, the disclosure
 * must be a real button with `aria-expanded`/`aria-controls`, and the member
 * source meter must render only from an already-computed breakdown — a row that
 * fetches is the bug this design exists to prevent.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import GroupListItem from './GroupListItem';
import SelectModeScope from '../shared/SelectModeScope';
import { writeMemberSource } from '../../cache/memberSourceCache';
import type { GroupSummary } from '../../../shared/types';
import type { MemberSourceBreakdown } from '../../../shared/membership/groupSource';
import { INTENT_DWELL_MS } from '../../hooks/useIntentPrefetch';

const group = (over: Partial<GroupSummary> = {}): GroupSummary => ({
  id: '00gFAKEgroup0000001',
  name: 'Engineering',
  description: 'All engineering staff',
  type: 'OKTA_GROUP',
  memberCount: 128,
  hasRules: false,
  ruleCount: 0,
  ...over,
});

const breakdown = (over: Partial<MemberSourceBreakdown> = {}): MemberSourceBreakdown => ({
  total: 128,
  direct: 32,
  ruleBased: 96,
  unattributed: 0,
  byRule: [],
  ...over,
});

function renderRow(props: Partial<React.ComponentProps<typeof GroupListItem>> = {}) {
  const merged = {
    group: group(),
    selected: false,
    onToggleSelect: vi.fn(),
    ...props,
  };
  return { ...render(<GroupListItem {...merged} />), props: merged };
}

describe('GroupListItem identity line', () => {
  it('shows the Okta description under the name', () => {
    renderRow();
    expect(screen.getByRole('heading', { name: 'Engineering' })).toBeInTheDocument();
    expect(screen.getByText('All engineering staff')).toBeInTheDocument();
  });

  it('falls back to the group id when the description is blank', () => {
    renderRow({ group: group({ description: '   ' }) });
    const id = screen.getByText('00gFAKEgroup0000001');
    expect(id).toBeInTheDocument();
    expect(id).toHaveAttribute('title', expect.stringContaining('no description set'));
  });
});

describe('GroupListItem signal region', () => {
  it('carries the exact member count', () => {
    renderRow({ group: group({ memberCount: 1 }) });
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('member')).toBeInTheDocument();
  });

  it('keeps the two rule relationships distinct instead of summing them', () => {
    renderRow({ group: group({ hasRules: true, ruleCount: 2, usedInRuleCount: 3 }) });

    expect(screen.getByText('Fed by 2 rules')).toBeInTheDocument();
    expect(screen.getByText('Used in 3 rules')).toBeInTheDocument();
    expect(screen.queryByText(/5 rules/)).not.toBeInTheDocument();
  });

  it('omits the "used in" fact while the rules payload is unknown', () => {
    renderRow({ group: group({ ruleCount: 1, usedInRuleCount: undefined }) });
    expect(screen.getByText('Fed by 1 rule')).toBeInTheDocument();
    expect(screen.queryByText(/Used in/)).not.toBeInTheDocument();
  });

  it('summarizes push mappings by app count, with the names in the tooltip', () => {
    renderRow({
      group: group({
        pushMappings: [
          {
            mappingId: 'm1',
            sourceUserGroupId: 'g',
            targetGroupName: 'Mirror',
            appId: 'a1',
            appName: 'Slack',
          },
          {
            mappingId: 'm2',
            sourceUserGroupId: 'g',
            targetGroupName: 'Mirror',
            appId: 'a2',
            appName: 'Workday',
          },
        ],
      }),
    });

    const fact = screen.getByText('Pushed to 2 apps');
    expect(fact).toHaveAttribute('title', 'Pushed to: Slack, Workday');
  });
});

describe('GroupListItem member-source meter', () => {
  it('says the source is not analyzed rather than rendering an empty meter', () => {
    renderRow();
    expect(screen.getByText('Source not analyzed')).toBeInTheDocument();
  });

  it('renders the split once a breakdown is in the session cache', () => {
    writeMemberSource('00gFAKEgroup0000001', breakdown());
    renderRow();

    expect(screen.getByText('Rule-managed 96 · Manual 32')).toBeInTheDocument();
    expect(screen.queryByText('Source not analyzed')).not.toBeInTheDocument();
  });

  it('carves indeterminate members out of the rule-managed bucket', () => {
    writeMemberSource(
      '00gFAKEgroup0000001',
      breakdown({ total: 10, direct: 4, ruleBased: 6, unattributed: 2 }),
    );
    renderRow({ group: group({ memberCount: 10 }) });

    // 6 rule-based of which 2 are unconfirmed => 4 confirmed, never 6 + 2.
    expect(screen.getByText('Rule-managed 4 · Manual 4 · Indeterminate 2')).toBeInTheDocument();
  });

  it('picks up a breakdown computed after the row rendered', () => {
    renderRow();
    expect(screen.getByText('Source not analyzed')).toBeInTheDocument();

    act(() => {
      writeMemberSource('00gFAKEgroup0000001', breakdown());
    });

    expect(screen.getByText('Rule-managed 96 · Manual 32')).toBeInTheDocument();
  });

  it('offers the analyze action only while nothing is cached', async () => {
    const onAnalyzeSource = vi.fn();
    const { rerender, props } = renderRow({ onAnalyzeSource });

    await userEvent.click(screen.getByRole('button', { name: 'Analyze member source' }));
    expect(onAnalyzeSource).toHaveBeenCalledWith(props.group);

    act(() => {
      writeMemberSource('00gFAKEgroup0000001', breakdown());
    });
    rerender(<GroupListItem {...props} onAnalyzeSource={onAnalyzeSource} />);

    expect(screen.queryByRole('button', { name: 'Analyze member source' })).not.toBeInTheDocument();
  });

  it('says nothing about sources for an empty group', () => {
    renderRow({ group: group({ memberCount: 0 }), onAnalyzeSource: vi.fn() });

    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('members')).toBeInTheDocument();
    expect(screen.queryByText('Source not analyzed')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Analyze member source' })).not.toBeInTheDocument();
  });
});

describe('GroupListItem open affordances', () => {
  // Inverted (ADR-0024): the row had two open affordances, the chevron and the
  // body. It now has one — the body opens the group — and no disclosure at all.
  it('offers one open affordance, the row body, and no chevron', () => {
    renderRow({ onOpenDetail: vi.fn() });

    expect(screen.getByRole('button', { name: 'View group details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Expand Engineering' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { expanded: false })).not.toBeInTheDocument();
  });

  it('drills into the detail view from the row body', async () => {
    const onOpenDetail = vi.fn();
    const { props } = renderRow({ onOpenDetail });

    await userEvent.click(screen.getByRole('button', { name: 'View group details' }));
    expect(onOpenDetail).toHaveBeenCalledWith(props.group);
  });

  it('omits the row-body affordance when there is nowhere to drill into', () => {
    renderRow();
    expect(screen.queryByRole('button', { name: 'View group details' })).not.toBeInTheDocument();
  });
});

describe('GroupListItem intent prefetch', () => {
  /** Rest the pointer on the row body for `ms`, then report what was asked for. */
  function dwell(ms: number, props: Partial<React.ComponentProps<typeof GroupListItem>> = {}) {
    const onPrefetchMembers = vi.fn();
    renderRow({ onOpenDetail: vi.fn(), onPrefetchMembers, ...props });
    const body = screen.getByRole('button', { name: 'View group details' });
    fireEvent.pointerEnter(body);
    act(() => vi.advanceTimersByTime(ms));
    return { onPrefetchMembers, body };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks for the members once the pointer has rested on the row body', () => {
    const g = group({ memberCount: 128 });
    const { onPrefetchMembers } = dwell(INTENT_DWELL_MS, { group: g });
    expect(onPrefetchMembers).toHaveBeenCalledTimes(1);
    expect(onPrefetchMembers).toHaveBeenCalledWith(g);
  });

  it('asks for a group of exactly one page', () => {
    const { onPrefetchMembers } = dwell(INTENT_DWELL_MS, { group: group({ memberCount: 200 }) });
    expect(onPrefetchMembers).toHaveBeenCalledTimes(1);
  });

  it('asks nothing when the pointer leaves before the dwell', () => {
    const { onPrefetchMembers, body } = dwell(INTENT_DWELL_MS - 1);
    fireEvent.pointerLeave(body);
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS * 10));
    expect(onPrefetchMembers).not.toHaveBeenCalled();
  });

  it('asks nothing for a group larger than one page', () => {
    const { onPrefetchMembers } = dwell(INTENT_DWELL_MS * 10, {
      group: group({ memberCount: 201 }),
    });
    expect(onPrefetchMembers).not.toHaveBeenCalled();
  });

  it('asks nothing for a group whose count is not stated', () => {
    const { onPrefetchMembers } = dwell(INTENT_DWELL_MS * 10, { group: group({ memberCount: 0 }) });
    expect(onPrefetchMembers).not.toHaveBeenCalled();
  });

  it('asks on keyboard focus as it does on hover', () => {
    const onPrefetchMembers = vi.fn();
    renderRow({ onOpenDetail: vi.fn(), onPrefetchMembers });
    fireEvent.focus(screen.getByRole('button', { name: 'View group details' }));
    act(() => vi.advanceTimersByTime(INTENT_DWELL_MS));
    expect(onPrefetchMembers).toHaveBeenCalledTimes(1);
  });
});

describe('GroupListItem selection', () => {
  it('labels its checkbox with the group name and toggles by id', async () => {
    const onToggleSelect = vi.fn();
    renderRow({ onToggleSelect });

    await userEvent.click(screen.getByLabelText('Select Engineering'));
    expect(onToggleSelect).toHaveBeenCalledWith('00gFAKEgroup0000001');
  });

  it('keeps the selection mark shown at rest while selected', () => {
    const { container } = renderRow({ selected: true });
    const mark = screen.getByLabelText('Select Engineering').closest('.select-mark');

    expect(mark).toHaveAttribute('data-shown', 'true');
    expect(mark).not.toHaveAttribute('inert');
    expect(container.querySelector('[data-group-id]')?.className).toContain('border-primary');
  });

  it('collapses the unselected mark at rest, out of the tab order, and shows it in Select mode', () => {
    const { rerender, props } = renderRow();
    const mark = () => screen.getByLabelText('Select Engineering').closest('.select-mark');

    expect(mark()).toHaveAttribute('data-shown', 'false');
    expect(mark()).toHaveAttribute('inert');

    rerender(
      <SelectModeScope mode={{ active: true, exit: () => undefined }}>
        <GroupListItem {...props} />
      </SelectModeScope>,
    );
    expect(mark()).toHaveAttribute('data-shown', 'true');
    expect(mark()).not.toHaveAttribute('inert');
  });

  it('in Select mode, holds the open control inert so a tap ticks instead', () => {
    const onOpenDetail = vi.fn();
    const merged = { group: group(), selected: false, onToggleSelect: vi.fn(), onOpenDetail };
    render(
      <SelectModeScope mode={{ active: true, exit: () => undefined }}>
        <GroupListItem {...merged} />
      </SelectModeScope>,
    );

    const open = screen.getByRole('button', { name: 'View group details' });
    expect(open.closest('[inert]')).not.toBeNull();
  });
});

describe('GroupListItem memoisation', () => {
  it('re-renders every field its comparator claims to watch', () => {
    const base = group();
    const props = { group: base, selected: false, onToggleSelect: vi.fn() };
    const { rerender } = render(<GroupListItem {...props} />);

    rerender(
      <GroupListItem
        {...props}
        group={{
          ...base,
          description: 'Now with a new description',
          memberCount: 7,
          ruleCount: 4,
          usedInRuleCount: 1,
        }}
      />,
    );

    expect(screen.getByText('Now with a new description')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('Fed by 4 rules')).toBeInTheDocument();
    expect(screen.getByText('Used in 1 rule')).toBeInTheDocument();
  });

  it('re-renders when the source app or push mappings change', () => {
    const base = group({ type: 'APP_GROUP', sourceAppName: 'Salesforce' });
    const props = { group: base, selected: false, onToggleSelect: vi.fn() };
    const { rerender } = render(<GroupListItem {...props} />);
    expect(screen.getByText('Salesforce')).toBeInTheDocument();

    rerender(
      <GroupListItem
        {...props}
        group={{
          ...base,
          sourceAppName: 'Workday',
          pushMappings: [
            {
              mappingId: 'm1',
              sourceUserGroupId: 'g',
              targetGroupName: 'Mirror',
              appId: 'a1',
              appName: 'AD',
            },
          ],
        }}
      />,
    );

    expect(screen.getByText('Workday')).toBeInTheDocument();
    expect(screen.getByText('Pushed to 1 app')).toBeInTheDocument();
  });

  it('re-renders when the drill-in handler appears', () => {
    const props = { group: group(), selected: false, onToggleSelect: vi.fn() };
    const { rerender } = render(<GroupListItem {...props} />);
    expect(screen.queryByRole('button', { name: 'View group details' })).not.toBeInTheDocument();

    rerender(<GroupListItem {...props} onOpenDetail={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'View group details' })).toBeInTheDocument();
  });
});

describe('GroupListItem chrome', () => {
  it('exposes the group id on the row root for deep-link scrolling', () => {
    const { container } = renderRow();
    expect(container.querySelector('[data-group-id="00gFAKEgroup0000001"]')).not.toBeNull();
  });

  it('renders the type badge and, for an app group, its source app', () => {
    renderRow({ group: group({ type: 'APP_GROUP', sourceAppName: 'Salesforce' }) });
    const row = within(screen.getByText('Engineering').closest('[data-group-id]') as HTMLElement);

    expect(row.getByText('App')).toBeInTheDocument();
    expect(row.getByText('Salesforce')).toBeInTheDocument();
  });

  it('only offers the Okta deep link when an origin is known', () => {
    const { rerender, props } = renderRow();
    expect(screen.queryByRole('button', { name: 'Open in Okta' })).not.toBeInTheDocument();

    rerender(<GroupListItem {...props} oktaOrigin="https://example.okta.com" />);
    expect(screen.getByRole('button', { name: 'Open in Okta' })).toBeInTheDocument();
  });
});
