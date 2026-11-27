/**
 * Tests for the ActivityBar container — the collapse wiring and the confirm-gated
 * Cancel path.
 *
 * The pure layout is covered by ActivityBarView.test.tsx; here the container's own
 * logic: it boots condensed, expands on the chevron, re-collapses on a second
 * click, and routes Stop through the shared `Modal`'s *Stop this run?* question
 * before draining the scheduler queue (retargeted from `window.confirm`, which
 * the modal replaced). The toggle is offered at every width, so no case pins a
 * panel width.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import ActivityBar from './ActivityBar';
import { SchedulerProvider } from '../contexts/SchedulerContext';
import { ProgressProvider } from '../contexts/ProgressContext';
import { dockRun, dockedRuns, resetRunDock } from './selection/run/runDock';

const wrapper = ({ children }: { children: ReactNode }) => (
  <ProgressProvider>
    <SchedulerProvider>{children}</SchedulerProvider>
  </ProgressProvider>
);

const sendMessage = chrome.runtime.sendMessage as ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetRunDock();
  sendMessage.mockReset();
  sendMessage.mockImplementation((msg: { action: string }) => {
    if (msg.action === 'getSchedulerState') {
      return Promise.resolve({
        success: true,
        state: {
          status: 'processing',
          queueLength: 6,
          activeRequests: 2,
          totalProcessed: 4,
          rateLimitInfo: { limit: 600, remaining: 550, reset: 0, endpoint: '/x', timestamp: 0 },
          cooldownEndsAt: null,
          errorCount: 0,
          lastError: null,
        },
      });
    }
    if (msg.action === 'getSchedulerMetrics') {
      return Promise.resolve({ success: true, metrics: { failedRequests: 1 } });
    }
    return Promise.resolve({ success: true });
  });
});

describe('ActivityBar', () => {
  it('boots condensed and expands when the chevron is clicked', async () => {
    render(<ActivityBar />, { wrapper });

    await waitFor(() => expect(screen.getByTestId('activity-rate-compact')).toBeInTheDocument());
    // Condensed: the expanded header's clusters are not mounted.
    expect(screen.queryByTestId('activity-standing')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /show all activity stats/i }));

    // Expanded: the header is back.
    expect(screen.getByTestId('activity-standing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /hide extra activity stats/i })).toBeInTheDocument();
  });

  // The round trip: the reader can put the bar back the way it was.
  it('re-collapses on a second chevron click', async () => {
    render(<ActivityBar />, { wrapper });

    await waitFor(() => expect(screen.getByTestId('activity-rate-compact')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /show all activity stats/i }));
    expect(screen.getByTestId('activity-standing')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /hide extra activity stats/i }));
    expect(screen.queryByTestId('activity-standing')).not.toBeInTheDocument();
    expect(screen.getByTestId('activity-rate-compact')).toBeInTheDocument();
  });

  it('confirms then drains the queue on Stop', async () => {
    render(<ActivityBar />, { wrapper });

    // Waits on the precondition this case needs: a queue of 6 makes `canCancel` true.
    const stop = await waitFor(() =>
      within(screen.getByTestId('activity-actions')).getByRole('button', { name: /^stop$/i }),
    );
    fireEvent.click(stop);

    // The question is asked first; nothing has been drained by the press alone.
    const dialog = screen.getByRole('dialog', { name: 'Stop this run?' });
    expect(dialog).toHaveTextContent(/6 queued requests/);
    expect(sendMessage).not.toHaveBeenCalledWith({ action: 'clearSchedulerQueue' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop run' }));
    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith({ action: 'clearSchedulerQueue' }),
    );
  });

  it('does not stop when the question is answered Keep running', async () => {
    render(<ActivityBar />, { wrapper });

    // Waits on the precondition this case needs: a queue of 6 makes `canCancel` true.
    const stop = await waitFor(() =>
      within(screen.getByTestId('activity-actions')).getByRole('button', { name: /^stop$/i }),
    );
    fireEvent.click(stop);
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Stop this run?' })).getByRole('button', {
        name: 'Keep running',
      }),
    );

    expect(sendMessage).not.toHaveBeenCalledWith({ action: 'clearSchedulerQueue' });
  });

  it('offers Open for a run sent to the background, and reopens its dialog', async () => {
    const reopen = vi.fn();
    dockRun({
      id: 'run-a',
      label: 'Remove from groups',
      state: 'running',
      progress: 'Removing memberships (12/40)',
      outcome: null,
      threw: false,
      visible: false,
      reopen,
    });
    render(<ActivityBar />, { wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'Open Remove from groups' }));
    expect(reopen).toHaveBeenCalledTimes(1);
  });

  it('shows a settled run’s outcome itself once its dialog has moved on, and drops it when read', async () => {
    dockRun({
      id: 'run-b',
      label: 'Remove from groups',
      state: 'settled',
      progress: '',
      outcome: {
        status: 'partly-done',
        summary: 'Removed 34 of 40 memberships.',
        misses: [{ subject: { id: '00uFAKE1', label: 'Dana Example' }, reason: 'forbidden' }],
      },
      threw: false,
      visible: false,
    });
    render(<ActivityBar />, { wrapper });

    expect(screen.getByTestId('docked-run')).toHaveTextContent('partly done, 1 not done');
    fireEvent.click(screen.getByRole('button', { name: 'Open Remove from groups' }));
    const dialog = screen.getByRole('dialog', { name: 'Remove from groups: what happened' });
    expect(dialog).toHaveTextContent('Removed 34 of 40 memberships.');
    expect(dialog).toHaveTextContent('Dana Example');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(dockedRuns()).toEqual([]);
  });
});
