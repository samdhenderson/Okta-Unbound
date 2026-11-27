/**
 * Tests for ActivityBarView — the pure presentation of the unified activity bar.
 *
 * The properties pinned here:
 *  - a SINGLE bar with a slim persistent idle state,
 *  - STABLE layout — the identity cluster, the standing slot and the action area
 *    are always in the DOM, so appearing values never reflow the row,
 *  - one Stop affordance, present exactly when there is something to stop (an
 *    active operation or a non-empty queue) and reflecting the stopping state.
 *    (Retargeted from "Cancel": the control was renamed, and an idle bar now
 *    withholds it rather than shipping it disabled. The action slot stays.)
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ActivityBarView from './ActivityBarView';
import type { ActivityView } from '../hooks/useActivityBar';
import type { PlanSummary } from '@/shared/scheduler/plan';

/** A frozen clock, so countdown assertions are not a race against wall time. */
const FIXED_NOW = 1_760_000_000_000;

/** A fully idle, empty view — the slim persistent baseline. */
function idleView(overrides: Partial<ActivityView> = {}): ActivityView {
  return {
    statusLabel: 'Ready',
    statusColorVar: 'var(--color-success)',
    busy: false,
    operationActive: false,
    operationName: undefined,
    message: undefined,
    current: 0,
    total: 0,
    percentage: 0,
    elapsedLabel: undefined,
    eta: null,
    apiCalls: undefined,
    queueLength: 0,
    activeRequests: 0,
    rateLimit: { remaining: 600, limit: 600, low: false },
    cooldownLabel: undefined,
    processed: 0,
    failed: 0,
    opCompleted: 0,
    opActive: 0,
    opFailed: 0,
    isCancelling: false,
    canCancel: false,
    buckets: [],
    lowThresholdPercent: 10,
    operations: [],
    now: FIXED_NOW,
    ...overrides,
  };
}

const renderView = (view: ActivityView, onCancel = vi.fn()) => {
  render(<ActivityBarView view={view} onCancel={onCancel} />);
  return { onCancel };
};

describe('ActivityBarView', () => {
  it('renders a single slim bar when idle: status only, no operation', () => {
    renderView(idleView());
    expect(screen.getByTestId('activity-status-label')).toHaveTextContent('Ready');
    // The standing slot is mounted even with nothing to say. There is no org-wide
    // `remaining/limit` pair: the quantity is per-family, and every lane in the
    // rack draws its own.
    expect(screen.getByTestId('activity-standing')).toBeInTheDocument();
    // No operation name / progress when idle.
    expect(screen.queryByTestId('activity-operation-name')).not.toBeInTheDocument();
  });

  it('keeps the summary slots and action area mounted across idle → active (no reflow)', () => {
    const { unmount } = render(<ActivityBarView view={idleView()} onCancel={vi.fn()} />);
    // The stable slots exist even when their values are empty.
    for (const id of ['activity-status-label', 'activity-standing']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.getByTestId('activity-actions')).toBeInTheDocument();
    unmount();

    render(
      <ActivityBarView
        view={idleView({
          operationActive: true,
          operationName: 'Removing users',
          busy: true,
          current: 3,
          total: 10,
          percentage: 30,
          queueLength: 4,
          activeRequests: 2,
          canCancel: true,
        })}
        onCancel={vi.fn()}
      />,
    );
    // Same stable slot is present in the active render — the identity cluster
    // swaps the status label for the operation's name in place rather than
    // mounting a second element.
    expect(screen.getByTestId('activity-operation-name')).toBeInTheDocument();
    expect(screen.getByTestId('activity-standing')).toBeInTheDocument();
    expect(screen.getByTestId('activity-actions')).toBeInTheDocument();
  });

  it('shows operation name, progress counter and ETA when an operation is active', () => {
    renderView(
      idleView({
        operationActive: true,
        operationName: 'Exporting members',
        busy: true,
        current: 4,
        total: 20,
        percentage: 20,
        elapsedLabel: '0:12',
        eta: { kind: 'point', lowerMs: 48_000, label: '~0:48 left' },
        apiCalls: 4,
      }),
    );
    expect(screen.getByTestId('activity-operation-name')).toHaveTextContent('Exporting members');
    expect(screen.getByTestId('activity-progress-counter')).toHaveTextContent('4 / 20');
    expect(screen.getByTestId('activity-standing')).toHaveTextContent('0:48');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20');
  });

  it('keeps the failure count while running, and drops the done/active pair', () => {
    renderView(
      idleView({
        operationActive: true,
        operationName: 'Removing deprovisioned users',
        busy: true,
        current: 20,
        total: 30,
        percentage: 67,
        opCompleted: 18,
        opActive: 5,
        opFailed: 2,
      }),
    );
    // A failure is the one thing in this cluster a reader has to act on, so it is
    // the only count kept: `done` restates `current / total`, and `active` is a
    // scheduler-internal every lane in the rack already draws.
    expect(screen.getByTestId('activity-failed')).toHaveTextContent('2 failed');
    expect(screen.getByTestId('activity-progress-counter')).toHaveTextContent('20 / 30');
    expect(screen.queryByTestId('activity-op-breakdown')).not.toBeInTheDocument();
    expect(screen.queryByText(/18 done/)).not.toBeInTheDocument();
    expect(screen.queryByText(/5 active/)).not.toBeInTheDocument();
  });

  it('omits the operation breakdown when idle', () => {
    renderView(idleView());
    expect(screen.queryByTestId('activity-op-breakdown')).not.toBeInTheDocument();
  });

  it('carries the queue depth on the lane that owns it, not as one org-wide figure', () => {
    // A single queue number cannot say *which* family is backed up, so the depth
    // lives on the lane whose budget it will spend.
    renderView(
      idleView({
        queueLength: 7,
        activeRequests: 3,
        buckets: [
          {
            bucket: '/api/v1/users',
            limit: 600,
            remaining: 600,
            resetAt: FIXED_NOW + 60_000,
            queued: 7,
            active: 3,
            planned: 0,
            gatedUntil: null,
            lastActiveAt: null,
          },
        ],
      }),
    );

    expect(screen.getByTestId('activity-bucket-/api/v1/users')).toHaveTextContent(
      '3 running · 7 queued',
    );
  });

  it('renders the ETA as a range once a cooldown widens it', () => {
    renderView(
      idleView({
        operationActive: true,
        operationName: 'Exporting members',
        busy: true,
        current: 10,
        total: 20,
        eta: { kind: 'range', lowerMs: 20_000, upperMs: 110_000, label: '0:20–1:50 left' },
      }),
    );

    expect(screen.getByTestId('activity-standing')).toHaveTextContent('0:20–1:50 left');
  });

  it('renders the unknown ETA as words, never as an optimistic number', () => {
    renderView(
      idleView({
        operationActive: true,
        operationName: 'Exporting members',
        busy: true,
        current: 1,
        total: 800,
        eta: { kind: 'unknown', label: 'estimating…' },
      }),
    );

    const eta = screen.getByTestId('activity-standing');
    expect(eta).toHaveTextContent('estimating');
    // "does not know" must be visibly different from "fast".
    expect(eta.textContent).not.toMatch(/\d/);
  });

  it('shows a cooldown countdown when cooling down', () => {
    renderView(idleView({ statusLabel: 'Cooldown', cooldownLabel: '12s' }));
    expect(screen.getByTestId('activity-standing')).toHaveTextContent('resuming in 12s');
  });

  it('flags a low rate-limit budget in a word, on the lane that is low', () => {
    // Colour is never the carrier: a red figure is indistinguishable from a black
    // one to a share of readers, and headroom running out is worth acting on.
    renderView(
      idleView({
        buckets: [
          {
            bucket: '/api/v1/users',
            limit: 600,
            remaining: 20,
            resetAt: FIXED_NOW + 60_000,
            queued: 0,
            active: 1,
            planned: 0,
            gatedUntil: null,
            lastActiveAt: null,
          },
        ],
      }),
    );

    expect(screen.getByTestId('activity-bucket-/api/v1/users')).toHaveAttribute('data-low', 'true');
    expect(screen.getByTestId('activity-bucket-low-/api/v1/users')).toHaveTextContent('low');
  });

  it('enables Stop and fires onCancel when there is work to stop', () => {
    const { onCancel } = renderView(idleView({ queueLength: 5, canCancel: true }));
    const cancel = screen.getByRole('button', { name: /^stop$/i });
    expect(cancel).toBeEnabled();
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  // Inverted: the behaviour changed on purpose. With nothing to stop the
  // control is withheld rather than shipped disabled; the slot it sits in stays
  // (pinned by "keeps the summary slots and action area mounted").
  it('withholds Stop when there is nothing to stop', () => {
    renderView(idleView({ canCancel: false }));
    expect(screen.queryByRole('button', { name: /stop/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('activity-actions')).toBeInTheDocument();
  });

  it('reflects the cancelling state on the action', () => {
    renderView(idleView({ operationActive: true, canCancel: true, isCancelling: true }));
    // Named, not positional: the collapse chevron now shares this cluster at
    // every width, so a bare getByRole('button') matches two.
    const actions = screen.getByTestId('activity-actions');
    expect(within(actions).getByRole('button', { name: /stopping/i })).toBeDisabled();
    expect(actions).toHaveTextContent(/stopping/i);
  });

  // The band is docked over the content at every width, so the way to give the
  // space back is offered at every width too.
  it('offers the collapse toggle with no width or prop gating it', () => {
    render(<ActivityBarView view={idleView()} onCancel={vi.fn()} onToggleCollapse={vi.fn()} />);
    expect(screen.getByRole('button', { name: /hide extra activity stats/i })).toBeInTheDocument();
  });

  describe('condensed layout', () => {
    it('shows only status, rate and the processed tally — full metric slots hidden', () => {
      render(
        <ActivityBarView
          view={idleView({
            rateLimit: { remaining: 480, limit: 600, low: false },
            processed: 118,
            failed: 3,
          })}
          onCancel={vi.fn()}
          collapsed
          onToggleCollapse={vi.fn()}
        />,
      );
      // Essentials are present…
      expect(screen.getByText('Ready')).toBeInTheDocument();
      expect(screen.getByTestId('activity-rate-compact')).toHaveTextContent('480/600');
      expect(screen.getByTestId('activity-processed-compact')).toHaveTextContent('118');
      expect(screen.getByTestId('activity-processed-compact')).toHaveTextContent('3 failed');
      // …but the expanded header's clusters are not rendered in the condensed
      // layout, which is a single line by contract.
      expect(screen.queryByTestId('activity-standing')).not.toBeInTheDocument();
      expect(screen.queryByTestId('activity-status-label')).not.toBeInTheDocument();
      expect(screen.queryByTestId('activity-buckets')).not.toBeInTheDocument();
    });

    it('shows live progress instead of the tally while an operation runs', () => {
      render(
        <ActivityBarView
          view={idleView({
            operationActive: true,
            operationName: 'Removing members',
            busy: true,
            current: 42,
            total: 120,
            opFailed: 1,
          })}
          onCancel={vi.fn()}
          collapsed
          onToggleCollapse={vi.fn()}
        />,
      );
      expect(screen.getByTestId('activity-operation-name')).toHaveTextContent('Removing members');
      expect(screen.getByTestId('activity-progress-compact')).toHaveTextContent('42/120');
      expect(screen.getByTestId('activity-progress-compact')).toHaveTextContent('1 failed');
      expect(screen.queryByTestId('activity-processed-compact')).not.toBeInTheDocument();
    });

    it('keeps Stop available in the condensed layout', () => {
      const onCancel = vi.fn();
      render(
        <ActivityBarView
          view={idleView({ queueLength: 5, canCancel: true })}
          onCancel={onCancel}
          collapsed
          onToggleCollapse={vi.fn()}
        />,
      );
      const actions = screen.getByTestId('activity-actions');
      fireEvent.click(within(actions).getByRole('button', { name: /^stop$/i }));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('fires onToggleCollapse when the expand chevron is clicked', () => {
      const onToggleCollapse = vi.fn();
      render(
        <ActivityBarView
          view={idleView()}
          onCancel={vi.fn()}
          collapsed
          onToggleCollapse={onToggleCollapse}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /show all activity stats/i }));
      expect(onToggleCollapse).toHaveBeenCalledTimes(1);
    });

    it('offers a re-collapse toggle and the full stats once expanded', () => {
      render(
        <ActivityBarView
          view={idleView({ queueLength: 7, activeRequests: 3 })}
          onCancel={vi.fn()}
          collapsed={false}
          onToggleCollapse={vi.fn()}
        />,
      );
      // The expanded tree is back…
      expect(screen.getByTestId('activity-standing')).toBeInTheDocument();
      expect(screen.getByTestId('activity-status-label')).toHaveTextContent('Ready');
      // …and the chevron now offers to hide them again.
      expect(
        screen.getByRole('button', { name: /hide extra activity stats/i }),
      ).toBeInTheDocument();
    });
  });
});

/**
 * The bucket section is the one part of the bar whose height depends on org state,
 * so it is where the no-reflow contract could break. A scheduler that has seen
 * nothing costs nothing, and once it has seen something every bucket it tracks
 * gets a lane — no filter, no cap, nothing summarised away.
 */
describe('per-bucket headroom', () => {
  const NOW = FIXED_NOW;

  function bucket(overrides: { bucket: string } & Partial<ActivityView['buckets'][number]>) {
    return {
      limit: 600,
      remaining: 600,
      resetAt: NOW + 60_000,
      queued: 0,
      active: 0,
      planned: 0,
      gatedUntil: null,
      lastActiveAt: null,
      ...overrides,
    };
  }

  it('adds no bucket section at all when the scheduler has seen nothing', () => {
    // An idle bar stays slim.
    render(<ActivityBarView view={idleView()} onCancel={vi.fn()} />);

    expect(screen.queryByTestId('activity-buckets')).not.toBeInTheDocument();
  });

  it('gives every tracked bucket a lane, quiet or not', () => {
    render(
      <ActivityBarView
        view={idleView({
          buckets: [
            bucket({ bucket: '/api/v1/groups' }),
            bucket({ bucket: '/api/v1/policies' }),
            bucket({ bucket: '/api/v1/meta', limit: null, remaining: null }),
          ],
        })}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.queryAllByTestId(/^activity-bucket-\/api/)).toHaveLength(3);
    // Nothing is left behind a line of prose the reader has to expand something
    // to resolve.
    expect(screen.queryByTestId('activity-buckets-quiet')).not.toBeInTheDocument();
  });

  it('shows the planned work against a bucket before any of it is sent', () => {
    render(
      <ActivityBarView
        view={idleView({
          buckets: [bucket({ bucket: '/api/v1/users', planned: 812 })],
        })}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByTestId('activity-bucket-/api/v1/users')).toHaveTextContent('812 planned');
  });

  it('surfaces the gated bucket-s own countdown, not just the global one', () => {
    render(
      <ActivityBarView
        view={idleView({
          buckets: [
            bucket({ bucket: '/api/v1/users', remaining: 18, gatedUntil: NOW + 24_000 }),
            bucket({ bucket: '/api/v1/groups' }),
          ],
        })}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByTestId('activity-bucket-/api/v1/users')).toHaveTextContent(
      'cooling down · 24s',
    );
    // The healthy family keeps its own lane and its own untouched budget — the
    // whole point of per-bucket gating is that these two do not share a fate.
    expect(screen.getByTestId('activity-bucket-/api/v1/groups')).toHaveAttribute(
      'data-state',
      'at-rest',
    );
    expect(screen.getByTestId('activity-bucket-/api/v1/groups')).not.toHaveAttribute('data-gated');
  });

  it('colours low headroom at the org threshold the view carries', () => {
    const buckets = [bucket({ bucket: '/api/v1/users', limit: 100, remaining: 30, queued: 1 })];

    const { unmount } = render(
      <ActivityBarView view={idleView({ buckets, lowThresholdPercent: 10 })} onCancel={vi.fn()} />,
    );
    expect(screen.getByTestId('activity-bucket-/api/v1/users')).not.toHaveAttribute('data-low');
    unmount();

    render(
      <ActivityBarView view={idleView({ buckets, lowThresholdPercent: 35 })} onCancel={vi.fn()} />,
    );
    expect(screen.getByTestId('activity-bucket-/api/v1/users')).toHaveAttribute('data-low', 'true');
  });

  it('is absent from the condensed layout, which stays a single line', () => {
    render(
      <ActivityBarView
        view={idleView({ buckets: [bucket({ bucket: '/api/v1/users', planned: 40 })] })}
        onCancel={vi.fn()}
        collapsed
      />,
    );

    expect(screen.queryByTestId('activity-buckets')).not.toBeInTheDocument();
  });

  it('draws no per-bucket lanes when condensed, and draws them when expanded', () => {
    // Bars are expanded-only: the condensed tree omits lanes entirely rather than
    // shrinking them to an unreadable width.
    const view = idleView({
      buckets: [
        bucket({ bucket: '/api/v1/users', queued: 20, lastActiveAt: FIXED_NOW - 1_000 }),
        bucket({ bucket: '/api/v1/groups', lastActiveAt: FIXED_NOW - 30_000 }),
      ],
    });

    const { unmount } = render(<ActivityBarView view={view} onCancel={vi.fn()} collapsed />);
    expect(screen.queryAllByTestId(/^activity-bucket-\/api/)).toHaveLength(0);
    unmount();

    render(<ActivityBarView view={view} onCancel={vi.fn()} collapsed={false} />);
    expect(screen.queryAllByTestId(/^activity-bucket-\/api/)).toHaveLength(2);
  });
});

/**
 * The ledger and the timeline. Both are conditional for the same reason: an idle
 * bar must render at exactly the height it renders today.
 */
describe('ActivityBarView operation ledger', () => {
  function bucket(overrides: { bucket: string } & Partial<ActivityView['buckets'][number]>) {
    return {
      limit: 600,
      remaining: 600,
      resetAt: FIXED_NOW + 60_000,
      queued: 0,
      active: 0,
      planned: 0,
      gatedUntil: null,
      lastActiveAt: null,
      ...overrides,
    };
  }

  function plan(overrides: { id: string; name: string } & Partial<PlanSummary>): PlanSummary {
    return {
      startedAt: FIXED_NOW,
      legs: [
        {
          id: 'leg',
          bucket: '/api/v1/users',
          method: 'GET',
          estimated: 50,
          spent: 0,
          remaining: 50,
          approximate: false,
          maxPerMinute: null,
          pacedUntil: null,
        },
      ],
      spent: 0,
      estimated: 50,
      remaining: 50,
      approximate: false,
      pacedUntil: null,
      ...overrides,
    };
  }

  it('adds no ledger section when nothing has declared work', () => {
    render(<ActivityBarView view={idleView()} onCancel={vi.fn()} />);

    expect(screen.queryByTestId('activity-operations')).not.toBeInTheDocument();
    expect(screen.queryByTestId('activity-reset-timeline')).not.toBeInTheDocument();
  });

  it('lists each declared operation with its own stop control', () => {
    const onCancelOperation = vi.fn();
    render(
      <ActivityBarView
        view={idleView({
          operations: [
            plan({ id: 'export', name: 'Export all users', spent: 12 }),
            plan({ id: 'search', name: 'Search groups' }),
          ],
        })}
        onCancel={vi.fn()}
        onCancelOperation={onCancelOperation}
      />,
    );

    expect(screen.getByTestId('activity-operation-export')).toHaveTextContent('12 / 50');

    fireEvent.click(screen.getByRole('button', { name: 'Stop Export all users' }));
    expect(onCancelOperation).toHaveBeenCalledExactlyOnceWith('export');
  });

  // Retargeted to the renamed control ("Stop"/"Stop all"); the first view now
  // has something to stop, since an idle bar withholds the control.
  it('renames the queue-wide Stop once it would stop more than one thing', () => {
    const onCancel = vi.fn();
    const { unmount } = render(
      <ActivityBarView
        view={idleView({
          canCancel: true,
          operations: [plan({ id: 'export', name: 'Export all users' })],
        })}
        onCancel={onCancel}
      />,
    );
    // One operation: the button still means what it has always meant.
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    unmount();

    render(
      <ActivityBarView
        view={idleView({
          queueLength: 3,
          canCancel: true,
          operations: [
            plan({ id: 'export', name: 'Export all users' }),
            plan({ id: 'search', name: 'Search groups' }),
          ],
        })}
        onCancel={onCancel}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Stop all' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('shows the reset timeline only while a bucket is actually gated', () => {
    const { unmount } = render(
      <ActivityBarView
        view={idleView({ buckets: [bucket({ bucket: '/api/v1/users', queued: 4 })] })}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('activity-reset-timeline')).not.toBeInTheDocument();
    unmount();

    render(
      <ActivityBarView
        view={idleView({
          buckets: [bucket({ bucket: '/api/v1/users', gatedUntil: FIXED_NOW + 24_000 })],
        })}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByTestId('activity-reset-timeline')).toHaveTextContent('users in 24s');
  });

  it('keeps both sections out of the condensed layout', () => {
    render(
      <ActivityBarView
        view={idleView({
          operations: [plan({ id: 'export', name: 'Export all users' })],
          buckets: [bucket({ bucket: '/api/v1/users', gatedUntil: FIXED_NOW + 24_000 })],
        })}
        onCancel={vi.fn()}
        collapsed
      />,
    );

    expect(screen.queryByTestId('activity-operations')).not.toBeInTheDocument();
    expect(screen.queryByTestId('activity-reset-timeline')).not.toBeInTheDocument();
  });
});
