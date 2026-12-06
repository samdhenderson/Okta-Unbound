import { createRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import UsersReportRung from './UsersReportRung';
import { useOktaApi, makeUseOktaApiValue } from '../../../../.storybook/mocks/useOktaApi.mock';
import type { ReadLogQueries } from '../entityActivity/useEntityActivity';

/** A read that answers with no one refused or locked out. */
const quietDay = () =>
  fn<ReadLogQueries>(async () => [
    { key: 'sign-in-trouble', answer: { outcome: 'read', value: { events: [], next: null } } },
  ]);

/** The Users tab's report rung: who was refused or locked out today, as its own page. */
const meta = {
  title: 'Components/App screens/Users/UsersReportRung',
  component: UsersReportRung,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The org-wide report of who was refused or locked out today, as a rung on the Users ' +
          'view stack: pushed by the search strip’s verb or by Home’s row, and named by the ' +
          'tab’s one `PageHeader`, so it renders no heading of its own. Mounted only while the ' +
          'report is in the stack, so what it read goes when its page closes; a new tab or ' +
          'org starts it over. It reads nothing until its own read is pressed.',
      },
    },
  },
  beforeEach: () => {
    useOktaApi.mockReturnValue(makeUseOktaApiValue({ readLogQueries: quietDay() }));
  },
  args: {
    targetTabId: 1,
    oktaOrigin: 'https://example.okta.com',
    onScreen: true,
    viewRef: createRef<HTMLDivElement>(),
  },
  argTypes: {
    targetTabId: { description: 'The connected Okta tab, or `null`; a new tab starts it over.' },
    oktaOrigin: { description: 'The connected org; a new org starts the report over.' },
    onScreen: { description: 'Whether this rung is the one on screen.' },
    viewRef: { description: 'The view stack’s focus target, attached only while on screen.' },
  },
} satisfies Meta<typeof UsersReportRung>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opened: nothing is read until the read is pressed, and then the answer is stated. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Read today’s refusals and lockouts' }),
    );
    await expect(await canvas.findByText(/No one was refused or locked out/)).toBeInTheDocument();
  },
};

/** No Okta tab: the report says it was not read and why, rather than offering a read. */
export const NotConnected: Story = {
  args: { targetTabId: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Not read. Open an Okta tab to read it.')).toBeInTheDocument();
  },
};
