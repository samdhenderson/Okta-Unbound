/**
 * Tests for PageHeader, the facts row: the hidden heading, the blurb on a rung
 * with no entity, the facts drawn from the descriptor (no id, a Type fact rather
 * than a badge), what crossfades and the one-heading invariant — plus the address
 * it publishes for the active tab.
 *
 * The back button, breadcrumb and visible-title assertions moved with those
 * controls to the address bar: `panelTop/AddressBar.test.tsx` and
 * `panelTop/panelTopAddress.test.ts`.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import PageHeader from './PageHeader';
import { PanelAddressProvider, usePanelAddress } from '../../contexts/PanelAddressContext';
import type { EntityIdentityDescriptor } from './identityDescriptor';

/** Renders the published address's name, or its absence, for assertions. */
const AddressProbe = () => {
  const address = usePanelAddress();
  return <p data-testid="address">{address ? `${address.section}:${address.name}` : 'none'}</p>;
};

const ENGINEERING: EntityIdentityDescriptor = {
  key: '00gFAKE1',
  name: 'Engineering',
  rows: [[{ kind: 'id', value: '00gFAKE1', copyLabel: 'Copy group id' }]],
  link: { type: 'group', id: '00gFAKE1' },
};

/** A descriptor with one counted fact, keyed for the crossfade. */
const withMembers = (key: string, name: string, members: string): EntityIdentityDescriptor => ({
  key,
  name,
  rows: [
    [{ kind: 'id', value: key, copyLabel: 'Copy group id' }],
    [{ kind: 'metric', icon: 'users', value: members, label: 'members' }],
  ],
});

describe('PageHeader', () => {
  it('names the rung with a visually hidden level-1 heading', () => {
    render(<PageHeader title="Groups" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Groups' })).toBeInTheDocument();
  });

  it('states a rung with no entity by its one-line description', () => {
    render(<PageHeader title="Groups" subtitle="Manage Okta group membership" />);

    expect(screen.getByText('Manage Okta group membership')).toBeInTheDocument();
  });

  it('renders no controls of its own — no back button, no breadcrumb trail', () => {
    render(
      <PageHeader
        title="Engineering"
        onBack={vi.fn()}
        descriptor={ENGINEERING}
        trail={[{ label: 'Groups', onSelect: vi.fn() }, { label: 'Engineering' }]}
      />,
    );

    // The way back up is the address bar's (`AddressBar.test.tsx`).
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('renders the facts row from the descriptor, as label-over-value cells', () => {
    render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    expect(screen.getByText('Members')).toBeInTheDocument();
    expect(screen.getByText('1,284')).toBeInTheDocument();
  });

  it('leaves the id out of the facts row — the address bar carries it', () => {
    render(<PageHeader title="Engineering" descriptor={ENGINEERING} />);

    expect(screen.queryByText('00gFAKE1')).not.toBeInTheDocument();
  });

  it('states a group type as a Type fact, not a badge', () => {
    render(
      <PageHeader
        title="Engineering"
        descriptor={{
          key: '00gFAKE1',
          name: 'Engineering',
          rows: [[{ kind: 'status', label: 'Type', variant: 'primary', text: 'Okta group' }]],
        }}
      />,
    );

    expect(screen.getByText('Type')).toBeInTheDocument();
    expect(screen.getByText('Okta group')).toBeInTheDocument();
  });

  it('does not state the blurb on an entity rung', () => {
    render(<PageHeader title="Engineering" subtitle="Browse groups" descriptor={ENGINEERING} />);

    expect(screen.queryByText('Browse groups')).not.toBeInTheDocument();
  });

  it('holds the outgoing facts through the crossfade, then swaps them', async () => {
    const { rerender } = render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    rerender(<PageHeader title="Support" descriptor={withMembers('00gTWO', 'Support', '42')} />);

    // The heading is never deferred — it is the anchor the panel is read against.
    expect(screen.getByRole('heading', { level: 1, name: 'Support' })).toBeInTheDocument();
    // ...but the outgoing facts are still mounted, fading, one frame after the swap.
    expect(screen.getByText('1,284')).toBeInTheDocument();

    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(screen.queryByText('1,284')).not.toBeInTheDocument();
  });

  it('swaps a same-entity refresh immediately, with no crossfade to wait on', () => {
    const { rerender } = render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,283')} />,
    );

    // Same key: this is the member count arriving, not navigation to another group.
    rerender(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    expect(screen.getByText('1,284')).toBeInTheDocument();
    expect(screen.queryByText('1,283')).not.toBeInTheDocument();
  });

  it('keeps exactly one level-1 heading across a facts swap', async () => {
    const { rerender } = render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    rerender(<PageHeader title="Support" descriptor={withMembers('00gTWO', 'Support', '42')} />);

    // Mid-transition: holding an outgoing headline as well would put two <h1>s in the
    // tree, which the GroupsTab/UsersTab navigation suites assert can never happen.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);

    await screen.findByText('42');

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('closes the facts when a rung has no entity', async () => {
    const { rerender } = render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    rerender(<PageHeader title="Groups" subtitle="Browse, search, and manage groups" />);

    await waitFor(() => {
      expect(screen.queryByText('1,284')).not.toBeInTheDocument();
    });
  });

  describe('address publishing', () => {
    it('publishes its rung while its tab is active', () => {
      render(
        <PanelAddressProvider>
          <AddressProbe />
          <PageHeader title="Engineering" tabId="groups" isActive descriptor={ENGINEERING} />
        </PanelAddressProvider>,
      );

      expect(screen.getByTestId('address')).toHaveTextContent('Groups:Engineering');
    });

    it('publishes nothing while its tab is hidden', () => {
      render(
        <PanelAddressProvider>
          <AddressProbe />
          <PageHeader
            title="Engineering"
            tabId="groups"
            isActive={false}
            descriptor={ENGINEERING}
          />
        </PanelAddressProvider>,
      );

      expect(screen.getByTestId('address')).toHaveTextContent('none');
    });

    it('publishes nothing without a tab id', () => {
      render(
        <PanelAddressProvider>
          <AddressProbe />
          <PageHeader title="Engineering" isActive descriptor={ENGINEERING} />
        </PanelAddressProvider>,
      );

      expect(screen.getByTestId('address')).toHaveTextContent('none');
    });

    it('withdraws its address when its tab is hidden', () => {
      const { rerender } = render(
        <PanelAddressProvider>
          <AddressProbe />
          <PageHeader title="Engineering" tabId="groups" isActive descriptor={ENGINEERING} />
        </PanelAddressProvider>,
      );

      rerender(
        <PanelAddressProvider>
          <AddressProbe />
          <PageHeader
            title="Engineering"
            tabId="groups"
            isActive={false}
            descriptor={ENGINEERING}
          />
        </PanelAddressProvider>,
      );

      expect(screen.getByTestId('address')).toHaveTextContent('none');
    });
  });
});
