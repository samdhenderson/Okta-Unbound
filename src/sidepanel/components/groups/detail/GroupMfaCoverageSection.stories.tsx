import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import GroupMfaCoverageSection from './GroupMfaCoverageSection';
import type { OktaUser, MemberMfaResult } from '../../../../shared/types';

const members: OktaUser[] = Array.from({ length: 12 }, (_, i) => ({
  id: `user${i + 1}`,
  status: 'ACTIVE',
  profile: {
    login: `user${i + 1}@example.com`,
    email: `user${i + 1}@example.com`,
    firstName: `First${i + 1}`,
    lastName: `Last${i + 1}`,
  },
}));

const result = (id: string, labels: string[]): MemberMfaResult => ({
  userId: id,
  factors: [],
  enrolled: labels.length > 0,
  factorCount: labels.length,
  factorLabels: labels,
});

/** 3 unprotected, 6 on one factor, 3 on two — a spread across all three buckets. */
const mfaResults = new Map<string, MemberMfaResult>(
  members.map((m, i) => [
    m.id,
    result(
      m.id,
      i % 4 === 0
        ? []
        : i % 4 === 1
          ? ['Okta Verify']
          : i % 4 === 2
            ? ['SMS']
            : ['Okta Verify', 'SMS'],
    ),
  ]),
);

/** The scan reached only the first five members — the partial-scan case. */
const partialResults = new Map<string, MemberMfaResult>(
  members.slice(0, 5).map((m, i) => [m.id, result(m.id, i === 0 ? [] : ['Okta Verify'])]),
);

/** Everybody scanned, nobody holds a factor. */
const noFactorResults = new Map<string, MemberMfaResult>(
  members.map((m) => [m.id, result(m.id, [])]),
);

const meta = {
  title: 'Components/App screens/Groups/GroupMfaCoverageSection',
  component: GroupMfaCoverageSection,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          "The gated, opt-in MFA-coverage scan for the group's Insights tab. It never auto-runs: it costs one API call per member, and above `MFA_AUTO_THRESHOLD` (500) members a confirmation `Modal` stands between the trigger and the scan. A link that lands on the section (Home's MFA coverage row) stops at the same confirm, whatever the group's size.\n\n" +
          'Every figure is over the members the scan actually reached, not the roster — a partial scan says so on the card rather than reporting an unreached member as uncovered.',
      },
    },
  },
  argTypes: {
    members: { description: 'The group roster — the scan reads exactly these members.' },
    mfaResults: { description: 'Per-member MFA scan results, or `null` before a scan has run.' },
    scanStatus: { description: 'Current MFA scan lifecycle status.' },
    onFilterMembers: {
      description:
        'Applies one bucket or factor type as a member filter and moves to the Members tab. Omit and the rows render inert rather than promising a destination.',
    },
  },
  args: {
    members,
    mfaResults: null,
    scanStatus: 'idle',
    onRunScan: fn(),
    onRequestConfirm: fn(),
    onCancelConfirm: fn(),
    onFilterMembers: fn(),
  },
} satisfies Meta<typeof GroupMfaCoverageSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before any scan — the primary trigger, and no cards claiming a coverage of zero. */
export const Idle: Story = {};

/** A large-group scan gated behind confirmation. */
export const Confirming: Story = { args: { scanStatus: 'confirming' } };

/** A scan in progress. Cards wait for it to finish rather than restating partial figures. */
export const Scanning: Story = { args: { scanStatus: 'scanning' } };

/** Scan complete — the enrollment partition and the factor tally, both collapsed. */
export const Complete: Story = { args: { scanStatus: 'complete', mfaResults } };

/** The scan reached 5 of 12 members, and the badge says so rather than leaving it to be inferred. */
export const PartialScan: Story = {
  args: { scanStatus: 'complete', mfaResults: partialResults },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText('Scanned 5 of 12 members.')).toBeInTheDocument();
    expect(canvas.getByText('5 of 12 scanned')).toBeInTheDocument();
  },
};

/** Everybody was scanned and nobody holds a factor — an empty tally stated as a finding. */
export const NoFactorTypes: Story = {
  args: { scanStatus: 'complete', mfaResults: noFactorResults },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText('12 with no factor')).toBeInTheDocument();
    expect(canvas.getByText(/No scanned member holds an active factor/)).toBeInTheDocument();
  },
};

/** The scan failed — an alert plus a retry via the same trigger. */
export const ErrorState: Story = { args: { scanStatus: 'error' } };

/** Opening the enrollment card names all three buckets, empty ones included. */
export const EnrollmentExpanded: Story = {
  args: { scanStatus: 'complete', mfaResults },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show the bucket breakdown for MFA enrollment' }),
    );
    expect(
      canvas.getByRole('button', { name: /Open Members filtered by No factors enrolled/ }),
    ).toBeInTheDocument();
    expect(
      canvas.getByRole('button', { name: /Open Members filtered by One factor/ }),
    ).toBeInTheDocument();
  },
};

/** With nothing wired to honour a jump, the rows render as text rather than controls. */
export const RowsInertWhenUnwired: Story = {
  args: { scanStatus: 'complete', mfaResults, onFilterMembers: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show the bucket breakdown for MFA enrollment' }),
    );
    expect(canvas.getByText('No factors enrolled')).toBeInTheDocument();
    expect(canvas.queryByRole('button', { name: /Open Members filtered by/ })).toBeNull();
  },
};
