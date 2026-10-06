/**
 * The sentence editor, driven through its own controls over text held the way
 * the builder's draft holds it: every edit lands as an edit of the one source
 * text, printed beside the editor for the assertions. The editor's rung-level
 * behavior (switching editors, undo, the footer) is `RuleBuilderView.*.test`'s;
 * this file pins the rows, pickers and notices themselves.
 */
import { useMemo, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createDoc } from '../../../../../shared/rules/builder/document';
import type { AttributeTypeLookup } from '../../../../../shared/rules/builder/tree/types';
import { tryEvaluateRuleExpression } from '../../../../../shared/ruleEvaluator';
import type { OktaUser } from '../../../../../shared/types';
import type { GroupHit } from '../../RuleTargetPicker';
import SentenceEditor, { type SentenceEditorProps } from './SentenceEditor';

const attributes = {
  user: [
    { name: 'department', type: 'string', title: 'Department' },
    { name: 'title', type: 'string', title: 'Title' },
    { name: 'level', type: 'number', title: 'Level' },
    { name: 'isContractor', type: 'boolean', title: 'Contractor' },
    { name: 'roles', type: 'array', title: 'Roles' },
    { name: 'firstName', type: 'string', title: 'First name' },
    { name: 'lastName', type: 'string', title: 'Last name' },
  ],
};
const TYPES = {
  department: 'string',
  title: 'string',
  level: 'number',
  isContractor: 'boolean',
  roles: 'array',
  firstName: 'string',
  lastName: 'string',
} as const;
const types: AttributeTypeLookup = (source, path) =>
  source === 'user' && path in TYPES ? TYPES[path as keyof typeof TYPES] : undefined;

/** Holds the text as the builder's draft would, and prints it for the assertions. */
function Harness({
  initial,
  ...props
}: { initial: string } & Partial<Omit<SentenceEditorProps, 'doc' | 'onPatch'>>) {
  const [source, setSource] = useState(initial);
  const doc = useMemo(() => createDoc(source), [source]);
  return (
    <>
      <SentenceEditor
        doc={doc}
        surface="groupRule"
        schema={types}
        attributes={attributes}
        onPatch={setSource}
        onEditAsText={vi.fn()}
        {...props}
      />
      <output data-testid="source">{source}</output>
    </>
  );
}

const source = () => screen.getByTestId('source').textContent;
type User = ReturnType<typeof userEvent.setup>;

/** The row of the comparison whose text is `text`. */
const row = (text: string) => screen.getByRole('listitem', { name: `Condition: ${text}` });
const operatorIn = (text: string) => within(row(text)).getByRole('combobox', { name: 'Operator' });
const valueIn = (text: string) => within(row(text)).getByRole('textbox', { name: 'Compared with' });

/** Open a row's ⋯ menu. */
async function openMenu(user: User, item: HTMLElement): Promise<void> {
  await user.click(within(item).getByRole('button', { name: /^More actions for/ }));
}

/** Open "+ Add condition" and pick the attribute named `name`. */
async function addAttribute(user: User, query: string, name = query): Promise<void> {
  await user.click(screen.getByRole('button', { name: '+ Add condition' }));
  await user.type(
    screen.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
    query,
  );
  await user.click(screen.getByRole('option', { name: new RegExp(`user\\.${name}$`) }));
}

describe('SentenceEditor — is set and is not set', () => {
  it('offers both presence checks for text, numbers and true or false', () => {
    render(<Harness initial='user.title == "VP" && user.level > 3 && user.isContractor == true' />);
    for (const text of ['user.title == "VP"', 'user.level > 3', 'user.isContractor == true']) {
      const options = within(operatorIn(text))
        .getAllByRole('option')
        .map((option) => option.textContent);
      expect(options).toEqual(expect.arrayContaining(['is set', 'is not set']));
    }
  });

  it('writes != null for is set, with no value field', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.selectOptions(operatorIn('user.title == "VP"'), 'isSet');
    expect(source()).toBe('user.title != null');
    expect(operatorIn('user.title != null')).toHaveDisplayValue('is set');
    expect(
      within(row('user.title != null')).queryByRole('textbox', { name: 'Compared with' }),
    ).toBeNull();
  });

  it('writes == null for is not set, and moves between the two', async () => {
    const user = userEvent.setup();
    render(<Harness initial="user.level != null" />);
    expect(operatorIn('user.level != null')).toHaveDisplayValue('is set');
    await user.selectOptions(operatorIn('user.level != null'), 'isNotSet');
    expect(source()).toBe('user.level == null');
    expect(operatorIn('user.level == null')).toHaveDisplayValue('is not set');
  });

  it('restores an empty value of the attribute’s type when a comparison is chosen again', async () => {
    const user = userEvent.setup();
    render(<Harness initial="user.title != null && user.level == null" />);
    await user.selectOptions(operatorIn('user.title != null'), 'is');
    expect(source()).toBe('user.title == "" && user.level == null');
    expect(valueIn('user.title == ""')).toHaveValue('');
    await user.selectOptions(operatorIn('user.level == null'), 'gte');
    expect(source()).toBe('user.title == "" && user.level >= 0');
  });
});

describe('SentenceEditor — Ignore case', () => {
  const ignoreCase = () => screen.getByRole('menuitemcheckbox', { name: /^Ignore case/ });

  it('wraps the attribute and lowercases the value when turned on', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.department == "Engineering"' />);
    await openMenu(user, row('user.department == "Engineering"'));
    expect(ignoreCase()).toHaveAttribute('aria-checked', 'false');
    await user.click(ignoreCase());
    expect(source()).toBe('String.toLowerCase(user.department) == "engineering"');
  });

  it('shows the toggle as on, and unwraps the attribute keeping the value as written when turned off', async () => {
    const user = userEvent.setup();
    render(<Harness initial='String.toLowerCase(user.department) != "engineering"' />);
    await openMenu(user, row('String.toLowerCase(user.department) != "engineering"'));
    expect(ignoreCase()).toHaveAttribute('aria-checked', 'true');
    await user.click(ignoreCase());
    expect(source()).toBe('user.department != "engineering"');
  });

  it('folds the text of a Starts with test', async () => {
    const user = userEvent.setup();
    render(<Harness initial='String.startsWith(user.title, "Dev")' />);
    await openMenu(user, screen.getByRole('listitem', { name: /^Test: / }));
    await user.click(ignoreCase());
    expect(source()).toBe('String.startsWith(String.toLowerCase(user.title), "dev")');
  });

  it('is disabled with its reason on a number comparison and on a presence check', async () => {
    const user = userEvent.setup();
    render(<Harness initial="user.level == 3 && user.title != null" />);
    for (const text of ['user.level == 3', 'user.title != null']) {
      await openMenu(user, row(text));
      expect(screen.getByRole('menuitem', { name: /^Ignore case/ })).toHaveAccessibleDescription(
        'Only for text comparisons',
      );
      await user.keyboard('{Escape}');
    }
    expect(source()).toBe('user.level == 3 && user.title != null');
  });
});

describe('SentenceEditor — the add picker', () => {
  it('adds a condition reading the picked attribute and focuses its row', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await addAttribute(user, 'dep', 'department');
    expect(source()).toBe('user.title == "VP" && user.department == ""');
    expect(row('user.department == ""')).toHaveFocus();
  });

  it('focuses the search on open and returns focus to the add button on Escape', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    expect(
      screen.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
    ).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: '+ Add condition' })).toHaveFocus();
  });

  it('adds the first condition of an empty expression', async () => {
    const user = userEvent.setup();
    render(<Harness initial="" />);
    await addAttribute(user, 'title');
    expect(source()).toBe('user.title == ""');
  });

  it('filters attributes by title as well as name, and says when nothing matches', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial='user.title == "VP"'
        attributes={{
          user: [
            { name: 'email', type: 'string', title: 'Primary email' },
            { name: 'department', type: 'string', title: 'Department' },
          ],
        }}
      />,
    );
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    const search = screen.getByRole('combobox', { name: 'Search attributes, groups or tests' });
    await user.type(search, 'primary');
    expect(screen.getByRole('option', { name: /user\.email$/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /user\.department$/ })).toBeNull();
    await user.clear(search);
    await user.type(search, 'zzz');
    expect(screen.queryByRole('option', { name: /user\./ })).toBeNull();
  });

  it('says when no attribute matches a subject search', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.click(
      within(row('user.title == "VP"')).getByRole('button', {
        name: 'Change attribute user.title',
      }),
    );
    await user.type(screen.getByRole('combobox', { name: 'Search attributes' }), 'zzz');
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument();
  });

  it('starts each type with an empty value of that type', async () => {
    const user = userEvent.setup();
    render(<Harness initial="" />);
    await addAttribute(user, 'level');
    await addAttribute(user, 'isContractor');
    expect(source()).toBe('user.level == 0 && user.isContractor == true');
  });

  it('starts a list attribute as an includes test', async () => {
    const user = userEvent.setup();
    render(<Harness initial="" />);
    await addAttribute(user, 'roles');
    expect(source()).toBe('Arrays.contains(user.roles, "")');
  });

  it('lists what Okta’s expression language has but this editor does not offer, with why', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    await user.click(screen.getByRole('tab', { name: 'Tests' }));
    const time = screen.getByRole('option', { name: /^Time functions/ });
    expect(time).toHaveAttribute('aria-disabled', 'true');
    expect(time).toHaveAccessibleDescription(/Write them in Text/);
    await user.click(time);
    expect(source()).toBe('user.title == "VP"');
  });

  it('offers a test on a row with no subject yet, and writes the row once its subject is picked', async () => {
    const user = userEvent.setup();
    render(<Harness initial="user.level > 3" />);
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    await user.click(screen.getByRole('tab', { name: 'Tests' }));
    await user.click(screen.getByRole('option', { name: 'Text starts with…' }));
    expect(screen.getByText('Choose what to test to finish this condition.')).toBeInTheDocument();
    expect(source()).toBe('user.level > 3');
    await user.type(screen.getByRole('combobox', { name: 'Search attributes' }), 'title');
    await user.click(screen.getByRole('option', { name: /user\.title$/ }));
    expect(source()).toBe('user.level > 3 && String.startsWith(user.title, "")');
  });
});

describe('SentenceEditor — values', () => {
  it('writes a number field only once it reads as a finite number', async () => {
    const user = userEvent.setup();
    render(<Harness initial="user.level == 3" />);
    const field = valueIn('user.level == 3');
    await user.clear(field);
    await user.type(field, 'three');
    expect(source()).toBe('user.level == 3');
    await user.clear(field);
    await user.type(field, '42');
    expect(source()).toBe('user.level == 42');
  });

  it('keeps Backspace inside a value field to the field', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "12" && user.level == 3' />);
    await user.click(valueIn('user.title == "12"'));
    await user.keyboard('{End}{Backspace}');
    expect(source()).toBe('user.title == "1" && user.level == 3');
  });

  it('switches a text value to an attribute in place from its picker', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.click(
      within(row('user.title == "VP"')).getByRole('button', {
        name: 'More choices for Compared with',
      }),
    );
    await user.type(
      screen.getByRole('combobox', { name: 'Type text, or search attributes' }),
      'dep',
    );
    await user.click(screen.getByRole('option', { name: /user\.department/ }));
    expect(source()).toBe('user.title == user.department');
  });

  it('writes what was typed in the value picker as text', async () => {
    const user = userEvent.setup();
    render(<Harness initial="user.title == user.department" />);
    await user.click(screen.getByRole('button', { name: 'Change attribute user.department' }));
    await user.type(
      screen.getByRole('combobox', { name: 'Type text, or search attributes' }),
      'Sales',
    );
    await user.click(screen.getByRole('option', { name: /^Use “Sales” as text/ }));
    expect(source()).toBe('user.title == "Sales"');
  });

  it('closes a picker on Escape and returns focus to the chip that opened it', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    const chip = within(row('user.title == "VP"')).getByRole('button', {
      name: 'Change attribute user.title',
    });
    await user.click(chip);
    expect(screen.getByRole('combobox', { name: 'Search attributes' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('combobox', { name: 'Search attributes' })).toBeNull();
    expect(chip).toHaveFocus();
    expect(source()).toBe('user.title == "VP"');
  });

  it('offers a function step on an attribute, and no function that returns another type', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.click(
      within(row('user.title == "VP"')).getByRole('button', {
        name: 'Change attribute user.title',
      }),
    );
    expect(screen.getByRole('option', { name: /^Lower case/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /^Number of items/ })).toBeNull();
  });
});

describe('SentenceEditor — joined text and lists', () => {
  it('switches a value to joined text from its picker', async () => {
    const user = userEvent.setup();
    render(<Harness initial="" />);
    await addAttribute(user, 'firstName');
    expect(source()).toBe('user.firstName == ""');
    await user.click(
      within(row('user.firstName == ""')).getByRole('button', {
        name: 'More choices for Compared with',
      }),
    );
    await user.click(screen.getByRole('option', { name: /^Join with more text/ }));
    expect(source()).toBe('user.firstName == "" + ""');
  });

  it('adds a part to joined text, and removes it, leaving one part standing alone', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "a" + "b"' />);
    await user.click(screen.getByText('+ part'));
    expect(source()).toBe('user.title == "a" + "b" + ""');
    await user.click(screen.getByRole('textbox', { name: 'Part 3' }));
    await user.click(
      within(row('user.title == "a" + "b" + ""')).getByRole('button', {
        name: 'More choices for Part 3',
      }),
    );
    await user.click(screen.getByRole('option', { name: 'Remove this part' }));
    expect(source()).toBe('user.title == "a" + "b"');
    await user.click(
      within(row('user.title == "a" + "b"')).getByRole('button', {
        name: 'More choices for Part 2',
      }),
    );
    await user.click(screen.getByRole('option', { name: 'Remove this part' }));
    expect(source()).toBe('user.title == "a"');
    expect(screen.queryByText('+ part')).toBeNull();
  });

  it('adds a text to a String.join and removes it again, never touching the separator', async () => {
    const user = userEvent.setup();
    const joined = 'String.join(" ", user.firstName, user.lastName) == "Ann Lee"';
    render(<Harness initial={joined} />);
    await user.click(screen.getByText('+ part'));
    expect(source()).toBe('String.join(" ", user.firstName, user.lastName, "") == "Ann Lee"');
    await user.click(screen.getByRole('button', { name: 'More choices for Part 3' }));
    await user.click(screen.getByRole('option', { name: 'Remove this part' }));
    expect(source()).toBe(joined);
  });

  it('adds and removes list items, keeping the last one', async () => {
    const user = userEvent.setup();
    render(<Harness initial='Arrays.contains({"a", "b"}, user.title)' />);
    await user.click(screen.getByText('+ value'));
    expect(source()).toBe('Arrays.contains({"a", "b", ""}, user.title)');
    await user.click(screen.getByRole('button', { name: 'Remove empty value' }));
    expect(source()).toBe('Arrays.contains({"a", "b"}, user.title)');
    await user.click(screen.getByRole('button', { name: 'Remove “b”' }));
    expect(source()).toBe('Arrays.contains({"a"}, user.title)');
    await user.click(screen.getByRole('button', { name: 'Remove “a”' }));
    expect(source()).toBe('Arrays.contains({"a"}, user.title)');
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

describe('SentenceEditor — group membership', () => {
  const searchGroups = vi.fn(async (): Promise<GroupHit[]> => [
    { id: '00gFAKE0000000000001', name: 'Sales' },
    { id: '00gFAKE0000000000002', name: 'Support' },
  ]);

  it('adds membership by id from the group search, naming the group the search returned', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' searchGroups={searchGroups} />);
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    await user.type(
      screen.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
      'Sal',
    );
    await user.click(await screen.findByRole('option', { name: /Sales/ }, { timeout: 2000 }));
    expect(source()).toBe('user.title == "VP" && isMemberOfGroup("00gFAKE0000000000001")');
    expect(screen.getByText('Sales')).toBeInTheDocument();
  });

  it('adds a membership by a group-name test while typing', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    await user.type(
      screen.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
      'Eng',
    );
    await user.click(
      screen.getByRole('option', { name: 'Member of a group whose name starts with “Eng”' }),
    );
    expect(source()).toBe('user.title == "VP" && isMemberOfGroupNameStartsWith("Eng")');
  });

  it('offers no group by search when no group search is wired', async () => {
    const user = userEvent.setup();
    render(<Harness initial='isMemberOfGroup("00gFAKE0000000000001")' />);
    expect(screen.queryByRole('button', { name: '+ Group' })).toBeNull();
    expect(screen.getByText('00gFAKE0000000000001')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    await user.click(screen.getByRole('tab', { name: 'Groups' }));
    const pick = screen.getByRole('option', { name: /A group chosen from the org/ });
    expect(pick).toHaveAttribute('aria-disabled', 'true');
    expect(pick).toHaveAccessibleDescription(/Connect to an Okta tab/);
  });

  it('adds a membership by choosing its kind on the Groups tab, then typing the name', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.title == "VP"' />);
    await user.click(screen.getByRole('button', { name: '+ Add condition' }));
    await user.click(screen.getByRole('tab', { name: 'Groups' }));
    await user.click(screen.getByRole('option', { name: 'A group whose name contains…' }));
    expect(screen.getByText('Type the text a group’s name contains.')).toBeInTheDocument();
    await user.type(
      screen.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
      'Eng',
    );
    await user.click(
      screen.getByRole('option', { name: 'Member of a group whose name contains “Eng”' }),
    );
    expect(source()).toBe('user.title == "VP" && isMemberOfGroupNameContains("Eng")');
  });

  it('switches one group to isMemberOfAnyGroup on a second, and back to isMemberOfGroup on removing it', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial='isMemberOfGroup("00gFAKE0000000000001")'
        searchGroups={searchGroups}
        resolveGroupName={(id) => (id === '00gFAKE0000000000001' ? 'Sales' : undefined)}
      />,
    );
    await user.click(screen.getByRole('button', { name: '+ Group' }));
    await user.type(screen.getByRole('combobox', { name: 'Search groups by name' }), 'Sup');
    await user.click(await screen.findByRole('option', { name: /Support/ }, { timeout: 2000 }));
    expect(source()).toBe('isMemberOfAnyGroup("00gFAKE0000000000001", "00gFAKE0000000000002")');
    expect(screen.getByText('Member of any of')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Support' }));
    expect(source()).toBe('isMemberOfGroup("00gFAKE0000000000001")');
  });

  it('names an id nothing has named as the id, and says no name is loaded', () => {
    render(<Harness initial='isMemberOfGroup("00gFAKE0000000000009")' />);
    expect(screen.getByText('00gFAKE0000000000009').closest('[title]')).toHaveAttribute(
      'title',
      'No name is loaded for this group id.',
    );
  });
});

describe('SentenceEditor — keyboard, refusals and focus', () => {
  const THREE = 'user.a == "1" && user.b == "2" && user.c == "3"';

  it('moves a focused row with Alt+Down and keeps focus on it', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.a == "1" && user.b == "2"' />);
    row('user.a == "1"').focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(source()).toBe('user.b == "2" && user.a == "1"');
    expect(row('user.a == "1"')).toHaveFocus();
  });

  it('deletes a focused row with Delete, focusing its neighbour', async () => {
    const user = userEvent.setup();
    render(<Harness initial={THREE} />);
    row('user.b == "2"').focus();
    await user.keyboard('{Delete}');
    expect(source()).toBe('user.a == "1" && user.c == "3"');
    expect(row('user.c == "3"')).toHaveFocus();
  });

  it('states a refused move under its row, and dismissing it returns focus there', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.a == "1" && user.b == "2"' />);
    const first = row('user.a == "1"');
    first.focus();
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(source()).toBe('user.a == "1" && user.b == "2"');
    expect(within(first).getByRole('alert')).toHaveTextContent('already at the top');
    await user.click(within(first).getByRole('button', { name: /dismiss/i }));
    expect(first).toHaveFocus();
  });

  it('keeps the notice on the row it was refused on, not on its neighbour', async () => {
    const user = userEvent.setup();
    render(<Harness initial='user.a == "1" && user.b == "2"' />);
    row('user.b == "2"').focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(within(row('user.b == "2"')).getByRole('alert')).toBeInTheDocument();
    expect(within(row('user.a == "1"')).queryByRole('alert')).toBeNull();
  });

  it('groups a row with the next one from its menu', async () => {
    const user = userEvent.setup();
    render(<Harness initial={THREE} />);
    await openMenu(user, row('user.b == "2"'));
    await user.click(screen.getByRole('menuitem', { name: 'Group with next' }));
    expect(source()).toBe('user.a == "1" && (user.b == "2" || user.c == "3")');
  });

  it('refuses a value the printer cannot write, leaving the text as it was', async () => {
    const user = userEvent.setup();
    render(<Harness initial={`user.title == 'Sa"les'`} />);
    await user.type(valueIn(`user.title == 'Sa"les'`), "'");
    expect(within(row(`user.title == 'Sa"les'`)).getByRole('alert')).toHaveTextContent(
      'Not applied: a value cannot hold both a double and a single quote',
    );
    expect(source()).toBe(`user.title == 'Sa"les'`);
  });
});

describe('SentenceEditor — nesting deeper than the indent limit', () => {
  const DEEP =
    'user.a == "1" && (user.b == "2" || (user.c == "3" && (user.d == "4" || (user.e == "5" && user.f == "6"))))';
  const OPEN = /^Open the all of group of 2 conditions/;

  it('folds a group past the indent limit, and opens it as a focused view with a way back', async () => {
    const user = userEvent.setup();
    render(<Harness initial={DEEP} />);
    expect(screen.queryByRole('listitem', { name: 'Condition: user.e == "5"' })).toBeNull();
    await user.click(screen.getByRole('button', { name: OPEN }));
    const crumbs = screen.getByRole('navigation', { name: 'Group path' });
    const here = within(crumbs).getByRole('listitem', { current: 'location' });
    expect(here).toHaveTextContent('all of');
    expect(here).toHaveFocus();
    expect(row('user.e == "5"')).toBeInTheDocument();
    await user.click(within(crumbs).getByRole('button', { name: 'Whole condition' }));
    expect(screen.queryByRole('navigation', { name: 'Group path' })).toBeNull();
    expect(screen.getByRole('button', { name: OPEN })).toBeInTheDocument();
  });

  it('keeps the focused view open across an edit inside it', async () => {
    const user = userEvent.setup();
    render(<Harness initial={DEEP.replace('user.f == "6"', 'user.f == "6" && user.g == "7"')} />);
    await user.click(
      screen.getByRole('button', { name: /^Open the all of group of 3 conditions/ }),
    );
    await openMenu(user, row('user.g == "7"'));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.getByRole('navigation', { name: 'Group path' })).toBeInTheDocument();
    expect(source()).toBe(DEEP);
  });

  it('returns to the whole condition when an edit dissolves the group in view', async () => {
    const user = userEvent.setup();
    render(<Harness initial={DEEP} />);
    await user.click(screen.getByRole('button', { name: OPEN }));
    await openMenu(user, row('user.f == "6"'));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.queryByRole('navigation', { name: 'Group path' })).toBeNull();
    expect(source()).toBe(
      'user.a == "1" && (user.b == "2" || (user.c == "3" && (user.d == "4" || user.e == "5")))',
    );
    expect(row('user.e == "5"')).toHaveFocus();
  });
});

describe('SentenceEditor — building by saying all or any', () => {
  const DOCTORS = '00gFAKE000000000000A';

  it('builds Doctor and Dermatology, or a group, from an empty expression', async () => {
    const user = userEvent.setup();
    const searchGroups = vi.fn(async (): Promise<GroupHit[]> => [{ id: DOCTORS, name: 'Doctors' }]);
    render(<Harness initial="" searchGroups={searchGroups} />);
    await addAttribute(user, 'title');
    await user.type(valueIn('user.title == ""'), 'Doctor');
    await addAttribute(user, 'department');
    await user.type(valueIn('user.department == ""'), 'Dermatology');
    expect(source()).toBe('user.title == "Doctor" && user.department == "Dermatology"');

    // Grouping the two, then adding beside the group under any.
    await openMenu(user, row('user.title == "Doctor"'));
    await user.click(screen.getByRole('menuitem', { name: 'Group with next' }));
    await user.selectOptions(screen.getAllByRole('combobox', { name: 'Match' })[0], 'any');
    await user.click(screen.getAllByRole('button', { name: '+ Add condition' })[0]);
    await user.type(
      screen.getByRole('combobox', { name: 'Search attributes, groups or tests' }),
      'Doc',
    );
    await user.click(await screen.findByRole('option', { name: /Doctors/ }, { timeout: 2000 }));
    const text = source() ?? '';
    expect(text).toContain(`isMemberOfGroup("${DOCTORS}")`);
    const person = (title: string, department: string, groupIds: string[] = []) => ({
      user: {
        id: '00uFAKE0000000000001',
        status: 'ACTIVE',
        profile: {
          login: 'user@example.com',
          email: 'user@example.com',
          firstName: 'Ada',
          lastName: 'Example',
          title,
          department,
        },
      } satisfies OktaUser,
      groups: groupIds.map((id) => ({ id, name: id })),
    });
    const outcome = (who: ReturnType<typeof person>) =>
      tryEvaluateRuleExpression(text, who.user, who.groups);
    expect(outcome(person('Nurse', 'Cardiology', [DOCTORS]))).toBe('match');
    expect(outcome(person('Nurse', 'Cardiology'))).toBe('no-match');
  });
});
