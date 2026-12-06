/**
 * @module guide/chapters/export
 * @description The Export chapter: turn what the panel knows into a CSV you can hand over.
 *
 * @remarks
 * - The show runs the tab's own rungs in four beats: the export cards land, a clause types
 *   itself into the Users filter and the first page's match count climbs under it, Department
 *   and Title tick on, and the preview rises in the columns that are left on. The stage stays at
 *   one height throughout; the picker gives way to the configure view the way the tab does.
 * - Four reader scenes follow: choose an export, scope it, pick the columns and read the rows,
 *   and send a set of groups here from the Groups tab. Every frame is a real leaf component fed
 *   the demo org, under the frame rule (`docs/guide.md`): nothing here, or anything it imports,
 *   reaches the API, storage, or `chrome`.
 * - Each frame holds what the tab holds at that spot and nothing more. The stage is the panel's
 *   canvas, so a frame adds no card, border or wash of its own: the export cards carry their own
 *   border because the picker gives them one, and the preview table carries its own because
 *   `ExportPreviewTable` draws it.
 * - The groups scene hands the shared `ActionBar` the descriptors `GroupsListActionBar` declares,
 *   because that strip is sticky by default and a stage does not scroll.
 * - The frames are poke-able: the column chips toggle and the preview follows them, Preview runs
 *   the rows again, and More opens the groups strip's tier. Download and both group exports go
 *   to a `noop`, so nothing here writes a file or leaves the page.
 * - Each scene ties its markers to its legend both ways: rest on a marked element and its
 *   sentence lights, rest on a sentence and its element gets a ring. The link is chapter-local
 *   (`useHotLink`, `HotTarget`, `hotRow`), built on the shell's `Marker` and `LegendItem`.
 *   Nothing moves: the dot stays put, the ring is a shadow, and the tint is a colour.
 *
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import { ActionBar, type ActionDescriptor } from '../../sidepanel/components/shared';
import EntityPicker from '../../sidepanel/components/export/EntityPicker';
import ExportContextBar from '../../sidepanel/components/export/ExportContextBar';
import FilterBuilder from '../../sidepanel/components/export/FilterBuilder';
import ExportFooter from '../../sidepanel/components/export/ExportFooter';
import ColumnPicker from '../../sidepanel/components/export/ColumnPicker';
import ExportPreviewTable from '../../sidepanel/components/export/ExportPreviewTable';
import { usersDescriptor } from '../../sidepanel/export/descriptors/users';
import { groupMembershipsDescriptor } from '../../sidepanel/export/descriptors/groupMemberships';
import { DEMO_ORIGIN } from '../../sidepanel/demo/org';
import {
  FILTER,
  SCOPE_DRAFT,
  defaultColumns,
  frameBuilder,
  groupContext,
  listedGroupCount,
  matchCount,
  matchingUsers,
  noop,
  pickedGroup,
  searchGroups,
  tickedGroups,
  userFields,
  usersFilter,
} from './export/exportFixtures';
import ShowStage from './export/ExportShow';
import HotTarget from './export/HotTarget';
import { hotRow, useHotLink } from './export/hotLink';

/**
 * The beats. Holds are multiples of `--dur-tell`: the cards are read in two,
 * the clause takes a little over eight to type and the count one more, the
 * two ticks three, and the preview is the still. The floor is the still's
 * measured height (filter, twelve chips, seven rows), so no beat moves the
 * frame; the cards sit high in it on beat 0, the way an empty tab does.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Export',
  minHeight: 840,
  beats: [
    {
      caption: 'The tab opens on every export it offers. A card says what one row holds.',
      hold: 2,
    },
    {
      caption:
        'Narrow Users with a condition. The line under it is what Okta receives, and the footer counts the match.',
      hold: 10,
    },
    {
      caption:
        'Tick Department and Title on. The line under Columns names every column that is on.',
      hold: 3,
    },
    { caption: 'Preview lays out the first rows in the columns you left on.' },
  ],
  render: (beat) => <ShowStage beat={beat} />,
};

const ExportChapter: React.FC = () => {
  const [enabled, setEnabled] = useState<Set<string>>(defaultColumns);
  /**
   * How many times the rows have been read. It starts at one because the tab
   * shows the preview from the moment a preview has run, and a frame that
   * showed a sentence in its place would be inventing a rung the panel has
   * not got. Keys the table, so clicking Preview reads them again.
   */
  const [previewRun, setPreviewRun] = useState(1);

  const choose = useHotLink();
  const scope = useHotLink();
  const run = useHotLink();
  const groups = useHotLink();

  const toggleColumn = (id: string) =>
    setEnabled((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const enabledColumns = usersDescriptor.columnCatalog.filter((column) => enabled.has(column.id));

  /**
   * The groups list strip, as `GroupsListActionBar` declares it with three
   * groups ticked: Export list holds the row because it acts on what you are
   * looking at, Compare joins the register between two and five, and Export
   * starts in the tier. `sticky={false}`, because a stage does not scroll.
   */
  const listActions: ActionDescriptor[] = [
    {
      id: 'export-list',
      label: 'Export list',
      icon: 'download',
      variant: 'primary',
      onClick: noop,
      title: 'Export the current groups list as CSV',
    },
  ];
  const selectionActions: ActionDescriptor[] = [
    {
      id: 'compare',
      label: 'Compare',
      icon: 'chart',
      onClick: noop,
      title: `Compare the ${tickedGroups.length} selected groups`,
    },
    {
      id: 'export-selection',
      label: 'Export',
      icon: 'download',
      onClick: noop,
      title: `Export the ${tickedGroups.length} selected groups`,
      priority: 'tier',
    },
  ];

  return (
    <ChapterPage id="export" show={SHOW}>
      <Scene
        title="Pick an Export"
        intro="Sooner or later someone asks for the list. The Export tab turns any answer the panel can give into a CSV, and it opens on everything it can export. A card carries the icon, the name, and one line saying what a row of that export holds."
        legend={[
          hotRow(
            choose,
            1,
            'Users reads the whole org, so there is nothing to pick first. A filter is the only thing that narrows it.',
          ),
          hotRow(
            choose,
            2,
            'Group Memberships has no rows until you name a group, so choosing it opens a group search before anything else.',
          ),
        ]}
      >
        {/* gap-3 is the picker's own `space-y-3`: two cards marked separately
            still sit at the distance one list would put them at. */}
        <div className="flex flex-col gap-3">
          <Marker n={1}>
            <HotTarget n={1} link={choose}>
              <EntityPicker descriptors={[usersDescriptor]} onSelect={noop} />
            </HotTarget>
          </Marker>
          <Marker n={2}>
            <HotTarget n={2} link={choose}>
              <EntityPicker descriptors={[groupMembershipsDescriptor]} onSelect={noop} />
            </HotTarget>
          </Marker>
        </div>
      </Scene>

      <Scene
        title="Scope"
        intro="An export of a whole list takes an optional filter. An export inside one group or app takes that group or app first. One of each is shown here."
        legend={[
          hotRow(
            scope,
            1,
            'Search the group by name and pick it. The rows are its members and nobody else.',
          ),
          hotRow(
            scope,
            2,
            <>
              Each condition is an attribute, a comparison and a value, and only the comparisons
              Okta documents for that attribute are offered. The line under them is exactly what is
              sent. The footer counts what Okta returns, {matchCount.count} rows here; if Okta
              rejects the filter, its own reason appears under the filter and Download turns off.
              Advanced holds the expression as text.
            </>,
          ),
        ]}
      >
        <div className="flex flex-col gap-(--sp-rung)">
          <Marker n={1}>
            <HotTarget n={1} link={scope}>
              <ExportContextBar
                label={groupContext?.label ?? 'Group'}
                placeholder={groupContext?.placeholder ?? 'Search groups by name'}
                search={searchGroups}
                onSelect={noop}
                initialSelected={pickedGroup}
              />
            </HotTarget>
          </Marker>
          <Marker n={2}>
            <HotTarget n={2} link={scope}>
              <div className="flex flex-col gap-(--sp-rung)">
                <FilterBuilder
                  {...frameBuilder}
                  param="search"
                  fields={userFields}
                  draft={SCOPE_DRAFT}
                  compiled={FILTER}
                  placeholder={usersFilter?.placeholder ?? ''}
                />
                <ExportFooter
                  block={null}
                  count={{ kind: 'counted', ...matchCount, raw: false }}
                  busy={false}
                  onPreview={noop}
                  onDownload={noop}
                  isActive={false}
                  sticky={false}
                />
              </div>
            </HotTarget>
          </Marker>
        </div>
      </Scene>

      <Scene
        title="Columns and Run"
        intro="Columns start closed, with one line naming the columns the file will hold. Open them and they are chips, grouped by where the value lives. Tick a chip and the preview under it redraws in the columns that are on."
        outro="Every cell is escaped on the way out, so a value that starts with an equals sign opens as text in a spreadsheet, not as a formula. The filename carries the export, the scope and the date, so the file explains itself after it has left your downloads folder. A row that Okta returned in a shape the panel does not recognise is counted as skipped, never silently dropped."
        legend={[
          hotRow(
            run,
            1,
            <>
              Identity chips read the user record. Profile chips read the profile, including any
              attribute your org added. The figure beside Columns is how many are on,{' '}
              {enabledColumns.length} right now.
            </>,
          ),
          hotRow(
            run,
            2,
            'The footer holds the count beside Preview and Download CSV. Preview reads the rows and lays out the first hundred; Download CSV writes every row it matched to a file. When either is off, the footer says why in its place.',
          ),
          hotRow(
            run,
            3,
            <>
              The line above the table says how many rows the file will hold: the {matchCount.count}{' '}
              the filter matched, in the columns you left on. An export that reaches the cap of
              50,000 rows says so here and stops there.
            </>,
          ),
        ]}
      >
        <div className="flex flex-col gap-(--sp-rung)">
          <Marker n={1} align="top">
            <HotTarget n={1} link={run}>
              <ColumnPicker
                catalog={usersDescriptor.columnCatalog}
                enabled={enabled}
                onToggle={toggleColumn}
              />
            </HotTarget>
          </Marker>
          <Marker n={2}>
            <HotTarget n={2} link={run}>
              <ExportFooter
                block={enabledColumns.length === 0 ? { code: 'no-columns' } : null}
                count={{ kind: 'counted', ...matchCount, raw: false }}
                busy={false}
                onPreview={() => setPreviewRun((n) => n + 1)}
                onDownload={noop}
                isActive={false}
                sticky={false}
              />
            </HotTarget>
          </Marker>
          <Marker n={3} align="top">
            <HotTarget n={3} link={run}>
              {/* Keyed on the run, so a second Preview reads the rows again
                  rather than leaving the table sitting still. */}
              <div key={previewRun} className="animate-rise-in">
                <ExportPreviewTable
                  columns={enabledColumns}
                  rows={matchingUsers}
                  fetched={matchingUsers.length}
                  dropped={0}
                  capped={false}
                  linkify={usersDescriptor.linkify}
                  oktaOrigin={DEMO_ORIGIN}
                />
              </div>
            </HotTarget>
          </Marker>
        </div>
      </Scene>

      <Scene
        title="Tab Exports"
        stageLabel="Groups, selection"
        intro={`Three of the ${listedGroupCount} groups on the list are ticked, so the strip has grown the verbs that act on them. Both open this tab rather than writing a file where you are, so a list's export has the same columns, preview and escaping as every other.`}
        legend={[
          hotRow(
            groups,
            1,
            <>
              Export list opens Groups scoped to the {listedGroupCount} groups the filter left on
              screen, and says so above the columns. Export, behind More, opens Selected Groups on
              the {tickedGroups.length} you ticked. Beside it, Selected Group Memberships, one row
              each, writes a row for every member of every ticked group, with the group named.
            </>,
          ),
        ]}
        minHeight={160}
      >
        <Marker n={1} align="top">
          <HotTarget n={1} link={groups}>
            <ActionBar
              ariaLabel="Actions for the groups list"
              sticky={false}
              actions={listActions}
              register={{
                ariaLabel: 'Selection actions for the groups list',
                actions: selectionActions,
              }}
            />
          </HotTarget>
        </Marker>
      </Scene>
    </ChapterPage>
  );
};

export default ExportChapter;
