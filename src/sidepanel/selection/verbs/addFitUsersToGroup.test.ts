/**
 * @module sidepanel/selection/verbs/addFitUsersToGroup.test
 * @description The Profiles pane's *Add N users to {group}*, against a fake
 * client: the preflight's refusals by group type code, the measured
 * joined-since drop, the other-apps statement (named, none, or unreadable), and
 * the run's audit entry naming exactly the users Okta confirmed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getUndoHistory } from '@/shared/undoManager';
import type { OktaUser } from '@/shared/types';
import { EMPTY_BASKET } from '../selectionStore';
import type { VerbContext, VerbPreflight } from './types';
import {
  addFitUsersToGroupVerb,
  addRefusal,
  type FitAddDraft,
  type FitUser,
} from './addFitUsersToGroup';

const storage = chrome.storage.local as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
};
let store: Record<string, unknown> = {};

beforeEach(() => {
  store = {};
  storage.get.mockImplementation(async (keys: string[]) =>
    Object.fromEntries(keys.filter((key) => key in store).map((key) => [key, store[key]])),
  );
  storage.set.mockImplementation(async (items: Record<string, unknown>) => {
    Object.assign(store, items);
  });
});

const APP = { id: '0oaFAKE0000000000001', label: 'Acme CRM' };
const GROUP_ID = '00gFAKE0000000000001';

function fitUser(id: string): FitUser {
  return {
    id,
    person: {
      login: `${id}@example.com`,
      firstName: 'Fake',
      lastName: id,
      email: `${id}@example.com`,
    },
  };
}

const draft: FitAddDraft = {
  app: APP,
  group: { id: GROUP_ID, name: 'Sales EMEA' },
  users: [
    fitUser('00uFAKE0000000000001'),
    fitUser('00uFAKE0000000000002'),
    fitUser('00uFAKE0000000000003'),
  ],
};

/** A `runOperation` that runs every task in order and reports what each returned. */
function fakeRunOperation(cancelled = false) {
  return vi.fn(async (_name: string, items: unknown[], task: never) => {
    const run = task as unknown as (item: unknown, index: number) => Promise<unknown>;
    const results = [];
    for (const [index, item] of items.entries()) {
      try {
        results.push({ item, index, status: 'fulfilled' as const, value: await run(item, index) });
      } catch (error) {
        results.push({ item, index, status: 'rejected' as const, error });
      }
    }
    return {
      results,
      total: items.length,
      completed: items.length,
      failed: 0,
      skipped: 0,
      stoppedByError: false,
      cancelled,
    };
  });
}

function member(id: string): OktaUser {
  return {
    id,
    status: 'ACTIVE',
    profile: { login: id, email: id, firstName: 'A', lastName: 'B' },
  } as OktaUser;
}

function contextOf(overrides: Record<string, unknown> = {}): VerbContext {
  const api = {
    runOperation: fakeRunOperation(),
    getGroupForAdd: vi.fn(async () => ({
      kind: 'read',
      group: { id: GROUP_ID, name: 'Sales EMEA', type: 'OKTA_GROUP' },
    })),
    getAllGroupMembers: vi.fn(async () => [] as OktaUser[]),
    listGroupApps: vi.fn(async () => ({ kind: 'read', apps: [{ id: APP.id, label: APP.label }] })),
    addUserToGroup: vi.fn(async () => ({ success: true })),
    ...overrides,
  } as unknown as VerbContext['api'];
  return {
    basket: EMPTY_BASKET,
    counts: {},
    addMany: vi.fn(),
    report: vi.fn(),
    api,
    memo: new Map(),
    oktaOrigin: 'https://example.okta.com',
    values: {},
  };
}

const settled = vi.fn();

async function measure(context: VerbContext): Promise<VerbPreflight> {
  const verb = addFitUsersToGroupVerb(draft, { settled });
  if (!verb.preflight) throw new Error('a write verb must declare a preflight');
  return verb.preflight(context);
}

describe('addRefusal', () => {
  it('allows only an Okta-mastered group, decided by the type code', () => {
    expect(addRefusal('OKTA_GROUP', 'Okta Group Named Like AD')).toBeNull();
    expect(addRefusal('APP_GROUP', 'Sales')).toMatch(/imported from a directory or app/);
    expect(addRefusal('BUILT_IN', 'Everyone')).toMatch(/built-in/);
    expect(addRefusal(null, 'Sales')).toMatch(/did not report/);
    // An unknown name is never stood in for by the id.
    expect(addRefusal('APP_GROUP', null)).toMatch(/^This group is imported/);
  });
});

describe('add fit users to group — preflight', () => {
  it('refuses not-allowed for a group imported from a directory, and walks nothing else', async () => {
    const context = contextOf({
      getGroupForAdd: vi.fn(async () => ({
        kind: 'read',
        group: { id: GROUP_ID, name: 'Field Ops', type: 'APP_GROUP' },
      })),
    });
    const preflight = await measure(context);
    expect(preflight.refusal?.code).toBe('not-allowed');
    expect(preflight.refusal?.message).toMatch(/Field Ops is imported/);
    expect(context.api.getAllGroupMembers).not.toHaveBeenCalled();
    expect(context.api.listGroupApps).not.toHaveBeenCalled();
  });

  it('refuses a group whose type Okta did not report, rather than assuming Okta-mastered', async () => {
    const context = contextOf({
      getGroupForAdd: vi.fn(async () => ({
        kind: 'read',
        group: { id: GROUP_ID, name: 'Sales EMEA', type: null },
      })),
    });
    expect((await measure(context)).refusal?.code).toBe('not-allowed');
  });

  it('drops users who joined since the scan, and states the measured count', async () => {
    const context = contextOf({
      getAllGroupMembers: vi.fn(async () => [member('00uFAKE0000000000002')]),
    });
    const preflight = await measure(context);
    expect(preflight.refusal).toBeUndefined();
    expect(preflight.items).toBe(2);
    expect(preflight.cost).toEqual({ requests: 2, writes: 2 });
    expect(preflight.lines).toContain('1 user joined Sales EMEA since the scan and is left out.');
    const payload = preflight.payload as { users: FitUser[] };
    expect(payload.users.map((user) => user.id)).toEqual([
      '00uFAKE0000000000001',
      '00uFAKE0000000000003',
    ]);
  });

  it('refuses nothing-to-do when everyone joined since the scan', async () => {
    const context = contextOf({
      getAllGroupMembers: vi.fn(async () => draft.users.map((user) => member(user.id))),
    });
    const preflight = await measure(context);
    expect(preflight.refusal?.code).toBe('nothing-to-do');
    expect(preflight.refusal?.message).toMatch(/All 3 users joined Sales EMEA since the scan/);
  });

  it('names the other apps the group assigns, leaving out this one', async () => {
    const context = contextOf({
      listGroupApps: vi.fn(async () => ({
        kind: 'read',
        apps: [
          { id: APP.id, label: APP.label },
          { id: '0oaFAKE0000000000009', label: 'Acme Wiki' },
        ],
      })),
    });
    const preflight = await measure(context);
    expect(preflight.sections).toEqual([
      expect.objectContaining({
        id: 'other-apps',
        heading: 'Sales EMEA also assigns 1 app',
        rows: [{ id: '0oaFAKE0000000000009', label: 'Acme Wiki' }],
      }),
    ]);
  });

  it('says so when the group assigns no other app', async () => {
    const preflight = await measure(contextOf());
    expect(preflight.sections).toEqual([]);
    expect(preflight.lines).toContain('Sales EMEA assigns no other app.');
  });

  it('says the list is incomplete when the apps could not be read', async () => {
    const context = contextOf({
      listGroupApps: vi.fn(async () => ({ kind: 'failed', status: 500 })),
    });
    const preflight = await measure(context);
    expect(preflight.lines.join(' ')).toMatch(/could not be read, so joining it may give access/);
  });

  it('fails rather than offering anything when the group or its members cannot be read', async () => {
    await expect(
      measure(contextOf({ getGroupForAdd: vi.fn(async () => ({ kind: 'failed', status: 404 })) })),
    ).rejects.toThrow(/could not be read/);
    await expect(
      measure(
        contextOf({
          getAllGroupMembers: vi.fn(async () => {
            throw new Error('boom');
          }),
        }),
      ),
    ).rejects.toThrow(/members of Sales EMEA could not be read/);
  });

  it('offers nothing when the walks were stopped from the activity bar', async () => {
    await expect(measure(contextOf({ runOperation: fakeRunOperation(true) }))).rejects.toThrow(
      /Stopped before/,
    );
  });
});

describe('add fit users to group — run', () => {
  it('adds each user once, audits exactly the confirmed ones, and says the profile has not moved', async () => {
    const addUserToGroup = vi.fn(async (_groupId: string, _name: string, user: { id: string }) =>
      user.id === '00uFAKE0000000000003'
        ? { success: false, error: 'E0000001' }
        : { success: true },
    );
    const context = contextOf({ addUserToGroup });
    const verb = addFitUsersToGroupVerb(draft, { settled });
    const preflight = await measure(context);
    const outcome = await verb.run(context, preflight);

    expect(addUserToGroup).toHaveBeenCalledTimes(3);
    // Bulk callers suppress the per-user entry and write one for the run.
    expect(addUserToGroup.mock.calls.every((call) => (call as unknown[])[3] === true)).toBe(true);
    expect(outcome.status).toBe('partly-done');
    expect(outcome.lines).toEqual([
      'Their Acme CRM profile does not change yet: the direct assignment still holds it. Convert it in the Admin Console afterwards.',
    ]);
    expect(settled).toHaveBeenCalledWith({ wrote: true });

    const { actions } = await getUndoHistory();
    expect(actions).toHaveLength(1);
    expect(actions[0].metadata).toMatchObject({
      type: 'BULK_ADD_USERS_TO_GROUP',
      groupId: GROUP_ID,
      users: [
        expect.objectContaining({ userId: '00uFAKE0000000000001' }),
        expect.objectContaining({ userId: '00uFAKE0000000000002' }),
      ],
    });
  });

  // Retargeted for the one write flow (ADR-0026): tone and the reversibility
  // sentence come from the declared pair, and the profile sentence is a preflight line.
  it('declares an add recorded as a bulk add, and states before confirming that the profile stays', async () => {
    const verb = addFitUsersToGroupVerb(draft, { settled });
    expect(verb.write).toEqual({ effect: 'adds', records: 'BULK_ADD_USERS_TO_GROUP' });
    const preflight = await measure(contextOf({}));
    expect(preflight.lines).toContain(
      'Their Acme CRM profile does not change yet: the direct assignment still holds it. Convert it in the Admin Console afterwards.',
    );
    expect(verb.title.length).toBeGreaterThan(verb.label.length);
  });
});
