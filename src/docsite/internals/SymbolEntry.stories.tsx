import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import SymbolEntry from './SymbolEntry';
import { classEntryFixture, moduleFixture } from './internalsFixture';
import type { Entry } from './types';

const entries = moduleFixture.entries ?? [];
const named = (name: string): Entry => {
  const found = entries.find((e) => e.name === name);
  if (!found) throw new Error(`moduleFixture has no entry named ${name}`);
  return found;
};

/** One declaration on a module page: signature and first sentence, its detail on expand. */
const meta = {
  title: 'Components/Docs site/Internals/SymbolEntry',
  component: SymbolEntry,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Controlled: the page owns `open`. An entry with nothing beyond its signature and first sentence has no disclosure. An `internal` or `private` entry is hidden unless `showInternal` is on or a link landed on it.',
      },
    },
  },
  args: {
    pageId: moduleFixture.id,
    open: false,
    showInternal: false,
    onToggle: fn(),
  },
  argTypes: {
    entry: { description: 'The declaration, from the generator.' },
    open: { description: 'Whether the detail is showing.' },
    showInternal: { description: 'Show private, protected and internal members.' },
    revealed: {
      description: 'The anchor a link landed on, shown even when its visibility is off.',
    },
  },
} satisfies Meta<typeof SymbolEntry>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = { args: { entry: named('fetchPolicyList') } };

export const Expanded: Story = { args: { entry: named('fetchPolicyList'), open: true } };

export const InternalHidden: Story = { args: { entry: named('isoFetchedAt') } };

export const InternalShown: Story = {
  args: { entry: named('isoFetchedAt'), showInternal: true, open: true },
};

export const ClassWithPrivateMembers: Story = {
  args: { entry: classEntryFixture, open: true, showInternal: true },
};

export const ClassPrivateMembersHidden: Story = {
  args: { entry: classEntryFixture, open: true },
};
