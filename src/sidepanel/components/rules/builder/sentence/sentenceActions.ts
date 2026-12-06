/**
 * @module sidepanel/components/rules/builder/sentence/sentenceActions
 * @description The sentence editor's verbs. Components call these instead of editing the tree.
 *
 * @remarks
 * - Each verb runs one lens intent (`shared/rules/builder/sentence/*Intents`) through
 *   {@link SentenceEditing.run}.
 * - Each verb passes the focus rule (`sentenceFocus`) and, where the verb calls for one, the
 *   follow-up picker to open.
 * - None of the verbs reaches into the tree.
 *
 * @see docs/rule-builder.md
 */
import type { DraftNode } from '../../../../../shared/rules/builder/tree/draft';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import {
  findGroup,
  findRow,
  type StatusMessage,
} from '../../../../../shared/rules/builder/sentence/editKit';
import {
  operatorFits,
  operatorOffered,
} from '../../../../../shared/rules/builder/sentence/availability';
import {
  setGroupMode,
  groupWithNext,
  insertRow,
  ungroup,
} from '../../../../../shared/rules/builder/sentence/groupIntents';
import {
  addGroupId,
  addMembership,
  removeGroupId,
} from '../../../../../shared/rules/builder/sentence/membershipIntents';
import { moveRow, relocateRow } from '../../../../../shared/rules/builder/sentence/moveIntents';
import { OPERATORS } from '../../../../../shared/rules/builder/sentence/operators';
import {
  addListItem,
  addPart,
  negateRow,
  removeFallback,
  removeListItem,
  removePart,
  setMembershipBy,
  type MembershipChoice,
} from '../../../../../shared/rules/builder/sentence/partIntents';
import {
  deleteRow,
  duplicate,
  setIgnoreCase,
  setOperator,
} from '../../../../../shared/rules/builder/sentence/rowIntents';
import {
  addStep,
  moveStepEarlier,
  removeStep,
  setStepArg,
} from '../../../../../shared/rules/builder/sentence/stepIntents';
import { STEPS } from '../../../../../shared/rules/builder/sentence/steps';
import { summarizeRow } from '../../../../../shared/rules/builder/sentence/summary';
import type {
  GroupMode,
  OperatorId,
  StepId,
} from '../../../../../shared/rules/builder/sentence/types';
import {
  setValue,
  setValueKind,
  type ValueKindChoice,
} from '../../../../../shared/rules/builder/sentence/valueIntents';
import { childAt, firstRow, insertedRow } from './sentenceFocus';
import type { SentenceEditing } from './useSentenceEditing';

/** The parent of a path. */
const parentOf = (path: NodePath): NodePath => path.slice(0, -1);

/**
 * The editor's verbs over one reading.
 *
 * @param editing - The editor's state and its `run`.
 * @param top - The group a focused view shows; moves stop at its edge.
 * @returns The verbs, as an object keyed by verb name.
 */
export function sentenceActions(editing: SentenceEditing, top?: NodePath) {
  const { doc, ctx, sentence, tree, source, run } = editing;
  /** A row's text as written, `!` included, which is how a moved row is found again. */
  const textOf = (path: NodePath): string => {
    const node = nodeAt(tree, path);
    return node ? source.slice(node.inner[0], node.inner[1]) : '';
  };
  const stay = (path: NodePath) => firstRow([path, parentOf(path)]);

  return {
    setOperator: (row: NodePath, operator: OperatorId) =>
      run(row, setOperator(doc, ctx, row, operator), { focus: stay(row) }),
    setIgnoreCase: (row: NodePath, on: boolean) =>
      run(row, setIgnoreCase(doc, ctx, row, on), { focus: stay(row) }),
    /** "Change to “is not”" where the inverse is offered; else wrap in (or lift out of) none of. */
    negate: (row: NodePath) => {
      const item = findRow(sentence, row)?.item;
      const inverse = item?.kind === 'condition' ? OPERATORS[item.operator].inverse : undefined;
      if (
        item?.kind === 'condition' &&
        inverse &&
        operatorFits(inverse, item.type) &&
        operatorOffered(inverse, ctx)
      ) {
        return run(row, setOperator(doc, ctx, row, inverse), { focus: stay(row) });
      }
      return run(row, negateRow(doc, ctx, row), { focus: stay(row) });
    },
    setMode: (group: NodePath, mode: GroupMode) => run(group, setGroupMode(doc, ctx, group, mode)),
    groupWithNext: (row: NodePath) => run(row, groupWithNext(doc, ctx, row), { focus: stay(row) }),
    ungroup: (group: NodePath) => run(group, ungroup(doc, ctx, group), { focus: stay(group) }),
    move: (row: NodePath, direction: 'up' | 'down') =>
      run(row, moveRow(doc, ctx, row, direction, top), { focus: insertedRow(textOf(row)) }),
    /** Move a row just after the group holding it. */
    moveOut: (row: NodePath) => {
      const placed = findRow(sentence, row) ?? findGroup(sentence, row);
      const outer = placed?.parent && findGroup(sentence, placed.parent.path);
      if (!placed?.parent || !outer?.parent) return false;
      const status: StatusMessage = {
        code: 'moved-out',
        row: summarizeRow(placed.item),
        mode: placed.parent.mode,
      };
      return run(row, relocateRow(doc, ctx, row, outer.parent.path, outer.index + 1, status), {
        focus: insertedRow(textOf(row)),
      });
    },
    /** Drop a row into a group at a position (`relocateRow`'s index, as the rows are now). */
    relocate: (row: NodePath, group: NodePath, index: number) =>
      run(row, relocateRow(doc, ctx, row, group, index), { focus: insertedRow(textOf(row)) }),
    duplicate: (row: NodePath) =>
      run(row, duplicate(doc, ctx, row), { focus: insertedRow(textOf(row)) }),
    remove: (row: NodePath) => {
      const index = row[row.length - 1] ?? 0;
      const above = index > 0 ? [[...parentOf(row), index - 1]] : [];
      return run(row, deleteRow(doc, ctx, row), {
        focus: firstRow([row, ...above, parentOf(row)]),
      });
    },
    addRow: (group: NodePath, index: number, draft: DraftNode) =>
      run(group, insertRow(doc, ctx, group, index, draft), { focus: childAt(group, index) }),
    addMembership: (group: NodePath, index: number, ids: readonly string[]) =>
      run(group, addMembership(doc, ctx, group, index, ids), { focus: childAt(group, index) }),

    setValue: (row: NodePath, path: NodePath, draft: DraftNode, keystroke = false) =>
      run(row, setValue(doc, ctx, path, draft), { keystroke }),
    setValueKind: (row: NodePath, path: NodePath, choice: ValueKindChoice) =>
      run(row, setValueKind(doc, ctx, path, choice), {
        focus: stay(row),
        // A new part or fallback opens its value picker: it is the last value the row holds.
        panel:
          choice.kind === 'joined' || choice.kind === 'fallback'
            ? () => ({ row, kind: 'value', path: [...path, 1] })
            : undefined,
      }),
    addStep: (row: NodePath, path: NodePath, step: StepId) =>
      run(row, addStep(doc, ctx, path, step), {
        focus: stay(row),
        panel: STEPS[step].params.length ? () => ({ row, kind: 'step', path }) : undefined,
      }),
    removeStep: (row: NodePath, step: NodePath) =>
      run(row, removeStep(doc, ctx, step), { focus: stay(row) }),
    moveStepEarlier: (row: NodePath, step: NodePath) =>
      run(row, moveStepEarlier(doc, ctx, step), { focus: stay(row) }),
    setStepArg: (
      row: NodePath,
      step: NodePath,
      index: number,
      draft: DraftNode,
      keystroke = false,
    ) => run(row, setStepArg(doc, ctx, step, index, draft), { keystroke }),
    addPart: (row: NodePath, path: NodePath) => run(row, addPart(doc, ctx, path)),
    removePart: (row: NodePath, path: NodePath, index: number) =>
      run(row, removePart(doc, ctx, path, index), { focus: stay(row) }),
    removeFallback: (row: NodePath, path: NodePath) =>
      run(row, removeFallback(doc, ctx, path), { focus: stay(row) }),
    addListItem: (row: NodePath, path: NodePath) => run(row, addListItem(doc, ctx, path)),
    removeListItem: (row: NodePath, path: NodePath, index: number) =>
      run(row, removeListItem(doc, ctx, path, index), { focus: stay(row) }),
    addGroupId: (row: NodePath, id: string) => run(row, addGroupId(doc, ctx, row, id)),
    removeGroupId: (row: NodePath, index: number) =>
      run(row, removeGroupId(doc, ctx, row, index), { focus: stay(row) }),
    setMembershipBy: (row: NodePath, choice: MembershipChoice) =>
      run(row, setMembershipBy(doc, ctx, row, choice), { focus: stay(row) }),
  };
}

/** The verbs {@link sentenceActions} returns. */
export type SentenceActions = ReturnType<typeof sentenceActions>;
