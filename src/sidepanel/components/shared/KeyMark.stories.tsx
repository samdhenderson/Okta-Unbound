import type { Meta, StoryObj } from '@storybook/react-vite';
import KeyMark from './KeyMark';
import type { Formation } from './keyGeometry';

/** The key mark engine, shown by formation name. */
const meta = {
  title: 'Components/Design system/KeyMark',
  component: KeyMark,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The engine behind `BrandMark`: 18 key paths heading for a formation. Moves into and ' +
          'out of the resting `u` run the scripted U↔ring tween; ring-to-ring moves spring each ' +
          'key’s angle and radius, so the mark never collapses through its centre. The loop ' +
          'stops once every key is at rest in a static formation (`u`, `logo`, `bloom`, `dot`).' +
          '\n\nProduct code renders `BrandMark`: the rules live there.',
      },
    },
  },
  argTypes: {
    formation: { description: 'The formation the keys head for.' },
    params: { description: 'Per-formation tuning (wheel speed, settle spring, railroad run).' },
    lit: { description: 'Keys lit clockwise from the top; omit for all 18.' },
    snap: { description: 'Jump to each new formation instead of springing.' },
    className: { description: 'Colour (`text-*`) and size (`size-*`) classes.' },
  },
  args: { formation: 'u', className: 'size-16 text-neutral-900' },
} satisfies Meta<typeof KeyMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The U at rest. */
export const Default: Story = {};

const FORMATIONS: Formation[] = ['u', 'logo', 'bloom', 'roll', 'ripple', 'dot', 'shed'];

/** Every formation, live. `shed` is the railroad's first frame onward; it plays once. */
export const Formations: Story = {
  parameters: { motion: 'on' },
  render: () => (
    <div className="flex flex-wrap gap-10">
      {FORMATIONS.map((formation) => (
        <div key={formation} className="flex w-20 flex-col items-center gap-3">
          <KeyMark
            formation={formation}
            params={formation === 'shed' ? { sweep: 420, dur: 0.9 } : {}}
            className="size-16 text-neutral-900"
          />
          <span className="text-xs text-neutral-600">{formation}</span>
        </div>
      ))}
    </div>
  ),
};

/** Partial fill on the ring: nine of eighteen keys lit. */
export const Lit: Story = {
  args: { formation: 'logo', lit: 9, className: 'size-16 text-primary' },
};
