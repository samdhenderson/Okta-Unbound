import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import ComparisonAttributesTab from './ComparisonAttributesTab';
import type { AttributeParityRow, AttributeVerdict } from './attributeParity';
import type { AttributeEditCell } from '../../../hooks/useProfileEdit';
import type { ComparisonEditSide } from '../../../hooks/useComparisonProfileEdit';
import type { ProfileDisplayConfig } from '../../../../shared/storage/profileDisplayStore';
import { DEFAULT_PROFILE_DISPLAY_CONFIG } from '../../../../shared/storage/profileDisplayStore';

/** One attribute parity row, as `attributeParityRows` would emit it. */
const row = (
  name: string,
  label: string,
  contextValue: string,
  comparedValue: string,
  verdict: AttributeVerdict,
  over: Partial<AttributeParityRow> = {},
): AttributeParityRow => ({
  key: `profile.${name}`,
  name,
  label,
  kind: 'base',
  contextValue,
  comparedValue,
  verdict,
  categoryKey: 'organization',
  hiddenByConfig: false,
  ...over,
});

/** All five verdicts, in the order the pure module emits them: differences first. */
const ROWS: AttributeParityRow[] = [
  row('department', 'Department', 'Engineering', 'Design', 'differs'),
  row('manager', 'Manager', 'dana@example.com', '', 'onlyContext'),
  row('costCenter', 'Cost center', '', 'CC-42', 'onlyCompared'),
  row('userType', 'User type', 'Employee', 'Employee', 'same', { categoryKey: 'identity' }),
  row('nickName', 'Nickname', '', '', 'bothEmpty', { categoryKey: '' }),
];

/** An attribute the config hides — and one the two users actually differ on. */
const HIDDEN_ROWS: AttributeParityRow[] = [
  row('employeeNumber', 'Employee number', 'E-0001', 'E-0002', 'differs', {
    hiddenByConfig: true,
  }),
];

/** A real category order with one category nothing is filed under, which must not render as an empty heading. */
const CONFIG: ProfileDisplayConfig = {
  ...DEFAULT_PROFILE_DISPLAY_CONFIG,
  categories: [
    { key: 'identity', name: 'Identity' },
    { key: 'organization', name: 'Organization' },
    { key: 'contact-locale', name: 'Contact & locale' },
  ],
  assign: {
    userType: 'identity',
    department: 'organization',
    manager: 'organization',
    costCenter: 'organization',
    employeeNumber: 'organization',
    nickName: '',
  },
  attrOrder: ['userType', 'department', 'manager', 'costCenter', 'employeeNumber', 'nickName'],
  hidden: { employeeNumber: true },
};

/** One attribute's editing cell, as `useProfileEdit` hands it over. */
const editCell = (name: string, over: Partial<AttributeEditCell> = {}): AttributeEditCell => ({
  name,
  editability: { editable: true, control: 'text', required: false },
  dirty: false,
  onChange: fn(),
  ...over,
});

/** A map of editable cells, keyed by attribute name exactly as the tab joins them. */
const editCells = (
  names: readonly string[],
  over: Record<string, Partial<AttributeEditCell>> = {},
): Record<string, AttributeEditCell> =>
  Object.fromEntries(names.map((name) => [name, editCell(name, over[name])]));

/** One column's editor, as `useComparisonProfileEdit` hands it over. */
const side = (
  key: 'context' | 'compared',
  userName: string,
  over: Partial<ComparisonEditSide> = {},
): ComparisonEditSide => ({
  key,
  userName,
  cells: {},
  isEditing: false,
  isSaving: false,
  hasChanges: false,
  hasInvalid: false,
  canEdit: true,
  begin: fn(),
  cancel: fn(),
  requestSave: fn(),
  ...over,
});

/** Every attribute name the fixtures above use. */
const ALL_NAMES = ['department', 'manager', 'costCenter', 'userType', 'nickName', 'employeeNumber'];

/** The attribute diff: two values per row, an equality marker, and the config's grouping. */
const meta = {
  title: 'Components/App screens/Users/Comparison/ComparisonAttributesTab',
  component: ComparisonAttributesTab,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "The comparison's fourth dimension: what is different about these two people, attribute by attribute, in the admin's own categories and order. The cells carry **values**, not checkmarks, and the rows arrive differences-first from `attributeParityRows` and are never re-sorted here.\n\n" +
          'Two rules govern it. A **hidden difference is disclosed, never dropped** — the attribute the config hides may be the one explaining an access gap — and the counts and markers describe what Okta holds, not what has been typed, so a dirty side takes an `Edited` badge instead. Either column is editable, one editor per side.',
      },
    },
  },
  args: {
    contextName: 'Ada Context',
    comparedName: 'Bo Compared',
    rows: ROWS,
    hiddenRows: HIDDEN_ROWS,
    hiddenDifferences: 1,
    config: CONFIG,
    ruleReads: { department: ['Engineering → VPN Access'] },
  },
  argTypes: {
    contextName: { description: 'Display name of the context user — the LEFT cell of every row.' },
    comparedName: {
      description: 'Display name of the compared user — the RIGHT cell of every row.',
    },
    rows: {
      description: 'The config-visible rows from `attributeParityRows`, ordered differences-first.',
    },
    hiddenRows: {
      description: 'Rows the config hides, kept whole so this surface can reveal them on demand.',
    },
    hiddenDifferences: { description: 'How many of `hiddenRows` actually differ.' },
    config: { description: "The admin's reconciled display configuration." },
    ruleReads: {
      description:
        'Okta attribute name → the rules that read it and grant either user access. Absent ' +
        'means no rule was consulted for this pair, and then no row carries a chip.',
    },
    contextEdit: {
      description: "The context user's editor. Absent leaves the left column read-only.",
    },
    comparedEdit: {
      description: "The compared user's editor. Same contract as `contextEdit`.",
    },
  },
} satisfies Meta<typeof ComparisonAttributesTab>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The default view: differences only, with the `1 rule` chip that makes the diff an access explanation. */
export const Default: Story = {};

/**
 * No rule was consulted for this pair — the org inventory never resolved, or one of
 * the two users' group lists is unread. The chip is withheld everywhere rather
 * than the tab claiming that no rule reads these attributes.
 */
export const RuleReadsNotLoaded: Story = {
  args: { ruleReads: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('1 rule')).toBeNull();
    // The diff itself is unaffected.
    await expect(canvas.getByText('Department')).toBeInTheDocument();
  },
};

/**
 * Every verdict at once. It also pins two grouping decisions: `Uncategorized` collects
 * what the config has not placed, and a configured-but-empty category is dropped.
 */
export const AllVerdicts: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^All/ }));
    await waitFor(() => expect(canvas.getByText('User type')).toBeInTheDocument());
    expect(canvas.getByText('Uncategorized')).toBeInTheDocument();
    expect(canvas.queryByText('Contact & locale')).not.toBeInTheDocument();
  },
};

/** An attribute the config hides, which the two users differ on, is counted and disclosed rather than dropped. */
export const HiddenDifferencesRevealed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText('Employee number')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Show' }));
    await waitFor(() => expect(canvas.getByText('Employee number')).toBeInTheDocument());
    expect(canvas.getByText('Hidden')).toBeInTheDocument();
  },
};

/** Nothing is hidden, so the disclosure line is absent entirely. */
export const NothingHidden: Story = {
  args: { hiddenRows: [], hiddenDifferences: 0 },
};

/** `showApiNames` renders the Okta name in mono instead of the human label. */
export const ApiNames: Story = {
  args: { config: { ...CONFIG, showApiNames: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText('department')).toBeInTheDocument());
    expect(canvas.queryByText('Department')).not.toBeInTheDocument();
  },
};

/** `showRuleChips` off — the admin's configuration governs the chips too. */
export const RuleChipsOff: Story = {
  args: { config: { ...CONFIG, showRuleChips: false } },
};

/** Filtered to nothing — distinct from "there are no attributes to compare". */
export const FilteredToNothing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Filter attributes by name or value'), 'zzzz');
    await waitFor(() => expect(canvas.getByText('No attributes match')).toBeInTheDocument());
  },
};

/** No attributes at all — a different statement from "nothing matches the filter". */
export const Empty: Story = {
  args: { rows: [], hiddenRows: [], hiddenDifferences: 0 },
};

/** The compact side panel: values wrap rather than truncate, so two values differing only in their tails cannot render identically. */
export const CompactPanel: Story = {
  args: {
    rows: [
      row(
        'streetAddress',
        'Street address',
        '1 Example Street, Exampleton, EX1 2AB',
        '2 Example Street, Exampleton, EX1 2AC',
        'differs',
      ),
      ...ROWS,
    ],
  },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** The compared column is editing: its cells become controls, and every count is unchanged. */
export const EditingComparedColumn: Story = {
  args: {
    contextEdit: side('context', 'Ada Context'),
    comparedEdit: side('compared', 'Bo Compared', {
      isEditing: true,
      cells: editCells(ALL_NAMES),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByLabelText('Department')).toHaveValue('Design'));
    expect(canvas.getByRole('button', { name: 'Differences 3' })).toBeInTheDocument();
  },
};

/** A drafted change: the row says which side holds it, and the pill's count still describes Okta. */
export const EditedDraft: Story = {
  args: {
    comparedEdit: side('compared', 'Bo Compared', {
      isEditing: true,
      hasChanges: true,
      cells: editCells(ALL_NAMES, {
        department: { draft: 'Engineering', dirty: true },
      }),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText('Edited')).toBeInTheDocument());
    expect(canvas.getByRole('button', { name: 'Differences 3' })).toBeInTheDocument();
  },
};

/**
 * A config-hidden row that was revealed, edited, then re-collapsed stays on screen —
 * otherwise the edit would be off screen and still in the patch.
 */
export const DirtyHiddenRowStaysListed: Story = {
  args: {
    comparedEdit: side('compared', 'Bo Compared', {
      isEditing: true,
      hasChanges: true,
      cells: editCells(ALL_NAMES, {
        employeeNumber: { draft: 'E-0003', dirty: true },
      }),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The disclosure is collapsed — it still offers to "Show" — and the row is
    // listed anyway, still marked as one the config hides.
    await waitFor(() => expect(canvas.getByText('Employee number')).toBeInTheDocument());
    expect(canvas.getByRole('button', { name: 'Show' })).toBeInTheDocument();
    expect(canvas.getByText('Hidden')).toBeInTheDocument();
  },
};

/** Editing at 360px: the value cells keep the same three-track grid the read-only rows use. */
export const EditingCompact: Story = {
  args: {
    contextEdit: side('context', 'Ada Context', {
      isEditing: true,
      hasChanges: true,
      cells: editCells(ALL_NAMES, { department: { draft: 'Design', dirty: true } }),
    }),
    comparedEdit: side('compared', 'Bo Compared'),
  },
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
