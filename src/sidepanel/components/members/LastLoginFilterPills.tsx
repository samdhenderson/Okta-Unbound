/**
 * @module sidepanel/components/members/LastLoginFilterPills
 * @description The member filter panel's "Last login" section: a mode row and a window row of shared `FilterPill`s.
 *
 * Presentational and single-choice. The mode row offers **Any** (clears the
 * filter), **Signed in within**, **Not signed in within** and **Never signed
 * in**; the window row picks the look-back (1 mo to 2 yr). The two rows compose
 * one {@link LastLoginFilter}:
 *
 * - picking a window mode keeps the current window, or starts at 3 months when
 *   none is set;
 * - picking a window keeps the current window mode, or starts at **Signed in
 *   within** when the filter is clear or set to never.
 *
 * What each mode includes is decided in `lastLoginFilter.ts`, not here.
 */
import React from 'react';
import FilterPill from '../shared/FilterPill';
import {
  LAST_LOGIN_WINDOWS,
  type LastLoginFilter,
  type LastLoginWindow,
  type LastLoginWindowMode,
  WINDOW_LONG_LABEL,
  WINDOW_SHORT_LABEL,
} from './lastLoginFilter';

/** The window a mode pill starts at when no window has been picked yet. */
const DEFAULT_WINDOW: LastLoginWindow = '3m';

/** Props for {@link LastLoginFilterPills}. */
interface LastLoginFilterPillsProps {
  /** The active last-login filter, or `null` when none is applied. */
  value: LastLoginFilter | null;
  /** Apply a filter, replacing the current one, or clear it with `null`. */
  onChange: (filter: LastLoginFilter | null) => void;
}

/** Mode pill text, by mode. */
const MODE_LABEL: Record<LastLoginWindowMode, string> = {
  within: 'Signed in within',
  notWithin: 'Not signed in within',
};

/** Renders the last-login mode and window pills. */
const LastLoginFilterPills: React.FC<LastLoginFilterPillsProps> = ({ value, onChange }) => {
  const windowMode = value && value.mode !== 'never' ? value.mode : null;
  const activeWindow = value && value.mode !== 'never' ? value.window : null;
  const headingId = React.useId();

  return (
    <div role="group" aria-labelledby={headingId}>
      <div id={headingId} className="mb-1.5 text-xs font-medium text-neutral-600">
        Last login
      </div>
      <div className="space-y-(--sp-field)">
        <div className="flex flex-wrap gap-(--sp-inline)">
          <FilterPill active={value === null} onClick={() => onChange(null)}>
            Any
          </FilterPill>
          {(['within', 'notWithin'] as const).map((mode) => (
            <FilterPill
              key={mode}
              active={windowMode === mode}
              onClick={() => onChange({ mode, window: activeWindow ?? DEFAULT_WINDOW })}
            >
              {MODE_LABEL[mode]}
            </FilterPill>
          ))}
          <FilterPill active={value?.mode === 'never'} onClick={() => onChange({ mode: 'never' })}>
            Never signed in
          </FilterPill>
        </div>
        <div className="flex flex-wrap gap-(--sp-inline)">
          {LAST_LOGIN_WINDOWS.map((window) => (
            <FilterPill
              key={window}
              active={activeWindow === window}
              title={`${MODE_LABEL[windowMode ?? 'within']} ${WINDOW_LONG_LABEL[window]}`}
              onClick={() => onChange({ mode: windowMode ?? 'within', window })}
            >
              {WINDOW_SHORT_LABEL[window]}
            </FilterPill>
          ))}
        </div>
      </div>
    </div>
  );
};

export default LastLoginFilterPills;
