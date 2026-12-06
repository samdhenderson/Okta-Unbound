import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import AccessHealthChecks from './AccessHealthChecks';
import { CLEAN_MODEL, MODEL_WITH_FINDINGS, fixtureModel } from './appDetail.fixtures';

/** The Access pane's health checks: reason codes, rendered as prose. */
const meta = {
  title: 'Components/App screens/Apps/Detail/AccessHealthChecks',
  component: AccessHealthChecks,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Every check is computed from the org snapshot with no request, as a reason code ' +
          '(`empty-group`, `rules-not-active`, `filled-by-app`, `individual-alongside-groups`, ' +
          '`attribute-priority`); this component only renders their prose.\n\n' +
          'With nothing found it says so in one line — and while people are uncounted it ' +
          'narrows that line to the groups, because the individual-assignment check has not run.',
      },
    },
  },
  args: {
    appLabel: 'Acme CRM',
    findings: MODEL_WITH_FINDINGS.findings,
    groupCount: MODEL_WITH_FINDINGS.groups.length,
    individualCheck: MODEL_WITH_FINDINGS.individualCheck,
    onOpenProfiles: fn(),
  },
} satisfies Meta<typeof AccessHealthChecks>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every check firing at once, in check order. */
export const EveryFinding: Story = {
  play: async ({ canvas }) => {
    const list = canvas.getByRole('list', { name: 'Health checks' });
    const codes = [...list.querySelectorAll('[data-finding]')].map((li) =>
      li.getAttribute('data-finding'),
    );
    await expect(codes).toEqual([
      'empty-group',
      'rules-not-active',
      'filled-by-app',
      'individual-alongside-groups',
      'attribute-priority',
    ]);
    await expect(canvas.getByText('Contractors has no members')).toBeVisible();
    await expect(canvas.getByText(/Sales leads wins: role = Manager/)).toBeVisible();
  },
};

/** Clean, with every check run. */
export const NoProblems: Story = {
  args: {
    findings: CLEAN_MODEL.findings,
    groupCount: CLEAN_MODEL.groups.length,
    individualCheck: CLEAN_MODEL.individualCheck,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No problems found in how Acme CRM is assigned.')).toBeVisible();
  },
};

/** Clean so far, before people are counted: the claim narrows to the groups. */
export const NoProblemsYet: Story = {
  args: (() => {
    const model = fixtureModel([
      { id: '00gFAKEsales', priority: 0 },
      { id: '00gFAKEeng', priority: 1 },
    ]);
    return {
      findings: model.findings,
      groupCount: model.groups.length,
      individualCheck: model.individualCheck,
    };
  })(),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/Individual assignments are checked once people are counted\./),
    ).toBeVisible();
  },
};

/** The individual-assignment finding links into Profiles — the feature's way in. */
export const LinksToProfiles: Story = {
  play: async ({ canvas, args }) => {
    const link = canvas.getByRole('button', {
      name: /Find the ones a group could hold in Profiles/,
    });
    await userEvent.click(link);
    await expect(args.onOpenProfiles).toHaveBeenCalledTimes(1);
  },
};
