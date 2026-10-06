/**
 * @module sidepanel/components/selection/panes/CollectionsPane.test
 * @description `SelectionTab` keeps its panes mounted, so the Collections pane is
 * still alive while hidden. Loading a collection is the one thing in it that
 * spends requests; it must spend none unless the pane is the one on screen.
 * Mocked at the `useOktaApi` facade, where the requests would leave.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Collection } from '../../../selection/collectionStore';

const api = vi.hoisted(() => ({
  getUserById: vi.fn(),
  getGroupById: vi.fn(),
  getAppById: vi.fn(),
  listPolicies: vi.fn(),
}));

vi.mock('../../../hooks/useOktaApi', () => ({
  useOktaApi: () => api,
}));

import CollectionsPane from './CollectionsPane';
import { OrgEntityIndexProvider } from '../../../contexts/OrgEntityIndexContext';

/** A user saved without a display name: loading it costs one request. */
const UNNAMED_USER: Collection = {
  id: 'col-1',
  name: 'On-call',
  savedAt: Date.UTC(2026, 2, 5),
  rows: [{ kind: 'user', id: '00uFAKE0001' }],
};

const renderPane = (isActive: boolean) =>
  render(
    <OrgEntityIndexProvider oktaOrigin={null} targetTabId={null} enabled={false}>
      {/* The container hides an inactive pane with the `hidden` attribute. */}
      <div hidden={!isActive}>
        <CollectionsPane
          collections={[UNNAMED_USER]}
          isReading={false}
          query=""
          isActive={isActive}
          addMany={vi.fn()}
          onDelete={vi.fn()}
          onRename={vi.fn()}
        />
      </div>
    </OrgEntityIndexProvider>,
  );

describe('CollectionsPane while mounted', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('states the request cost of a load when it is the active pane', () => {
    renderPane(true);
    fireEvent.click(screen.getByRole('button', { name: 'Load On-call' }));
    expect(screen.getByText(/takes 1 request/)).toBeInTheDocument();
    expect(api.getUserById).not.toHaveBeenCalled();
  });

  it('starts no load and asks nothing when it is hidden', () => {
    renderPane(false);
    fireEvent.click(screen.getByRole('button', { name: 'Load On-call', hidden: true }));
    expect(screen.queryByText(/takes 1 request/)).not.toBeInTheDocument();
    expect(api.getUserById).not.toHaveBeenCalled();
    expect(api.getGroupById).not.toHaveBeenCalled();
    expect(api.getAppById).not.toHaveBeenCalled();
    expect(api.listPolicies).not.toHaveBeenCalled();
  });
});
