/**
 * @module sidepanel/hooks/useHomeTasks
 * @description What Home's task list does: which kind is on screen, which rows it lists, and what
 * a press on one does (navigate, or open a chooser and navigate for what is chosen).
 *
 * @remarks
 * - The rows come from {@link module:sidepanel/components/home/spine/taskRegistry}; this hook
 *   only wires them.
 * - A row between two entities asks for both in place: the first pick turns the chooser into the
 *   second's, and the second lands on the feature.
 * - A press never writes anything: navigation lands on a page whose own confirms guard every
 *   write.
 * - Pulling the Okta tab's entity in selects its kind. Switching kinds never releases the
 *   subject and closes any chooser.
 */
import type React from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { EntityNavigation } from '../contexts/NavigationContext';
import {
  SUBJECT_TASK_KIND,
  type ChooserKind,
  tasksFor,
  type Picked,
  type TaskAction,
  type TaskCapabilities,
  type TaskKind,
  type TaskListView,
  type TaskRowView,
} from '../components/home/spine/taskRegistry';
import type { HomeSubject } from './useHomeSubject';

type ChooseAction = Extract<TaskAction, { kind: 'choose' }>;

/** Options for {@link useHomeTasks}. */
export interface UseHomeTasksOptions {
  /** Cross-entity navigation. */
  nav: EntityNavigation;
  /** Home's subject. */
  home: HomeSubject;
}

/** The chooser on screen: the row that opened it and the pick it asks for. */
export interface OpenChooser {
  /** The row it sits under. */
  rowId: string;
  /** Which pick: the first, or the second of a two-pick row. */
  step: 1 | 2;
  /** The heading: the row's label, or the second pick's, naming the first. */
  title: string;
  /** The kind this pick searches. */
  kind: ChooserKind;
  /** What the destination will read, stated on the first pick. */
  note?: string;
  /** An id this pick must not offer: the first pick, on a second of its kind. */
  exclude?: string;
}

/** What {@link useHomeTasks} returns. */
export interface HomeTasks {
  /** The kind on screen. */
  kind: TaskKind;
  /** Choose a kind. Closes the chooser; keeps the subject. */
  setKind: (kind: TaskKind) => void;
  /** The kind's rows. */
  view: TaskListView;
  /** Act on a row. */
  press: (row: TaskRowView) => void;
  /** The open chooser, if any. */
  chooser: OpenChooser | null;
  /** Close the chooser without choosing. */
  closeChooser: () => void;
  /** Choose an entity in the open chooser and go where its row goes. */
  pick: (picked: Picked) => void;
  /** Use the Okta tab's entity as the subject, and show its kind. */
  use: () => void;
  /** Registers a row's element by id, for focus to return to. */
  rowRef: (id: string) => (element: HTMLElement | null) => void;
  /** The open chooser's row, as a ref an overlay can hand focus back to. */
  chooserRowRef: React.RefObject<HTMLElement | null>;
}

/**
 * Wire Home's task list.
 *
 * @param options - See {@link UseHomeTasksOptions}.
 */
export function useHomeTasks({ nav, home }: UseHomeTasksOptions): HomeTasks {
  const [kind, setKindState] = useState<TaskKind>('users');
  const [chooserRow, setChooserRowState] = useState<string | null>(null);
  // The first pick of a two-pick row, while its second chooser is open.
  const [first, setFirst] = useState<Picked | null>(null);
  const setChooserRow = useCallback((next: React.SetStateAction<string | null>) => {
    setChooserRowState(next);
    setFirst(null);
  }, []);
  const rows = useRef(new Map<string, HTMLElement>());

  const caps = useMemo<TaskCapabilities>(
    () => ({
      canNavigateTo: nav.canNavigateTo,
      canDraftRule: nav.canDraftRule,
      canOpenUsersReport: nav.canOpenUsersReport,
    }),
    [nav],
  );

  const { memberCount, groupType } = home.facts;
  const view = tasksFor(kind, home.subject, { memberCount, groupType }, caps);

  // The chooser belongs to a row on screen; a row that left the list closes it.
  const chooserView = [...view.cross, ...view.rows].find((row) => row.id === chooserRow);
  const chooserAction: ChooseAction | null =
    chooserView?.action.kind === 'choose' ? chooserView.action : null;
  const chooserTitle = chooserView?.label ?? '';
  const chooser = useMemo<OpenChooser | null>(() => {
    if (!chooserRow || !chooserAction) return null;
    const second = first && chooserAction.then;
    if (!second) {
      return {
        rowId: chooserRow,
        step: 1,
        title: chooserTitle,
        kind: chooserAction.chooser,
        note: chooserAction.note,
      };
    }
    return {
      rowId: chooserRow,
      step: 2,
      title: second.title(first),
      kind: second.chooser,
      exclude: second.chooser === first.kind ? first.id : undefined,
    };
  }, [chooserRow, chooserTitle, chooserAction, first]);

  const setKind = useCallback(
    (next: TaskKind) => {
      setKindState(next);
      setChooserRow(null);
    },
    [setChooserRow],
  );

  const press = useCallback(
    (row: TaskRowView) => {
      const { action } = row;
      switch (action.kind) {
        case 'navigate':
          setChooserRow(null);
          nav.navigateTo(action.intent);
          return;
        case 'choose':
          setChooserRow((open) => (open === row.id ? null : row.id));
          return;
      }
    },
    [nav, setChooserRow],
  );

  const pick = useCallback(
    (picked: Picked) => {
      if (!chooser || !chooserAction) return;
      const { then } = chooserAction;
      if (then && !first) {
        // The first of two picks: the chooser stays open on its row, asking for the second.
        setChooserRowState(chooser.rowId);
        setFirst(picked);
        return;
      }
      setChooserRow(null);
      if (then && first) nav.navigateTo(then.to(first, picked));
      else if (chooserAction.to) nav.navigateTo(chooserAction.to(picked));
    },
    [chooser, chooserAction, first, nav, setChooserRow],
  );

  const { offer, use: takeOffer } = home;
  const use = useCallback(() => {
    if (!offer) return;
    takeOffer();
    setKind(SUBJECT_TASK_KIND[offer.kind]);
  }, [offer, takeOffer, setKind]);

  const rowRef = useCallback(
    (id: string) => (element: HTMLElement | null) => {
      if (element) rows.current.set(id, element);
      else rows.current.delete(id);
    },
    [],
  );
  // Read at the moment it is asked for, so it is always the row now on screen.
  const chooserRowRef = useMemo<React.RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return chooserRow ? (rows.current.get(chooserRow) ?? null) : null;
      },
    }),
    [chooserRow],
  );

  return {
    kind,
    setKind,
    view,
    press,
    chooser,
    closeChooser: () => setChooserRow(null),
    pick,
    use,
    rowRef,
    chooserRowRef,
  };
}
