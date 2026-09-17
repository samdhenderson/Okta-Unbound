/**
 * @module sidepanel/components/users/UserProfilePane.ruleReads.test
 * @description What the Profile pane does when nobody consulted the rules.
 *
 * `ruleReads` is three-valued: a map is the answer, an absent key inside it is the
 * finding *no rule reads this attribute*, and `undefined` is *no rule was
 * consulted at all*. The third state used to arrive as `{}`, which the pane
 * rendered as a confident `0 read by rules` and a `Used by rules` filter that
 * matched nothing. It now withholds the count and stands the filter down —
 * `aria-disabled`, so it keeps its place in the tab order and can say why.
 *
 * The `{}` cases below are the non-vacuity half: an empty map is a real finding
 * and must keep rendering as one.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UserProfilePane from './UserProfilePane';
import type { AttributeDescriptor } from './profileAttributes';
import type { ProfileDisplayConfig } from '../../../shared/storage/profileDisplayStore';

const attribute = (name: string, label: string, value: string): AttributeDescriptor => ({
  key: `profile.${name}`,
  name,
  label,
  kind: 'base',
  value,
  raw: value,
  isEmpty: value === '',
});

const ATTRIBUTES: AttributeDescriptor[] = [
  attribute('department', 'Department', 'Engineering'),
  attribute('title', 'Title', 'Staff Platform Engineer'),
];

const CONFIG: ProfileDisplayConfig = {
  layout: 'rows',
  showApiNames: false,
  showRuleChips: true,
  showEmpty: false,
  categories: [{ key: 'organization', name: 'Organization' }],
  assign: { department: 'organization', title: 'organization' },
  attrOrder: ['department', 'title'],
  hidden: {},
};

describe('the Profile pane withholds the rule-read axis when no rule was consulted', () => {
  it('omits the count and stands the filter down', async () => {
    render(<UserProfilePane attributes={ATTRIBUTES} config={CONFIG} ruleReads={undefined} />);

    // The summary keeps the half it knows and drops the half it does not.
    expect(screen.getByText(/2 of 2 attributes shown/)).toBeInTheDocument();
    expect(screen.queryByText(/read by rules that grant access/)).not.toBeInTheDocument();

    // A filter that cannot be computed is turned off rather than silently
    // matching nothing — but it stays focusable, so the reason is reachable by
    // keyboard rather than living in a pointer-only tooltip.
    const pill = screen.getByRole('button', { name: 'Used by rules' });
    expect(pill).toHaveAttribute('aria-disabled', 'true');
    expect(pill).toHaveAccessibleDescription(
      'The group rules have not been read, so which attributes they use is unknown.',
    );

    // Reachable by Tab: the reason is not behind a pointer.
    pill.focus();
    expect(pill).toHaveFocus();

    // `aria-disabled` does not stop a click, so the pane must: the pill never
    // becomes pressed and the list is never filtered down to nothing.
    await userEvent.click(pill);
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/2 of 2 attributes shown/)).toBeInTheDocument();

    // A chip is a positive claim, so there are none.
    expect(screen.queryByText(/^\d+ rules?$/)).not.toBeInTheDocument();
    // …and every attribute is still on screen: withholding the rule axis does
    // not withhold the profile.
    expect(screen.getByText('Engineering')).toBeInTheDocument();
    expect(screen.getByText('Staff Platform Engineer')).toBeInTheDocument();
  });

  it('states a zero that was actually established', () => {
    render(<UserProfilePane attributes={ATTRIBUTES} config={CONFIG} ruleReads={{}} />);

    expect(screen.getByText(/0 read by rules that grant access/)).toBeInTheDocument();
    const pill = screen.getByRole('button', { name: 'Used by rules' });
    expect(pill).toBeEnabled();
    expect(pill).not.toHaveAttribute('aria-disabled');
  });

  it('counts and marks the attributes a granting rule reads', () => {
    render(
      <UserProfilePane
        attributes={ATTRIBUTES}
        config={CONFIG}
        ruleReads={{ department: ['Engineering → VPN Access'] }}
      />,
    );

    expect(screen.getByText(/1 read by rules that grant access/)).toBeInTheDocument();
    expect(screen.getByText('1 rule')).toBeInTheDocument();
  });
});
