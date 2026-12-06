/**
 * @module sidepanel/components/home/spine/TaskSpine
 * @description Spine: Home's one container of tasks. The kinds run down its left edge as a
 * vertical tablist (the shared `Tabs`, `spine` variant), and the chosen kind's rows fill the
 * body, which is the `tabpanel` its tab labels.
 *
 * @remarks
 * - With a subject of another kind in use, the rows that take its name come first under "With
 *   <name>", then the kind's own rows under its name.
 * - A row that opens a chooser shows it in flow, directly below the row.
 * - The spine's foot holds whatever the caller puts there (the Okta tab's chip) and takes no
 *   layout of its own.
 * - Presentational. Which rows exist and what they do come from
 *   {@link module:sidepanel/components/home/spine/taskRegistry}, and the caller decides what a
 *   press does.
 */
import React, { useId } from 'react';
import Tabs, { type TabItem } from '../../shared/Tabs';
import { tabIdFor } from '../../shared/tabIds';
import Eyebrow from '../../shared/Eyebrow';
import TaskRow from './TaskRow';
import {
  TASK_KINDS,
  TASK_KIND_LABEL,
  type TaskKind,
  type TaskListView,
  type TaskRowView,
} from './taskRegistry';

/** Each kind's glyph on the spine: the jump bar's glyph for the same kind. */
const KIND_GLYPH = {
  users: 'user',
  groups: 'users',
  apps: 'app',
  rules: 'bolt',
  policies: 'shield',
} as const;

const KIND_TABS: TabItem[] = TASK_KINDS.map((kind) => ({
  key: kind,
  label: TASK_KIND_LABEL[kind],
  icon: KIND_GLYPH[kind],
}));

/** Props for {@link TaskSpine}. */
export interface TaskSpineProps {
  /** The kind on screen. */
  kind: TaskKind;
  /** Choose another kind. Never releases the subject. */
  onKindChange: (kind: TaskKind) => void;
  /** The kind's rows. */
  view: TaskListView;
  /** The subject's name, for the "With …" heading; `null` with none in use. */
  subjectName: string | null;
  /** Rows are plain text: no Okta tab, or no live session. */
  plain: boolean;
  /** A row was pressed. */
  onPress: (row: TaskRowView) => void;
  /** The row whose chooser is open, if any. */
  openRowId: string | null;
  /** The open chooser, rendered directly below its row. */
  chooser?: React.ReactNode;
  /** The open chooser's id: its row's `aria-controls`. */
  chooserId?: string;
  /** Registers each row's element, by row id, so focus can return to it. */
  rowRef: (id: string) => React.RefCallback<HTMLElement>;
  /** The spine's foot: the Okta tab's chip. */
  foot?: React.ReactNode;
  /** The id of the sentence that describes the tablist. */
  describedBy: string;
}

/**
 * Render Spine.
 *
 * @param props - See {@link TaskSpineProps}.
 */
const TaskSpine: React.FC<TaskSpineProps> = ({
  kind,
  onKindChange,
  view,
  subjectName,
  plain,
  onPress,
  openRowId,
  chooser,
  chooserId,
  rowRef,
  foot,
  describedBy,
}) => {
  const panelId = `${useId()}-tasks`;
  const first = view.cross[0] ?? view.rows[0];

  const renderRows = (rows: TaskRowView[]) =>
    rows.map((row) => {
      const open = openRowId === row.id;
      return (
        <React.Fragment key={row.id}>
          <TaskRow
            row={row}
            name={subjectName}
            // A first-visit mark for the generic list: never on a row that carries
            // the subject's name, which must not give up room to it.
            start={!plain && row === first && !row.named}
            onPress={plain ? undefined : onPress}
            rowRef={rowRef(row.id)}
            expanded={open}
            controls={open ? chooserId : undefined}
          />
          {open && chooser && <div className="px-2 pb-2">{chooser}</div>}
        </React.Fragment>
      );
    });

  const twoLists = view.cross.length > 0 && view.rows.length > 0;

  return (
    <div className="flex rounded-md border border-neutral-200 bg-white">
      <Tabs
        tabs={KIND_TABS}
        activeKey={kind}
        onChange={(key) => onKindChange(key as TaskKind)}
        variant="spine"
        ariaLabel="Tasks by kind"
        ariaDescribedBy={describedBy}
        panelId={panelId}
        foot={foot}
      />
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabIdFor(panelId, kind)}
        className="min-w-0 flex-1 overflow-hidden rounded-r-[calc(var(--radius-md)_-_1px)]"
      >
        {twoLists ? (
          <>
            <Eyebrow as="div" className="flex h-7 items-center px-(--sp-row-x)">
              With {subjectName}
            </Eyebrow>
            <div>{renderRows(view.cross)}</div>
            <Eyebrow
              as="div"
              className="flex h-7 items-center border-t border-neutral-100 px-(--sp-row-x)"
            >
              {TASK_KIND_LABEL[kind]}
            </Eyebrow>
            <div>{renderRows(view.rows)}</div>
          </>
        ) : (
          <div>{renderRows([...view.cross, ...view.rows])}</div>
        )}
      </div>
    </div>
  );
};

export default TaskSpine;
