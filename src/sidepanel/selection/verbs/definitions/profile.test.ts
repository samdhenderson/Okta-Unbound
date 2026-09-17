/**
 * @module sidepanel/selection/verbs/definitions/profile.test
 * @description Unit tests for the bulk profile-set verb.
 *
 * What these pin:
 *
 * - **Every writable attribute is offered, whatever its type.** A read-only,
 *   mastered or system attribute is omitted from the field's options rather than
 *   offered and then rejected — but an enumerated, numeric or boolean one is
 *   offered, and the *value* question is rebuilt from the attribute picked, so
 *   the answer it asks for is the one the schema accepts.
 * - **The answer is written as the schema's type.** A numeric attribute is sent
 *   a number, a boolean a boolean, and a value the attribute cannot hold is
 *   refused before anything is measured.
 * - **A user already holding the value costs no write.** It is the difference
 *   between the basket's size and the run's real cost, and the confirm quotes
 *   the second.
 * - **The cohort cap refuses whole.** Past `MAX_CAPTURED_COHORT` the preflight
 *   refuses and the run writes nothing, rather than proceeding un-undoably while
 *   the history row would offer an undo.
 * - **The three-state write result stays three-state.** An `'unknown'` outcome
 *   is reported in its own sentence, is excluded from the undo entry's captured
 *   users, and is never folded into either the successes or the failures.
 *
 * The Okta client is a fake `VerbApi` whose `runOperation` runs the task over
 * every item, as the real one does for a batch that neither fails nor cancels.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import setUserProfileAttribute from './profile';
import { logBulkProfileUpdateAction, MAX_CAPTURED_COHORT } from '../../../../shared/undoManager';
import type { VerbContext, VerbPreflight } from '../types';
import type { SelectionBasket, SelectionRef } from '../../selectionStore';
import type { FormattedRule, OktaUser } from '../../../../shared/types';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import { resetEntityCache } from '../../../cache/entityCache';

vi.mock('../../../../shared/undoManager', async () => {
  const actual = await vi.importActual<typeof import('../../../../shared/undoManager')>(
    '../../../../shared/undoManager',
  );
  return { ...actual, logBulkProfileUpdateAction: vi.fn(async () => ({ id: 'action_bulk' })) };
});

const mockedLog = vi.mocked(logBulkProfileUpdateAction);

/** The verb's preflight and prepareFields, proved present once. */
const measure = setUserProfileAttribute.preflight;
const prepare = setUserProfileAttribute.prepareFields;
if (!measure || !prepare) throw new Error('the bulk profile verb must declare both');

/** An org schema whose base block carries one property of each interesting shape. */
const schema = {
  definitions: {
    base: {
      properties: {
        login: { title: 'Username', type: 'string', mutability: 'READ_WRITE' },
        firstName: { title: 'First name', type: 'string', mutability: 'READ_WRITE' },
        department: { title: 'Department', type: 'string', mutability: 'READ_WRITE' },
        employeeNumber: { title: 'Employee number', type: 'string', mutability: 'READ_ONLY' },
        costCenter: {
          title: 'Cost centre',
          type: 'string',
          mutability: 'READ_WRITE',
          master: { type: 'PROFILE_MASTER' },
        },
        division: {
          title: 'Division',
          type: 'string',
          mutability: 'READ_WRITE',
          enum: ['North', 'South'],
        },
        headcount: { title: 'Headcount', type: 'number', mutability: 'READ_WRITE' },
        contractor: { title: 'Contractor', type: 'boolean', mutability: 'READ_WRITE' },
      },
    },
  },
} as unknown as OktaUserProfileSchema;

/** A basket of `count` users, plus a group no part of this verb may see. */
function basketOf(count: number): SelectionBasket {
  const picked: SelectionRef[] = Array.from({ length: count }, (_, index) => ({
    kind: 'user' as const,
    id: `00uFAKE${index}`,
    name: `user${index}@example.com`,
    pickedAt: 1_700_000_000_000 + index,
  }));
  picked.push({ kind: 'group', id: '00gFAKE', name: 'Payments', pickedAt: 1_700_000_001_000 });
  return { picked };
}

/** A validated user carrying one profile attribute. */
const userWith = (id: string, profile: Record<string, unknown>): OktaUser =>
  ({ id, status: 'ACTIVE', profile }) as unknown as OktaUser;

type Api = VerbContext['api'];

/** What each faked call should answer. */
interface Fakes {
  profiles?: Record<string, Record<string, unknown>>;
  /** Users whose read comes back `null`. */
  unreadable?: string[];
  /** Per-user write outcome; defaults to `'saved'`. */
  writes?: Record<string, 'saved' | 'failed' | 'unknown'>;
  schema?: OktaUserProfileSchema | null;
  /**
   * Per-user app assignments, as `getUserApps` reports them. A user absent here
   * gets a completed walk with no apps — Okta owns their profile.
   */
  apps?: Record<
    string,
    { apps: { id: string; label: string; isProfileSource: boolean }[]; complete: boolean }
  >;
  /**
   * The org's group rules, as `ensureGroupRulesLoaded` reports them. Absent
   * means an org with none; `null` means the listing could not be read, which is
   * a different fact and is stated differently.
   */
  rules?: FormattedRule[] | null;
}

function contextOf(
  basket: SelectionBasket,
  values: Record<string, string>,
  fakes: Fakes = {},
): VerbContext & { api: Api & { updateUserProfile: ReturnType<typeof vi.fn> } } {
  const api = {
    runOperation: vi.fn(async (_name: string, items: unknown[], task: never) => {
      const run = task as unknown as (item: unknown, index: number) => Promise<void>;
      for (const [index, item] of items.entries()) await run(item, index);
      return {
        results: [],
        total: items.length,
        completed: items.length,
        failed: 0,
        skipped: 0,
        stoppedByError: false,
        cancelled: false,
      };
    }),
    getUserProfileSchema: vi.fn(async () => (fakes.schema === undefined ? schema : fakes.schema)),
    ensureGroupRulesLoaded: vi.fn(async () => (fakes.rules === undefined ? [] : fakes.rules)),
    getUserApps: vi.fn(
      async (userId: string) => fakes.apps?.[userId] ?? { apps: [], complete: true },
    ),
    getUserRaw: vi.fn(async (userId: string) =>
      fakes.unreadable?.includes(userId)
        ? null
        : userWith(userId, fakes.profiles?.[userId] ?? { department: 'Marketing' }),
    ),
    updateUserProfile: vi.fn(async (userId: string) => {
      const kind = fakes.writes?.[userId] ?? 'saved';
      if (kind === 'saved') return { kind, user: userWith(userId, {}) };
      return { kind, error: 'stated elsewhere' };
    }),
  } as unknown as Api & { updateUserProfile: ReturnType<typeof vi.fn> };

  return {
    basket,
    counts: { user: basket.picked.filter((ref) => ref.kind === 'user').length, group: 1 },
    addMany: vi.fn(),
    report: vi.fn(),
    api,
    memo: new Map<string, unknown>(),
    oktaOrigin: 'https://example.okta.com',
    values,
  };
}

/**
 * Preflight then run, the way the run surface does it. An arrow const rather
 * than a declaration so the `measure` guard above narrows inside it.
 */
const measureThenRun = async (
  context: ReturnType<typeof contextOf>,
): Promise<{
  preflight: VerbPreflight;
  outcome: Awaited<ReturnType<typeof setUserProfileAttribute.run>>;
}> => {
  const preflight = await measure(context);
  const outcome = await setUserProfileAttribute.run(context, preflight);
  return { preflight, outcome };
};

beforeEach(() => {
  vi.clearAllMocks();
  // The per-user app walk goes through the module-level entity cache, which
  // outlives a test. Without this, the second test to read `00uFAKE0`'s apps is
  // served the first test's answer and asserts nothing.
  resetEntityCache();
  mockedLog.mockImplementation(async () => ({ id: 'action_bulk' }) as never);
});

describe('cost', () => {
  it('prices reaching the confirm: the schema, a read and an app walk per user, and the rules', () => {
    expect(setUserProfileAttribute.cost(basketOf(4))).toEqual({
      requests: 5,
      walks: [
        { count: 4, kind: 'app-assignment' },
        // One for the whole org, whatever the cohort size — the listing the
        // preflight reads to say whether the write moves anyone between groups.
        { count: 1, kind: 'group-rule' },
      ],
      writes: 0,
    });
  });

  it('counts only users — a ticked group is not this verb’s object', () => {
    expect(setUserProfileAttribute.cost(basketOf(1)).requests).toBe(2);
  });

  it('names what each walk walks, so neither can read as a membership walk', () => {
    // A walk's length is Okta's data, not this app's arithmetic, so it is named
    // rather than folded into the request count (`docs/selection-verbs.md`) —
    // and two runs costing three walks each are not the same proposition.
    expect(setUserProfileAttribute.cost(basketOf(9)).walks?.map((walk) => walk.kind)).toEqual([
      'app-assignment',
      'group-rule',
    ]);
  });

  it('does not scale the rules walk with the cohort', () => {
    // The listing is org-wide: nine ticked users and nine hundred read the same
    // one. A count that grew with the basket would be arithmetic invented to
    // look like arithmetic.
    for (const size of [1, 9, 40]) {
      const walks = setUserProfileAttribute.cost(basketOf(size)).walks ?? [];
      expect(walks.find((walk) => walk.kind === 'group-rule')?.count).toBe(1);
    }
  });
});

describe('prepareFields', () => {
  it('offers every attribute this client may write, whatever its type', async () => {
    const fields = await prepare(contextOf(basketOf(1), {}));
    const options = fields[0].options?.map((option) => option.value);

    expect(options).toEqual([
      'firstName',
      'department',
      'costCenter',
      'division',
      'headcount',
      'contractor',
    ]);
    // Each omission has its own reason, and neither is "offered, then
    // rejected": login is credential-mastered, employeeNumber read-only.
    expect(options).not.toContain('login');
    expect(options).not.toContain('employeeNumber');
  });

  it('offers a PROFILE_MASTER attribute for the user no profile source reaches', async () => {
    // `costCenter` is the fixture's profile-mastered attribute. Whether it is
    // writable is not a property of the attribute alone — it is that property
    // plus which apps reach this particular user, which is the same question
    // the single-user editor asks.
    const offered = async (apps: Fakes['apps']) => {
      // Each scenario is a fresh org: the app walk is cache-backed by user id,
      // so without this the second scenario is served the first one's answer.
      resetEntityCache();
      const fields = await prepare(contextOf(basketOf(1), {}, { apps }));
      return fields[0].options?.map((option) => option.value);
    };

    expect(await offered({})).toContain('costCenter');
    expect(
      await offered({
        '00uFAKE0': {
          apps: [{ id: '0oaFAKE', label: 'Workday', isProfileSource: true }],
          complete: true,
        },
      }),
    ).not.toContain('costCenter');
    // An app walk that did not finish cannot prove a source is absent, so the
    // attribute stays locked for that user exactly as it does in the editor.
    expect(await offered({ '00uFAKE0': { apps: [], complete: false } })).not.toContain(
      'costCenter',
    );
  });

  it('asks the attribute alone until it is answered', async () => {
    const fields = await prepare(contextOf(basketOf(1), {}));
    expect(fields.map((field) => field.id)).toEqual(['attribute']);
    // Answering it is what builds the value question, so the runner must know
    // to ask again.
    expect(fields[0].refreshesFields).toBe(true);
  });

  it('asks a free-text attribute for free text', async () => {
    const fields = await prepare(contextOf(basketOf(1), { attribute: 'department' }));
    expect(fields.map((field) => field.id)).toEqual(['attribute', 'value']);
    expect(fields[1].options).toBeUndefined();
    expect(fields[1].control).toBeUndefined();
    expect(fields[1].label).toBe('New Department');
  });

  it('asks an enumerated attribute for one of the org’s own values', async () => {
    const fields = await prepare(contextOf(basketOf(1), { attribute: 'division' }));
    expect(fields[1].options).toEqual([
      { value: 'North', label: 'North' },
      { value: 'South', label: 'South' },
    ]);
  });

  it('asks a numeric attribute for a number', async () => {
    const fields = await prepare(contextOf(basketOf(1), { attribute: 'headcount' }));
    expect(fields[1].control).toBe('number');
    expect(fields[1].options).toBeUndefined();
  });

  it('asks a boolean for one of two values rather than for a checkbox', async () => {
    // A checkbox has no state for *unanswered*, and a bulk write that defaulted
    // silently to `false` would change people nobody chose to change.
    const fields = await prepare(contextOf(basketOf(1), { attribute: 'contractor' }));
    expect(fields[1].options).toEqual([
      { value: 'true', label: 'True' },
      { value: 'false', label: 'False' },
    ]);
  });

  it('states the absence rather than offering an empty list when the schema cannot be read', async () => {
    await expect(prepare(contextOf(basketOf(1), {}, { schema: null }))).rejects.toThrow(
      /profile schema could not be read/,
    );
  });
});

describe('preflight', () => {
  it('charges no write for a user who already holds the value', async () => {
    const context = contextOf(
      basketOf(3),
      { attribute: 'department', value: 'Advertising' },
      {
        profiles: {
          '00uFAKE0': { department: 'Marketing' },
          '00uFAKE1': { department: 'Advertising' },
          '00uFAKE2': { department: 'Sales' },
        },
      },
    );

    const preflight = await measure(context);

    expect(preflight.items).toBe(2);
    expect(preflight.cost).toEqual({ requests: 2, writes: 2 });
    expect(preflight.lines).toContain('1 user already holds that value, and costs no write');
  });

  it('names what is being overwritten', async () => {
    const context = contextOf(
      basketOf(3),
      { attribute: 'department', value: 'Advertising' },
      {
        profiles: {
          '00uFAKE0': { department: 'Marketing' },
          '00uFAKE1': { department: 'Marketing' },
          '00uFAKE2': {},
        },
      },
    );

    const preflight = await measure(context);

    expect(preflight.lines).toContain('Overwrites Marketing (2), (empty) (1)');
  });

  it('refuses when every ticked user already holds the value', async () => {
    const context = contextOf(basketOf(2), { attribute: 'department', value: 'Marketing' });

    const preflight = await measure(context);

    expect(preflight.items).toBe(0);
    expect(preflight.refusal?.code).toBe('nothing-to-do');
  });

  it('states the users it could not read, and leaves them alone', async () => {
    const context = contextOf(
      basketOf(2),
      { attribute: 'department', value: 'Advertising' },
      {
        unreadable: ['00uFAKE1'],
      },
    );

    const preflight = await measure(context);

    expect(preflight.items).toBe(1);
    expect(preflight.lines).toContain('1 user could not be read, and will be left alone');
  });

  it('refuses whole past the cohort cap rather than writing un-undoably', async () => {
    const cohort = MAX_CAPTURED_COHORT + 1;
    const context = contextOf(basketOf(cohort), {
      attribute: 'department',
      value: 'Advertising',
    });

    const preflight = await measure(context);

    expect(preflight.refusal?.code).toBe('over-capture-cohort');
    expect(preflight.refusal?.message).toContain(String(MAX_CAPTURED_COHORT));
    expect(preflight.items).toBe(0);
    // The refusal is the whole answer: nothing is offered for the run to do.
    expect(preflight.payload).toBeUndefined();
  });

  it('runs the cohort cap exactly, not one short', async () => {
    const context = contextOf(basketOf(MAX_CAPTURED_COHORT), {
      attribute: 'department',
      value: 'Advertising',
    });

    const preflight = await measure(context);

    expect(preflight.refusal).toBeUndefined();
    expect(preflight.items).toBe(MAX_CAPTURED_COHORT);
  });

  it('refuses an attribute the org no longer offers', async () => {
    const context = contextOf(basketOf(2), { attribute: 'employeeNumber', value: 'X' });

    const preflight = await measure(context);

    expect(preflight.refusal?.code).toBe('nothing-to-do');
    // The cohort read is not asserted absent here any more: which attributes
    // are writable is now decided per user, so the preflight needs the users in
    // hand to answer at all. It costs nothing in the real flow — the compose
    // step already paid for it, which `the cohort read` suite pins.
    expect(preflight.cost.writes).toBe(0);
  });
});

describe('run', () => {
  it('writes one sparse patch per user, and reports what it set', async () => {
    const context = contextOf(basketOf(2), { attribute: 'department', value: 'Advertising' });

    const { outcome } = await measureThenRun(context);

    expect(context.api.updateUserProfile).toHaveBeenCalledTimes(2);
    expect(context.api.updateUserProfile).toHaveBeenCalledWith('00uFAKE0', {
      department: 'Advertising',
    });
    expect(outcome.status).toBe('done');
    expect(outcome.summary).toBe('Set Department on 2 users.');
  });

  it('reports an unconfirmed write in its own sentence, never as a success or a failure', async () => {
    const context = contextOf(
      basketOf(3),
      { attribute: 'department', value: 'Advertising' },
      {
        writes: { '00uFAKE0': 'saved', '00uFAKE1': 'unknown', '00uFAKE2': 'failed' },
      },
    );

    const { outcome } = await measureThenRun(context);

    expect(outcome.status).toBe('partly-done');
    expect(outcome.summary).toContain('Set Department on 1 user.');
    expect(outcome.summary).toContain('Okta rejected 1 user');
    expect(outcome.summary).toContain('could not be confirmed');
    // The unconfirmed user is neither counted as set nor as rejected.
    expect(outcome.summary).not.toContain('Set Department on 2 users');
    expect(outcome.summary).not.toContain('Okta rejected 2 users');
  });

  it('keeps the unconfirmed user out of the undo capture, and names it separately', async () => {
    const context = contextOf(
      basketOf(2),
      { attribute: 'department', value: 'Advertising' },
      {
        writes: { '00uFAKE0': 'saved', '00uFAKE1': 'unknown' },
      },
    );

    await measureThenRun(context);

    expect(mockedLog).toHaveBeenCalledTimes(1);
    const [name, label, after, changes, options] = mockedLog.mock.calls[0];
    expect(name).toBe('department');
    expect(label).toBe('Department');
    expect(after).toBe('Advertising');
    expect(changes).toEqual([
      { userId: '00uFAKE0', beforeRaw: 'Marketing', beforeDisplay: 'Marketing' },
    ]);
    expect(options).toEqual({ unconfirmedUserIds: ['00uFAKE1'], status: 'partial' });
  });

  it('records nothing when Okta rejected every write', async () => {
    const context = contextOf(
      basketOf(1),
      { attribute: 'department', value: 'Advertising' },
      {
        writes: { '00uFAKE0': 'failed' },
      },
    );

    const { outcome } = await measureThenRun(context);

    expect(mockedLog).not.toHaveBeenCalled();
    expect(outcome.status).toBe('partly-done');
  });

  it('produces a detail row per user, each exactly as wide as the headers', async () => {
    const context = contextOf(
      basketOf(2),
      { attribute: 'department', value: 'Advertising' },
      {
        writes: { '00uFAKE0': 'saved', '00uFAKE1': 'unknown' },
      },
    );

    const { outcome } = await measureThenRun(context);
    const detail = outcome.detail;
    if (!detail) throw new Error('the run must produce its rows');

    expect(detail.rows).toHaveLength(2);
    for (const row of detail.rows) expect(row).toHaveLength(detail.headers.length);
    expect(detail.rows[0]).toEqual([
      'user0@example.com',
      '00uFAKE0',
      'set',
      'Marketing',
      'Advertising',
    ]);
    expect(detail.rows[1][2]).toBe('unconfirmed');
  });

  it('throws rather than guessing when it is run without its preflight', async () => {
    const context = contextOf(basketOf(1), { attribute: 'department', value: 'Advertising' });
    await expect(setUserProfileAttribute.run(context)).rejects.toThrow(/without its preflight/);
  });
});

describe('the answer is written as the schema’s own type', () => {
  it('sends a numeric attribute a number, not the typed string', async () => {
    const context = contextOf(basketOf(1), { attribute: 'headcount', value: '1200' });
    await measureThenRun(context);

    expect(context.api.updateUserProfile).toHaveBeenCalledWith('00uFAKE0', { headcount: 1200 });
  });

  it('sends a boolean attribute a boolean', async () => {
    const context = contextOf(basketOf(1), { attribute: 'contractor', value: 'true' });
    await measureThenRun(context);

    expect(context.api.updateUserProfile).toHaveBeenCalledWith('00uFAKE0', { contractor: true });
  });

  it('counts a user already holding the value as no write, comparing types not text', async () => {
    // `1200` and `'1200'` read alike and are not alike.
    const context = contextOf(
      basketOf(1),
      { attribute: 'headcount', value: '1200' },
      { profiles: { '00uFAKE0': { headcount: 1200 } } },
    );
    const preflight = await measure(context);

    expect(preflight.refusal?.code).toBe('nothing-to-do');
    expect(preflight.cost.writes).toBe(0);
  });

  it('refuses a value the attribute cannot hold, and authorises no write', async () => {
    const context = contextOf(basketOf(3), { attribute: 'headcount', value: 'twelve' });
    const preflight = await measure(context);

    expect(preflight.refusal?.code).toBe('invalid-value');
    expect(preflight.cost.writes).toBe(0);
    expect(preflight.items).toBe(0);
  });

  it('refuses a value outside an enumerated attribute’s own set', async () => {
    const context = contextOf(basketOf(3), { attribute: 'division', value: 'East' });
    const preflight = await measure(context);

    expect(preflight.refusal?.code).toBe('invalid-value');
    expect(preflight.cost.writes).toBe(0);
  });
});

/**
 * An org schema shaped the way a **real** one is: `master.type` is
 * `PROFILE_MASTER` on every property, which is what Okta stamps by default.
 *
 * The fixture above is not that shape, and that is why the verb shipped broken:
 * asked with no profile-source app list, the editability gate locks every
 * `PROFILE_MASTER` attribute, so `prepareFields` found nothing to offer and
 * threw — for a cohort of one as readily as for a hundred.
 */
const realOrgSchema = {
  definitions: {
    base: {
      properties: {
        firstName: {
          title: 'First name',
          type: 'string',
          mutability: 'READ_WRITE',
          master: { type: 'PROFILE_MASTER' },
        },
        department: {
          title: 'Department',
          type: 'string',
          mutability: 'READ_WRITE',
          master: { type: 'PROFILE_MASTER' },
        },
      },
    },
  },
} as unknown as OktaUserProfileSchema;

/** One profile-source app, as `getUserApps` reports it for a user it reaches. */
const WORKDAY = {
  apps: [{ id: '0oaFAKEwd', label: 'Workday', isProfileSource: true }],
  complete: true,
};

describe('an org carrying Okta’s default mastering', () => {
  it('offers its attributes to a user no profile source reaches', async () => {
    const fields = await prepare(contextOf(basketOf(1), {}, { schema: realOrgSchema }));

    // A completed app walk that found no profile source is the proof that Okta
    // owns this user's profile — which is the common case, and was the case the
    // org-wide answer got wrong.
    expect(fields[0]?.options?.map((option) => option.value)).toEqual(['firstName', 'department']);
  });

  it('still offers them when a profile source reaches only some of the cohort', async () => {
    // The case an org-wide answer cannot express: one app masters profiles, and
    // most users are nowhere near it.
    const context = contextOf(
      basketOf(3),
      {},
      { schema: realOrgSchema, apps: { '00uFAKE1': WORKDAY } },
    );

    const fields = await prepare(context);
    const department = fields[0]?.options?.find((option) => option.value === 'department');

    expect(department).toBeDefined();
    // The partial reach is stated on the row, not discovered at the confirm.
    expect(department?.summary).toContain('writable on 2 of 3');
  });

  it('leaves the mastered users alone, and says so, rather than writing and being rejected', async () => {
    const context = contextOf(
      basketOf(3),
      { attribute: 'department', value: 'Advertising' },
      { schema: realOrgSchema, apps: { '00uFAKE1': WORKDAY } },
    );

    const preflight = await measure(context);

    expect(preflight.items).toBe(2);
    expect(preflight.lines).toContain(
      '1 user is mastered by Workday for Department, and will be left alone',
    );
  });

  it('withholds an attribute mastered for every selected user, naming the system', async () => {
    const context = contextOf(
      basketOf(2),
      {},
      { schema: realOrgSchema, apps: { '00uFAKE0': WORKDAY, '00uFAKE1': WORKDAY } },
    );

    await expect(prepare(context)).rejects.toMatchObject({
      code: 'nothing-to-do',
      message: expect.stringContaining('Workday'),
    });
  });
});

describe('the cohort read', () => {
  it('is spent once across the attribute question, a re-ask, and the preflight', async () => {
    const context = contextOf(basketOf(3), {}, {});

    // The run surface builds a fresh context per stage over one shared memo,
    // which is exactly what makes the read survive between them.
    const at = (values: Record<string, string>) => ({ ...context, values });

    await prepare(at({}));
    // The reader picks one attribute, then another: each re-enters prepareFields.
    await prepare(at({ attribute: 'department' }));
    await prepare(at({ attribute: 'division' }));
    await measure(at({ attribute: 'division', value: 'North' }));

    expect(context.api.getUserRaw).toHaveBeenCalledTimes(3);
    // And the two org-wide reads are asked once each, which is what `cost`
    // quotes.
    expect(context.api.getUserProfileSchema).toHaveBeenCalledTimes(1);
  });

  it('states each attribute’s spread across the ticked users', async () => {
    const context = contextOf(
      basketOf(3),
      {},
      {
        profiles: {
          '00uFAKE0': { department: 'Marketing' },
          '00uFAKE1': { department: 'Marketing' },
          '00uFAKE2': {},
        },
      },
    );

    const fields = await prepare(context);
    const department = fields[0]?.options?.find((option) => option.value === 'department');

    expect(department?.summary).toBe('1 value · 1 empty');
    expect(department?.distribution).toEqual([
      { value: 'Marketing', label: 'Marketing', count: 2, pct: (2 / 3) * 100 },
      { value: '__none__', label: '(none)', count: 1, pct: (1 / 3) * 100 },
    ]);
  });

  it('refuses a cohort past the capture cap before reading a single user', async () => {
    const context = contextOf(basketOf(MAX_CAPTURED_COHORT + 1), {});

    await expect(prepare(context)).rejects.toMatchObject({ code: 'over-capture-cohort' });
    expect(context.api.getUserRaw).not.toHaveBeenCalled();
    expect(context.api.getUserProfileSchema).not.toHaveBeenCalled();
  });
});

describe('the confirm names the rules this write moves people across', () => {
  /*
    `docs/product.md` and `docs/features-plan.md` both require that an attribute
    a feeding rule reads is never written without naming the rule and the
    membership change it would cause. The shipped verb named neither.

    The relevance test is **movement, not reference**: a rule that reads the
    attribute and answers the same way either side of the write places nobody
    differently, and naming it would train the reader to skim past the one line
    that matters.
  */
  const rule = (over: Partial<FormattedRule>): FormattedRule =>
    ({
      id: '0prFAKE1',
      name: 'Sales by department',
      status: 'ACTIVE',
      condition: '',
      conditionExpression: 'user.department == "Sales"',
      groupIds: ['00gFAKE1'],
      groupNames: ['Sales EMEA'],
      userAttributes: ['department'],
      ...over,
    }) as FormattedRule;

  /** Everyone in Marketing today, so a write to Sales moves them all. */
  const marketingCohort = {
    profiles: {
      '00uFAKE0': { department: 'Marketing' },
      '00uFAKE1': { department: 'Marketing' },
    },
  };

  it('says who starts matching, and which group that adds them to', async () => {
    const preflight = await measure(
      contextOf(
        basketOf(2),
        { attribute: 'department', value: 'Sales' },
        {
          ...marketingCohort,
          rules: [rule({})],
        },
      ),
    );

    expect(preflight.lines).toContain(
      '2 users would start matching Sales by department, which adds them to Sales EMEA',
    );
  });

  it('says who stops matching, and that Okta drops the membership', async () => {
    const preflight = await measure(
      contextOf(
        basketOf(2),
        { attribute: 'department', value: 'Support' },
        {
          ...marketingCohort,
          rules: [
            rule({
              id: '0prFAKE2',
              name: 'Marketing by department',
              conditionExpression: 'user.department == "Marketing"',
              groupNames: ['Marketing All'],
            }),
          ],
        },
      ),
    );

    expect(preflight.lines).toContain(
      '2 users would stop matching Marketing by department, so Okta drops them from Marketing All',
    );
  });

  it('says nothing about a rule nobody in the cohort moves across', async () => {
    // Non-vacuity against the two cases above: the rule reads the attribute, so
    // a reference-based gate would name it here too. Nobody holds "Finance" and
    // nobody is being given it, so it places no one differently.
    const preflight = await measure(
      contextOf(
        basketOf(2),
        { attribute: 'department', value: 'Sales' },
        {
          ...marketingCohort,
          rules: [
            rule({
              id: '0prFAKE3',
              name: 'Finance by department',
              conditionExpression: 'user.department == "Finance"',
            }),
          ],
        },
      ),
    );

    expect(preflight.lines.join('\n')).not.toMatch(/Finance by department/);
  });

  it('names a rule it could not answer, rather than passing over it', async () => {
    const preflight = await measure(
      contextOf(
        basketOf(2),
        { attribute: 'department', value: 'Sales' },
        {
          ...marketingCohort,
          rules: [
            rule({
              id: '0prFAKE4',
              name: 'Sales staff only',
              conditionExpression: 'user.department == "Sales" && isMemberOfGroupName("Staff")',
            }),
          ],
        },
      ),
    );

    expect(preflight.lines.join('\n')).toContain('Sales staff only');
    expect(preflight.lines.join('\n')).toContain("needs each user's full group list");
  });

  it('says the rules could not be read, rather than saying nothing moves', async () => {
    // An unreadable listing is not an org without rules. Staying silent here
    // would present "we could not look" as "we looked and nothing moves".
    const preflight = await measure(
      contextOf(
        basketOf(2),
        { attribute: 'department', value: 'Sales' },
        {
          ...marketingCohort,
          rules: null,
        },
      ),
    );

    expect(preflight.lines.join('\n')).toContain("The org's group rules could not be read");
  });

  it('adds no line at all for an org that genuinely has no rules', async () => {
    // The other half of the distinction above: a read that succeeded and found
    // nothing is not a caveat, it is silence.
    const preflight = await measure(
      contextOf(
        basketOf(2),
        { attribute: 'department', value: 'Sales' },
        {
          ...marketingCohort,
          rules: [],
        },
      ),
    );

    expect(preflight.lines.join('\n')).not.toMatch(/rule/i);
  });

  it('measures the rules against who actually changes, not who was ticked', async () => {
    // `00uFAKE1` already holds Sales, so the run does not write to them and no
    // rule can move for them. Counting them would overstate the consequence.
    const preflight = await measure(
      contextOf(
        basketOf(2),
        { attribute: 'department', value: 'Sales' },
        {
          profiles: {
            '00uFAKE0': { department: 'Marketing' },
            '00uFAKE1': { department: 'Sales' },
          },
          rules: [rule({})],
        },
      ),
    );

    expect(preflight.lines).toContain(
      '1 user would start matching Sales by department, which adds them to Sales EMEA',
    );
  });
});
