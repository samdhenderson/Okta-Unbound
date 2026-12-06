import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SelectModeScope from '../shared/SelectModeScope';
import type { GroupMembership, MemberMfaResult } from '../../../shared/types';
import MemberRow from './MemberRow';
import { mockUsers } from '../../../test/mocks/fixtures';

const activeUser = mockUsers.find((u) => u.status === 'ACTIVE')!;
const suspendedUser = mockUsers.find((u) => u.status === 'SUSPENDED')!;
const deprovisionedUser = mockUsers.find((u) => u.status === 'DEPROVISIONED')!;

/**
 * The fixture's `login` matches its `email`, which is also the common case in a
 * real org — so it is the one used by every other story here, and the login
 * line the restraint pass added a condition around never renders in them. This
 * fixture forces the two apart to keep that line under coverage.
 */
const userWithDistinctLogin = {
  ...activeUser,
  profile: { ...activeUser.profile, login: 'jdoe' },
};

/**
 * Lifecycle dates counted back from the real clock, not the demo dataset's
 * fixed anchor, so the relative caption reads the same whenever the story runs.
 */
const daysAgo = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();

/** A member with every lifecycle date Okta returns, last signed in about three months ago. */
const userWithLifecycle = {
  ...activeUser,
  created: daysAgo(900),
  activated: daysAgo(899),
  statusChanged: daysAgo(899),
  lastLogin: daysAgo(95),
  lastUpdated: daysAgo(40),
  passwordChanged: daysAgo(200),
};

/** Okta returned `lastLogin: null`: the member was activated but never signed in. */
const userNeverSignedIn = { ...userWithLifecycle, lastLogin: null, passwordChanged: null };

const enrolledMfa: MemberMfaResult = {
  userId: activeUser.id,
  factors: [],
  enrolled: true,
  factorCount: 2,
  factorLabels: ['Okta Verify (Fastpass)', 'SMS'],
};

const noFactorsMfa: MemberMfaResult = {
  userId: activeUser.id,
  factors: [],
  enrolled: false,
  factorCount: 0,
  factorLabels: [],
};

/*
  Obviously-fake attribution fixtures. `provenance` is what separates the two:
  Okta's own answer, which the roster read carries for free via
  `expand=group-rules` — so a row that has it never offers "Ask Okta".
*/
const engineeringGroup = {
  id: '00gFAKE1',
  type: 'OKTA_GROUP' as const,
  profile: { name: 'Engineering' },
};

const feedingRule = {
  id: '0prFAKE1',
  name: 'Engineering department',
  status: 'ACTIVE' as const,
  conditionExpression: 'user.department == "Engineering"',
};

/** Okta itself named the rule — a fact, not a deduction. */
const provenMembership: GroupMembership = {
  group: engineeringGroup,
  membershipType: 'RULE_BASED',
  rules: [feedingRule],
  attribution: 'exact',
  provenance: { source: 'okta', rules: [{ id: '0prFAKE1', name: 'Engineering department' }] },
};

/** No embed came back for this member, so the classification is the classifier's. */
const deducedMembership: GroupMembership = {
  group: engineeringGroup,
  membershipType: 'RULE_BASED',
  rules: [feedingRule],
  attribution: 'inferred',
};

/** Single member card: name, email, login when distinct, status badge, and (once scanned) MFA factor tags. */
const meta = {
  title: 'Components/App screens/Members/MemberRow',
  component: MemberRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Single member card: name, email, the login only when it differs from the email, a ' +
          'status badge, MFA factor tags once a scan has completed, and a disclosure carrying ' +
          "the member's profile attributes and an Okta deep link. The row is never itself a " +
          'link — a chevron inside an anchor is `nested-interactive` — and `expanded` is owned ' +
          'by the list, so filtering a row out and back in does not close it.\n\n' +
          'Pass a `membership` and the row also explains **why** this person is in the group: a ' +
          'verdict badge and one source line collapsed, the full caveat plus one evidence card ' +
          "per attributed rule expanded. This surface holds one group's roster and no " +
          '`groupContext`, so `isMemberOf*` clauses read "Cannot be determined", which is true.\n\n' +
          '**The row carries a selection mark** (`ListRow`’s `selection`), shown in the list’s Select mode and ' +
          'drawn at rest while ticked, so a pick cannot fade out as the reader scrolls ' +
          'past it. Its name says who (`Select Ada Lovelace`); omitting `onToggleSelect` ' +
          'renders no checkbox.\n\n' +
          'Under the email the row states the last sign-in ("Last login 3 months ago") or ' +
          '"Never signed in" when Okta returned `lastLogin: null`; when the field did not load ' +
          'the caption is omitted. The disclosure lists the lifecycle dates under the same ' +
          'labels and in the same order as the user page.',
      },
    },
  },
  argTypes: {
    user: { description: 'The member to render.' },
    mfa: { description: "This member's MFA scan result, if available." },
    mfaScanned: {
      description: 'True once an MFA scan has completed, so "No MFA" can show for 0-factor users.',
    },
    oktaOrigin: {
      description:
        "Okta org origin; when set, the disclosure offers a link to the member's Admin Console profile.",
    },
    expanded: { description: "Whether this row's disclosure is open. Owned by the list." },
    onToggle: {
      description: "Called with the member's id when the disclosure control is pressed.",
    },
    membership: {
      description: 'Why this member is in the group. Absent ⇒ the row says nothing about source.',
    },
    onRemove: {
      description: 'Request removal. Omitted ⇒ no control renders — never a disabled one.',
    },
    selected: {
      description:
        "Whether this member is in the selection basket; a ticked row paints ListRow's selected state.",
    },
    onToggleSelect: {
      description: 'Tick or untick this member. Omitted ⇒ no checkbox renders at all.',
    },
  },
  args: {
    user: activeUser,
    mfaScanned: false,
    oktaOrigin: null,
    expanded: false,
    onToggle: fn(),
  },
} satisfies Meta<typeof MemberRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Active member, no MFA scan run yet — status badge only. */
export const Default: Story = {};

/** Suspended member — warning-colored status badge. */
export const Suspended: Story = {
  args: { user: suspendedUser },
};

/** Deprovisioned member — danger-colored status badge. */
export const Deprovisioned: Story = {
  args: { user: deprovisionedUser },
};

/**
 * The header states the login only when it disagrees with the email above it — every
 * other story uses the fixture where the two match, so this is where that line renders.
 */
export const LoginDiffersFromEmail: Story = {
  args: { user: userWithDistinctLogin },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('jdoe')).toBeInTheDocument();
  },
};

/** MFA scan complete and this member has enrolled factors — factor tags render. */
export const WithMfaFactors: Story = {
  args: { mfaScanned: true, mfa: enrolledMfa },
};

/** MFA scan complete but this member has zero factors — "No MFA" badge renders. */
export const NoMfaEnrolled: Story = {
  args: { mfaScanned: true, mfa: noFactorsMfa },
};

/** MFA scan complete, but this member's factors read failed, so the row names the absence. */
export const FactorsNotRead: Story = {
  args: { mfaScanned: true, mfa: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Factors not read')).toBeVisible();
    await expect(canvas.queryByText('No MFA')).not.toBeInTheDocument();
  },
};

/** With an org origin, the disclosure offers an Admin Console deep link. */
export const WithOktaOrigin: Story = {
  args: { oktaOrigin: 'https://example.okta.com', mfaScanned: true, mfa: enrolledMfa },
};

/** The disclosure open: the member's browseable profile attributes, over the Okta deep link. */
export const Expanded: Story = {
  args: {
    expanded: true,
    oktaOrigin: 'https://example.okta.com',
    mfaScanned: true,
    mfa: enrolledMfa,
  },
};

/**
 * The one interactive control in the header is the disclosure toggle. The structural
 * check is not redundant with axe: the addon did not catch a `<button>` inside an `<a>`
 * here when the old whole-row anchor was restored to test it.
 */
export const TogglesFromTheChevronOnly: Story = {
  args: { oktaOrigin: 'https://example.okta.com' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    // The violation this row used to have, stated structurally: an interactive
    // control inside an anchor. Asserting "no link anywhere" would be wrong —
    // the disclosure legitimately holds one — and asserting on the closed
    // panel's accessibility would test `inert`'s implementation rather than
    // this row's shape.
    await expect(canvasElement.querySelector('a button')).toBeNull();
    await expect(canvasElement.querySelector('a [role="button"]')).toBeNull();

    const toggle = canvas.getByRole('button', { name: /Show details for/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    await expect(args.onToggle).toHaveBeenCalledWith(activeUser.id);
  },
};

/**
 * Okta's own attribution, carried for free by the roster read's `expand=group-rules` —
 * so the row states the rule as a fact and never offers "Ask Okta".
 */
export const ExplainedByOkta: Story = {
  args: { membership: provenMembership, expanded: true, oktaOrigin: 'https://example.okta.com' },
};

/**
 * No embed came back for this member, so the classification is a deduction and the
 * disclosure offers the one call that settles it.
 */
export const DeducedWithProofOnOffer: Story = {
  args: {
    membership: deducedMembership,
    expanded: true,
    proofEnabled: true,
    onProve: fn(),
    oktaOrigin: 'https://example.okta.com',
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Ask Okta' }));
    await expect(args.onProve).toHaveBeenCalledWith(deducedMembership, activeUser.id);
  },
};

/**
 * The remove control sits in the header beside the chevron, not inside the disclosure.
 * Omitting `onRemove` renders no control at all rather than a permanently disabled one.
 */
export const WithRemove: Story = {
  args: { onRemove: fn() },
  play: async ({ args, canvas }) => {
    const remove = canvas.getByRole('button', { name: /^Remove .* from this group$/ });
    await userEvent.click(remove);
    await expect(args.onRemove).toHaveBeenCalledWith(activeUser);
  },
};

/**
 * The checkbox the bulk editor's cohort is assembled with. It reports the
 * member by name. Unticked, it shows only in the list's Select mode, rather than
 * sitting in a dense list at rest.
 */
export const Selectable: Story = {
  // Rows are ticked in their list's Select mode; this pins that mode on.
  decorators: [
    (Story) => (
      <SelectModeScope mode={{ active: true, exit: () => undefined }}>
        <Story />
      </SelectModeScope>
    ),
  ],
  args: { onToggleSelect: fn() },
  play: async ({ args, canvas }) => {
    const box = canvas.getByRole('checkbox', { name: /^Select / });
    await expect(box).not.toBeChecked();

    await userEvent.click(box);
    await expect(args.onToggleSelect).toHaveBeenCalledWith(activeUser.id);
  },
};

/**
 * Select mode with a remove handler wired: the per-row trash is omitted — the
 * selection bar is how ticked members are acted on — and the tick is the only
 * control beside the chevron. `WithRemove` above is the same row at rest, where
 * the trash is back.
 */
export const SelectModeOmitsRemove: Story = {
  decorators: [
    (Story) => (
      <SelectModeScope mode={{ active: true, exit: () => undefined }}>
        <Story />
      </SelectModeScope>
    ),
  ],
  args: { onToggleSelect: fn(), onRemove: fn(), selected: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox', { name: /^Select / })).toBeChecked();
    await expect(canvas.queryByRole('button', { name: /^Remove .* from this group$/ })).toBeNull();
  },
};

/**
 * Ticked, at rest. The selection mark stays drawn outside Select mode — or a
 * pick would vanish while scrolling — and the card
 * takes `ListRow`'s `selected` state.
 */
export const Selected: Story = {
  args: { onToggleSelect: fn(), selected: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox', { name: /^Select / })).toBeChecked();
  },
};

/**
 * The header states the last sign-in, and the disclosure lists every lifecycle
 * date Okta returned, labelled as on the user page.
 */
export const WithLifecycle: Story = {
  args: { user: userWithLifecycle, expanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Last login 3 months ago')).toBeInTheDocument();
    for (const label of [
      'Created',
      'Activated',
      'Status Changed',
      'Last Login',
      'Last Updated',
      'Password Changed',
    ]) {
      await expect(canvas.getByText(label)).toBeInTheDocument();
    }
  },
};

/**
 * `lastLogin: null` is Okta's answer "never", so the row says so. A date Okta
 * left unset (here, Password Changed) gets no row rather than a blank one.
 */
export const NeverSignedIn: Story = {
  args: { user: userNeverSignedIn, expanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Never signed in')).toBeInTheDocument();
    await expect(canvas.getByText('Never')).toBeInTheDocument();
    await expect(canvas.queryByText('Password Changed')).toBeNull();
  },
};

/** No `lastLogin` field at all: the caption is omitted, never shown as "never". */
export const LastLoginNotLoaded: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/Last login|Never signed in/)).toBeNull();
  },
};
