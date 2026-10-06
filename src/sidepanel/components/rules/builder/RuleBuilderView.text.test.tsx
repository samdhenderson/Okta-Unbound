/**
 * The Condition card's Text mode: the field alone, a parse status only on failure
 * (with a line and character), the Visual tab standing down while the text does not
 * parse, and restoring the last text that parsed as one undo entry.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RuleBuilderView from './RuleBuilderView';
import { useRuleDrafts, type RuleDraftKey } from './useRuleDrafts';

const KEY: RuleDraftKey = 'new:1';
const SOURCE = 'user.department == "Sales"';

const Harness = ({ source = SOURCE }: { source?: string }) => {
  const drafts = useRuleDrafts([[KEY, { source, mode: 'text' }]]);
  return <RuleBuilderView draftKey={KEY} rule={null} drafts={drafts} sticky={false} />;
};

const field = () =>
  screen.getByRole('textbox', { name: 'Condition expression' }) as HTMLTextAreaElement;
const visualTab = () => screen.getByRole('tab', { name: 'Visual' });
const restore = () =>
  screen.queryByRole('button', { name: 'Restore the last version that parsed' });

/** Break the text by typing an opening quote at its end. */
async function breakText(user: ReturnType<typeof userEvent.setup>) {
  await user.click(field());
  await user.keyboard('{End}');
  await user.paste(' && user.title == "');
}

describe('Condition card — Text mode', () => {
  it('shows the field alone while the text parses: no read-back, no length line, no error', () => {
    render(<Harness />);
    expect(field()).not.toHaveAttribute('aria-invalid');
    expect(visualTab()).not.toHaveAttribute('aria-disabled');
    expect(restore()).toBeNull();
  });

  it('states the failure on the field, with its line and character', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await breakText(user);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription(
      'A quote opens here and never closes. Line 1, character 45.',
    );
  });

  it('stands the Visual tab down with its reason, and leaves Text selected on a click', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await breakText(user);
    expect(visualTab()).toHaveAttribute('aria-disabled', 'true');
    expect(visualTab()).toHaveAccessibleDescription(
      'Fix the text first. Visual can only show text that parses.',
    );
    await user.click(visualTab());
    expect(screen.getByRole('tab', { name: 'Text' })).toHaveAttribute('aria-selected', 'true');
    expect(field()).toBeInTheDocument();
    expect(screen.getByText('Visual comes back once the text parses.')).toBeInTheDocument();
  });

  it('brings Visual back once the text parses again', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await breakText(user);
    await user.keyboard('x"');
    expect(visualTab()).not.toHaveAttribute('aria-disabled');
    await user.click(visualTab());
    expect(visualTab()).toHaveAttribute('aria-selected', 'true');
  });

  it('restores the last version that parsed, as one undo entry', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await breakText(user);
    const broken = field().value;
    await user.click(restore()!);
    expect(field().value).toBe(SOURCE);
    expect(restore()).toBeNull();
    expect(field()).not.toHaveAttribute('aria-invalid');

    await user.keyboard('{Meta>}z{/Meta}');
    expect(field().value).toBe(broken);
  });

  it('offers no restore for text that was never parsed in this draft', () => {
    render(<Harness source={'user.department == "Sales'} />);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(restore()).toBeNull();
    expect(screen.getByText('Visual comes back once the text parses.')).toBeInTheDocument();
  });
});
