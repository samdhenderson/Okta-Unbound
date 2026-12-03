/**
 * A link's destination landing on the rule rung (`useRuleArrival`), mocked at
 * the `useOktaApi` facade. What these pin: each verb lands as if the reader had
 * pressed it, a verb the rung would not offer is withheld and the rule simply
 * opens, nothing lands while the tab is hidden, and a destination is spent once.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import type { FormattedRule, OktaUser } from '../../../shared/types';
import type { RuleArrival } from './useRuleArrival';

const api = vi.hoisted(() => ({
  makeApiRequest: vi.fn(),
  loadQualificationSubject: vi.fn(),
  // The editor's picker searches through the rung's one client.
  searchGroups: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../hooks/useOktaApi', () => ({
  useOktaApi: () => api,
}));

import RuleDetailView, { type RuleDetailViewProps } from './RuleDetailView';
import { NavigationProvider } from '../../contexts/NavigationContext';

const subjectUser: OktaUser = {
  id: '00uFAKESUBJECT',
  status: 'ACTIVE',
  profile: {
    login: 'ada@example.com',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    department: 'Engineering',
  },
};

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '0prFAKE0000000001',
  name: 'Engineering auto-assign',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: ['00gFAKETARGET1'],
  groupNames: ['Engineering – All'],
  allGroupNamesMap: {},
  userAttributes: ['department'],
  created: '2024-01-01T00:00:00.000Z',
  lastUpdated: '2025-01-01T00:00:00.000Z',
  ...over,
});

const base: RuleDetailViewProps = {
  rule: rule(),
  oktaOrigin: null,
  sticky: false,
  targetTabId: 1,
  tierOpen: false,
  onTierOpenChange: vi.fn(),
  isConfirmingActivate: false,
  onRequestActivate: vi.fn(),
  onCancelActivate: vi.fn(),
  onConfirmActivate: vi.fn(),
  onRequestDeactivate: vi.fn(),
  // Both required for the card to offer Edit groups at all.
  onTargetsSaved: vi.fn(),
  onResumeRule: vi.fn(),
};

const view = (props: Partial<RuleDetailViewProps>) => (
  <NavigationProvider handlers={{ group: vi.fn() }}>
    <RuleDetailView {...base} {...props} />
  </NavigationProvider>
);

beforeEach(() => {
  api.makeApiRequest.mockReset();
  api.loadQualificationSubject.mockReset();
  api.makeApiRequest.mockResolvedValue({ success: true, data: [], headers: {} });
  api.loadQualificationSubject.mockResolvedValue({ ok: true, user: subjectUser, groups: [] });
});

describe('RuleDetailView — arriving on a verb', () => {
  it('check-user runs Check user for the named user and shows the verdict', async () => {
    const onArrivalSpent = vi.fn();
    render(view({ arrival: { verb: 'check-user', userId: subjectUser.id }, onArrivalSpent }));

    expect(await screen.findByText('Qualifies')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check user' })).toBeInTheDocument();
    expect(api.loadQualificationSubject).toHaveBeenCalledTimes(1);
    expect(api.loadQualificationSubject).toHaveBeenCalledWith(subjectUser.id);
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('check-user is withheld with no tab to read from, and the rule simply opens', () => {
    const onArrivalSpent = vi.fn();
    render(
      view({
        targetTabId: null,
        arrival: { verb: 'check-user', userId: subjectUser.id },
        onArrivalSpent,
      }),
    );

    expect(api.loadQualificationSubject).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Check user' })).not.toBeInTheDocument();
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('edit-targets opens Edit groups, and writes nothing', () => {
    const onArrivalSpent = vi.fn();
    render(view({ arrival: { verb: 'edit-targets' }, onArrivalSpent }));

    expect(screen.getByRole('button', { name: 'Done editing' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit groups' })).not.toBeInTheDocument();
    expect(base.onTargetsSaved).not.toHaveBeenCalled();
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('edit-targets is withheld on a Broken rule, where the card offers no edit', () => {
    const onArrivalSpent = vi.fn();
    render(
      view({
        rule: rule({ status: 'INVALID' }),
        arrival: { verb: 'edit-targets' },
        onArrivalSpent,
      }),
    );

    expect(screen.queryByRole('button', { name: 'Done editing' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit groups' })).not.toBeInTheDocument();
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('edit-targets is withheld where the card cannot offer the edit (no tab)', () => {
    const onArrivalSpent = vi.fn();
    render(view({ targetTabId: null, arrival: { verb: 'edit-targets' }, onArrivalSpent }));

    expect(screen.queryByRole('button', { name: 'Done editing' })).not.toBeInTheDocument();
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('preview-impact starts Preview impact', () => {
    const onPreviewImpact = vi.fn();
    const onArrivalSpent = vi.fn();
    render(view({ onPreviewImpact, arrival: { verb: 'preview-impact' }, onArrivalSpent }));

    expect(onPreviewImpact).toHaveBeenCalledTimes(1);
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('preview-impact is withheld on a rule with no target groups', () => {
    // The host omits the verb for such a rule, exactly as the strip does.
    const onArrivalSpent = vi.fn();
    render(
      view({
        rule: rule({ groupIds: [], groupNames: [] }),
        onPreviewImpact: undefined,
        arrival: { verb: 'preview-impact' },
        onArrivalSpent,
      }),
    );

    expect(screen.queryByRole('button', { name: 'Preview impact' })).not.toBeInTheDocument();
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('waits while the tab is hidden, and lands once it is on screen', () => {
    const onPreviewImpact = vi.fn();
    const onArrivalSpent = vi.fn();
    const arrival: RuleArrival = { verb: 'preview-impact' };
    const { rerender } = render(
      view({ isActive: false, onPreviewImpact, arrival, onArrivalSpent }),
    );

    expect(onPreviewImpact).not.toHaveBeenCalled();
    expect(onArrivalSpent).not.toHaveBeenCalled();

    rerender(view({ isActive: true, onPreviewImpact, arrival, onArrivalSpent }));

    expect(onPreviewImpact).toHaveBeenCalledTimes(1);
    expect(onArrivalSpent).toHaveBeenCalledTimes(1);
  });

  it('lands a destination once, and a new one again', () => {
    const onPreviewImpact = vi.fn();
    const arrival: RuleArrival = { verb: 'preview-impact' };
    // A host that has not cleared it yet hands the same destination back.
    const { rerender } = render(view({ onPreviewImpact, arrival }));
    rerender(view({ onPreviewImpact: () => onPreviewImpact(), arrival }));
    expect(onPreviewImpact).toHaveBeenCalledTimes(1);

    // Following the link again hands a new one.
    act(() => {
      rerender(view({ onPreviewImpact, arrival: { verb: 'preview-impact' } }));
    });
    expect(onPreviewImpact).toHaveBeenCalledTimes(2);
  });
});
