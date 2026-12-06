import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import Launchpad from './Launchpad';
import {
  LAUNCHPAD_SECTIONS,
  type LaunchpadResultGroup,
  type LaunchpadVerb,
} from './launchpadModel';

const ENTITY_ACTIONS: LaunchpadVerb[] = [
  // Verbs that open an Okta tab wear the still ring, and turn the panel mark into it on hover.
  { id: 'open-new-tab', label: 'Open in new tab', icon: 'okta-ring', run: fn(), opensOkta: true },
  { id: 'copy-link', label: 'Copy console link', icon: 'okta-ring', run: fn(), opensOkta: true },
  { id: 'pin', label: 'Pin to working set', icon: 'pin', run: fn() },
];

const COMMANDS: LaunchpadVerb[] = [
  { id: 'open-guide', label: 'Open the user guide', icon: 'book', run: fn() },
  { id: 'replay-welcome', label: 'Replay the welcome', icon: 'sparkles', run: fn() },
];

const RECENTS = [
  { kind: 'group' as const, id: '00gFAKEsales0001', name: 'Sales-EMEA' },
  { kind: 'user' as const, id: '00uFAKEuser00001', name: 'Ada Lovelace' },
  { kind: 'rule' as const, id: '0prFAKErule00001', name: 'Engineering auto-assign' },
];

const RESULT_GROUPS: LaunchpadResultGroup[] = [
  {
    id: 'group',
    label: 'Groups',
    count: { kind: 'all', n: 2 },
    items: [
      {
        type: 'entity',
        entity: {
          kind: 'group',
          id: '00gFAKEeng00001',
          name: 'engineering.all',
          secondary: 'Everyone in engineering',
        },
      },
      {
        type: 'entity',
        entity: { kind: 'group', id: '00gFAKEeng00002', name: 'engineering.oncall' },
      },
    ],
  },
  {
    id: 'user',
    label: 'Users',
    count: { kind: 'all', n: 1 },
    items: [
      {
        type: 'entity',
        entity: {
          kind: 'user',
          id: '00uFAKEuser00002',
          name: 'Grace Hopper',
          secondary: 'grace@example.com',
        },
      },
    ],
  },
  {
    id: 'rule',
    label: 'Rules',
    count: { kind: 'all', n: 1 },
    items: [
      {
        type: 'entity',
        entity: { kind: 'rule', id: '0prFAKErule00001', name: 'Engineering auto-assign' },
      },
    ],
  },
];

const meta = {
  title: 'Components/App screens/Sidepanel/PanelTop/Launchpad',
  component: Launchpad,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The launchpad’s column: the org and session, a search field, and until the first ' +
          'keystroke the Okta offer, the entity actions, **Jump back** and the **Panel** ' +
          'commands. The first keystroke switches to grouped search results for the rest of the ' +
          'menu session. The sections are not here: they are the spine the Menu button grows ' +
          'into (`LaunchpadSpine`), which sits right of this column, so the column’s right ' +
          'padding is the spine’s room.\n\n' +
          'The surface is full-bleed and dims the page behind it; every left edge in the column ' +
          'is the gutter.\n\n' +
          'Presentational; `PanelTopChrome` mounts it in the panel top’s menu slot. Every verb arrives with its handler, so a group ' +
          'with nothing wired is absent rather than disabled. Each item is a `menuitem` the menu ' +
          'moves focus between; in search mode the caret stays in the field and the arrows move ' +
          'the highlight.\n\n' +
          '**Related internals:** `useLaunchpad` (state, timers, focus), `useLaunchpadSearch` ' +
          '(the org search), [Hooks](?path=/docs/internals-hooks--docs)',
      },
    },
  },
  decorators: [
    (Story) => (
      // The menu overlays its relatively positioned chrome; this frame stands in for it.
      <div className="relative min-h-[560px] max-w-[527px] bg-white">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    org: { description: "The org's host. `null` when there is no Okta tab." },
    sessionKind: { description: "Which session the head describes; picks the line's colour." },
    sessionLine: { description: 'The session line, stated by the caller.' },
    searching: { description: 'Sticky search mode: results replace the launchpad.' },
    highlightIndex: { description: 'The highlighted row across all result groups.' },
    offer: { description: "The Okta tab's entity when it differs from the panel's." },
    actions: { description: 'Entity actions, each wired. The group is omitted when empty.' },
  },
  args: {
    open: true,
    org: 'example.okta.com',
    sessionKind: 'live',
    sessionLine: 'Signed in · Super admin',
    query: '',
    onQueryChange: fn(),
    searching: false,
    resultGroups: [],
    searchStatus: 'idle',
    highlightIndex: 0,
    onMoveHighlight: fn(),
    onClose: fn(),
    sectionCount: LAUNCHPAD_SECTIONS.length,
    actionsLabel: 'engineering.all',
    actions: ENTITY_ACTIONS,
    recents: RECENTS,
    onOpenEntity: fn(),
    commands: COMMANDS,
    minChars: 3,
    onSearchOkta: fn(),
    currentEntityKey: 'group:00gFAKEeng00001',
  },
} satisfies Meta<typeof Launchpad>;

export default meta;
type Story = StoryObj<typeof meta>;

/** On a group, with the Okta tab showing a different one: the offer row leads. */
export const Launch: Story = {
  args: {
    offer: { name: 'Sales-EMEA', onShowHere: fn() },
    oktaEntityKey: 'group:00gFAKEsales0001',
  },
};

/** At a section root: the one action is opening the section in Okta. */
export const LaunchAtSectionRoot: Story = {
  args: {
    actionsLabel: 'Rules',
    actions: [
      {
        id: 'open-section',
        label: 'Open Rules in Okta',
        icon: 'okta-ring',
        run: fn(),
        opensOkta: true,
      },
    ],
    currentEntityKey: null,
  },
};

/** Search mode with results; the second group row is highlighted. */
export const SearchWithResults: Story = {
  args: {
    searching: true,
    query: 'eng',
    resultGroups: RESULT_GROUPS,
    searchStatus: 'settled',
    highlightIndex: 1,
    oktaEntityKey: 'user:00uFAKEuser00002',
  },
};

/** A policy read the role may not make: results stand, and one line names the gap. */
export const PolicyReadRefused: Story = {
  args: {
    searching: true,
    query: 'eng',
    resultGroups: RESULT_GROUPS,
    searchStatus: 'settled',
    sourceNotes: [{ source: 'policy', outcome: 'forbidden' }],
  },
};

/** A policy read that did not complete: the same line, saying so. */
export const PolicyReadFailed: Story = {
  args: {
    searching: true,
    query: 'eng',
    resultGroups: RESULT_GROUPS,
    searchStatus: 'settled',
    sourceNotes: [{ source: 'policy', outcome: 'failed' }],
  },
};

/** Search settled on nothing: the absence is named, and Okta's own search offered. */
export const Empty: Story = {
  args: {
    searching: true,
    query: 'zzzz',
    searchStatus: 'settled',
  },
};

/** The session ended: the head says so, and the first action is signing back in. */
export const SignedOut: Story = {
  args: {
    sessionKind: 'lost',
    sessionLine: 'Session ended · sign in on the Okta tab',
    actions: [
      { id: 'sign-in', label: 'Sign in to Okta', icon: 'okta-ring', run: fn(), opensOkta: true },
      ...ENTITY_ACTIONS,
    ],
  },
};
