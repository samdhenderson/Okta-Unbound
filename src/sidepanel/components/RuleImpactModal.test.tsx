import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleImpactModal from './RuleImpactModal';
import type { RuleImpactSummary } from '../../shared/membership/ruleImpact';
import type { OktaUser } from '../../shared/types';

function member(id: string, first: string): OktaUser {
  return {
    id,
    status: 'ACTIVE',
    profile: {
      login: `${id}@example.com`,
      email: `${id}@example.com`,
      firstName: first,
      lastName: 'U',
    },
  };
}

const summary: RuleImpactSummary = {
  ruleId: 'r1',
  ruleName: 'Engineering',
  distinctMemberCount: 3,
  totalHeldSolely: 2,
  targetGroups: [
    {
      groupId: 'g1',
      groupName: 'Eng All',
      memberCount: 3,
      heldSolelyCount: 2,
      heldSolelyByRule: [member('u1', 'Ada'), member('u2', 'Bea')],
    },
    {
      groupId: 'g2',
      groupName: 'Eng Leads',
      memberCount: 1,
      heldSolelyCount: 0,
      heldSolelyByRule: [],
    },
  ],
};

const baseProps = {
  isOpen: true,
  ruleName: 'Engineering',
  status: 'done' as const,
  summary,
  failure: null,
  progress: null,
  onClose: () => {},
};

describe('RuleImpactModal', () => {
  it('shows the headline count and per-group breakdown when done', () => {
    render(<RuleImpactModal {...baseProps} mode="preview" />);
    // Headline: the count, what it counts, and the distinct roster it is out of.
    expect(screen.getByText('held only by this rule')).toBeInTheDocument();
    expect(screen.getByText(/^of 3 members across 2 target groups\./)).toBeInTheDocument();
    // Per-group breakdown.
    expect(screen.getByText('Eng All')).toBeInTheDocument();
    expect(screen.getByText('2 only via this rule')).toBeInTheDocument();
    // The group nothing is solely held in reads zero, not a blank.
    expect(screen.getByText('0 only via this rule')).toBeInTheDocument();
  });

  it('expands a group to list the members it holds up alone', async () => {
    render(<RuleImpactModal {...baseProps} mode="preview" />);
    // Members are hidden until the group row is expanded.
    expect(screen.queryByText('Ada U')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Eng All/ }));
    expect(screen.getByText('Ada U')).toBeInTheDocument();
    expect(screen.getByText('Bea U')).toBeInTheDocument();
  });

  it('preview mode has no deactivate action', () => {
    render(<RuleImpactModal {...baseProps} mode="preview" />);
    expect(screen.queryByRole('button', { name: 'Deactivate rule' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('deactivate mode confirms through the danger action', async () => {
    const onConfirmDeactivate = vi.fn();
    render(
      <RuleImpactModal
        {...baseProps}
        mode="deactivate"
        onConfirmDeactivate={onConfirmDeactivate}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate rule' }));
    expect(onConfirmDeactivate).toHaveBeenCalledTimes(1);
  });

  it('deactivate mode says Okta does not document the effect on members; preview does not', () => {
    const line = 'Okta doesn’t document what deactivating does to existing members.';
    const { unmount } = render(<RuleImpactModal {...baseProps} mode="deactivate" />);
    expect(screen.getByText(line)).toBeInTheDocument();
    unmount();
    render(<RuleImpactModal {...baseProps} mode="preview" />);
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });

  it('disables the deactivate action while the analysis is still loading', () => {
    render(
      <RuleImpactModal
        {...baseProps}
        status="loading"
        summary={null}
        progress={{ current: 1, total: 2, message: 'Loading members for Eng All…' }}
        mode="deactivate"
        onConfirmDeactivate={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Deactivate rule' })).toBeDisabled();
    expect(screen.getByText('Loading members for Eng All…')).toBeInTheDocument();
  });

  it('withholds Deactivate while the analysis has failed, and offers Retry analysis', async () => {
    const onRetry = vi.fn();
    render(
      <RuleImpactModal
        {...baseProps}
        status="error"
        summary={null}
        failure={{ code: 'forbidden' }}
        mode="deactivate"
        onConfirmDeactivate={() => {}}
        onRetry={onRetry}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Deactivate rule' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/Deactivation waits for it/);
    await userEvent.click(screen.getByRole('button', { name: 'Retry analysis' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('states the population as the fact the analysis supports, without a hedge', () => {
    render(<RuleImpactModal {...baseProps} mode="preview" />);
    expect(screen.getByText('held only by this rule')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).not.toHaveTextContent(
      /appear to be|likely|probably|approximately/i,
    );
  });

  it('surfaces an error state', () => {
    render(
      <RuleImpactModal
        {...baseProps}
        status="error"
        summary={null}
        failure={{ code: 'forbidden' }}
        mode="preview"
      />,
    );
    // Retargeted: the reason is a typed code rendered by the shared anatomy, never
    // the thrown text (which can quote Okta's own error).
    expect(screen.getByText('Your admin role does not allow this.')).toBeInTheDocument();
    // The error is announced via the shared AlertMessage's role="alert",
    // not silently swapped in as a plain <div> a screen reader never hears.
    expect(screen.getByRole('alert')).toHaveTextContent('The impact analysis failed.');
  });

  it('deep-links a target group to the Groups tab when navigation is wired (B → A2)', async () => {
    const onNavigateToGroup = vi.fn();
    render(<RuleImpactModal {...baseProps} mode="preview" onNavigateToGroup={onNavigateToGroup} />);
    // The group-name button (starts with the name) navigates; the expand toggle
    // (aria-label starts with "Show") does not.
    await userEvent.click(screen.getByRole('button', { name: /^Eng All/ }));
    expect(onNavigateToGroup).toHaveBeenCalledWith('g1');
  });

  /**
   * Okta documents that a deactivated rule stops assigning users and that only an
   * inactive rule can be edited. It does not document what happens to existing
   * members, so the modal states the first two and claims nothing about the third.
   */
  it('deactivate mode states only the documented facts, nothing about existing members', () => {
    render(<RuleImpactModal {...baseProps} mode="deactivate" onConfirmDeactivate={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/stops it assigning users/);
    expect(dialog).toHaveTextContent(/Only inactive rules can be edited/);
    expect(dialog).not.toHaveTextContent(
      /removes nobody|nobody is removed|removed from|stay put|stays? in|lose access|reactivat/i,
    );
  });

  /** Preview mode makes no lifecycle claim at all: it reports the population. */
  it('preview mode claims nothing about deactivating or deleting', () => {
    render(<RuleImpactModal {...baseProps} mode="preview" />);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/remov|delet|deactivat|lose access/i);
  });

  it('reports nobody solely held cleanly', () => {
    render(
      <RuleImpactModal
        {...baseProps}
        mode="preview"
        summary={{
          ...summary,
          totalHeldSolely: 0,
          targetGroups: [
            {
              groupId: 'g2',
              groupName: 'Eng Leads',
              memberCount: 1,
              heldSolelyCount: 0,
              heldSolelyByRule: [],
            },
          ],
        }}
      />,
    );
    // One terse line in place of the headline count, and the group reads zero.
    expect(screen.getByText('No members held only by this rule.')).toBeInTheDocument();
    expect(screen.queryByText('held only by this rule')).not.toBeInTheDocument();
    expect(screen.getByText('0 only via this rule')).toBeInTheDocument();
  });

  it('says there was nothing to compare against when the org has no other rules', () => {
    render(
      <RuleImpactModal
        {...baseProps}
        mode="preview"
        summary={{ ...summary, totalHeldSolely: 0, emptyRuleInventory: true }}
      />,
    );
    expect(screen.getByText('No other group rules to compare against.')).toBeInTheDocument();
    expect(screen.queryByText('No members held only by this rule.')).not.toBeInTheDocument();
  });
});
