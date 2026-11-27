/**
 * @module sidepanel/components/selection/SelectionTab.arrival.test
 * @description Which pane the Selection tab opens on. An empty selection opens on
 * Collections — the one thing there to act on, and how Go to reaches a saved
 * collection with nothing ticked (ADR-0027); a non-empty one opens on its roster.
 * The tab stays mounted, so the choice is made again on each arrival.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { selectionStore } from '../../selection/selectionStore';

vi.mock('../../hooks/useOktaApi', () => ({ useOktaApi: () => ({}) }));

import SelectionTab from './SelectionTab';
import { OrgEntityIndexProvider } from '../../contexts/OrgEntityIndexContext';

const renderTab = (isActive: boolean) => (
  <OrgEntityIndexProvider oktaOrigin={null} targetTabId={null} enabled={false}>
    <SelectionTab isActive={isActive} />
  </OrgEntityIndexProvider>
);

const selectedPane = () => screen.getByRole('tab', { selected: true });

beforeEach(() => selectionStore.clearAll());

describe('SelectionTab arrival', () => {
  it('opens on Collections when nothing is ticked', () => {
    render(renderTab(true));
    expect(selectedPane()).toHaveTextContent(/Collections/);
  });

  it('opens on the roster when something is ticked', () => {
    selectionStore.toggle({ kind: 'user', id: '00uFAKE0001', name: 'user@example.com' });
    render(renderTab(true));
    expect(selectedPane()).toHaveTextContent(/Selection/);
  });

  it('decides again on each arrival, since the tab stays mounted', () => {
    const { rerender } = render(renderTab(false));
    selectionStore.toggle({ kind: 'user', id: '00uFAKE0001', name: 'user@example.com' });
    rerender(renderTab(true));
    expect(selectedPane()).toHaveTextContent(/Selection/);

    rerender(renderTab(false));
    selectionStore.clearAll();
    rerender(renderTab(true));
    expect(selectedPane()).toHaveTextContent(/Collections/);
  });
});
