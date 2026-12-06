import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import JumpBar from './JumpBar';
import type { JumpResult, UseJumpResolverResult } from '../../hooks/useJumpResolver';

/** A frozen resolver state — `JumpBar` is presentational, so stories dictate state rather than driving the hook. */
const jumpState = (over: Partial<UseJumpResolverResult> = {}): UseJumpResolverResult => ({
  query: '',
  setQuery: fn(),
  mode: 'idle',
  results: [],
  error: null,
  failure: null,
  retry: fn(),
  isIdQuery: false,
  resolution: null,
  submit: fn(),
  clear: fn(),
  ...over,
});

const GROUP: JumpResult = { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering' };
const RULE: JumpResult = {
  kind: 'rule',
  id: '0prFAKE0000000000001',
  name: 'Eng — All ICs',
  secondary: 'Active',
};
const USER: JumpResult = {
  kind: 'user',
  id: '00uFAKE0000000000001',
  name: 'Ada Lovelace',
  secondary: 'ada@example.com',
};

const meta = {
  title: 'Components/App screens/Home/JumpBar',
  component: JumpBar,
  parameters: {
    // heading-order disabled: the "nothing matched" `EmptyState` renders an `h3`
    // with no surrounding page heading, which axe reads as a skipped level.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          "The Home tab's first region: one input that **resolves** an id or **searches** names and emails. The distinction is the whole point — an admin usually already has the id, and a name search cannot match one.\n\n" +
          '| Input | Before Enter | On Enter |\n' +
          '| --- | --- | --- |\n' +
          '| A well-formed id | nothing | one local lookup; a request only on a miss |\n' +
          '| 3+ characters of a name | one debounced search | re-runs it immediately |\n' +
          '| 0–2 characters | nothing | nothing |\n\n' +
          'The footnote reports what the resolution actually cost: groups, rules and apps sit in the local org snapshot and resolve at zero requests, while users are never stored, so a user id always costs one.',
      },
    },
  },
  argTypes: {
    jump: { description: 'Live resolver state from `useJumpResolver`.' },
    onSelect: { description: 'Open a result on its owning tab.' },
    canReach: { description: 'Whether a result’s kind has a destination in this build.' },
    autoFocus: { description: 'Focus on mount. The tab passes this only on first activation.' },
  },
  args: {
    onSelect: fn(),
    canReach: (_kind: JumpResult['kind']): boolean => true,
    oktaOrigin: 'https://example.okta.com',
    jump: jumpState(),
  },
} satisfies Meta<typeof JumpBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Resting state. The placeholder names what the field reaches; nothing else does. */
export const Idle: Story = {};

/** A well-formed id has been pasted and no request has been issued; nothing happens until Enter. */
export const IdTyped: Story = {
  args: { jump: jumpState({ query: '00gFAKE0000000000001', isIdQuery: true }) },
};

/** A name search in flight: the spinner shares the trailing slot with Clear. */
export const Searching: Story = {
  args: { jump: jumpState({ query: 'engineering', mode: 'searching' }) },
};

/** A refining search: a newer query is in flight, but the previous rows stay on screen and the spinner carries the "newer answer coming" signal. */
export const SearchingOverResults: Story = {
  args: {
    jump: jumpState({ query: 'engineering', mode: 'searching', results: [GROUP, USER] }),
  },
};

/** An id returned the entity and the rules touching it, from the local snapshot — so the footnote says **no request**. */
export const ResolvedFromSnapshot: Story = {
  args: {
    jump: jumpState({
      query: '00gFAKE0000000000001',
      isIdQuery: true,
      mode: 'results',
      results: [GROUP, RULE],
      resolution: { cost: 0 },
    }),
  },
};

/** The same shape for a user id, which the snapshot cannot hold — one request. */
export const ResolvedFromOkta: Story = {
  args: {
    jump: jumpState({
      query: '00uFAKE0000000000001',
      isIdQuery: true,
      mode: 'results',
      results: [USER],
      resolution: { cost: 1 },
    }),
  },
};

/** Name-search results across kinds. No footnote: nothing was *resolved*. */
export const SearchResults: Story = {
  args: {
    jump: jumpState({ query: 'eng', mode: 'results', results: [GROUP, USER] }),
  },
};

/** Pressing a result row opens that entity on its owning tab. */
export const OpeningAResult: Story = {
  args: {
    jump: jumpState({ query: 'eng', mode: 'results', results: [GROUP, USER] }),
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Engineering — open in/ }));
    await expect(args.onSelect).toHaveBeenCalledWith(GROUP);
  },
};

/** Clear empties the field through the resolver and returns focus to it. */
export const ClearingTheField: Story = {
  args: {
    jump: jumpState({ query: 'eng', mode: 'results', results: [GROUP, USER] }),
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await expect(args.jump.clear).toHaveBeenCalled();
    await expect(
      canvas.getByRole('textbox', {
        name: 'Search groups and users by name or email, or paste an id',
      }),
    ).toHaveFocus();
  },
};

/** An app result with no in-panel destination: the row keeps a real route, "Open in Okta". */
export const UnreachableKind: Story = {
  args: {
    canReach: (kind: JumpResult['kind']): boolean => kind !== 'app',
    jump: jumpState({
      query: 'datadog',
      mode: 'results',
      results: [{ kind: 'app', id: '0oaFAKE0000000000001', name: 'Datadog' }],
    }),
  },
};

/** An id that resolved to nothing. The copy differs from the name-search miss. */
export const NoSuchId: Story = {
  args: {
    jump: jumpState({
      query: '00gFAKE0000000000009',
      isIdQuery: true,
      mode: 'results',
      resolution: { cost: 0 },
    }),
  },
};

/** A name that matched nothing. */
export const NoMatches: Story = {
  args: { jump: jumpState({ query: 'zzzz', mode: 'results' }) },
};

/** Every search leg failed, which is a different claim from "nothing matched" — so the bar says so. */
export const Failed: Story = {
  args: {
    jump: jumpState({
      query: 'eng',
      mode: 'error',
      error: 'The search did not finish.',
      failure: { code: 'transport' },
    }),
  },
};
