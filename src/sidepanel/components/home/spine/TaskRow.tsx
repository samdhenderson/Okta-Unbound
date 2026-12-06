/**
 * @module sidepanel/components/home/spine/TaskRow
 * @description One task in Home's list: a verb-led label over its second line.
 *
 * @remarks
 * - A `ListRow` with `frame="flush"`: one of several rows in Spine's body, divided by an inset
 *   rule.
 * - A row that can act is a button with a chevron. With no Okta tab (or no live session) it is
 *   plain text, so nothing on Home promises what cannot run.
 * - The label is one line whose subject name shortens first. The first row's **Start here**
 *   marker (only ever on a row without the subject's name, so it never takes the name's room)
 *   sits beside it without wrapping or growing the line, so a row with a one-line second line
 *   is one 56px unit, the spine's own, whatever the subject's name.
 * - The full label is the row's accessible name.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import ListRow from '../../shared/ListRow';
import Badge from '../../shared/Badge';
import Icon from '../../shared/Icon';
import type { TaskRowView } from './taskRegistry';

/** One shared measuring canvas, made on first use; absent where there is no canvas (jsdom). */
let measurer: CanvasRenderingContext2D | null | undefined;
const measuringContext = (): CanvasRenderingContext2D | null => {
  if (measurer === undefined) {
    measurer =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  return measurer;
};

/**
 * How narrow a shortened name may get before the words after it give way: about
 * eleven characters of the label's type, a first name and the start of a second.
 */
const NAME_FLOOR_PX = 96;

/**
 * A label that carries the subject's name, on one line.
 *
 * The name gives way first, and only when the room runs out; it keeps its
 * possessive ("Platf…’s"); once the name is down to its floor (only near the
 * 360px panel width) the words after it give way, and the verb before it only
 * when nothing is left after the name. CSS ellipsis cannot do this, because it
 * cuts at a glyph boundary and leaves the rest of the box empty, which opens a
 * gap beside the possessive. So the name is fitted here: the room left
 * by the words around it is worked out in the label's own font, the longest
 * prefix that fits with "…" and the possessive is shown, and the name's box is
 * set to exactly that width. Where nothing can be measured (no `ResizeObserver`
 * or canvas), the name is shown whole and the line clips.
 *
 * The parts are flex items, which assistive tech reads as separate blocks, so
 * the label is read once, whole, from a hidden copy.
 */
const SubjectLabel: React.FC<{ label: string; name: string; at: number }> = ({
  label,
  name,
  at,
}) => {
  const line = useRef<HTMLSpanElement>(null);
  const lead = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(name);
  const before = label.slice(0, at);
  const rest = label.slice(at + name.length);
  const possessive = rest.startsWith('’s') ? '’s' : '';
  const after = rest.slice(possessive.length);

  useLayoutEffect(() => {
    const el = line.current;
    const nameBox = box.current;
    const ctx = measuringContext();
    // Nothing to measure with: the name stays whole (keyed by label, so a new one
    // starts whole too).
    if (!el || !nameBox || !ctx || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const style = getComputedStyle(el);
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const width = (text: string) => ctx.measureText(text).width;
      const room = el.clientWidth - width(before);
      const whole = width(name + possessive);
      const free = room - width(after);
      // The name's share: all it needs if it fits; otherwise what the words around
      // it leave, but never less than its floor. Below the floor (near the 360px
      // panel width) the words around it give way instead, each to an ellipsis.
      const share = whole <= free ? whole : Math.max(free, Math.min(NAME_FLOOR_PX, whole));
      let text = name;
      if (whole > share + 0.5) {
        let lo = 0;
        let hi = name.length;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (width(`${name.slice(0, mid).trimEnd()}…${possessive}`) <= share + 0.5) lo = mid;
          else hi = mid - 1;
        }
        text = `${name.slice(0, lo).trimEnd()}…`;
      }
      const nameWidth = Math.ceil(width(text + possessive));
      nameBox.style.width = `${nameWidth}px`;
      // The words after the name take what is left and give way first; the verb
      // before it gives way only when nothing is left after the name.
      if (lead.current)
        lead.current.style.maxWidth = `${Math.max(0, el.clientWidth - nameWidth)}px`;
      setShown(text);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [name, possessive, before, after]);

  return (
    <>
      <span className="sr-only">{label}</span>
      <span ref={line} aria-hidden="true" className="flex min-w-0 flex-1 overflow-hidden">
        {before && (
          <span ref={lead} className="shrink-0 truncate whitespace-pre">
            {before}
          </span>
        )}
        <span ref={box} className="shrink-0 overflow-hidden whitespace-pre">
          <span data-subject-name="">{shown}</span>
          {possessive}
        </span>
        {after && <span className="min-w-0 truncate whitespace-pre">{after}</span>}
      </span>
    </>
  );
};

/** The label on one line; with the subject's name in it, see {@link SubjectLabel}. */
function labelLine(label: string, name: string | null | undefined): React.ReactNode {
  const at = name ? label.indexOf(name) : -1;
  if (!name || at === -1) return <span className="min-w-0 truncate">{label}</span>;
  return <SubjectLabel key={label} label={label} name={name} at={at} />;
}

/** Props for {@link TaskRow}. */
export interface TaskRowProps {
  /** The row's words. */
  row: TaskRowView;
  /** The subject's name, when its label carries it: the part that gives way first. */
  name?: string | null;
  /** Mark it as where a newcomer starts. */
  start?: boolean;
  /** Act on a press; omitted, the row is plain text. */
  onPress?: (row: TaskRowView) => void;
  /** The row element, so a chooser or the Ask card can hand focus back to it. */
  rowRef?: React.Ref<HTMLElement>;
  /** Set while a chooser this row opened is showing below it. */
  expanded?: boolean;
  /** The chooser's id, while it is showing. */
  controls?: string;
}

/**
 * Render one task row.
 *
 * @param props - See {@link TaskRowProps}.
 */
const TaskRow: React.FC<TaskRowProps> = ({
  row,
  name,
  start = false,
  onPress,
  rowRef,
  expanded,
  controls,
}) => {
  const opensChooser = row.action.kind === 'choose';
  return (
    <ListRow
      as={onPress ? 'button' : 'div'}
      frame="flush"
      density="compact"
      onClick={onPress ? () => onPress(row) : undefined}
      elementRef={rowRef}
      ariaExpanded={onPress && opensChooser ? (expanded ?? false) : undefined}
      ariaControls={onPress && expanded ? controls : undefined}
      ariaHasPopup={onPress && opensChooser ? 'dialog' : undefined}
      className="flex min-h-14 items-center gap-3"
      dataAttributes={{ 'data-task': row.id }}
    >
      <span className="min-w-0 flex-1">
        {/* One line, always, so the marker never wraps and a subject name of any
            length adds no height. A long subject name gives way first — it
            ellipsizes, read whole in the chip's panel — so the verb and what it
            acts on stay visible. The full label is the row's accessible name. */}
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-neutral-900">
          {labelLine(row.label, name)}
          {start && (
            <Badge variant="primary" className="-my-px shrink-0">
              Start here
            </Badge>
          )}
        </span>
        <span className="block text-xs text-neutral-600">{row.detail}</span>
      </span>
      {onPress && <Icon type="chevron-right" size="sm" className="shrink-0 text-neutral-500" />}
    </ListRow>
  );
};

export default TaskRow;
