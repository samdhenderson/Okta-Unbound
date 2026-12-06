import type { Meta, StoryObj } from '@storybook/react-vite';
import DocHeader from './DocHeader';

/**
 * The top of a generated docs page: group breadcrumb, a one-line summary, and the Internals
 * pages that implement it. A page with a `status` is a decision record.
 */
const meta = {
  title: 'Components/Docs site/DocHeader',
  component: DocHeader,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A doc passes a `summary` that completes "Read it when you are…". A decision record passes `status` and a plain one-line summary. `implementedIn` folds after six chips. `title` is optional: pass it when the header should draw the page heading itself.',
      },
    },
  },
  argTypes: {
    group: { description: 'The group title, as the sidebar shows it.' },
    title: { description: 'The page heading, drawn as the `h1`.' },
    summary: { description: 'What the page is for.' },
    status: { description: 'A decision record’s status. Its presence marks the page as a record.' },
    implementedIn: { description: 'Internals pages that implement this doc.' },
  },
} satisfies Meta<typeof DocHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Doc: Story = {
  args: {
    group: 'Product and system',
    title: 'The request pipeline',
    summary: 'Touching rate limits, concurrency, the plan ledger, or 401 handling',
    implementedIn: [
      { title: 'shared/scheduler/apiScheduler', id: 'internals-shared-scheduler-apischeduler' },
      { title: 'shared/scheduler/runBatch', id: 'internals-shared-scheduler-runbatch' },
      { title: 'shared/scheduler/plan', id: 'internals-shared-scheduler-plan' },
    ],
  },
};

export const ManyImplementations: Story = {
  args: {
    ...Doc.args,
    implementedIn: [
      'apiScheduler',
      'runBatch',
      'cancellation',
      'plan',
      'rateLimit',
      'retry',
      'backoff',
      'ledger',
      'suspension',
    ].map((name) => ({
      title: `shared/scheduler/${name}`,
      id: `internals-shared-scheduler-${name.toLowerCase()}`,
    })),
  },
};

export const DecisionRecord: Story = {
  args: {
    group: 'Decisions',
    title: 'Evaluate tenant regexes with a linear-time matcher',
    summary:
      'Evaluate tenant-authored group-name regexes with a linear-time matcher, never `RegExp`',
    status: 'Accepted',
  },
};

export const Proposed: Story = {
  args: { ...DecisionRecord.args, status: 'Proposed' },
};

export const SummaryWithCode: Story = {
  args: {
    group: 'Product and system',
    summary: 'Understanding the message-passing pipeline, contexts, or `useOktaApi/`',
  },
};
