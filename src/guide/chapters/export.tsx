/**
 * @module guide/chapters/export
 * @description The Export chapter: turn what the panel knows into a CSV you can hand over.
 *
 * The show runs the tab's own rungs in four beats: the export cards land, a
 * clause types itself into the Users filter and the first page's match count
 * climbs under it, Department and Title tick on, and the preview rises in the
 * columns that are left on. The stage stays at one height throughout; the
 * picker gives way to the configure view the way the tab does.
 *
 * Four reader scenes follow: choose an export, scope it, pick the columns and
 * read the rows, and export a set of groups straight from the Groups tab. Every
 * frame is a real leaf component fed the demo org, under the frame rule
 * (`docs/guide.md`): nothing here, or anything it imports, reaches the API,
 * storage, or `chrome`.
 *
 * Each frame holds what the tab holds at that spot and nothing more. The stage
 * is the panel's canvas, so a frame adds no card, border or wash of its own: the
 * export cards carry their own border because the picker gives them one, and the
 * preview table carries its own because `ExportPreviewTable` draws it. The
 * groups scene hands the shared `ActionBar` the descriptors
 * `GroupsListActionBar` declares, the way the Groups chapters do, because that
 * strip is sticky by default and a stage does not scroll.
 *
 * The frames are poke-able: the column chips toggle and the preview follows
 * them, Preview runs the rows again, and More opens the tier the groups modal
 * hangs off. Download goes to a `noop`, and the modal has no Okta tab, so
 * nothing here writes a file.
 *
 * Each scene ties its markers to its legend the other way round too: rest on a
 * marked element and its sentence lights, rest on a sentence and its element
 * gets a ring. The link is chapter-local (`useHotLink`, `HotTarget`, `hotRow`),
 * built on the shell's `Marker` and `LegendItem` as they are: the sentence is a
 * `ReactNode`, so it can carry its own handlers, and the target wraps the
 * element inside the marker. Nothing moves: the dot stays put, the ring is a
 * shadow, and the tint is a colour.
 */
import React, { useEffect, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker, type LegendItem } from '../shell/Callout';
import Assemble from '../show/Assemble';
import { motionAvailable, readDurToken } from '../show/motion';
import { useTyped } from '../show/useTyped';
import { ActionBar, Button, type ActionDescriptor } from '../../sidepanel/components/shared';
import EntityPicker from '../../sidepanel/components/export/EntityPicker';
import ExportContextBar from '../../sidepanel/components/export/ExportContextBar';
import ExportFilterBox from '../../sidepanel/components/export/ExportFilterBox';
import ColumnPicker from '../../sidepanel/components/export/ColumnPicker';
import ExportPreviewTable from '../../sidepanel/components/export/ExportPreviewTable';
import GroupExportModal from '../../sidepanel/components/groups/GroupExportModal';
import { toGroupSummary } from '../../sidepanel/components/groups/groupSummary';
import { usersDescriptor } from '../../sidepanel/export/descriptors/users';
import { groupMembershipsDescriptor } from '../../sidepanel/export/descriptors/groupMemberships';
import type { EntityContextOption } from '../../sidepanel/export/types';
import type { GroupSummary } from '../../shared/types';
import { demoUsers } from '../../sidepanel/demo/users';
import { DEMO_HERO_GROUP_ID, currentGroups } from '../../sidepanel/demo/snapshot';
import { DEMO_ORIGIN } from '../../sidepanel/demo/org';
import { useCountUp } from '../../sidepanel/hooks/useCountUp';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';

/** The Users descriptor's filter box copy, narrowed off the union it lives in. */
const usersFilter = usersDescriptor.filter.kind === 'none' ? null : usersDescriptor.filter;

/** The Group Memberships picker copy, narrowed the same way. */
const groupContext =
  groupMembershipsDescriptor.context.kind === 'search-to-select'
    ? groupMembershipsDescriptor.context
    : null;

/** The filter the Users scene types: a small department, so the preview fits a frame. */
const FILTER = 'status eq "ACTIVE" and profile.department eq "Legal"';

/** The rows that filter matches in the demo org, so the count and the preview agree. */
const matchingUsers = demoUsers.filter(
  (u) => u.status === 'ACTIVE' && u.profile.department === 'Legal',
);

/** The whole-org Users walk pages 200 at a time; the first page holds the whole match. */
const matchCount = {
  count: matchingUsers.length,
  hasMore: matchingUsers.length > Number(usersDescriptor.defaultQuery.limit),
};

/** Demo groups as the context picker offers them: name first, type underneath. */
const groupOptions: EntityContextOption[] = currentGroups().map((group) => ({
  id: group.id,
  label: group.profile?.name ?? group.id,
  sublabel: group.type,
}));

/** The group the scope scene has already picked: the demo org's hero group. */
const pickedGroup = groupOptions.find((option) => option.id === DEMO_HERO_GROUP_ID) ?? null;

/** A local type-ahead over the demo groups. Nothing is fetched. */
const searchGroups = (query: string): Promise<EntityContextOption[]> => {
  const needle = query.trim().toLowerCase();
  return Promise.resolve(
    needle ? groupOptions.filter((option) => option.label.toLowerCase().includes(needle)) : [],
  );
};

/** Three groups ticked in the basket, for the Groups tab's export modal. */
const tickedGroups: GroupSummary[] = currentGroups()
  .filter((group) => group.type === 'OKTA_GROUP')
  .slice(0, 3)
  .map(toGroupSummary);

/** How many rows the groups list is showing behind the strip, from the same fixture. */
const listedGroupCount = currentGroups().length;

const defaultColumns = new Set(
  usersDescriptor.columnCatalog
    .filter((column) => column.defaultEnabled)
    .map((column) => column.id),
);

const noop = () => {};

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/** The filter the show types: one clause, so it lands inside the beat. */
const SHOW_FILTER = 'profile.department eq "Legal"';

/** The rows that clause matches in the demo org, so the count and the preview agree. */
const showMatches = demoUsers.filter((u) => u.profile.department === 'Legal');

/** The two chips the show ticks on, in the order they tick. */
const TICKED_COLUMNS = ['department', 'title'] as const;

/** The export cards inside the picker's list. */
const CARD_PIECES = '[role="button"]';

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
 * time. Beat 1 is the configure view: the clause types itself into the real
 * box, the count line says Checking until the last character, then the match
 * count climbs from nothing. Beat 2 ticks Department and Title on. Beat 3
 * rises the preview under them, in the columns that are on.
 *
 * The rungs are stacked at `--sp-rung`, the gap the tab stacks them at, so the
 * spacing a reader sees here is the spacing the panel ships.
 */
const ShowStage: React.FC<{ beat: number }> = ({ beat }) => {
  const typed = useTyped(SHOW_FILTER, beat >= 1);
  const typedOut = typed.length === SHOW_FILTER.length;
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
        <ExportFilterBox
          value={typed}
          onChange={noop}
          help={usersFilter?.help ?? ''}
          placeholder={usersFilter?.placeholder ?? ''}
          matchCount={counted > 0 ? { count: counted, hasMore: false } : null}
          matchCountLoading={counted === 0}
        />
        <ColumnPicker catalog={usersDescriptor.columnCatalog} enabled={enabled} onToggle={noop} />
      </Assemble>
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
        'Narrow Users with an Okta search expression. The first page is counted as you type.',
      hold: 10,
    },
    {
      caption: 'Tick Department and Title on. The figure beside Columns follows every chip.',
      hold: 3,
    },
    { caption: 'Preview lays out the first rows in the columns you left on.' },
  ],
  render: (beat) => <ShowStage beat={beat} />,
};

/** One scene's hover link: which marker number is under the pointer, if any. */
interface HotLink {
  hot: number | null;
  setHot: (n: number | null) => void;
}

/** One link per scene, so resting on marker 1 in one frame lights nothing in the next. */
function useHotLink(): HotLink {
  const [hot, setHot] = useState<number | null>(null);
  return { hot, setHot };
}

interface HotTargetProps {
  /** The marker number this element answers to. */
  n: number;
  link: HotLink;
  children: React.ReactNode;
}

/**
 * Wraps the element inside a `Marker`. While its legend row is under the
 * pointer, or it holds focus itself, it wears a soft ring. The ring is a box
 * shadow with an offset in the canvas colour, so it costs no layout and never
 * shifts what the marker points at.
 */
const HotTarget: React.FC<HotTargetProps> = ({ n, link, children }) => {
  const hot = link.hot === n;
  return (
    <div
      data-hot={hot ? 'true' : undefined}
      className={`rounded-md transition-shadow duration-(--dur-instant) ease-(--ease-standard) ${
        hot ? 'ring-2 ring-primary/40 ring-offset-2 ring-offset-canvas' : ''
      }`}
      onPointerEnter={() => link.setHot(n)}
      onPointerLeave={() => link.setHot(null)}
      onFocus={() => link.setHot(n)}
      onBlur={() => link.setHot(null)}
    >
      {children}
    </div>
  );
};

/**
 * A legend row that lights while its marked element is under the pointer, and
 * lights the element back when the pointer rests on the sentence. The tint
 * sits on the sentence span with negative margins, so a lit row is the same
 * height as a resting one.
 */
function hotRow(link: HotLink, n: number, text: React.ReactNode): LegendItem {
  const hot = link.hot === n;
  return {
    text: (
      <span
        data-hot={hot ? 'true' : undefined}
        className={`-mx-1.5 rounded px-1.5 py-0.5 box-decoration-clone transition-colors duration-(--dur-instant) ease-(--ease-standard) ${
          hot ? 'bg-primary-light' : ''
        }`}
        onPointerEnter={() => link.setHot(n)}
        onPointerLeave={() => link.setHot(null)}
      >
        {text}
      </span>
    ),
  };
}

const ExportChapter: React.FC = () => {
  const [enabled, setEnabled] = useState<Set<string>>(defaultColumns);
  /**
   * How many times the rows have been read. It starts at one because the tab
   * shows the preview from the moment a preview has run, and a frame that
   * showed a sentence in its place would be inventing a rung the panel has
   * not got. Keys the table, so clicking Preview reads them again.
   */
  const [previewRun, setPreviewRun] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);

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
      onClick: () => setModalOpen(true),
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
      onClick: () => setModalOpen(true),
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
        intro="A whole-org export takes an optional filter. A search-to-select export takes a parent entity first. One of each is shown here."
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
              Type an Okta search expression and it reaches Okta as you wrote it. The line under the
              box counted {matchCount.count} rows on the first page, so a typo reads No matches
              before you download.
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
              <ExportFilterBox
                value={FILTER}
                onChange={noop}
                help={usersFilter?.help ?? ''}
                placeholder={usersFilter?.placeholder ?? ''}
                matchCount={matchCount}
                matchCountLoading={false}
              />
            </HotTarget>
          </Marker>
        </div>
      </Scene>

      <Scene
        title="Columns and Run"
        intro="Columns are chips, grouped by where the value lives. Tick a chip and the preview under it redraws in the columns that are on."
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
            'Preview reads the rows and lays out the first hundred. Download CSV writes every row it matched to a file.',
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
              <div className="flex items-center gap-3">
                <Button variant="secondary" onClick={() => setPreviewRun((n) => n + 1)}>
                  Preview
                </Button>
                <Button variant="primary" icon="download" onClick={noop}>
                  Download CSV
                </Button>
              </div>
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
        intro={`Three of the ${listedGroupCount} groups on the list are ticked, so the strip has grown the verbs that act on them. Open More and click Export to open the same modal here, where Include member list adds a second CSV holding every member of every ticked group.`}
        legend={[
          hotRow(
            groups,
            1,
            <>
              Export list writes the {listedGroupCount} groups the filter left on screen. Export,
              behind More, writes only the {tickedGroups.length} you ticked.
            </>,
          ),
        ]}
        minHeight={modalOpen ? 760 : 160}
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
        <GroupExportModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          groups={tickedGroups}
          targetTabId={null}
          exportType="selection"
          onFetchMembers={() => Promise.resolve([])}
        />
      </Scene>
    </ChapterPage>
  );
};

export default ExportChapter;
