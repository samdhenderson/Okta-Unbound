/**
 * @module sidepanel/components/ActivityBar
 * @description Container for the unified activity bar.
 *
 * Wires {@link useActivityBar} (scheduler state + operation progress and the
 * single Cancel path) to the pure {@link ActivityBarView}, and owns the collapse
 * state. The bar is condensed by default at every width — the toggle is
 * unconditional, so there is no width at which the panel refuses to give the
 * space back.
 */
import React, { useState } from 'react';
import ActivityBarView from './ActivityBarView';
import { useActivityBar } from '../hooks/useActivityBar';
import { pluralNoun } from '../../shared/utils/plural';

/**
 * Renders the fixed bottom activity bar and gates cancellation behind a confirm.
 */
const ActivityBar: React.FC = () => {
  const { view, cancel, cancelOperation } = useActivityBar();
  const [confirming, setConfirming] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const handleCancel = () => {
    if (confirming) return;
    setConfirming(true);
    const pending = view.queueLength;
    const detail =
      pending > 0 ? ` and clear ${pending} pending ${pluralNoun(pending, 'request')}` : '';
    if (window.confirm(`Cancel the current operation${detail}?`)) {
      cancel();
    }
    setConfirming(false);
  };

  return (
    <ActivityBarView
      view={view}
      onCancel={handleCancel}
      // No confirm: unlike "Cancel all", this stops exactly the operation its
      // label names, costs nothing but a re-run, and takes nothing else with it.
      onCancelOperation={cancelOperation}
      collapsed={!expanded}
      onToggleCollapse={() => setExpanded((prev) => !prev)}
    />
  );
};

export default ActivityBar;
