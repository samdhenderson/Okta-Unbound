import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import RuleBuilderView, { type RuleBuilderViewProps } from './RuleBuilderView';
import {
  ruleDraftKey,
  useRuleDrafts,
  type RuleDraftKey,
  type RuleDraftMode,
} from './useRuleDrafts';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import type { FormattedRule } from '../../../../shared/types';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';

const GROUP_A = '00gFAKE0000000000001';
const GROUP_B = '00gFAKE0000000000002';
const RULE_ID = '00rFAKE0000000000001';

/** Group chips are `EntityLink`s, which need a navigation host to be openable. */
const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

const rule: FormattedRule = {
  id: RULE_ID,
  name: 'Engineering – Auto-assign by department',
  status: 'ACTIVE',
  condition: `user.department == "Engineering" AND isMemberOfAnyGroup("${GROUP_B}")`,
  conditionExpression: `user.department == "Engineering" AND isMemberOfAnyGroup("${GROUP_B}")`,
  groupIds: [GROUP_A],
  groupNames: ['Engineering – All'],
  allGroupNamesMap: { [GROUP_A]: 'Engineering – All', [GROUP_B]: 'Full-time employees' },
  userAttributes: ['department'],
  created: '2024-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
};

/** The org schema the editor's `user.` completions read: base, then custom. */
const profileSchema: OktaUserProfileSchema = {
  definitions: {
    base: {
      properties: {
        department: { type: 'string', title: 'Department' },
        division: { type: 'string', title: 'Division' },
        email: { type: 'string', title: 'Primary email' },
      },
    },
    custom: { properties: { deskLocation: { type: 'string', title: 'Desk location' } } },
  },
};

/** Story-only props: an optional draft to start the store with, and the editor it is in. */
type HarnessProps = Omit<RuleBuilderViewProps, 'drafts'> & {
  initialDraft?: string;
  initialMode?: RuleDraftMode;
};

/** Mounts the tab's draft store around the rung, as `RulesTab` does. */
const Harness = ({ initialDraft, initialMode = 'text', ...props }: HarnessProps) => {
  const drafts = useRuleDrafts(
    initialDraft === undefined
      ? []
      : [[props.draftKey, { source: initialDraft, mode: initialMode }]],
  );
  return <RuleBuilderView {...props} drafts={drafts} />;
};

/** The condition builder rung: text editor, read-back with named groups, Copy. */
const meta = {
  title: 'Components/App screens/Rules/RuleBuilderView',
  component: Harness,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The builder rung: a group-rule condition as editable mono text, read back with its ' +
          'group ids shown as named chips once it parses, under a strip holding **Save** (or ' +
          '**Create**) and **Copy expression**. These stories mount no write side, so Save is ' +
          'withheld and the Condition section states why, once.\n\n' +
          'Text that does not parse states where parsing stopped (line and column) under the ' +
          'field. The header is `RulesTab`’s (`ruleBuilderIdentity`), so the body never repeats ' +
          'the rule’s name as a title; the envelope section above the condition edits the name, ' +
          'targets and shows exclusions (`RuleEnvelopeSection`). ' +
          'The text lives in the tab’s draft store, so these stories wrap the rung in one.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <div className="p-(--sp-gutter)">
          <Story />
        </div>
      </NavigationProvider>
    ),
  ],
  args: {
    draftKey: ruleDraftKey(RULE_ID),
    rule,
    requestGroupNames: fn(),
    getUserProfileSchema: fn(async () => profileSchema),
    oktaOrigin: 'https://example.okta.com',
    // Nothing scrolls in a story, so the strip renders at its resting geometry.
    sticky: false,
  },
  argTypes: {
    draftKey: { description: 'Which draft this rung edits.' },
    rule: {
      description: 'The rule being drafted against; `null` for a new rule.',
    },
    resolveGroupName: {
      description: 'The tab’s group-name resolver, asked after the rule’s own name map.',
    },
    requestGroupNames: {
      description: 'Asks the resolver for the ids the read-back is about to print.',
    },
    isActive: {
      description: 'Whether the tab is on screen; gates the name requests and the schema fetch.',
    },
    getUserProfileSchema: {
      description: 'Fetches the org profile schema the `user.` completions read.',
    },
    oktaOrigin: { description: 'The Okta org origin, which keys the cached schema.' },
  },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * An existing rule, no draft yet: the editor holds the live condition, it parses, and
 * the read-back names the group the condition points at.
 */
export const ExistingRuleValid: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('textbox', { name: 'Condition expression' })).toHaveValue(
      rule.conditionExpression,
    );
    await expect(canvas.getByRole('textbox', { name: 'Condition expression' })).not.toHaveAttribute(
      'aria-invalid',
    );
    await expect(canvas.getByRole('button', { name: 'Copy expression' })).toBeEnabled();
  },
};

/**
 * A draft that does not parse: the field is marked invalid, the note under it says
 * where parsing stops, and Copy still works — the text is the admin's to take.
 */
export const UnparseableText: Story = {
  args: {
    initialDraft: 'user.department == "Engineering"\n  AND user.title = "Manager"',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Condition expression' });
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(
      '“=” is not part of an expression. Line 2, character 18.',
    );
    await expect(canvas.queryByText('Reads as')).not.toBeInTheDocument();
    await expect(canvas.getByRole('tab', { name: 'Visual' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(canvas.getByText('Visual comes back once the text parses.')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Copy expression' })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    await expect(canvas.getByRole('button', { name: 'Discard draft' })).toBeInTheDocument();
  },
};

/**
 * No Okta tab: the rung states its own consequence once, at the top — what still
 * works and what does not. The connection and how to fix it are the panel's
 * connection banner's to say. The Condition description, the groups field and the
 * preview do not repeat it.
 */
export const DisconnectedRung: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText(/You can edit and copy this condition/)).toHaveLength(1);
    await expect(canvas.queryByText(/Open an Okta admin tab to connect/)).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Copy expression' })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  },
};

/**
 * Discard draft is behind More and asks first. The confirm says what is dropped and
 * that it cannot be undone; keeping the draft leaves the edit and its Undo in place.
 */
export const DiscardConfirm: Story = {
  args: { initialDraft: 'user.department == "Sales"' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Condition expression' }),
      ' && user.title == "Lead"',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Discard draft' }));
    const dialog = within(await within(document.body).findByRole('dialog'));
    await expect(dialog.getByText(/cannot be undone/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Keep draft' }));
    await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
    await expect(canvas.getByRole('button', { name: 'Undo edit' })).toBeEnabled();
  },
};

/**
 * A new rule with nothing typed: no targets section, no error, and Copy waits for text.
 * Typing a condition brings the read-back in.
 */
export const NewRuleEmpty: Story = {
  args: { draftKey: 'new:1' satisfies RuleDraftKey, rule: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Condition expression' });
    await expect(field).toHaveValue('');
    await expect(field).not.toHaveAttribute('aria-invalid');
    await expect(canvas.queryByRole('button', { name: 'Copy expression' })).toBeNull();
    await expect(canvas.queryByText('Then add to groups')).not.toBeInTheDocument();

    await userEvent.type(field, 'user.title == "Manager"');
    await expect(field).not.toHaveAttribute('aria-invalid');
  },
};

/**
 * Completions as you type: `user.de` offers the schema's matching attributes with
 * their types. ArrowDown points at the first, Enter accepts it, and the caret stays
 * in the field after the inserted name.
 */
export const SuggestAttribute: Story = {
  args: { draftKey: 'new:2' satisfies RuleDraftKey, rule: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Condition expression' });

    await userEvent.type(field, 'user.de');
    const listbox = await canvas.findByRole('listbox', { name: 'Suggestions' });
    await expect(field).toHaveAttribute('aria-controls', listbox.id);
    await expect(
      await within(listbox).findByRole('option', { name: /deskLocation/ }),
    ).toBeInTheDocument();
    const department = within(listbox).getByRole('option', { name: /department/ });
    await expect(field).not.toHaveAttribute('aria-activedescendant');

    await userEvent.keyboard('{ArrowDown}');
    await expect(department).toHaveAttribute('aria-selected', 'true');
    await expect(field).toHaveAttribute('aria-activedescendant', department.id);

    await userEvent.keyboard('{Enter}');
    await expect(field).toHaveValue('user.department');
    await expect(field).toHaveFocus();
    await expect(canvas.queryByRole('listbox')).not.toBeInTheDocument();
    await expect((field as HTMLTextAreaElement).selectionStart).toBe('user.department'.length);
  },
};

/** Escape closes the list and keeps the text; inside a string nothing is offered. */
export const SuggestEscapeAndStrings: Story = {
  args: { draftKey: 'new:3' satisfies RuleDraftKey, rule: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Condition expression' });

    await userEvent.type(field, 'String.toL');
    await expect(await canvas.findByRole('option', { name: /lowercased/ })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('listbox')).not.toBeInTheDocument();
    await expect(field).toHaveValue('String.toL');

    await userEvent.clear(field);
    await userEvent.type(field, 'user.title == "user.de');
    await expect(canvas.queryByRole('listbox')).not.toBeInTheDocument();
  },
};

/**
 * The lint beneath the editor: a misspelt attribute is reported once the text settles,
 * with the schema attribute it means. The location selects the misspelling in the
 * field, and the fix rewrites it in place.
 */
export const LintFixUnknownAttribute: Story = {
  args: { draftKey: 'new:4' satisfies RuleDraftKey, rule: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('textbox', { name: 'Condition expression' });

    await userEvent.type(field, 'user.departmnt == "x"');
    await expect(
      await canvas.findByText(
        'user.departmnt is not an attribute of the org’s default user profile. The schema has user.department.',
      ),
    ).toBeInTheDocument();
    // The editor's completions keep a status line of their own, so this one is found by text.
    await expect(canvas.getByText('1 issue')).toHaveAttribute('role', 'status');

    await userEvent.click(
      canvas.getByRole('button', { name: 'Select line 1, column 1 in the editor' }),
    );
    await expect(field).toHaveFocus();
    await expect((field as HTMLTextAreaElement).selectionStart).toBe(0);
    await expect((field as HTMLTextAreaElement).selectionEnd).toBe(14);

    await userEvent.click(canvas.getByRole('button', { name: 'Use user.department' }));
    await expect(field).toHaveValue('user.department == "x"');
    await expect(field).toHaveFocus();
    await waitFor(() =>
      expect(canvas.queryByRole('button', { name: 'Use user.department' })).not.toBeInTheDocument(),
    );
  },
};

/** The block of the comparison whose text is `text`, as a screen reader names it. */
const conditionBlock = (canvas: ReturnType<typeof within>, text: string) =>
  canvas.getByRole('listitem', { name: `Condition: ${text}` });

/**
 * Visual mode on a two-clause draft: the Condition section shows expression blocks
 * instead of the text field, each comparison with its Comparison select and its
 * Compared with field. Typing a new value rewrites only that literal in the source,
 * which the footer's disclosure shows read-only — and the Text editor holds the same
 * bytes.
 */
export const VisualTwoClauses: Story = {
  args: {
    initialDraft: 'user.department == "Engineering" AND user.title == "Manager"',
    initialMode: 'visual',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = canvas.getByRole('tablist', { name: 'Condition editor mode' });
    await expect(within(editor).getByRole('tab', { name: 'Visual' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(
      canvas.queryByRole('textbox', { name: 'Condition expression' }),
    ).not.toBeInTheDocument();

    await expect(
      within(conditionBlock(canvas, 'user.department == "Engineering"')).getByRole('combobox', {
        name: 'Operator',
      }),
    ).toHaveValue('is');

    const value = within(conditionBlock(canvas, 'user.title == "Manager"')).getByRole('textbox', {
      name: 'Compared with',
    });
    await userEvent.clear(value);
    await userEvent.type(value, 'Director');
    await expect(
      within(conditionBlock(canvas, 'user.title == "Director"')).getByRole('textbox', {
        name: 'Compared with',
      }),
    ).toHaveFocus();

    const footer = canvas.getByRole('button', { name: /^Expression · \d+ chars$/ });
    await userEvent.click(footer);
    await expect(footer).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(within(editor).getByRole('tab', { name: 'Text' }));
    await expect(canvas.getByRole('textbox', { name: 'Condition expression' })).toHaveValue(
      'user.department == "Engineering" AND user.title == "Director"',
    );
  },
};

/**
 * Visual mode on a draft that calls a function the editor does not know: the comparison
 * around it is a row, and the unknown call stays as written, with
 * why — and **Open in Text to edit** opens the text editor with exactly that call selected.
 */
export const VisualWithIsland: Story = {
  args: {
    initialDraft: 'user.department == "Engineering" AND frobnicate(user.title) == "x"',
    initialMode: 'visual',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Parses')).toBeInTheDocument();

    await userEvent.click(
      canvas.getByRole('button', {
        name: 'frobnicate(user.title). Kept as written. Calls a function Visual does not know. Open in Text to edit',
      }),
    );
    const field = canvas.getByRole('textbox', {
      name: 'Condition expression',
    }) as HTMLTextAreaElement;
    await waitFor(() => expect(field).toHaveFocus());
    await expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(
      'frobnicate(user.title)',
    );
  },
};
