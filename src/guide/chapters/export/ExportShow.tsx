/**
 * @module guide/chapters/export/ExportShow
 * @description The Export chapter's show stage: one component that renders each of the four beats.
 * @see docs/guide.md
 */
import React, { useEffect, useState } from 'react';
import Assemble from '../../show/Assemble';
import { motionAvailable, readDurToken } from '../../show/motion';
import { useTyped } from '../../show/useTyped';
import EntityPicker from '../../../sidepanel/components/export/EntityPicker';
import FilterBuilder from '../../../sidepanel/components/export/FilterBuilder';
import ExportFooter from '../../../sidepanel/components/export/ExportFooter';
import { compileDraft, type FilterDraft } from '../../../sidepanel/export/filter/compile';
import ColumnPicker from '../../../sidepanel/components/export/ColumnPicker';
import ExportPreviewTable from '../../../sidepanel/components/export/ExportPreviewTable';
import { usersDescriptor } from '../../../sidepanel/export/descriptors/users';
import { groupMembershipsDescriptor } from '../../../sidepanel/export/descriptors/groupMemberships';
import { demoUsers } from '../../../sidepanel/demo/users';
import { DEMO_ORIGIN } from '../../../sidepanel/demo/org';
import { useCountUp } from '../../../sidepanel/hooks/useCountUp';
import { useReducedMotion } from '../../../sidepanel/hooks/useReducedMotion';
import { defaultColumns, frameBuilder, noop, userFields, usersFilter } from './exportFixtures';

/** The value the show types into its one condition, Department is …. */
const SHOW_VALUE = 'Legal';

/** The rows that clause matches in the demo org, so the count and the preview agree. */
const showMatches = demoUsers.filter((u) => u.profile.department === 'Legal');

/** The two chips the show ticks on, in the order they tick. */
const TICKED_COLUMNS = ['department', 'title'] as const;

/** The export cards inside the picker's list. */
const CARD_PIECES = 'li';

/**
 * Which of the two chips are on for a beat. Before beat 2, neither. On beat 2
 * Department ticks at once and Title one tell later, so the reader sees two
 * clicks, not one; every no-motion path ticks both at once.
 */
function useTickedColumns(beat: number): Set<string> {
  const reduced = useReducedMotion();
  const ticking = beat >= 2;
  const animates = !reduced && motionAvailable();
  const [secondOn, setSecondOn] = useState(false);

  useEffect(() => {
    if (!ticking || !animates) return;
    const id = window.setTimeout(() => setSecondOn(true), readDurToken('--dur-tell'));
    return () => window.clearTimeout(id);
  }, [ticking, animates]);

  const enabled = new Set(defaultColumns);
  if (ticking) {
    enabled.add(TICKED_COLUMNS[0]);
    if (secondOn || !animates) enabled.add(TICKED_COLUMNS[1]);
  }
  return enabled;
}

/**
 * The stage for every beat. Beat 0 is the picker, its cards landing one at a
 * time. Beat 1 is the configure view: a Department condition types its value
 * into the real builder, the compiled line follows each character, the footer
 * says Counting until the last one, then the match count climbs from nothing.
 * Beat 2 ticks Department and Title on (the closed Columns summary names them).
 * Beat 3 rises the preview under them, in the columns that are on.
 *
 * The rungs are stacked at `--sp-rung`, the gap the tab stacks them at, so the
 * spacing a reader sees here is the spacing the panel ships.
 */
const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  const typed = useTyped(SHOW_VALUE, beat >= 1);
  const typedOut = typed.length === SHOW_VALUE.length;
  const draft: FilterDraft = {
    join: 'and',
    conditions: [{ id: 'department', path: 'profile.department', op: 'eq', value: typed }],
  };
  const compiled = compileDraft(userFields, draft, new Date(0));
  const counted = useCountUp(typedOut ? showMatches.length : 0).value;
  const enabled = useTickedColumns(beat);
  const columns = usersDescriptor.columnCatalog.filter((column) => enabled.has(column.id));

  if (beat === 0) {
    return (
      <Assemble selector={CARD_PIECES}>
        <EntityPicker descriptors={[usersDescriptor, groupMembershipsDescriptor]} onSelect={noop} />
      </Assemble>
    );
  }

  return (
    <div className="flex flex-col gap-(--sp-rung)">
      <Assemble className="flex flex-col gap-(--sp-rung)">
        <FilterBuilder
          {...frameBuilder}
          param="search"
          fields={userFields}
          draft={draft}
          issues={compiled.issues}
          compiled={compiled.expression}
          placeholder={usersFilter?.placeholder ?? ''}
        />
        <ColumnPicker catalog={usersDescriptor.columnCatalog} enabled={enabled} onToggle={noop} />
      </Assemble>
      <ExportFooter
        block={null}
        count={
          counted > 0
            ? { kind: 'counted', count: counted, hasMore: false, raw: false }
            : { kind: 'checking' }
        }
        busy={false}
        onPreview={noop}
        onDownload={noop}
        isActive={false}
        sticky={false}
      />
      {beat >= 3 ? (
        <div className="animate-rise-in">
          <ExportPreviewTable
            columns={columns}
            rows={showMatches}
            fetched={showMatches.length}
            dropped={0}
            capped={false}
            linkify={usersDescriptor.linkify}
            oktaOrigin={DEMO_ORIGIN}
          />
        </div>
      ) : null}
    </div>
  );
};

export default ShowStage;
