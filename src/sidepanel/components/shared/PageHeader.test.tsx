/**
 * Tests for PageHeader, the rung's summary: the hidden heading, the data subtitle on a
 * rung with no entity, the summary drawn from the descriptor (no id, the type as the
 * lead's word rather than a badge, every word whole), what crossfades and the
 * one-heading invariant — plus the address it publishes for the active tab.
 *
 * The back button, breadcrumb and visible-title assertions moved with those
 * controls to the address bar: `panelTop/AddressBar.test.tsx` and
 * `panelTop/panelTopAddress.test.ts`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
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
  id: '00gFAKE1',
  summary: { lead: { traits: [] }, counts: [] },
  link: { type: 'group', id: '00gFAKE1' },
};

/** A descriptor with one count, keyed for the crossfade. */
const withMembers = (key: string, name: string, members: string): EntityIdentityDescriptor => ({
  key,
  name,
  id: key,
  summary: { lead: { traits: [] }, counts: [{ value: members, label: 'members' }] },
});

describe('PageHeader', () => {
  it('names the rung with a visually hidden level-1 heading', () => {
    render(<PageHeader title="Groups" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Groups' })).toBeInTheDocument();
  });

  it('states a rung with no entity by its data subtitle', () => {
    render(<PageHeader title="Groups" subtitle="Alpha vs Beta" />);

    expect(screen.getByText('Alpha vs Beta')).toBeInTheDocument();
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

  it('renders the summary from the descriptor, each count as its value and label', () => {
    render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    expect(screen.getByRole('listitem')).toHaveTextContent('1,284 members');
  });

  it('draws no summary region for an entity with nothing to say', () => {
    const { container } = render(<PageHeader title="Engineering" descriptor={ENGINEERING} />);

    expect(container.querySelector('.disclose')).toBeNull();
  });

  it('leaves the id out of the summary — the address bar carries it', () => {
    render(<PageHeader title="Engineering" descriptor={ENGINEERING} />);

    expect(screen.queryByText('00gFAKE1')).not.toBeInTheDocument();
  });

  it('leads with a group type as a word, not a badge, and states a notice whole', () => {
    const notice = 'Signing certificate expires in 12 days, Fri, Mar 12, 2027';
    render(
      <PageHeader
        title="Engineering"
        descriptor={{
          key: '00gFAKE1',
          name: 'Engineering',
          summary: {
            lead: { mark: { tone: 'primary', text: 'Okta group' }, traits: [] },
            counts: [],
            notice: { tone: 'warning', text: notice },
          },
        }}
      />,
    );

    expect(screen.getByText('Okta group')).toBeInTheDocument();
    // The whole sentence is the node's text, not a truncated cell with a tooltip.
    expect(screen.getByText(notice)).not.toHaveAttribute('title');
  });

  it('does not state the subtitle on an entity rung', () => {
    render(<PageHeader title="Engineering" subtitle="Alpha vs Beta" descriptor={ENGINEERING} />);

    expect(screen.queryByText('Alpha vs Beta')).not.toBeInTheDocument();
  });

  it('holds the outgoing summary through the crossfade, then swaps it', async () => {
    const { rerender } = render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    rerender(<PageHeader title="Support" descriptor={withMembers('00gTWO', 'Support', '42')} />);

    // The heading is never deferred — it is the anchor the panel is read against.
    expect(screen.getByRole('heading', { level: 1, name: 'Support' })).toBeInTheDocument();
    // ...but the outgoing summary is still mounted, fading, one frame after the swap.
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

  it('keeps exactly one level-1 heading across a summary swap', async () => {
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

  it('closes the summary when a rung has no entity', async () => {
    const { rerender } = render(
      <PageHeader title="Engineering" descriptor={withMembers('00gONE', 'Engineering', '1,284')} />,
    );

    rerender(<PageHeader title="Groups" subtitle="Alpha vs Beta" />);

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

describe('PageHeader pinned on a short page', () => {
  /*
   * jsdom has no IntersectionObserver and no layout: the observer is stubbed so the test
   * can pin the header by hand, and the geometry is stubbed onto the elements. The page is
   * the one measured in Chrome: 94px of header with the strip parked 12px below it.
   */
  let pin: ((pinned: boolean) => void) | undefined;
  const original = globalThis.IntersectionObserver;

  beforeEach(() => {
    globalThis.IntersectionObserver = class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        pin = (pinned) => callback([{ isIntersecting: !pinned }]);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    globalThis.IntersectionObserver = original;
    pin = undefined;
  });

  it('floors its panel while pinned, so the collapse cannot clamp the scroll back above the pin', () => {
    const { container } = render(
      <div data-header-scope>
        <PageHeader title="Engineering" sticky isActive descriptor={withMembers('k', 'E', '94')} />
        <div className="dock-sentinel" />
      </div>,
    );
    const find = (selector: string): HTMLElement => {
      const node = container.querySelector<HTMLElement>(selector);
      if (!node) throw new Error(`no ${selector}`);
      return node;
    };
    const scope = find('[data-header-scope]');
    const header = find('.sticky');
    const strip = find('.dock-sentinel');
    header.getBoundingClientRect = () => ({ top: 0, height: 94 }) as DOMRect;
    strip.getBoundingClientRect = () => ({ top: 106, height: 0 }) as DOMRect;
    strip.getClientRects = () => [{}] as unknown as DOMRectList;

    // Pinned: one scrollport plus the 12px the strip still has to travel to park.
    act(() => pin?.(true));
    expect(scope.style.minHeight).toBe('calc(100% + 12px)');

    // Un-pinned: the page is its own height again.
    act(() => pin?.(false));
    expect(scope.style.minHeight).toBe('');
  });
});
