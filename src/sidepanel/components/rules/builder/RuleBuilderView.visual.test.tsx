/**
 * The builder rung in visual mode: every block intent lands as an edit of the one
 * source text, which the text editor then shows. Switching editors never changes a
 * byte, a refused edit says why beside its block, and an island hands its span to
 * the text editor.
 *
 * The rung runs unconnected (no schema fetch, no write side), so blocks read their
 * type off the literal and the attribute picker offers Okta's base attributes untyped.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleBuilderView from './RuleBuilderView';
import { useRuleDrafts, type RuleDraftKey, type RuleDraftMode } from './useRuleDrafts';
import type { RuleBuilderSaveHost } from './useRuleConditionRun';
import { executeRuleCreate } from '../../../hooks/ruleEditRun';

vi.mock('../../../hooks/ruleEditRun', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../hooks/ruleEditRun')>()),
  executeRuleCreate: vi.fn(),
}));

const KEY: RuleDraftKey = 'new:1';

const Harness = ({ source, mode = 'visual' }: { source: string; mode?: RuleDraftMode }) => {
  const drafts = useRuleDrafts([[KEY, { source, mode }]]);
  return <RuleBuilderView draftKey={KEY} rule={null} drafts={drafts} sticky={false} />;
};

/** The block of the comparison whose text is `text`. */
const block = (text: string) => screen.getByRole('listitem', { name: `Condition: ${text}` });
/** The value field on a comparison's right-hand side. */
const valueIn = (text: string) =>
  within(block(text)).getByRole('textbox', { name: 'Compared with' });

/** Open a row's ⋯ menu and choose Delete. */
async function deleteRow(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(within(block(text)).getByRole('button', { name: /^More actions for/ }));
  await user.click(screen.getByRole('menuitem', { name: /^Delete/ }));
}

/** The operator select on a comparison's row. */
const operatorIn = (text: string) =>
  within(block(text)).getByRole('combobox', { name: 'Operator' });
/** A group's mode select: all, any or none. */
const matchSelect = () => screen.getByRole('combobox', { name: 'Match' });

const pill = (name: 'Visual' | 'Text') =>
  within(screen.getByRole('tablist', { name: 'Condition editor mode' })).getByRole('tab', { name });

/** Switch to the text editor and read what it holds. */
async function textNow(user: ReturnType<typeof userEvent.setup>): Promise<string> {
  await user.click(pill('Text'));
  return (screen.getByRole('textbox', { name: 'Condition expression' }) as HTMLTextAreaElement)
    .value;
}

describe('RuleBuilderView — visual mode', () => {
  it('shows blocks, not the text field, and marks Visual as the selected editor', () => {
    render(<Harness source={'user.department == "Sales" && user.title == "Lead"'} />);
    expect(pill('Visual')).toHaveAttribute('aria-selected', 'true');
    expect(pill('Text')).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('textbox', { name: 'Condition expression' })).toBeNull();
    expect(operatorIn('user.department == "Sales"')).toHaveValue('is');
    expect(valueIn('user.title == "Lead"')).toHaveValue('Lead');
  });

  it('writes an operator change into the source text', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.department == "Sales" && user.title == "Lead"'} />);
    await user.selectOptions(operatorIn('user.department == "Sales"'), 'isNot');
    expect(await textNow(user)).toBe('user.department != "Sales" && user.title == "Lead"');
  });

  it('shows a comparison with null as written, with no value field', () => {
    render(<Harness source={'user.department == null && user.title == "Lead"'} />);
    expect(
      within(block('user.department == null')).queryByRole('textbox', { name: 'Compared with' }),
    ).toBeNull();
    expect(operatorIn('user.department == null')).toHaveValue('isNotSet');
  });

  it('writes a typed value into the source, keeping focus in the value field', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.title == "Lead"'} />);
    const value = valueIn('user.title == "Lead"');
    await user.clear(value);
    await user.type(value, 'Manager');
    expect(valueIn('user.title == "Manager"')).toHaveFocus();
    expect(await textNow(user)).toBe('user.title == "Manager"');
  });

  it('switches to text and back without changing a byte, islands and spacing included', async () => {
    const user = userEvent.setup();
    const source = 'user.department=="Sales"   AND\n  frobnicate(user.title) == "x"';
    render(<Harness source={source} />);
    expect(
      screen.getByRole('button', {
        name: 'frobnicate(user.title). Kept as written. Calls a function Visual does not know. Open in Text to edit',
      }),
    ).toBeInTheDocument();
    expect(await textNow(user)).toBe(source);
    await user.click(pill('Visual'));
    expect(await textNow(user)).toBe(source);
  });

  it('deletes a block with its connective', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.department == "Sales" && user.title == "Lead"'} />);
    await deleteRow(user, 'user.department == "Sales"');
    expect(
      screen.queryByRole('listitem', { name: 'Condition: user.department == "Sales"' }),
    ).toBeNull();
    expect(await textNow(user)).toBe('user.title == "Lead"');
  });

  it('wraps an attribute in Lower case through the slot’s function picker', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.title == "Lead"'} />);
    await user.click(
      within(block('user.title == "Lead"')).getByRole('button', {
        name: 'Change attribute user.title',
      }),
    );
    await user.type(screen.getByRole('combobox', { name: 'Search attributes' }), 'lower');
    await user.click(screen.getByRole('option', { name: /^Lower case/ }));
    expect(block('String.toLowerCase(user.title) == "Lead"')).toBeInTheDocument();
    expect(await textNow(user)).toBe('String.toLowerCase(user.title) == "Lead"');
  });

  it('switches a group between All and Any', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.department == "Sales" AND user.title == "Lead"'} />);
    await user.selectOptions(matchSelect(), 'any');
    expect(await textNow(user)).toBe('user.department == "Sales" OR user.title == "Lead"');
  });

  it('states a refused edit beside its block and leaves the text as it was', async () => {
    const user = userEvent.setup();
    const source = 'user.title == "Sales" && user.level == "2"';
    render(<Harness source={source} />);
    block('user.title == "Sales"').focus();
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(within(block('user.title == "Sales"')).getByRole('alert')).toHaveTextContent(
      'Not applied: this row is already at the top.',
    );
    expect(await textNow(user)).toBe(source);
  });

  it('adds a condition chosen in the attribute picker at the end of the group', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.title == "Lead"'} />);
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    await user.type(
      screen.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
      'department',
    );
    await user.click(screen.getByRole('option', { name: /user\.department$/ }));
    expect(block('user.department == ""')).toBeInTheDocument();
    expect(await textNow(user)).toBe('user.title == "Lead" && user.department == ""');
  });

  it('hands an island to the text editor with its span selected', async () => {
    const user = userEvent.setup();
    const island = 'frobnicate(user.title)';
    const source = `user.department == "Sales" && ${island} == "x"`;
    render(<Harness source={source} />);
    await user.click(
      screen.getByRole('button', {
        name: `${island}. Kept as written. Calls a function Visual does not know. Open in Text to edit`,
      }),
    );
    const field = screen.getByRole('textbox', {
      name: 'Condition expression',
    }) as HTMLTextAreaElement;
    expect(pill('Text')).toHaveAttribute('aria-selected', 'true');
    expect(field).toHaveFocus();
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(island);
  });

  it('shows unparseable text as one island offered only as text', () => {
    render(<Harness source={'user.department = "Sales"'} />);
    expect(
      screen.getByText(/This text does not parse, so Visual has nothing to show\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit in Text' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^More actions for/ })).toBeNull();
    expect(screen.getByText('Does not parse')).toBeInTheDocument();
  });

  it('shows the raw expression read-only behind the footer disclosure', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.title == "Lead"'} />);
    const footer = screen.getByRole('button', { name: 'Expression · 20 chars' });
    expect(footer).toHaveAttribute('aria-expanded', 'false');
    await user.click(footer);
    expect(footer).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Parses')).toBeInTheDocument();
    expect(document.getElementById(footer.getAttribute('aria-controls') ?? '')).toHaveTextContent(
      'user.title == "Lead"',
    );
  });

  it('names what an unparseable condition gets wrong inside its island', () => {
    render(<Harness source={'user.department = "Sales"'} />);
    expect(
      screen.getByText('“=” is not part of an expression. Line 1, character 17.'),
    ).toBeInTheDocument();
  });

  it('says a != true block also matches users where the attribute is not set', () => {
    render(<Harness source={'user.isContractor != true'} />);
    expect(screen.getByText('Also matches users where this is not set.')).toBeInTheDocument();
  });

  it('says Okta cannot evaluate a negated boolean attribute on unset users, so does not match them', () => {
    render(<Harness source={'!user.isContractor'} />);
    expect(
      screen.getByText(
        'Okta can’t evaluate this for users where this is not set, so it does not match them.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Also matches users where this is not set.')).toBeNull();
  });
});

describe('RuleBuilderView — visual mode keeps focus', () => {
  const THREE = 'user.department == "Sales" && user.title == "Lead" && user.city == "Oslo"';

  it('moves focus to the next block when a block is deleted', async () => {
    const user = userEvent.setup();
    render(<Harness source={THREE} />);
    await deleteRow(user, 'user.title == "Lead"');
    expect(block('user.city == "Oslo"')).toHaveFocus();
  });

  it('moves focus to the previous block when the last block is deleted', async () => {
    const user = userEvent.setup();
    render(<Harness source={THREE} />);
    await deleteRow(user, 'user.city == "Oslo"');
    expect(block('user.title == "Lead"')).toHaveFocus();
  });

  it('moves focus to Add condition when the only block is deleted', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.title == "Lead"'} />);
    await deleteRow(user, 'user.title == "Lead"');
    expect(screen.getByRole('button', { name: '+ Add condition' })).toHaveFocus();
  });

  it('returns focus to the block when its refusal is dismissed', async () => {
    const user = userEvent.setup();
    render(<Harness source={'user.title == "Sales" && user.level == "2"'} />);
    block('user.title == "Sales"').focus();
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await user.click(screen.getByRole('button', { name: 'Dismiss message' }));
    // The rung's own disconnected alert stays; the refusal is the one with a dismiss.
    expect(screen.queryByRole('button', { name: 'Dismiss message' })).toBeNull();
    expect(block('user.title == "Sales"')).toHaveFocus();
  });

  it('lands Back to edit on the first block, not a text field that is not there', async () => {
    const user = userEvent.setup();
    vi.mocked(executeRuleCreate).mockResolvedValue({ kind: 'blocked', reason: 'name-taken' });
    const api = new Proxy(
      {},
      { get: (_t, key) => (key === 'then' ? undefined : vi.fn().mockResolvedValue(null)) },
    ) as RuleBuilderSaveHost['api'];
    const host: RuleBuilderSaveHost = {
      api,
      targetTabId: 1,
      onWriteSettled: vi.fn(),
      onActivateRule: vi.fn(),
      onOpenRule: vi.fn(),
    };
    const WithHost = () => {
      const drafts = useRuleDrafts([
        [
          KEY,
          {
            source: 'user.department == "Sales"',
            mode: 'visual',
            envelope: { name: 'Sales', groupIds: ['00gFAKE0000000000001'] },
          },
        ],
      ]);
      return (
        <RuleBuilderView
          draftKey={KEY}
          rule={null}
          drafts={drafts}
          saveHost={host}
          sticky={false}
        />
      );
    };
    render(<WithHost />);
    const strip = screen.getByTestId('rule-builder-action-bar');
    await user.click(within(strip).getByRole('button', { name: 'Create' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Create rule' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Back to edit' }));
    await waitFor(() => expect(block('user.department == "Sales"')).toHaveFocus());
  });
});
