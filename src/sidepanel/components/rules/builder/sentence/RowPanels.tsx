/**
 * @module sidepanel/components/rules/builder/sentence/RowPanels
 * @description Whatever a row has open, rendered in flow below it: its ⋯
 * menu, a value's picker, a step's picker, a function call's arguments, or
 * the add-group search (`useRowPanel`).
 */
import React from 'react';
import { Menu, Popover, type MenuEntry } from '../../../shared';
import type { SentenceMembership } from '../../../../../shared/rules/builder/sentence/types';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { FUNCTION_LABEL } from '../expression/expressionCopy';
import AddGroupPopover from './AddGroupPopover';
import FunctionArguments from './FunctionArguments';
import { useSentence } from './sentenceContext';
import StepPopover from './StepPopover';
import type { RowPanelControl } from './useRowPanel';
import { callAt } from './valueTargets';
import ValuePopover from './ValuePopover';

/** Props for {@link RowPanels}. */
interface RowPanelsProps {
  /** The row. */
  row: NodePath;
  /** The row's panel. */
  control: RowPanelControl;
  /** The ⋯ menu's entries, for a row that has one. */
  menu?: { readonly label: string; readonly items: MenuEntry[] };
  /** The membership row, for the add-group search. */
  membership?: SentenceMembership;
}

/**
 * The row's open panel.
 *
 * @param props - See {@link RowPanelsProps}.
 */
const RowPanels: React.FC<RowPanelsProps> = ({ row, control, menu, membership }) => {
  const { editing } = useSentence();
  const { panel } = control;
  if (!panel) return null;
  switch (panel.kind) {
    case 'menu':
      return menu ? (
        <Menu
          id={control.id}
          open
          onClose={control.close}
          returnFocusTo={control.trigger}
          label={menu.label}
          items={menu.items}
          align="end"
        />
      ) : null;
    case 'value':
      return <ValuePopover row={row} target={panel.target} control={control} />;
    case 'step':
      return <StepPopover row={row} path={panel.path} control={control} />;
    case 'groups':
      return membership ? <AddGroupPopover item={membership} control={control} /> : null;
    case 'function': {
      const call = callAt(editing.sentence, panel.path);
      if (!call) return null;
      const label = FUNCTION_LABEL[call.name];
      return (
        <Popover
          id={control.id}
          open
          onClose={control.close}
          returnFocusTo={control.trigger}
          label={label}
          title={`${label} · ${call.callee}`}
          header={
            <div className="flex flex-wrap items-center gap-1.5 px-1">
              <FunctionArguments call={call} row={row} control={control} />
            </div>
          }
          sections={[]}
        />
      );
    }
  }
};

export default RowPanels;
