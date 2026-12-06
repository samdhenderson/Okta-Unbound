/**
 * @module sidepanel/components/rules/builder/sentence/rowMenu
 * @description Builds each row's ⋯ menu, as the handoff lays it out. A comparison's menu is
 * Ignore case, Change to "is not" or Negate, then the structure verbs. A group's is Group with
 * next, Ungroup, the moves, Duplicate group and Delete group. Every other row's is Negate, then
 * the same structure verbs.
 *
 * @remarks
 * - Nothing is hidden for being unavailable. A verb that cannot run here stays in the menu,
 *   disabled, with the lens's reason in words (`MENU_REASON`).
 * - Where a move goes is the lens's `moveTargets`, so the menu and Alt+Up/Down never disagree.
 *
 * @see docs/rule-builder.md
 */
import type { MenuEntry } from '../../../shared';
import {
  findGroup,
  samePath,
  type Placed,
} from '../../../../../shared/rules/builder/sentence/editKit';
import {
  operatorFits,
  operatorOffered,
} from '../../../../../shared/rules/builder/sentence/availability';
import { moveTargets } from '../../../../../shared/rules/builder/sentence/moveIntents';
import { OPERATORS } from '../../../../../shared/rules/builder/sentence/operators';
import type { Sentence } from '../../../../../shared/rules/builder/sentence/types';
import type { OfferContext } from '../../../../../shared/rules/builder/sentence/availability';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { OPERATOR_WORDS } from './sentenceCopy';
import { MENU_LABEL, MENU_REASON } from './sentenceLabels';
import type { SentenceActions } from './sentenceActions';

/** What a menu is built from. */
export interface RowMenuInput {
  /** The row, with its group. */
  readonly placed: Placed;
  /** The sentence it was read from. */
  readonly sentence: Sentence;
  /** The surface and facts, for which operators are offered. */
  readonly offer: OfferContext;
  /** The verbs. */
  readonly actions: SentenceActions;
  /** The group a focused view shows; moves stop at its edge. */
  readonly top?: NodePath;
}

const divider = (id: string): MenuEntry => ({ kind: 'divider', id });

/** The moves, Group with next, Duplicate and Delete, shared by every row. */
function structure(
  { placed, sentence, actions, top }: RowMenuInput,
  names: { duplicate: string; delete: string; deleteHint: string },
): { group: MenuEntry; moves: MenuEntry[]; tail: MenuEntry[] } {
  const { item, parent, index } = placed;
  const { path } = item;
  const last = !parent || index >= parent.children.length - 1;
  const move = (direction: 'up' | 'down'): MenuEntry => {
    const target = moveTargets(sentence, path, direction, top);
    const up = direction === 'up';
    return {
      id: `move-${direction}`,
      label: up ? MENU_LABEL.moveUp : MENU_LABEL.moveDown,
      hint: up ? MENU_LABEL.moveUpHint : MENU_LABEL.moveDownHint,
      ...(typeof target === 'string' ? { disabledReason: MENU_REASON[target] ?? '' } : {}),
      onSelect: () => actions.move(path, direction),
    };
  };
  const outer = parent && findGroup(sentence, parent.path);
  const atTop = !outer?.parent || (top !== undefined && samePath(top, parent?.path ?? []));
  const moveOut: MenuEntry = atTop
    ? {
        id: 'move-out',
        label: MENU_LABEL.moveOutOfGroup,
        disabledReason: MENU_REASON.topLevel,
        onSelect: () => undefined,
      }
    : {
        id: 'move-out',
        label: MENU_LABEL.moveOut(parent?.mode ?? 'all'),
        onSelect: () => actions.moveOut(path),
      };
  return {
    group: {
      id: 'group-with-next',
      label: MENU_LABEL.groupWithNext,
      ...(last ? { disabledReason: MENU_REASON.nothingBelow } : {}),
      onSelect: () => actions.groupWithNext(path),
    },
    moves: [move('up'), move('down'), moveOut],
    tail: [
      { id: 'duplicate', label: names.duplicate, onSelect: () => actions.duplicate(path) },
      divider('before-delete'),
      {
        id: 'delete',
        label: names.delete,
        hint: names.deleteHint,
        tone: 'danger',
        onSelect: () => actions.remove(path),
      },
    ],
  };
}

const ROW_NAMES = {
  duplicate: MENU_LABEL.duplicate,
  delete: MENU_LABEL.delete,
  deleteHint: MENU_LABEL.deleteHint,
};

/**
 * A row's ⋯ menu.
 *
 * @param input - See {@link RowMenuInput}.
 * @returns The entries, in the handoff's order.
 */
export function rowMenu(input: RowMenuInput): MenuEntry[] {
  const { item } = input.placed;
  const { path } = item;
  const { actions, offer } = input;
  if (item.kind === 'group') {
    const { group, moves, tail } = structure(input, {
      duplicate: MENU_LABEL.duplicateGroup,
      delete: MENU_LABEL.deleteGroup,
      deleteHint: MENU_LABEL.inside(item.children.length),
    });
    const ungroup: MenuEntry = {
      id: 'ungroup',
      label: MENU_LABEL.ungroup,
      ...(item.mode === 'none' ? { disabledReason: MENU_REASON['ungroup-none'] } : {}),
      onSelect: () => actions.ungroup(path),
    };
    return [group, ungroup, divider('before-moves'), ...moves, ...tail];
  }
  const { group, moves, tail } = structure(input, ROW_NAMES);
  const negate: MenuEntry = {
    id: 'negate',
    label: MENU_LABEL.negate,
    hint: MENU_LABEL.negateHint,
    onSelect: () => actions.negate(path),
  };
  if (item.kind !== 'condition')
    return [negate, divider('before-structure'), group, ...moves, ...tail];

  const { ignoreCase } = item;
  const caseItem: MenuEntry =
    ignoreCase === undefined
      ? {
          id: 'ignore-case',
          label: MENU_LABEL.ignoreCase,
          disabledReason: MENU_REASON.notText,
          onSelect: () => undefined,
        }
      : {
          id: 'ignore-case',
          label: MENU_LABEL.ignoreCase,
          hint: MENU_LABEL.ignoreCaseHint,
          checked: ignoreCase === 'on',
          onSelect: () => actions.setIgnoreCase(path, ignoreCase !== 'on'),
        };
  const inverse = OPERATORS[item.operator].inverse;
  const flips =
    inverse !== undefined && operatorFits(inverse, item.type) && operatorOffered(inverse, offer);
  const flip: MenuEntry = flips
    ? {
        id: 'negate',
        label: MENU_LABEL.changeTo(OPERATOR_WORDS[inverse]),
        onSelect: () => actions.negate(path),
      }
    : negate;
  return [caseItem, flip, divider('before-structure'), group, ...moves, ...tail];
}
