import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import GroupPushSection from './GroupPushSection';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import type { PushGroupMapping } from '../../../../shared/types';

/**
 * Push targets are `EntityLink` chips, which need a navigation host to be openable —
 * without one every chip degrades to plain text, which would hide the affordance
 * these stories exist to show.
 */
const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

/** A named push target: the mapping carried the app's label, so the app is openable. */
const namedMapping: PushGroupMapping = {
  mappingId: '0pgFAKE1',
  sourceUserGroupId: '00gFAKEGROUP0001',
  appId: '0oaFAKEAPP000001',
  appName: 'Salesforce',
  targetGroupName: 'eng-team',
  priority: 2,
};

/** The same mapping with no `appName` — the section knows the app only by its id. */
const unnamedMapping: PushGroupMapping = {
  mappingId: '0pgFAKE2',
  sourceUserGroupId: '00gFAKEGROUP0001',
  appId: '0oaFAKEAPP000002',
  targetGroupName: 'eng-team-mirror',
};

/**
 * Apps this group is pushed to, and the target group each push writes into.
 */
const meta = {
  title: 'Components/App screens/Groups/GroupPushSection',
  component: GroupPushSection,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          "Apps this group's membership is pushed out to, and the target group each push " +
          'writes into. No activation status: the apps-groups endpoint returns none, so a pill ' +
          'here would be an inference dressed as an Okta fact — `priority` is the real field ' +
          'and is labelled as one.\n\n' +
          'Unknown is not zero: an empty array (pushed nowhere) and `undefined` (the enrichment ' +
          'never ran) are different sentences. A target is either named through an `EntityLink` ' +
          'or says "App name not loaded" beside its raw id.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <div className="max-w-[380px]">
          <Story />
        </div>
      </NavigationProvider>
    ),
  ],
  argTypes: {
    mappings: {
      description:
        "The group's push mappings. `undefined` means the enrichment did not run for this group and is rendered as unknown, not as “none”.",
    },
  },
  args: {
    mappings: [namedMapping],
  },
} satisfies Meta<typeof GroupPushSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One named push target: the app opens from the chip, and the copy control names the id. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Open app Salesforce' })).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: `Copy application id ${namedMapping.appId}` }),
    ).toBeInTheDocument();
  },
};

/**
 * A mapping with no `appName`: the gap is stated rather than papered over with the
 * id, the id is copyable, and the app still opens — a valid id is a valid destination.
 */
export const UnnamedApp: Story = {
  args: { mappings: [unnamedMapping] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('App name not loaded')).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: `Copy application id ${unnamedMapping.appId}` }),
    ).toBeInTheDocument();
    // The name is missing; the destination is not. The row is still never presented
    // *as* a name — "App name not loaded" above is what pins that.
    await expect(
      canvas.getByRole('button', {
        name: `App name not loaded — open app ${unnamedMapping.appId}`,
      }),
    ).toBeInTheDocument();
  },
};

/** Both states side by side — the difference has to be legible at a glance. */
export const NamedAndUnnamed: Story = {
  args: { mappings: [namedMapping, unnamedMapping] },
};

/** A loaded fact: this group's membership is pushed nowhere. */
export const Empty: Story = {
  args: { mappings: [] },
};

/** Not `Empty`: the enrichment never ran, so the section says so rather than reporting zero. */
export const NotLoaded: Story = {
  args: { mappings: undefined },
};
