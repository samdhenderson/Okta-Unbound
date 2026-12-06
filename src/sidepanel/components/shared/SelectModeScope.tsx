/**
 * @module sidepanel/components/shared/SelectModeScope
 * @description Publish a list's Select mode to the rows beneath it.
 *
 * @remarks
 * - Renders no element of its own, so wrapping a list does not disturb the `space-y-*`
 *   rhythm of the box it sits in.
 * - The state belongs to `useSelectMode` in `shared/selectMode`. A row reads it with
 *   `useSelectModeScope`.
 */
import React, { useMemo } from 'react';
import { SelectModeContext, type SelectMode } from './selectMode';

/** Props for {@link SelectModeScope}. */
export interface SelectModeScopeProps {
  /** The list's mode, from `useSelectMode`. */
  mode: Pick<SelectMode, 'active' | 'exit'>;
  /** The count row and the rows it governs. */
  children: React.ReactNode;
}

/** Publish a list's Select mode to its rows. Renders no element. */
const SelectModeScope: React.FC<SelectModeScopeProps> = ({ mode, children }) => {
  const { active, exit } = mode;
  const value = useMemo(() => ({ active, exit }), [active, exit]);
  return <SelectModeContext.Provider value={value}>{children}</SelectModeContext.Provider>;
};

export default SelectModeScope;
