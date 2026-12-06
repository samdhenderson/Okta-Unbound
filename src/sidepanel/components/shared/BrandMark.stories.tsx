import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import BrandMark, { type BrandMarkProps, type BrandMarkSize } from './BrandMark';
import Button from './Button';
import type { MarkRole, MarkStates } from './brandMarkRules';

/** The Unbound mark: 18 keys that rest as a U and roll into a ring in motion. */
const meta = {
  title: 'Components/Design system/BrandMark',
  component: BrandMark,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The Unbound mark. It rests as the **U** and becomes the **ring** whenever it is in ' +
          'motion: syncing, loading, processing, detecting and throttled roll or ripple the ring; ' +
          'no Okta tab pulls the ring into the dot; determinate progress lights the ring’s keys. ' +
          'Pick a `role` and a `state`; the rules pick formation and colour.\n\n' +
          'U↔ring is a scripted move (one clockwise wave into the U, about 1.18s; the right side ' +
          'curling first into the ring, about 0.65s), not a spring. `shape="ring"` makes the still ' +
          'ring the rest shape: the small icon on an action that opens an Okta tab. A `Button` ' +
          'takes the same ring as `icon="okta-ring"`.\n\n' +
          'Sizes: `icon` 16px, `inline` 20px, `action` 28px, `masthead` 34px, `seal` 40px. It ' +
          'never animates below 24px, under reduced motion, or when `still` is set. Without ' +
          '`onClick` it is an image named "Unbound"; `decorative` hides it beside a text label.',
      },
    },
  },
  argTypes: {
    role: {
      description: 'What the mark reports: `seal`, `action`, `progress`, `activity`, `empty`.',
    },
    state: { description: 'The role’s current state. Absent rests on the rest shape.' },
    shape: { description: 'The rest shape: `u` (default), or `ring` for the Okta-action icon.' },
    value: { description: 'Determinate progress, 0–1, for `progress` and `activity`.' },
    size: { description: 'Overrides the role’s default size.' },
    colorway: { description: 'The colour at rest: `ink`, `primary` or `inverse`.' },
    nudge: { description: 'Optical px offset; `-1` when the mark leads a text column.' },
    still: { description: 'Forces the still mark: colour, shape and the dot only, no motion.' },
    decorative: { description: 'Hides the mark from assistive technology.' },
    onClick: { description: 'Makes the mark a button. Requires `ariaLabel`.' },
    ariaLabel: { description: 'Accessible name; required with `onClick`.' },
    className: { description: 'Extra layout classes on the outermost element.' },
  },
  args: { size: 'seal' },
} satisfies Meta<typeof BrandMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The mark at rest: the U, an image named "Unbound". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('img', { name: 'Unbound' })).toBeVisible();
  },
};

/** The ring variant: the still ring, as the icon on an action that opens an Okta tab. */
export const RingVariant: Story = {
  render: () => (
    <div className="flex items-center gap-6">
      <BrandMark shape="ring" size="icon" />
      <BrandMark shape="ring" size="inline" />
      <BrandMark shape="ring" size="seal" />
      <Button size="sm" icon="okta-ring">
        Open in new tab
      </Button>
    </div>
  ),
};

/** U ↔ ring: toggle the rest shape and watch the wave. */
export const Transition: Story = {
  parameters: { motion: 'on' },
  render: function TransitionStory() {
    const [ring, setRing] = useState(false);
    return (
      <div className="flex flex-col items-center gap-6">
        <BrandMark shape={ring ? 'ring' : 'u'} size="seal" colorway="primary" />
        <Button size="sm" onClick={() => setRing((r) => !r)}>
          {ring ? 'Roll into the U' : 'Roll into the ring'}
        </Button>
      </div>
    );
  },
};

/** Busy and back: syncing unrolls the U into the rolling ring; idle waves it home. */
export const SyncingToggle: Story = {
  parameters: { motion: 'on' },
  render: function SyncingToggleStory() {
    const [busy, setBusy] = useState(false);
    return (
      <div className="flex flex-col items-center gap-6">
        <BrandMark role="action" state={busy ? 'syncing' : 'idle'} size="seal" />
        <Button size="sm" onClick={() => setBusy((b) => !b)}>
          {busy ? 'Finish syncing' : 'Start syncing'}
        </Button>
      </div>
    );
  },
};

const ROLE_STATES: { [R in MarkRole]: MarkStates[R][] } = {
  seal: ['connected', 'detecting', 'offline'],
  action: ['idle', 'syncing', 'throttled', 'synced', 'failed'],
  progress: ['loading', 'done', 'failed'],
  activity: ['idle', 'processing', 'throttled', 'cooldown', 'cancelling'],
  empty: ['waiting', 'still'],
};

const ROLES = Object.keys(ROLE_STATES) as MarkRole[];

/** One labelled cell. */
const Cell = ({ label, ...mark }: BrandMarkProps & { label: string }) => (
  <div className="flex w-24 flex-col items-center gap-2">
    <div className="flex h-12 items-center">
      <BrandMark {...mark} />
    </div>
    <span className="text-xs text-neutral-600">{label}</span>
  </div>
);

/** Every role in every state, live. Progress and activity also show a determinate fill. */
export const RolesAndStates: Story = {
  parameters: { motion: 'on' },
  render: () => (
    <div className="flex flex-col gap-6">
      {ROLES.map((role) => (
        <div key={role} className="flex flex-col gap-2">
          <span className="text-sm font-medium text-neutral-700">{role}</span>
          <div className="flex flex-wrap gap-4">
            {ROLE_STATES[role].map((state) => (
              <Cell key={state} {...({ role, state } as BrandMarkProps)} label={state} />
            ))}
            {role === 'progress' && (
              <Cell role="progress" state="loading" value={0.6} label="loading 60%" />
            )}
            {role === 'activity' && (
              <Cell role="activity" state="processing" value={0.35} label="processing 35%" />
            )}
          </div>
        </div>
      ))}
    </div>
  ),
};

const SIZES: BrandMarkSize[] = ['icon', 'inline', 'action', 'masthead', 'seal'];
const SIZE_LABEL: Record<BrandMarkSize, string> = {
  icon: 'icon 16',
  inline: 'inline 20',
  action: 'action 28',
  masthead: 'masthead 34',
  seal: 'seal 40',
};

/** The five sizes, at rest and syncing. Below 24px the mark is still, so it shows the still ring. */
export const Sizes: Story = {
  parameters: { motion: 'on' },
  render: () => (
    <div className="flex flex-col gap-6">
      <div className="flex items-end gap-6">
        {SIZES.map((size) => (
          <Cell key={size} size={size} label={SIZE_LABEL[size]} />
        ))}
      </div>
      <div className="flex items-end gap-6">
        {SIZES.map((size) => (
          <Cell key={size} role="action" state="syncing" size={size} label="syncing" />
        ))}
      </div>
    </div>
  ),
};

/** Determinate progress: lit keys on the ring, clockwise from the top, an eighteenth a step. */
export const ProgressFill: Story = {
  render: () => (
    <div className="flex gap-4">
      {[0, 0.25, 0.5, 0.75, 1].map((value) => (
        <Cell key={value} role="progress" state="loading" value={value} label={`${value * 100}%`} />
      ))}
    </div>
  ),
};

/** The colourways: ink and primary on white, white on primary. */
export const Colorways: Story = {
  render: () => (
    <div className="flex items-center gap-6">
      <BrandMark size="seal" colorway="ink" />
      <BrandMark size="seal" colorway="primary" />
      <span className="rounded-lg bg-primary p-2">
        <BrandMark size="seal" colorway="inverse" />
      </span>
    </div>
  ),
};

/** With `onClick` the mark is a button named by `ariaLabel`; it turns brand on hover. */
export const Clickable: Story = {
  args: { onClick: fn(), ariaLabel: 'Open Unbound' },
  play: async ({ args, canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Open Unbound' });
    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};

/** A clickable seal with no Okta tab is the dot, and the button is disabled. */
export const Disabled: Story = {
  args: { role: 'seal', state: 'offline', onClick: fn(), ariaLabel: 'Open Unbound' },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Open Unbound' });
    await expect(button).toBeDisabled();
  },
};

/** Leading a text column: the lockup, with `nudge={-1}` lining the U up with the text. */
export const Lockup: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <BrandMark size="seal" colorway="primary" nudge={-1} decorative />
      <div className="flex flex-col">
        <span className="text-xl font-semibold text-neutral-900">Unbound</span>
        <span className="text-xs text-neutral-600">for Okta</span>
      </div>
    </div>
  ),
};
