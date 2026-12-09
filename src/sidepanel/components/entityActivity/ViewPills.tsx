/**
 * @module sidepanel/components/entityActivity/ViewPills
 * @description The row of views under the filter bar: three built-in lenses, then the views the
 * reader saved, then `+` to save the filters in force.
 *
 * @remarks
 * - A saved view's name is built from its filters at render time; nothing typed is stored. An
 *   id no event named prints truncated, in mono.
 * - A pill applies in one press; removing takes two (the pill's menu, then Remove).
 * - A refused save says why in the fewest words, from the store's code.
 *
 * @see docs/activity.md
 */
import React, { useId, useRef, useState } from 'react';
import { FilterPill, IconButton, Menu } from '../shared';
import Icon from '../shared/Icon';
import type { SaveRefusal, SavedView } from '../../activity/savedViewStore';
import {
  SAVE_REFUSAL_WORD,
  viewNameText,
  type BuiltInViewId,
  type ViewNamePart,
} from './activityFilterEdits';

const READS_AGAIN = '≤ 3 requests';

/** Props for {@link ViewPills}. */
export interface ViewPillsProps {
  builtIns: readonly { id: BuiltInViewId; label: string; rereads: boolean }[];
  saved: readonly SavedView[];
  /** The id of the pressed pill: a built-in's or a saved view's. */
  active: string | null;
  nameOf: (view: SavedView) => readonly ViewNamePart[];
  onApply: (view: SavedView | BuiltInViewId) => void;
  /** Present only when the filters in force match no view. */
  onSave?: () => void;
  /** The pill's menu, Remove. */
  onRemove: (id: string) => void;
  /** Why the last save was refused: the store's code. */
  refusal?: SaveRefusal | null;
}

const NamePieces: React.FC<{ parts: readonly ViewNamePart[] }> = ({ parts }) => (
  <>
    {parts.map((part, i) => (
      <React.Fragment key={`${i}:${part.text}`}>
        {i > 0 && ' · '}
        <span className={part.mono ? 'font-mono' : undefined}>{part.text}</span>
      </React.Fragment>
    ))}
  </>
);

/** The view pills. */
const ViewPills: React.FC<ViewPillsProps> = ({
  builtIns,
  saved,
  active,
  nameOf,
  onApply,
  onSave,
  onRemove,
  refusal = null,
}) => {
  const menuId = useId();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const menuView = saved.find((v) => v.id === menuFor) ?? null;
  const menuName = menuView ? viewNameText(nameOf(menuView)) : '';

  return (
    <div>
      <div
        role="group"
        aria-label="Views"
        className="flex items-center gap-(--sp-inline) overflow-x-auto whitespace-nowrap py-1"
      >
        {builtIns.map((view) => (
          <FilterPill
            key={view.id}
            active={active === view.id}
            onClick={() => onApply(view.id)}
            title={view.rereads ? READS_AGAIN : undefined}
          >
            <span className="inline-flex items-center gap-1">
              {view.label}
              {view.rereads && <Icon type="refresh" size="xs" />}
            </span>
          </FilterPill>
        ))}
        {saved.map((view) => {
          const parts = nameOf(view);
          const text = viewNameText(parts);
          return (
            <span key={view.id} className="inline-flex shrink-0 items-center">
              <FilterPill active={active === view.id} onClick={() => onApply(view)} title={text}>
                <span className="block max-w-44 truncate">
                  <NamePieces parts={parts} />
                </span>
              </FilterPill>
              <IconButton
                label={`Options for ${text}`}
                size="sm"
                hasPopup="menu"
                expanded={menuFor === view.id}
                controls={menuFor === view.id ? menuId : undefined}
                onClick={(e) => {
                  trigger.current = e.currentTarget;
                  setMenuFor(menuFor === view.id ? null : view.id);
                }}
              >
                <Icon type="chevron-down" size="xs" />
              </IconButton>
            </span>
          );
        })}
        {onSave && (
          <IconButton label="Save as view" size="sm" onClick={onSave}>
            <Icon type="plus" size="sm" />
          </IconButton>
        )}
      </div>
      {refusal && (
        <p role="alert" className="pb-1 text-xs text-danger-text">
          {SAVE_REFUSAL_WORD[refusal]}
        </p>
      )}
      {menuView && (
        <Menu
          id={menuId}
          open
          align="start"
          label={`Options for ${menuName}`}
          returnFocusTo={trigger}
          onClose={() => setMenuFor(null)}
          items={[{ id: 'remove', label: 'Remove', onSelect: () => onRemove(menuView.id) }]}
        />
      )}
    </div>
  );
};

export default ViewPills;
