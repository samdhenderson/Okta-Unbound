import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import TaskSpine, { type TaskSpineProps } from './TaskSpine';
import SubjectFoot from './SubjectFoot';
import KindChooser from './KindChooser';
import {
  tasksFor,
  type SubjectRef,
  type TaskCapabilities,
  type TaskFacts,
  type TaskKind,
} from './taskRegistry';
import type { HomeSubject } from '../../../hooks/useHomeSubject';

const ADA: SubjectRef = { kind: 'user', id: '00uFAKE0000000000001', name: 'Ada Lovelace' };
const ENG: SubjectRef = { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering' };

const CAPS: TaskCapabilities = {
  canNavigateTo: () => true,
  canDraftRule: () => true,
  canOpenUsersReport: () => true,
};

/** Home's subject as the hook would hand it over, with spies for its verbs. */
function fakeHome(subject: SubjectRef | null, offer: SubjectRef | null): HomeSubject {
  return {
    subject,
    offer,
    moved: subject !== null && offer !== null,
    offerIsFree: offer?.kind === 'user',
    facts: {
      loading: false,
      memberCount: subject?.kind === 'group' ? 1284 : null,
      groupType: null,
    },
    use: fn(),
    stop: fn(),
  };
}

interface DemoProps {
  initial: TaskKind;
  subject?: SubjectRef | null;
  offer?: SubjectRef | null;
  plain?: boolean;
  chooserRow?: string;
}

/** Spine as Home composes it, with the kind switchable and the foot's chip live. */
const Demo = ({ initial, subject = null, offer = null, plain = false, chooserRow }: DemoProps) => {
  const [kind, setKind] = useState(initial);
  const home = fakeHome(subject, offer);
  const facts: TaskFacts = {
    memberCount: home.facts.memberCount,
    groupType: null,
  };
  const view = tasksFor(kind, subject, facts, CAPS);
  const open = chooserRow ? [...view.cross, ...view.rows].find((r) => r.id === chooserRow) : null;
  const props: TaskSpineProps = {
    kind,
    onKindChange: setKind,
    view,
    subjectName: subject?.name ?? null,
    plain,
    onPress: fn(),
    openRowId: open?.id ?? null,
    chooserId: 'demo-chooser',
    chooser:
      open && open.action.kind === 'choose' ? (
        <KindChooser
          id="demo-chooser"
          kind={open.action.chooser}
          title={open.label}
          note={open.action.note}
          search={undefined}
          searchEnabled={false}
          tabEntity={null}
          pins={[
            { kind: 'group', id: '00gFAKE0000000000002', name: 'Sales' },
            { kind: 'group', id: '00gFAKE0000000000003', name: 'Sales – EMEA' },
          ]}
          returnFocusTo={{ current: null }}
          onPick={fn()}
          onClose={fn()}
        />
      ) : undefined,
    rowRef: () => () => {},
    describedBy: 'demo-contract',
    foot: plain ? undefined : (
      <SubjectFoot home={home} host="example.okta.com" onOpenPage={fn()} onChipGone={fn()} />
    ),
  };
  return (
    <div className="w-[448px] space-y-3">
      <TaskSpine {...props} />
      <p id="demo-contract" className="px-0.5 text-xs text-neutral-600">
        Each task leads to the page or check that answers it. Nothing changes in Okta until you
        confirm there.
      </p>
    </div>
  );
};

/** Home's one container of tasks. */
const meta = {
  title: 'Components/App screens/Home/Spine/TaskSpine',
  component: Demo,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Spine: the kinds down the left edge as a vertical tablist (shared `Tabs`, `spine`), ' +
          'the chosen kind’s rows in the body, which is the tabpanel its tab labels. With a ' +
          'subject of another kind in use, the rows that take its name come first under “With ' +
          '…”. The foot holds the Okta tab’s chip, which takes no layout space.',
      },
    },
  },
  args: { initial: 'users' },
} satisfies Meta<typeof Demo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest, the Okta tab on a user: the chip offers them; the rows are generic, the first marked Start here. */
export const AtRest: Story = {
  args: { offer: ADA },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole('tablist', { name: 'Tasks by kind' });
    await expect(list).toHaveAccessibleDescription(/Nothing changes in Okta/);
    await expect(canvas.getByRole('tabpanel', { name: 'Users' })).toBeInTheDocument();
    // The chip is in the spine's foot: outside the tablist and outside the rows.
    const chip = canvas.getByRole('button', { name: /Okta tab is on user Ada Lovelace/ });
    await expect(within(list).queryByRole('button', { name: /Okta tab/ })).toBeNull();
    await expect(
      within(canvas.getByRole('tabpanel')).queryByRole('button', { name: /Okta tab/ }),
    ).toBeNull();
    await expect(chip).toHaveTextContent('Okta tab');
    await expect(canvas.getAllByRole('button', { name: /Start here/ })).toHaveLength(1);
    canvas.getByRole('tab', { name: 'Users' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(canvas.getByRole('tabpanel', { name: 'Groups' })).toBeInTheDocument();
  },
};

/** Ada in use, Groups chosen: the one row that involves a user rises under "With Ada Lovelace". */
export const GroupsWithAUserInUse: Story = {
  args: { initial: 'groups', subject: ADA },
  play: async ({ canvasElement }) => {
    const panel = within(within(canvasElement).getByRole('tabpanel', { name: 'Groups' }));
    await expect(panel.getByText('With Ada Lovelace')).toBeInTheDocument();
    const rows = panel.getAllByRole('button');
    await expect(rows[0]).toHaveTextContent('Check Ada Lovelace’s membership in a group');
    // The name wins over the teaching mark: a row with the subject's name carries none.
    await expect(panel.queryByText('Start here')).toBeNull();
  },
};

/** Engineering in use: every Groups row takes its name and states its roster cost. */
export const GroupInUse: Story = {
  args: { initial: 'groups', subject: ENG },
};

/**
 * A long group name in use: every label stays one line, only the name shortens
 * (its possessive stays attached), and no row carries Start here, so the first
 * row is one unit, level with the first kind.
 */
export const LongGroupName: Story = {
  args: {
    initial: 'groups',
    subject: { ...ENG, name: 'Engineering – Platform – EMEA Contractors' },
  },
  play: async ({ canvasElement }) => {
    const panel = within(within(canvasElement).getByRole('tabpanel'));
    await expect(panel.queryByText('Start here')).toBeNull();
    const first = panel.getAllByRole('button')[0];
    // The visible label may ellipsize; the accessible name keeps it whole.
    await expect(first).toHaveAccessibleName(
      /View Engineering – Platform – EMEA Contractors’s members and sources/,
    );
  },
};

/** A long user name in use, the same way. */
export const LongUserName: Story = {
  args: { subject: { ...ADA, name: 'Bartholomew Featherstonehaugh-Smythe' } },
};

/** No Okta tab: the kinds still switch; every row is plain text; no chip. */
export const NoOktaTab: Story = {
  args: { plain: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole('tabpanel')).queryByRole('button')).toBeNull();
    await userEvent.click(canvas.getByRole('tab', { name: 'Rules' }));
    await expect(canvas.getByRole('tabpanel', { name: 'Rules' })).toHaveTextContent(
      'View a rule in plain words',
    );
  },
};

/** The last kind selected: two rows, and the foot opens with the join's top line. */
export const Policies: Story = {
  args: { initial: 'policies', offer: ENG },
};

/** A row with no subject to answer it opens its chooser in place, under the row. */
export const ChooserOpen: Story = {
  args: { initial: 'groups', chooserRow: 'members' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('button', { name: /View group members and sources/ });
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(
      canvas.getByRole('dialog', { name: 'View group members and sources' }),
    ).toBeInTheDocument();
  },
};

/**
 * The chip takes no space: Spine with and without the Okta tab's chip. The foot
 * is drawn either way, and the chip lives inside it, outside the tablist and the
 * rows, so its appearing adds no box to either column. (The headless story runner
 * applies no Tailwind, so the geometry itself — every row and kind at the same
 * offset — is measured against the real stylesheet in the Storybook pixel pass,
 * not here.)
 */
export const ChipTakesNoSpace: Story = {
  render: () => (
    <div className="flex gap-4">
      <div data-testid="without">
        <Demo initial="users" />
      </div>
      <div data-testid="with">
        <Demo initial="users" offer={ADA} />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const footOf = (id: string) => {
      const list = within(canvas.getByTestId(id)).getByRole('tablist');
      const foot = list.nextElementSibling;
      if (!foot) throw new Error(`No foot in ${id}`);
      return foot;
    };
    await expect(footOf('without').childElementCount).toBe(0);
    const chip = within(canvas.getByTestId('with')).getByRole('button', { name: /Okta tab/ });
    await expect(footOf('with').contains(chip)).toBe(true);
    // Both columns hold the same tabs and rows whether or not the chip is there.
    const count = (id: string) =>
      canvas.getByTestId(id).querySelectorAll('[role="tab"], [data-task]').length;
    await expect(count('with')).toBe(count('without'));
  },
};
