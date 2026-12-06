import type { Meta, StoryObj } from '@storybook/react-vite';
import SignatureBlock, { TypeText } from './CodeTokens';
import { moduleFixture } from './internalsFixture';

const fetchPolicyList = moduleFixture.entries?.find((e) => e.name === 'fetchPolicyList');

/** A declaration's signature as a code block. */
const meta = {
  title: 'Components/Docs site/Internals/CodeTokens',
  component: SignatureBlock,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Tokens are `[text, class?, href?]`: a token with an `href` is a link, one with a class letter is coloured, and a bare one is plain text. `TypeText` is the inline form for table cells.',
      },
    },
  },
  argTypes: {
    tokens: { description: 'The signature as runs of text.' },
  },
} satisfies Meta<typeof SignatureBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Signature: Story = { args: { tokens: fetchPolicyList?.sig } };

export const Short: Story = {
  args: {
    tokens: [
      ['export', 'k'],
      [' '],
      ['const', 'k'],
      [' '],
      ['AUTH_POLICY_TYPE', 't'],
      [' = '],
      ["'ACCESS_POLICY'", 's'],
    ],
  },
};

export const InlineType: Story = {
  args: { tokens: undefined },
  render: () => (
    <TypeText
      tokens={[
        ['Promise', 't'],
        ['<', 'p'],
        ['EntityKey', 't', '?path=/docs/internals-sidepanel-cache-entitycache--docs#e-EntityKey'],
        ['>', 'p'],
      ]}
    />
  ),
};
