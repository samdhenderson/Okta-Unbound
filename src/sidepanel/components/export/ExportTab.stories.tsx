import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import ExportTab from './ExportTab';
import { OrgEntityIndexProvider } from '../../contexts/OrgEntityIndexContext';
import { selectionStore } from '../../selection/selectionStore';

/** The Export tab: a descriptor-driven hub for downloading Okta reports. */
const meta = {
  title: 'Components/App screens/Export/ExportTab',
  component: ExportTab,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Descriptor-driven Export tab, orchestrated by `useExportTab`. The `pick` phase ' +
          'lists exportable entities; choosing one enters `configure` — context picker, ' +
          'filter box, column picker, presets, preview and download.',
      },
    },
  },
  // The tab reads the shell's org snapshot for its report descriptors, so a story
  // mounts the same provider the shell does. With a null origin it reads nothing
  // and syncs nothing — the state a disconnected panel is in.
  decorators: [
    (Story) => (
      <OrgEntityIndexProvider oktaOrigin={null} targetTabId={null} enabled={false}>
        <Story />
      </OrgEntityIndexProvider>
    ),
  ],
  argTypes: {
    targetTabId: {
      description:
        'Chrome tab id of the connected Okta tab; export/preview are disabled when absent.',
    },
    oktaOrigin: { description: 'Okta org origin used to build per-row deep links in the preview.' },
  },
  args: {
    targetTabId: 42,
    oktaOrigin: 'https://example.okta.com',
  },
} satisfies Meta<typeof ExportTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Connected to an Okta tab, showing the entity hub. */
export const Default: Story = {};

/** Picking an entity enters `configure`, and **All exports** walks back out of it. */
export const PickingAnEntity: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^App Groups/ }));

    const back = await canvas.findByRole('button', { name: 'All exports' });
    await expect(canvas.getByRole('heading', { level: 2, name: 'App Groups' })).toBeVisible();

    await userEvent.click(back);
    await expect(canvas.queryByRole('button', { name: 'All exports' })).toBeNull();
  },
};

/**
 * A selection-scoped export is **absent** until something is ticked, then it
 * appears in the hub and states the exact cohort it will read.
 */
export const ScopedToTheSelectionBasket: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    selectionStore.clearAll();
    try {
      // Absent, not disabled: an export of nothing is not an export.
      await expect(canvas.queryByRole('button', { name: /^Selected Users/ })).toBeNull();

      selectionStore.replaceKind('user', [
        { kind: 'user', id: '00uFAKE1', name: 'Ada Fake' },
        { kind: 'user', id: '00uFAKE2', name: 'Grace Fake' },
      ]);

      const entry = await canvas.findByRole('button', { name: /^Selected Users/ });
      await userEvent.click(entry);

      await expect(
        await canvas.findByText(/exactly the 2 users ticked in the selection basket/),
      ).toBeVisible();
    } finally {
      selectionStore.clearAll();
    }
  },
};

/**
 * Arriving from the Groups list's **Export list**: the Groups export is scoped to
 * exactly the ids the list forwarded, and the configure step says where they came
 * from and what reading them costs.
 */
export const ScopedToTheGroupsList: Story = {
  args: {
    exportRequest: {
      descriptorId: 'groups',
      ids: ['00gFAKE1', '00gFAKE2', '00gFAKE3'],
      idsFrom: 'the Groups list',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(/This export is exactly the 3 groups from the Groups list/),
    ).toBeVisible();
    // Nothing was ticked, so the footer must not say "ticked".
    await expect(canvas.getByTestId('export-footer-message')).toHaveTextContent(
      'Exports exactly the 3 groups from the Groups list.',
    );
  },
};

/**
 * Users, configured with two conditions: the compiled line shows exactly what is
 * sent, Columns are closed with their summary, and the footer holds the count
 * beside Preview and Download.
 */
export const ConfiguringUsers: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Users' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Add condition' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Add condition' }));
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: 'Attribute, condition 2' }),
      'profile.department',
    );
    await userEvent.type(canvas.getByRole('textbox', { name: 'Value, condition 2' }), 'Sales');
    await expect(canvas.getByTestId('export-filter-compiled')).toHaveTextContent(
      'search=status eq "ACTIVE" and profile.department eq "Sales"',
    );
    await expect(await canvas.findByText('No rows match.', {}, { timeout: 3000 })).toBeVisible();
  },
};

/** An unfinished condition: the footer names it and both verbs are off. */
export const UnfinishedCondition: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Users' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Add condition' }));
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: 'Attribute, condition 1' }),
      'profile.department',
    );
    await expect(canvas.getByTestId('export-footer-message')).toHaveTextContent(
      'Finish the filter: Department. Enter a value.',
    );
    await expect(canvas.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  },
};

/**
 * No Okta tab connected: the tab adds no copy of its own (the panel's connection
 * banner says it once, `PanelTop/ConnectionBanner`); the export controls stand down.
 */
export const Disconnected: Story = {
  args: { targetTabId: undefined },
};
