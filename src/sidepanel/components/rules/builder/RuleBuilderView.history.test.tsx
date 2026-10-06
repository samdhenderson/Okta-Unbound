/**
 * The builder rung's draft undo: Cmd/Ctrl+Z and the strip's **Undo edit** step back
 * through edits made in either editor, Shift+Cmd+Z and Ctrl+Y step forward, and a
 * discard leaves nothing to undo.
 *
 * The rung runs unconnected and holds its own history (no `history` prop), as a
 * story does.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleBuilderView from './RuleBuilderView';
import { useRuleDrafts, type RuleDraftKey, type RuleDraftMode } from './useRuleDrafts';

const KEY: RuleDraftKey = 'new:1';
const SOURCE = 'user.department == "Sales" && user.title == "Lead"';

const Harness = ({ mode, isActive }: { mode: RuleDraftMode; isActive?: boolean }) => {
  const drafts = useRuleDrafts([[KEY, { source: SOURCE, mode }]]);
  return (
    <RuleBuilderView
      draftKey={KEY}
      rule={null}
      drafts={drafts}
      sticky={false}
      isActive={isActive}
    />
  );
};

const pill = (name: 'Visual' | 'Text') =>
  within(screen.getByRole('tablist', { name: 'Condition editor mode' })).getByRole('tab', {
    name,
  });
/** The block of the comparison on `attribute`, whatever its value now reads. */
const blockOn = (attribute: string) => new RegExp(`^Condition: user\\.${attribute} `);
const block = (attribute: string) => screen.getByRole('listitem', { name: blockOn(attribute) });
const blockGone = (attribute: string) =>
  screen.queryByRole('listitem', { name: blockOn(attribute) });
/** Open the department row's ⋯ menu and choose Delete. */
const deleteDepartment = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(within(block('department')).getByRole('button', { name: /^More actions for/ }));
  await user.click(screen.getByRole('menuitem', { name: /^Delete/ }));
};
/** The group's mode select: all, any or none. */
const match = () => screen.getByRole('combobox', { name: 'Match' });
const titleValue = () => within(block('title')).getByRole('textbox', { name: 'Compared with' });

const field = () =>
  screen.getByRole('textbox', { name: 'Condition expression' }) as HTMLTextAreaElement;

describe('RuleBuilderView — draft undo', () => {
  it('restores the text a block edit replaced on Cmd+Z', async () => {
    const user = userEvent.setup();
    render(<Harness mode="visual" />);
    await deleteDepartment(user);
    expect(blockGone('department')).toBeNull();

    await user.keyboard('{Meta>}z{/Meta}');
    expect(block('department')).toBeInTheDocument();
    await user.click(pill('Text'));
    expect(field().value).toBe(SOURCE);
  });

  it('takes Cmd+Z with nothing focused only while the rung is on screen', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness mode="visual" isActive={false} />);
    await user.selectOptions(match(), 'any');
    (document.activeElement as HTMLElement).blur();
    await user.keyboard('{Meta>}z{/Meta}');
    expect(match()).toHaveValue('any');

    rerender(<Harness mode="visual" isActive />);
    await user.keyboard('{Meta>}z{/Meta}');
    expect(match()).toHaveValue('all');
  });

  it('redoes on Shift+Cmd+Z and on Ctrl+Y', async () => {
    const user = userEvent.setup();
    render(<Harness mode="visual" />);
    await deleteDepartment(user);
    await user.keyboard('{Control>}z{/Control}');
    expect(block('department')).toBeInTheDocument();

    await user.keyboard('{Shift>}{Meta>}z{/Meta}{/Shift}');
    expect(blockGone('department')).toBeNull();
    await user.keyboard('{Control>}z{/Control}');
    await user.keyboard('{Control>}y{/Control}');
    expect(blockGone('department')).toBeNull();
  });

  it('undoes a typed value as one entry, not one per character', async () => {
    const user = userEvent.setup();
    render(<Harness mode="visual" />);
    await user.type(titleValue(), 'er');
    expect(titleValue()).toHaveValue('Leader');

    await user.keyboard('{Meta>}z{/Meta}');
    expect(titleValue()).toHaveValue('Lead');
  });

  it('undoes typing in the text editor through the draft history', async () => {
    const user = userEvent.setup();
    render(<Harness mode="text" />);
    await user.click(field());
    await user.keyboard('{End} ');
    await user.keyboard('{Meta>}z{/Meta}');
    expect(field().value).toBe(SOURCE);
    expect(screen.getByRole('button', { name: 'Redo edit' })).toBeEnabled();
    await user.keyboard('{Meta>}{Shift>}z{/Shift}{/Meta}');
    expect(field().value).toBe(`${SOURCE} `);
  });

  it('steps with the strip’s verbs, omitting the one at its boundary', async () => {
    const user = userEvent.setup();
    render(<Harness mode="visual" />);
    await user.selectOptions(match(), 'any');
    await user.click(screen.getByRole('button', { name: 'Undo edit' }));
    expect(screen.queryByRole('button', { name: 'Undo edit' })).toBeNull();
    expect(match()).toHaveValue('all');

    await user.click(screen.getByRole('button', { name: 'Redo edit' }));
    expect(screen.queryByRole('button', { name: 'Redo edit' })).toBeNull();
    expect(match()).toHaveValue('any');
  });

  it('leaves nothing to undo after a discard', async () => {
    const user = userEvent.setup();
    render(<Harness mode="visual" />);
    await deleteDepartment(user);
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Discard draft' }));
    // The confirm states the consequence; nothing is dropped until it is accepted.
    const confirm = screen.getByRole('dialog', { name: 'Discard draft' });
    expect(within(confirm).getByText(/cannot be undone/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo edit' })).toBeEnabled();
    await user.click(within(confirm).getByRole('button', { name: 'Discard draft' }));
    expect(screen.queryByRole('button', { name: 'Undo edit' })).toBeNull();
  });

  it('keeps the draft when the discard confirm is declined', async () => {
    const user = userEvent.setup();
    render(<Harness mode="visual" />);
    await deleteDepartment(user);
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Discard draft' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Discard draft' })).getByRole('button', {
        name: 'Keep draft',
      }),
    );
    expect(screen.getByRole('button', { name: 'Undo edit' })).toBeEnabled();
  });
});
