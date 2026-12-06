/**
 * @module sidepanel/selection/verbs/addFitUsersToGroup
 * @description The Profiles pane's *Add N users to {group}*: puts the directly assigned users a
 * scan found **one group away** into that group, so a group assignment can hold the app profile
 * their direct assignment holds today.
 *
 * @remarks
 * - It is a **factory**, built per run and not registered. The users come from a completed
 *   assignment scan, which no basket holds, so the Profiles pane builds the verb from the scan
 *   result and runs it through the same `useVerbRun` / `VerbRunner` every verb uses, against
 *   `EMPTY_BASKET`. It never appears in the Actions pane, which is why it sits beside
 *   `types.ts` rather than under `definitions/`, whose every module the registry globs. It is
 *   not the registry's `add-users-to-groups`: that preflight reads every user (one request
 *   each) and checks neither the group's type nor its other apps.
 * - The preflight measures before any write. It re-reads the group and its members and lists the
 *   apps it assigns, through one `runOperation`. A group that is not Okta-mastered is refused
 *   `not-allowed`, by its type code (`OKTA_GROUP`) and never its name, and a type Okta did not
 *   report refuses too.
 * - Users who joined since the scan are left out, and the confirm states the measured count.
 *   When nobody is left the result is `nothing-to-do`.
 * - Every app the group assigns besides this one is named, because joining grants them too. A
 *   list that could not be read says so.
 * - The app profile does not move yet. While the direct assignment exists it holds the profile.
 *   Only the Admin Console's *Convert assignments* hands it to the group, and Okta documents no
 *   API for that. The preflight says so before the confirm, and the results repeat it.
 * - The run is audited, not undoable: one `BULK_ADD_USERS_TO_GROUP` history entry per run,
 *   naming exactly the users Okta confirmed. The prior state is that none of them was a member,
 *   which the preflight measured. `NOT_UNDOABLE` already declares that removing them again is a
 *   new run, not a restore.
 *
 * @see docs/selection-verbs.md
 */
import { pluralize } from '@/shared/utils/plural';
import { logBulkAddAction } from '@/shared/undoManager';
import type { BulkUserInfo } from '@/shared/undoTypes';
import type { GroupType } from '@/shared/types';
import type { ScannedPerson } from '@/shared/appProfiles/assignmentScan';
import type { CellValue } from '../../export/types';
import { MISS_CSV, missReasonOfResult } from './misses';
import type { GroupAssignedApp, GroupForAdd } from '../../hooks/useOktaApi/appProfileOperations';
import type {
  BasketVerb,
  PreflightSection,
  VerbContext,
  VerbOutcome,
  VerbPreflight,
} from './types';

/** One user the scan found one group away. */
export interface FitUser {
  /** Okta user id. */
  readonly id: string;
  /** Who it is, as the scan named them; `null` when Okta embedded no user. */
  readonly person: ScannedPerson | null;
}

/** What the Profiles pane hands the factory. */
export interface FitAddDraft {
  /** The app the scan read. */
  readonly app: { readonly id: string; readonly label: string };
  /** The group the users fit. `name` is the snapshot's, or `null` when it holds none. */
  readonly group: { readonly id: string; readonly name: string | null };
  /** The users it fits, as the scan found them. */
  readonly users: readonly FitUser[];
}

/** The side the pane supplies. */
export interface FitAddHost {
  /** Called once a run settles. `wrote` is whether Okta confirmed any membership. */
  settled: (outcome: { readonly wrote: boolean }) => void;
}

/** What the preflight hands its run. */
interface FitAddPayload {
  readonly group: GroupForAdd;
  readonly users: readonly FitUser[];
}

function isFitAddPayload(value: unknown): value is FitAddPayload {
  return typeof value === 'object' && value !== null && 'group' in value && 'users' in value;
}

/**
 * Why people cannot be added to a group of this type, or `null` when they can.
 * Decided by the type **code** Okta reports; the group's name is only the subject.
 *
 * @param type - The group's `type`, or `null` when Okta sent none.
 * @param name - The group's display name, or `null` when it is not known. The
 *   sentence then says "This group", never the id.
 */
export function addRefusal(type: GroupType | null, name: string | null): string | null {
  const subject = name ?? 'This group';
  const possessive = name === null ? "this group's" : `${name}'s`;
  switch (type) {
    case 'OKTA_GROUP':
      return null;
    case 'APP_GROUP':
      return `${subject} is imported from a directory or app, so its members are managed there and can't be added here.`;
    case 'BUILT_IN':
      return `${subject} is Okta's built-in group, and Okta manages who is in it.`;
    case null:
      return `Okta did not report ${possessive} group type, so this panel can't tell whether people may be added to it.`;
  }
}

/**
 * The sentence the confirm and the results both carry: adding does not move the
 * profile, and the Admin Console's Convert finishes it.
 *
 * @param appLabel - The app's display label.
 */
export function profileStaysLine(appLabel: string): string {
  return `Their ${appLabel} profile does not change yet: the direct assignment still holds it. Convert it in the Admin Console afterwards.`;
}

/** The person's display name, or `null` when the scan had none. */
function nameOf(person: ScannedPerson | null): string | null {
  if (!person) return null;
  return `${person.firstName} ${person.lastName}`.trim() || person.login || null;
}

/** The minimal record a bulk history entry keeps. */
function bulkUserInfo(user: FitUser): BulkUserInfo {
  return {
    userId: user.id,
    userEmail: user.person?.email ?? '',
    userName: nameOf(user.person) ?? user.id,
  };
}

/** The two walks the preflight makes once the group may be added to. */
type PreflightWalk =
  | { readonly walk: 'members'; readonly memberIds: ReadonlySet<string> }
  | {
      readonly walk: 'apps';
      readonly answer: Awaited<ReturnType<VerbContext['api']['listGroupApps']>>;
    };

const WALKS = ['members', 'apps'] as const;

/**
 * Build *Add N users to {group}* for one fitting group.
 *
 * @param draft - The app, the group and the users the scan found.
 * @param host - Told when the run settles, so the pane marks its scan stale.
 * @returns A write verb to start on `useVerbRun`, against `EMPTY_BASKET`.
 */
export function addFitUsersToGroupVerb(draft: FitAddDraft, host: FitAddHost): BasketVerb {
  const spoken = draft.group.name ?? draft.group.id;
  const count = draft.users.length;

  return {
    id: 'add-fit-users-to-group',
    label: `Add ${pluralize(count, 'user')}`,
    title: `Add ${pluralize(count, 'user')} to ${spoken}`,
    path: 'write',
    // Tone and the reversibility sentence follow from this pair.
    write: { effect: 'adds', records: 'BULK_ADD_USERS_TO_GROUP' },
    needs: [],

    /** The preflight: one group read, one walk of its members, one of its apps. */
    cost() {
      return {
        requests: 1,
        walks: [
          { count: 1, kind: 'membership' },
          { count: 1, kind: 'group-app' },
        ],
        writes: 0,
      };
    },

    async preflight(context: VerbContext): Promise<VerbPreflight> {
      // The type decides whether anything else is worth reading, so it goes first.
      context.report(`Reading ${spoken}`);
      const read = await context.api.getGroupForAdd(draft.group.id);
      if (read.kind !== 'read')
        throw new Error(`${spoken} could not be read, so nothing is offered.`);
      const group = read.group;

      const refusal = addRefusal(group.type, group.name);
      if (refusal) {
        return {
          cost: { requests: 0, writes: 0 },
          items: 0,
          lines: [],
          refusal: { code: 'not-allowed', message: refusal },
        };
      }

      context.report(`Reading the members and apps of ${group.name}`);
      const outcome = await context.api.runOperation(
        `Check ${group.name} before adding users`,
        [...WALKS],
        async (walk): Promise<PreflightWalk> =>
          walk === 'members'
            ? {
                walk,
                memberIds: new Set(
                  (await context.api.getAllGroupMembers(group.id)).map((member) => member.id),
                ),
              }
            : { walk, answer: await context.api.listGroupApps(group.id) },
        { concurrency: 1 },
      );
      if (outcome.cancelled) {
        throw new Error(`Stopped before ${group.name} was read, so nothing is offered.`);
      }

      let memberIds: ReadonlySet<string> | null = null;
      let apps: readonly GroupAssignedApp[] | null = null;
      for (const result of outcome.results) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        const value = result.value;
        if (value.walk === 'members') memberIds = value.memberIds;
        else if (value.answer.kind === 'read') apps = value.answer.apps;
      }
      if (!memberIds) {
        throw new Error(`The members of ${group.name} could not be read, so nothing is offered.`);
      }

      const toAdd = draft.users.filter((user) => !memberIds.has(user.id));
      const joined = count - toAdd.length;
      if (toAdd.length === 0) {
        return {
          cost: { requests: 0, writes: 0 },
          items: 0,
          lines: [],
          refusal: {
            code: 'nothing-to-do',
            message: `All ${pluralize(count, 'user')} joined ${group.name} since the scan, so there is no one left to add.`,
          },
        };
      }

      const lines = [`Adds ${pluralize(toAdd.length, 'user')} to ${group.name}.`];
      // A consequence, not a reversibility statement: the confirm states that once.
      lines.push(profileStaysLine(draft.app.label));
      if (joined > 0) {
        lines.push(
          `${pluralize(joined, 'user')} joined ${group.name} since the scan and ${joined === 1 ? 'is' : 'are'} left out.`,
        );
      }

      const sections: PreflightSection[] = [];
      if (apps === null) {
        lines.push(
          `The apps ${group.name} assigns could not be read, so joining it may give access to apps not named here.`,
        );
      } else {
        const others = apps.filter((app) => app.id !== draft.app.id);
        if (others.length === 0) {
          lines.push(`${group.name} assigns no other app.`);
        } else {
          sections.push({
            id: 'other-apps',
            heading: `${group.name} also assigns ${pluralize(others.length, 'app')}`,
            rows: others.map((app) =>
              app.label ? { id: app.id, label: app.label } : { id: app.id },
            ),
            note: `Everyone added gets ${others.length === 1 ? 'this app' : 'these apps'} too.`,
          });
        }
      }
      lines.push(
        `Rules that test membership of ${group.name} are not evaluated: this check stops at one hop.`,
      );

      return {
        cost: { requests: toAdd.length, writes: toAdd.length },
        items: toAdd.length,
        lines,
        sections,
        payload: { group, users: toAdd } satisfies FitAddPayload,
      };
    },

    async run(context: VerbContext, preflight?: VerbPreflight): Promise<VerbOutcome> {
      const payload = preflight?.payload;
      if (!isFitAddPayload(payload)) {
        throw new Error('add-fit-users-to-group was run without its preflight');
      }
      const { group, users } = payload;

      const rows: CellValue[][] = [];
      const added: BulkUserInfo[] = [];
      await context.api.runOperation(
        `Add users to ${group.name}`,
        [...users],
        async (user) => {
          const result = await context.api.addUserToGroup(
            group.id,
            group.name,
            {
              id: user.id,
              profile: {
                login: user.person?.login ?? '',
                firstName: user.person?.firstName ?? '',
                lastName: user.person?.lastName ?? '',
                email: user.person?.email ?? '',
              },
            },
            // One history entry for the run, below — not one per user.
            true,
          );
          if (result.success) added.push(bulkUserInfo(user));
          rows.push([
            nameOf(user.person) ?? '',
            user.person?.login ?? '',
            user.id,
            // A reason code, never Okta's own text (`misses`).
            result.success ? 'added' : MISS_CSV[missReasonOfResult(result)],
          ]);
        },
        {
          message: (progress) =>
            `Adding to ${group.name} (${progress.completed}/${progress.total})`,
          plan: { endpoint: '/api/v1/groups', method: 'PUT' },
        },
      );

      // Only what Okta confirmed, so a cancelled or partly failed run still
      // records the memberships that landed.
      if (added.length > 0) await logBulkAddAction(group.id, group.name, added);
      host.settled({ wrote: added.length > 0 });

      const failed = users.length - added.length;
      const status = failed === 0 ? 'done' : added.length === 0 ? 'refused' : 'partly-done';
      return {
        status,
        summary:
          failed === 0
            ? `Added ${pluralize(added.length, 'user')} to ${group.name}.`
            : `Added ${pluralize(added.length, 'user')} to ${group.name}; ${pluralize(failed, 'user')} failed and ${failed === 1 ? 'was' : 'were'} left unchanged.`,
        lines: added.length > 0 ? [profileStaysLine(draft.app.label)] : [],
        detail: {
          filenameStem: `added-to-${group.name}`,
          headers: ['User', 'Login', 'User ID', 'Outcome'],
          rows,
        },
      };
    },
  };
}
