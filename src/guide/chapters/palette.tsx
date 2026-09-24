/**
 * @module guide/chapters/palette
 * @description The Command palette chapter: get anywhere in two keystrokes.
 *
 * The show opens on the panel as a reader leaves it, Home under the rail with
 * the org snapshot already read. The real `TabJumpPalette` then opens over it,
 * the spinner sits in its field while the org is searched, and the rows land
 * under their headings one at a time. The palette stays mounted across the
 * beats, so its own entrance is the one the panel plays; only its props change.
 *
 * The rail is the panel's own strip, edge to edge under the stage's title bar
 * the way it sits under `ContextBar`, and the snapshot card is the card the
 * panel puts on the canvas. Nothing here adds a box the panel does not have.
 *
 * Two reader scenes follow, both the real `TabJumpPalette` held open inside the
 * frame: once as it looks the moment it opens (sections and the two commands),
 * and once mid-search with rows from the org grouped under their kind. Each
 * frame is a real leaf component fed fixtures, under the frame rule
 * (`docs/guide.md`): nothing here, or anything it imports, reaches the API,
 * storage, or `chrome`.
 *
 * The palette is a modal, so it covers the whole stage, gutter included, and a
 * `Marker` wrapped around it would be painted over; the things each legend row
 * describes live inside the palette, where a chapter cannot wrap them. So this
 * chapter paints its own numbered dots, from a stylesheet scoped to it: each
 * legend row names a spot on the frame by selector, and the dot lands in the
 * modal panel's left padding beside that spot, the way `Marker` lands in the
 * stage gutter. The same ties light both ways: rest on a legend row, or hover
 * or Tab to the thing it describes, and both ends light. The tie is pure CSS
 * (`:has()`), and it only ever paints an outline or a tint. Nothing moves.
 *
 * The second frame is poke-able: typing drives a scene-local stand-in for the
 * org search, so a reader sees the spinner sit in the field while the rows
 * they already have stay put.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import Assemble from '../show/Assemble';
import TabNavigation from '../../sidepanel/components/TabNavigation';
import TabJumpPalette, {
  type CommandRow,
  type SectionMeta,
} from '../../sidepanel/components/TabJumpPalette';
import OrgSnapshotCard from '../../sidepanel/components/home/OrgSnapshotCard';
import {
  buildBox,
  buildFigure,
  buildSubCount,
  type FigureSource,
} from '../../sidepanel/components/home/orgFigures';
import type { JumpKind, JumpMode, JumpResult } from '../../sidepanel/hooks/useJumpResolver';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { TAB_DEFS } from '../../sidepanel/tabs';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../sidepanel/demo/users';
import {
  DEMO_HERO_GROUP_ID,
  currentGroups,
  currentGroupsById,
  demoApps,
  demoRules,
} from '../../sidepanel/demo/snapshot';
import { DEMO_ORIGIN } from '../../sidepanel/demo/org';

const noop = () => {};

/** The demo org's hero group: Engineering. */
const engineering = currentGroupsById().get(DEMO_HERO_GROUP_ID)!;
/** The rule that feeds it. */
const engineeringRule = demoRules.find((rule) =>
  rule.actions?.assignUserToGroups?.groupIds.includes(DEMO_HERO_GROUP_ID),
)!;
/** The org's first app. */
const salesforce = demoApps[0];
/** The demo org's hero engineer. */
const amara = demoUsersById.get(DEMO_COMPARISON_PAIR.left)!;

/**
 * What typing "eng" turns up: one row of each kind, in the order the palette
 * lists its sections. Every id is the demo org's, so the guide and the reel
 * show the same rows.
 */
const searchHits: JumpResult[] = [
  {
    kind: 'group',
    id: engineering.id,
    name: engineering.profile?.name ?? engineering.id,
    secondary: engineering.profile?.description,
  },
  {
    kind: 'app',
    id: salesforce.id,
    name: salesforce.label ?? salesforce.id,
    appName: salesforce.name,
  },
  { kind: 'rule', id: engineeringRule.id, name: engineeringRule.name, secondary: 'Active' },
  {
    kind: 'user',
    id: amara.id,
    name: `${amara.profile.firstName} ${amara.profile.lastName}`,
    secondary: amara.profile.email,
  },
];

/**
 * Where each section's rows came from. Groups, apps and rules are read from the
 * local snapshot at no cost; people are never in it, so that search goes to Okta.
 */
const sectionMeta: Partial<Record<JumpKind, SectionMeta>> = {
  group: { fromSnapshot: true, complete: true },
  app: { fromSnapshot: true, complete: true },
  rule: { fromSnapshot: true, complete: true },
  user: { fromSnapshot: false, complete: true },
};

/**
 * The two commands the panel hands the palette (`CommandPalette`), same labels
 * and same glyphs. A frame without them would be a palette the panel never
 * shows. Both verbs go nowhere here: a frame is read, not run.
 */
const commands: ReadonlyArray<CommandRow> = [
  { id: 'open-guide', label: 'Open the user guide', icon: 'book', run: noop },
  { id: 'show-welcome', label: 'Show the welcome screen again', icon: 'sparkles', run: noop },
];

const reachable = () => true;

/** The palette's own floor for an org search. Mirrors `JUMP_SEARCH_MIN_CHARS`. */
const SEARCH_MIN_CHARS = 3;

/* ------------------------------------------------------------------------ */
/* The panel the palette opens over                                          */
/* ------------------------------------------------------------------------ */

/** A collection the snapshot finished walking twenty minutes ago. */
const READ_AT = Date.now() - 20 * 60 * 1000;
const walked = (count: number): FigureSource => ({
  isReading: false,
  complete: true,
  lastFullWalkAt: READ_AT,
  count,
  error: null,
});

const groups = currentGroups();
const ruleTargets = new Set(
  demoRules.flatMap((rule) => rule.actions?.assignUserToGroups?.groupIds ?? []),
);
const emptyUnfilled = groups.filter(
  (group) => (group._embedded?.stats?.usersCount ?? 0) === 0 && !ruleTargets.has(group.id),
).length;
const paused = demoRules.filter((rule) => rule.status === 'INACTIVE').length;

const groupsNamed = { source: walked(groups.length), noun: 'groups' };
const rulesNamed = { source: walked(demoRules.length), noun: 'group rules' };

/**
 * Home as a reader leaves it: the org snapshot, read twenty minutes ago,
 * through the same builders the panel uses. Nothing counts up here. The card
 * is not arriving, it is what was already on screen when you reached for the
 * chord, and a figure ticking under the palette would pull the eye off it.
 */
const HOME_BOXES = [
  buildBox(buildFigure('groups', 'Groups', 'users', groupsNamed.source), 'groups', 'groups', [
    buildSubCount({
      key: 'groups-empty-unfilled',
      label: 'Groups with no members that no rule fills',
      icon: 'users',
      counted: groupsNamed,
      gates: [rulesNamed],
      count: emptyUnfilled,
      request: { tab: 'groups', view: 'empty-no-rules' },
    }),
  ]),
  buildBox(buildFigure('rules', 'Group rules', 'bolt', rulesNamed.source), 'rules', 'group rules', [
    buildSubCount({
      key: 'rules-paused',
      label: 'Group rules paused',
      icon: 'pause',
      counted: rulesNamed,
      count: paused,
      request: { tab: 'rules', view: 'paused' },
    }),
  ]),
];

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * The pieces that arrive when the org answers: each entity heading (the list
 * item with no control and a provenance mark beside its name) and each entity
 * row (the one whose control carries a name of its own). The section rows and
 * the Commands heading are already on screen and stay put.
 */
const RESULT_PIECES = 'ul > li:not(:has(button, a)):has(> span), ul > li:has(> [aria-label])';

/** Which of the palette's poses each beat holds. */
const showMode = (beat: number): JumpMode => {
  if (beat >= 3) return 'results';
  if (beat === 2) return 'searching';
  return 'idle';
};

/**
 * The panel, then the palette over it from the second beat. The palette's field
 * is its own (the query is not a prop), so the search beat shows the spinner in
 * the field rather than the letters that summoned it, and the caption says the
 * spinner rather than the letters. The frame's floor is the height the finished
 * palette needs: every section, the two commands, then a row of each kind under
 * its heading.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Command palette',
  minHeight: 1120,
  beats: [
    { caption: 'You are on Home. Press Command K, or Ctrl K off a Mac.', hold: 3 },
    { caption: 'It opens over Home without leaving it, every section listed.', hold: 3 },
    { caption: 'The field spins while your org is searched. The sections never wait.', hold: 3 },
    { caption: 'Rows from your org, under their kind, each heading saying where it came from.' },
  ],
  render: (beat) => (
    <div className="flex flex-col gap-3">
      {/* The rail spans the panel and carries the one rule that closes it, so it
          spans the frame too: the negative margins cancel the lit stage's own
          padding (`px-3 py-3` in `Stage`). A box around it would be chrome the
          panel does not have. */}
      <div className="-mx-3 -mt-3">
        <TabNavigation
          activeTab="home"
          onTabChange={noop}
          onOpenCommandPalette={noop}
          shortcutPlatform="apple"
        />
      </div>
      <OrgSnapshotCard
        boxes={HOME_BOXES}
        readAt={READ_AT}
        isRefreshing={false}
        onRefresh={noop}
        canRefresh
        onOpenTab={noop}
        onOpenListView={noop}
      />
      <Assemble selector={RESULT_PIECES}>
        <TabJumpPalette
          isOpen={beat >= 1}
          onClose={noop}
          activeTab="home"
          onSelect={noop}
          onEntityQueryChange={noop}
          entityMode={showMode(beat)}
          entityResults={beat >= 3 ? searchHits : []}
          sectionMeta={sectionMeta}
          commands={commands}
          canReach={reachable}
          onEntitySelect={noop}
          oktaOrigin={DEMO_ORIGIN}
          entityMinChars={SEARCH_MIN_CHARS}
        />
      </Assemble>
    </div>
  ),
};

/* ------------------------------------------------------------------------ */
/* The reader scenes                                                         */
/* ------------------------------------------------------------------------ */

/**
 * How long the stand-in search holds the spinner: `--dur-tell`, read from the
 * page's motion scale so the beat stays in step with the panel's own
 * "deliberately noticeable" duration. Nothing when the scale is absent (jsdom),
 * when Storybook has motion off, or when the reader asked for less motion, so
 * every no lands the rows at once.
 */
function searchBeatMs(reduced: boolean): number {
  if (reduced || typeof document === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return 0;
  }
  if (document.querySelector('[data-motion="off"]')) return 0;
  const raw = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--dur-tell')
    .trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 0;
  return raw.endsWith('ms') ? value : value * 1000;
}

/**
 * The second frame: the palette mid-search, with a stand-in for the resolver.
 * Fewer than three characters and the org rows step aside, the way they do in
 * the panel; three or more and the spinner sits in the field for a beat while
 * the rows you already have stay put. The rows are the same four whatever you
 * type: this is a frame, not a search.
 */
const SearchingPalette: React.FC = () => {
  const reduced = useReducedMotion();
  const [mode, setMode] = useState<JumpMode>('results');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleQuery = useCallback(
    (query: string) => {
      window.clearTimeout(timer.current);
      if (query.trim().length < SEARCH_MIN_CHARS) {
        setMode('idle');
        return;
      }
      const beat = searchBeatMs(reduced);
      if (beat === 0) {
        setMode('results');
        return;
      }
      setMode('searching');
      timer.current = window.setTimeout(() => setMode('results'), beat);
    },
    [reduced],
  );

  return (
    <TabJumpPalette
      isOpen
      onClose={noop}
      activeTab="home"
      onSelect={noop}
      onEntityQueryChange={handleQuery}
      entityMode={mode}
      entityResults={searchHits}
      sectionMeta={sectionMeta}
      commands={commands}
      canReach={reachable}
      onEntitySelect={noop}
      oktaOrigin={DEMO_ORIGIN}
      entityMinChars={SEARCH_MIN_CHARS}
    />
  );
};

/**
 * One tie between a legend row and a spot on the frame. `hint` names the row
 * (its text is wrapped in `<Hint name>`); `targets` are selectors, relative to
 * the scene, for what the row describes; `dot` is the element that carries the
 * row's number, beside which the dot is painted; `on` is a list of conditions
 * on the scene that hold while the reader is on the target, by pointer or by
 * keyboard (default: the target is hovered, or it or something inside it holds
 * visible focus); `when` is an extra condition on the scene, for a target that
 * only holds in one state of the palette.
 *
 * `:has()` never nests, in CSS or here: a selector that does is dropped whole
 * by the browser, and the tie it belonged to never lights. `on` exists so a
 * target that needs `:has()` to name itself can state its condition another way.
 */
interface LegendTie {
  hint: string;
  targets: ReadonlyArray<string>;
  dot: string;
  on?: ReadonlyArray<string>;
  when?: string;
}

/**
 * Row positions in the unfiltered list, which runs: one row per section, then
 * the Commands heading, then one row per command. Derived from `TAB_DEFS` and
 * the commands above, so a section moving in or out of the rail, or a third
 * command, moves the ties with it.
 */
const rowAt = (position: number) => `ul > li:nth-child(${position})`;
const railHiddenRows = TAB_DEFS.map((def, index) => (def.railHidden ? index + 1 : null))
  .filter((position): position is number => position !== null)
  .map(rowAt);
const commandsHeading = rowAt(TAB_DEFS.length + 1);
const commandRows = commands.map((_, index) => rowAt(TAB_DEFS.length + 2 + index));

/** Positions only hold while nothing is typed: a filtered list renumbers. */
const UNFILTERED = ':has(input[type="search"]:placeholder-shown)';

/** The first frame: the palette as it opens. */
const OPEN_TIES: ReadonlyArray<LegendTie> = [
  {
    hint: 'current',
    targets: ['[aria-current="page"]'],
    dot: 'ul > li:has(> [aria-current="page"])',
  },
  {
    hint: 'hidden',
    targets: railHiddenRows,
    // Every row without a rail seat carries the number: the sentence is about all of them.
    dot: railHiddenRows.join(', '),
    when: UNFILTERED,
  },
  {
    hint: 'commands',
    targets: commandRows,
    dot: commandsHeading,
    when: UNFILTERED,
  },
  // The key line takes no focus, and its shape needs `:has()`, so being on it
  // is stated as: a paragraph in the dialog is hovered, and it holds a key.
  {
    hint: 'keys',
    targets: ['[role="dialog"] p:has(kbd)'],
    dot: '[role="dialog"] p:has(kbd)',
    on: [':has([role="dialog"] p:hover kbd)'],
  },
];

/** The second frame: the palette mid-search. */
const SEARCH_TIES: ReadonlyArray<LegendTie> = [
  // An entity heading is the list item with no control that carries a provenance
  // mark beside its name, which is the one `span` a list item holds directly.
  // Every one of them lights; the first carries the number. A heading takes no
  // focus, so being on one is stated as: a list item with a mark is hovered.
  {
    hint: 'source',
    targets: ['ul > li:not(:has(button, a)):has(> span)'],
    dot: 'ul > li:nth-child(1 of :not(:has(button, a)):has(> span))',
    on: [':has(ul > li:hover > span)'],
  },
  // The trailing mark on an entity row: the last span in a labelled control.
  // Every mark lights; the first entity row carries the number. The mark itself
  // takes no focus, so being on its row's control counts as being on it.
  {
    hint: 'edge',
    targets: ['ul > li > [aria-label] > span:last-of-type'],
    dot: 'ul > li:nth-child(1 of :has(> [aria-label]))',
    on: [':has(ul > li > [aria-label]:is(:hover, :focus-visible))'],
  },
  // The palette gives the field the caret as it opens, so this tie is live from
  // the first paint and stays live while the reader types: the sentence is about
  // what happens in the field, and lighting it while the spinner sits there is
  // the point. Tab away and it lets go.
  {
    hint: 'field',
    targets: ['[role="dialog"] input[type="search"]'],
    dot: '[role="dialog"] div:has(> input[type="search"])',
  },
];

const SCENE = '.guide-palette-scene';
const LEGEND_ROW = '.guide-legend > li';

/**
 * The numbered dot, set the way `Marker` sets its own: the same size, colour,
 * type and shadow, so a reader cannot tell this chapter's dots from any other
 * chapter's. It sits in the modal panel's left padding (`px-6` on the body),
 * clear of the row it numbers, and takes no space, so nothing in the palette
 * moves to make room for it.
 */
const DOT_STYLE = [
  'position: absolute',
  'left: calc(var(--spacing) * -5.5)',
  'top: 50%',
  'translate: 0 -50%',
  'z-index: 10',
  'display: flex',
  'align-items: center',
  'justify-content: center',
  'width: calc(var(--spacing) * 5)',
  'height: calc(var(--spacing) * 5)',
  'border-radius: 9999px',
  'background-color: var(--color-primary)',
  'color: var(--color-white)',
  'font-size: 11px',
  'font-weight: 600',
  'line-height: 1',
  'box-shadow: var(--shadow-dock)',
  'pointer-events: none',
].join(';\n  ');

/**
 * The rules for one scene's ties. A tie is live while the reader rests on its
 * legend row, or on its target, or has tabbed into its target (`:focus-visible`,
 * so a mouse click does not pin a row lit). Live, the target takes an outline,
 * the legend row a tint, and the dot a halo; the dot and its number are always
 * painted. Rows are numbered in legend order: row one is dot one.
 */
function tieRules(scene: string, ties: ReadonlyArray<LegendTie>): string {
  const root = `${SCENE}[data-scene="${scene}"]`;
  return ties
    .flatMap(({ hint, targets, dot, on, when = '' }, index) => {
      const n = index + 1;
      const row = `[data-guide-hint="${hint}"]`;
      const onTarget =
        on ??
        targets.map(
          (target) => `:has(${target}:hover, ${target}:focus-visible, ${target} :focus-visible)`,
        );
      const live = `${root}${when}:is(${[`:has(${LEGEND_ROW}:hover ${row})`, ...onTarget].join(', ')})`;
      const outlined = targets.map((target) => `${live} ${target}`).join(',\n');
      return [
        `${root}${when} :is(${dot}) {\n  position: relative;\n}`,
        `${root}${when} :is(${dot})::before {\n  content: "${n}";\n  ${DOT_STYLE};\n}`,
        `${outlined} {\n  outline: 2px solid var(--color-primary);\n  outline-offset: 2px;\n  border-radius: var(--radius-md, 0.375rem);\n}`,
        `${live} ${LEGEND_ROW}:has(${row}) {\n  background-color: var(--color-primary-light);\n  box-shadow: 0 0 0 6px var(--color-primary-light);\n}`,
        `${live} :is(${dot})::before {\n  box-shadow: 0 0 0 4px var(--color-primary-light);\n}`,
      ];
    })
    .join('\n');
}

/**
 * The chapter's own stylesheet: the legend ties and dots above, plus the
 * lead-in on a legend row so its tint arrives on the panel's colour beat, and
 * the tint on the row you are resting on, so both ends of a tie light whichever
 * end you pick. The tint is a background and a spread shadow, never padding, so
 * the text never moves; the frame side is an outline, for the same reason. Both
 * collapse under reduced motion through the blanket rule in `tailwind.css`.
 */
const TIE_STYLES = [
  `${SCENE} ${LEGEND_ROW} {\n  border-radius: var(--radius-md, 0.375rem);\n  transition:\n    background-color var(--dur-instant) var(--ease-standard),\n    box-shadow var(--dur-instant) var(--ease-standard);\n}`,
  `${SCENE} ${LEGEND_ROW}:hover {\n  background-color: var(--color-primary-light);\n  box-shadow: 0 0 0 6px var(--color-primary-light);\n}`,
  tieRules('open', OPEN_TIES),
  tieRules('search', SEARCH_TIES),
].join('\n');

/** Wraps a legend sentence so a tie can find it. */
const Hint: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
  <span data-guide-hint={name}>{children}</span>
);

/**
 * A key the reader presses, set the way the palette sets its own: a `kbd` in
 * the surrounding text's own face and colour, with no pill, border or fill.
 * The palette's foot line carries no key chrome, so neither does this.
 */
const Key: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="font-sans">{children}</kbd>
);

const PaletteChapter: React.FC = () => (
  <ChapterPage id="palette" show={SHOW}>
    <style>{TIE_STYLES}</style>

    <div className="guide-palette-scene" data-scene="open">
      <Scene
        title="Sections"
        stageLabel="Command palette"
        intro={
          <>
            Press <Key>Cmd</Key> <Key>K</Key> on a Mac, or <Key>Ctrl</Key> <Key>K</Key> elsewhere,
            and the palette opens over the tab you were reading. Press the chord again to close it.
            Every section is listed the moment it opens, and the field already has the caret. Rest
            on a numbered line, or on the thing it describes, and both light.
          </>
        }
        legend={[
          {
            text: (
              <Hint name="current">
                Home is marked Current, so the palette says where you are before it takes you
                anywhere.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="hidden">
                History and Selection have no seat on the rail. This is how you reach them.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="commands">
                Under the sections sit the two commands: open this guide, or replay the welcome
                screen.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="keys">
                The foot of the palette names the keys: arrows to walk the list, Enter to jump, Esc
                to close.
              </Hint>
            ),
          },
        ]}
        outro="Sections filter on the first keystroke. The org search waits for three characters, then looks across groups, apps, rules, policies and people at once. The section rows never wait on it."
        minHeight={720}
      >
        <TabJumpPalette
          isOpen
          onClose={noop}
          activeTab="home"
          onSelect={noop}
          commands={commands}
        />
      </Scene>
    </div>

    <div className="guide-palette-scene" data-scene="search">
      <Scene
        title="Org Search"
        stageLabel="Command palette, searching"
        intro="Three characters in, rows from your org arrive under the sections, grouped by kind. Type in this frame: the four rows are fixed, the search behaves the way the panel does."
        legend={[
          {
            text: (
              <Hint name="source">
                Each heading says where its rows came from. Groups, apps and rules come from the
                snapshot you already hold; people are searched live, because the snapshot never
                holds them.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="edge">
                The right edge of every row names the tab it opens, so you know where Enter is about
                to put you.
              </Hint>
            ),
          },
          {
            text: (
              <Hint name="field">
                A spinner sits in the field while your org is searched, and the rows you already
                have stay put, so the list never empties mid word.
              </Hint>
            ),
          },
        ]}
        outro="The two commands at the foot of the list go nowhere in the panel. Open the user guide brings this page up in a new tab, and Show the welcome screen again puts the first run screen back on the panel. They filter on the same letters as the sections."
        minHeight={1120}
      >
        <SearchingPalette />
      </Scene>
    </div>
  </ChapterPage>
);

export default PaletteChapter;
