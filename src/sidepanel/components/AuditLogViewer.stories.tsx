import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import AuditLogViewer from './AuditLogViewer';
import type {
  CapturedAttribute,
  UndoAction,
  UndoActionMetadata,
  UndoHistory,
} from '../../shared/undoTypes';
import type { RequestLogEntry, RequestLogHistory } from '../../shared/requestLogTypes';

/** Five minutes ago, so every entry's relative time reads the same on every run. */
const recently = Date.now() - 5 * 60 * 1000;

const entry = (
  id: string,
  description: string,
  metadata: UndoActionMetadata,
  status: UndoAction['status'] = 'completed',
): UndoAction => ({ id, type: metadata.type, timestamp: recently, description, status, metadata });

const captured = (name: string, before: string, after: string): CapturedAttribute => ({
  name,
  label: name,
  beforeDisplay: before,
  beforeRaw: before,
  afterDisplay: after,
  restorable: true,
});

/** A profile write with both prior values captured: the one undoable shape. */
const profileUpdate = entry('action_profile', 'Updated department, title on Ada Lovelace', {
  type: 'UPDATE_USER_PROFILE',
  userId: '00uFAKE0000000000001',
  userLogin: 'user@example.com',
  userName: 'Ada Lovelace',
  changes: [
    captured('department', 'Platform', 'Engineering'),
    captured('title', 'Intern', 'Engineer'),
  ],
});

/** Already undone — it wears the mark and is never offered a second restore. */
const undoneEntry: UndoAction = {
  ...profileUpdate,
  id: 'action_undone',
  description: 'Updated city on Grace Hopper',
  status: 'undone',
  undoneByActionId: 'action_undo',
};

/** A write nobody could confirm. "Outcome unknown", and no undo path. */
const partialEntry: UndoAction = {
  ...profileUpdate,
  id: 'action_partial',
  description: 'Updated manager on Alan Turing',
  status: 'partial',
};

const groupRemoval = entry('action_removal', 'Removed Ada Lovelace from Engineering', {
  type: 'REMOVE_USER_FROM_GROUP',
  userId: '00uFAKE0000000000001',
  userEmail: 'user@example.com',
  userName: 'Ada Lovelace',
  groupId: '00gFAKE0000000000001',
  groupName: 'Engineering',
});

const bulkRemoval = entry('action_bulk', 'Removed 12 deprovisioned users from Contractors', {
  type: 'BULK_REMOVE_USERS_FROM_GROUP',
  users: Array.from({ length: 12 }, (_, index) => ({
    userId: `00uFAKEbulk${index}`,
    userName: `User ${index}`,
  })),
  groupId: '00gFAKE0000000000002',
  groupName: 'Contractors',
  operationType: 'deprovisioned',
});

const ruleChange = entry('action_rule', 'Deactivated rule "Engineering — US"', {
  type: 'DEACTIVATE_RULE',
  ruleId: '0prFAKE0000000000001',
  ruleName: 'Engineering — US',
});

/** One verb pressed once, adding to three groups: three entries sharing a `runId`. */
const bulkRun: UndoAction[] = ['Berlin Office', 'Austin Office', 'Contractors - All'].map(
  (groupName, index) => ({
    ...entry(`action_run_${index}`, `Added 4 users to ${groupName}`, {
      type: 'BULK_ADD_USERS_TO_GROUP',
      users: Array.from({ length: 4 }, (_, user) => ({
        userId: `00uFAKErun${index}${user}`,
        userName: `User ${user}`,
      })),
      groupId: `00gFAKErun000000000${index}`,
      groupName,
    }),
    runId: 'run_FAKE_1',
  }),
);

/** A write Okta refused: filed under Failed. */
const failedEntry = entry(
  'action_failed',
  'Removed Wei Chen from Engineering - All',
  {
    type: 'REMOVE_USER_FROM_GROUP',
    userId: '00uFAKE0000000000009',
    userEmail: 'user@example.com',
    userName: 'Wei Chen',
    groupId: '00gFAKE0000000000009',
    groupName: 'Engineering - All',
  },
  'failed',
);

/** Every shape at once: undoable, refused, unknown, and the non-profile types. */
const mixedHistory: UndoAction[] = [
  profileUpdate,
  undoneEntry,
  partialEntry,
  groupRemoval,
  bulkRemoval,
  ruleChange,
];

/**
 * Seeds the undo-action history (`chrome.storage.local`) and the request log
 * (`chrome.storage.session`) before a story mounts, and restores the real getter on cleanup, so the
 * viewer's parallel `getUndoHistory()`/`getRequestLog()` reads (on mount)
 * resolve to the desired state without a service mock. Runs in `beforeEach`,
 * so the override is in place before the first render.
 */
const seedAll =
  (actions: UndoAction[], requestEntries: RequestLogEntry[] = []) =>
  async () => {
    const previousLocal = chrome.storage.local.get;
    const previousSession = chrome.storage.session.get;
    const undoHistory: UndoHistory = { actions, maxSize: 50 };
    const apiRequestLog: RequestLogHistory = { entries: requestEntries, maxSize: 50 };
    chrome.storage.local.get = ((keys: string[]) =>
      Promise.resolve(
        keys.includes('undoHistory') ? { undoHistory } : {},
      )) as typeof chrome.storage.local.get;
    chrome.storage.session.get = ((keys: string[]) =>
      Promise.resolve(
        keys.includes('apiRequestLog') ? { apiRequestLog } : {},
      )) as typeof chrome.storage.session.get;
    return () => {
      chrome.storage.local.get = previousLocal;
      chrome.storage.session.get = previousSession;
    };
  };

/** Seeds only the undo-action history, with an empty request log. */
const seedHistory = (actions: UndoAction[]) => seedAll(actions, []);

/** A request-log batch entry, for the Verbose-mode story. */
const requestBatch = (
  id: string,
  reason: string,
  requestCount: number,
  endpoint: string,
): RequestLogEntry => ({
  id,
  timestamp: recently,
  reason,
  requestCount,
  endpoints: [{ method: 'GET', endpoint }],
  endpointsTruncated: false,
  durationMs: 800,
  outcome: 'all',
});

/** The History tab: what the extension has done, and the way back where there is one. */
const meta = {
  title: 'Components/App screens/History/Audit Log/AuditLogViewer',
  component: AuditLogViewer,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The recorded action history, read from `chrome.storage` and live-refreshed while the ' +
          'tab is active. A profile write whose prior values were captured carries an **Undo**, ' +
          'confirmed through `AuditLogUndoModal`; every other shape states its outcome instead.\n\n' +
          'Undo is a forward write, so it can be refused on drift or fail outright — both keep ' +
          'the dialog open and explain themselves there.',
      },
    },
  },
  decorators: [
    (Story: () => React.ReactElement) => (
      <div className="bg-canvas p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    targetTabId: {
      description: "Tab hosting the live Okta session an undo's restoring write is scoped to.",
    },
    isActive: {
      description: 'Whether the History tab is visible. Gates the `chrome.storage` listener.',
    },
  },
} satisfies Meta<typeof AuditLogViewer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every recorded shape at once; only the completed profile write offers an Undo. */
export const Populated: Story = {
  beforeEach: seedHistory(mixedHistory),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('6 actions logged')).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    await expect(canvas.getByText('Undone')).toBeVisible();
    await expect(canvas.getByText('Outcome unknown')).toBeVisible();
  },
};

/** The Actions view by default: the request log is recorded but lives in its own view. */
export const ActionsView: Story = {
  beforeEach: seedAll(
    [profileUpdate],
    [requestBatch('req_log_1', 'Populate Groups page', 42, '/api/v1/groups?limit=200')],
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('1 action logged')).toBeVisible();
    await expect(canvas.queryByText(/Populate Groups page/)).toBeNull();
  },
};

/** The Requests view: the request log alone, never mixed into the actions — a batch is one row. */
export const RequestsView: Story = {
  beforeEach: seedAll(
    [profileUpdate],
    [requestBatch('req_log_1', 'Populate Groups page', 42, '/api/v1/groups?limit=200')],
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Requests' }));
    await expect(await canvas.findByText('1 request batch logged')).toBeVisible();
    await expect(canvas.getByText('42 requests — Populate Groups page')).toBeVisible();
    await expect(canvas.queryByText('Updated department, title on Ada Lovelace')).toBeNull();
  },
};

/**
 * Each row states its way back: Undo, or "Not undoable" with a short reason. A
 * three-group run is one row with its groups inside, and counts once.
 */
export const RunsAndReversibility: Story = {
  beforeEach: seedHistory([profileUpdate, ...bulkRun, groupRemoval, failedEntry]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('6 actions logged in 4 runs')).toBeVisible();
    await expect(canvas.getByText('Added 4 users to Berlin Office, and 2 more')).toBeVisible();
    // On the run row itself (the entries inside repeat it, closed).
    await expect(canvas.getAllByText('Not undoable · removing is a new bulk run')[0]).toBeVisible();
    await expect(canvas.getByText('Not undoable · a re-add is a new membership')).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    await userEvent.click(
      canvas.getByRole('button', {
        name: 'Show the 3 entries in Added 4 users to Berlin Office',
      }),
    );
    await expect(canvas.getByText('Added 4 users to Contractors - All')).toBeVisible();
  },
};

/** The same run, its newest entry carrying the outcome the run kept: ids and codes only. */
const keptRun: UndoAction[] = bulkRun.map((action, index) =>
  index === 0
    ? {
        ...action,
        outcome: {
          status: 'partly-done',
          total: 15,
          done: 12,
          misses: [
            { subject: '00uFAKEgone1', target: '00gFAKErun0000000000', reason: 'forbidden' },
            { subject: '00uFAKErun01', target: '00gFAKErun0000000002', reason: 'signed-out' },
            { subject: '00uFAKErun02', target: '00gFAKErun0000000002', reason: 'signed-out' },
          ],
          notKept: 0,
        },
      }
    : action,
);

/** The row of a run that kept its outcome, closed: **Outcome** sits beside the chevron. */
export const KeptOutcomeRow: Story = {
  beforeEach: seedHistory([...keptRun, groupRemoval]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('button', {
        name: 'Open the outcome of Added 4 users to Berlin Office',
      }),
    ).toBeVisible();
  },
};

/**
 * A run that kept its outcome: **Outcome** on the row reopens it, naming people
 * and groups from the run's own entries, and an id it holds no name for as the id.
 */
export const KeptOutcome: Story = {
  beforeEach: seedHistory([...keptRun, groupRemoval]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole('button', {
        name: 'Open the outcome of Added 4 users to Berlin Office',
      }),
    );
    const dialog = within(body.getByRole('dialog', { name: 'What the run did' }));
    await expect(dialog.getByText(/12 of 15 done/)).toBeVisible();
    await expect(dialog.getByText('00uFAKEgone1')).toBeVisible();
    await expect(dialog.getAllByText('Contractors - All')[0]).toBeVisible();
    await expect(dialog.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
  },
};

/** The filter row: Failed keeps the refused write only; the search matches stored names. */
export const FilterAndSearch: Story = {
  beforeEach: seedHistory([profileUpdate, ...bulkRun, groupRemoval, failedEntry]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Failed' }));
    await expect(canvas.getByText('Removed Wei Chen from Engineering - All')).toBeVisible();
    await expect(canvas.queryByText('Updated department, title on Ada Lovelace')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'All' }));
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search history' }), 'austin');
    await expect(canvas.getByText('Added 4 users to Austin Office')).toBeVisible();
    await expect(canvas.queryByText('Updated department, title on Ada Lovelace')).toBeNull();
  },
};

/** Nothing recorded yet — the empty state, with no Clear History to offer. */
export const Empty: Story = {
  beforeEach: seedHistory([]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('No audit history')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Clear History' })).toBeNull();
  },
};

/** A profile write, opened from its disclosure button. */
export const ProfileUpdate: Story = {
  beforeEach: seedHistory([profileUpdate]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = await canvas.findByRole('button', {
      name: 'Show details for Updated department, title on Ada Lovelace',
    });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    await expect(
      canvas.getByRole('button', {
        name: 'Hide details for Updated department, title on Ada Lovelace',
      }),
    ).toHaveAttribute('aria-expanded', 'true');
  },
};

/** Already undone: the reason there is no second restore is a sentence, not a disabled button. */
export const Undone: Story = {
  beforeEach: seedHistory([undoneEntry]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Undone')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
  },
};

/** A write Okta never confirmed — no restore, because we do not know what it set. */
export const OutcomeUnknown: Story = {
  beforeEach: seedHistory([partialEntry]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Outcome unknown')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
  },
};

/** Undo opens a confirmation rather than writing — the restore is itself a write. */
export const UndoConfirmation: Story = {
  beforeEach: seedHistory([profileUpdate]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Undo' }));
    const dialog = await within(document.body).findByRole('dialog');
    await expect(within(dialog).getByText('Restore previous values')).toBeVisible();
  },
};

/** Clear History is irreversible, so it confirms in the shared `Modal`. */
export const ClearHistoryConfirm: Story = {
  beforeEach: seedHistory(mixedHistory),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Clear History' }));
    const dialog = await within(document.body).findByRole('dialog');
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(within(dialog).getByRole('button', { name: 'Clear history' })).toBeVisible();
  },
};

/** The 360px floor, where the count strip, badges and row controls share one width. */
export const Compact: Story = {
  beforeEach: seedHistory(mixedHistory),
  parameters: { viewport: { value: 'sidepanelCompact' } },
};
