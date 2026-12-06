/**
 * @module guide/chapters/apps/fixtures
 * @description The demo apps, group Access rows and person Apps rows the Apps chapter frames.
 * @see docs/guide.md
 */
import { toGroupAppRows } from '../../../sidepanel/components/groups/groupAppSource';
import { summarizeAppSources } from '../../../sidepanel/components/users/appSourceSummary';
import { appDisplayLabel } from '../../../sidepanel/components/apps/appFilters';
import type { AppGrant } from '../../../sidepanel/hooks/useGroupAccessGrants';
import type { UserAppAssignment } from '../../../sidepanel/hooks/useOktaApi/userOperations';
import type { GroupMembership, PushGroupMapping } from '../../../shared/types';
import type { OktaAppListItem } from '../../../shared/schemas/okta';
import { demoAppGroups, demoApps } from '../../../sidepanel/demo/snapshot';
import { GROUP } from '../../../sidepanel/demo/memberships';
import { fakeId } from '../../../sidepanel/demo/org';

/** Look one app up by its demo ordinal. The inventory is static, so a miss is an authoring error. */
const demoApp = (n: number): OktaAppListItem => {
  const app = demoApps.find((a) => a.id === fakeId('0oa', n));
  if (!app) throw new Error(`demo app ${n} is not in the inventory`);
  return app;
};

/** A slice of the inventory: three live apps and one deactivated one. */
export const inventory: OktaAppListItem[] = [demoApp(1), demoApp(3), demoApp(8), demoApp(11)];

/**
 * The show's slice: two live apps and the deactivated one. Four comfortable
 * rows stand taller than the open Access pane and would set the frame's
 * floor for every beat after them.
 */
export const showInventory: OktaAppListItem[] = [demoApp(1), demoApp(3), demoApp(11)];

/** The group every Access scene follows. */
const GITHUB_ENGINEERING = fakeId('00g', GROUP.githubEngineering);
const ENGINEERING_ALL = fakeId('00g', GROUP.engineering);

/** The push mappings Okta reported for that group, in the shape the group load stores. */
const pushMappings: PushGroupMapping[] = demoAppGroups
  .filter(({ assignment }) => assignment.id === GITHUB_ENGINEERING)
  .map(({ appId, assignment }) => ({
    mappingId: `0pmFAKE${appId.slice(-6)}`,
    sourceUserGroupId: assignment.id,
    targetGroupName: assignment.profile?.groupName ?? '',
    priority: assignment.priority,
    appId,
    appName: demoApps.find((a) => a.id === appId)?.name,
  }));

/** One assigned app, as the Access pane's walk returns it. */
const grant = (n: number): AppGrant => {
  const app = demoApp(n);
  return {
    id: app.id,
    label: appDisplayLabel(app),
    name: app.name,
    status: app.status,
    signOnMode: app.signOnMode,
    lastUpdated: app.lastUpdated ? new Date(app.lastUpdated) : undefined,
  };
};

/** GitHub Enterprise (pushed) and Slack (assigned, not pushed). */
export const groupAppRows = toGroupAppRows([grant(3), grant(4)], pushMappings);

/** A rule put her in Engineering, and a second rule carried Engineering into GitHub. */
const memberships: GroupMembership[] = [
  {
    group: { id: ENGINEERING_ALL, type: 'OKTA_GROUP', profile: { name: 'Engineering - All' } },
    membershipType: 'RULE_BASED',
    attribution: 'exact',
    rules: [
      {
        id: fakeId('0pr', 2),
        name: 'Engineering by department',
        status: 'ACTIVE',
        conditionExpression: 'user.department == "Engineering"',
      },
    ],
  },
  {
    group: {
      id: GITHUB_ENGINEERING,
      type: 'OKTA_GROUP',
      profile: { name: 'GitHub - Engineering' },
    },
    membershipType: 'RULE_BASED',
    attribution: 'exact',
    rules: [
      {
        id: fakeId('0pr', 3),
        name: 'Engineering to GitHub (excludes contractors)',
        status: 'ACTIVE',
        conditionExpression:
          'user.department == "Engineering" && user.employeeType != "CONTRACTOR"',
      },
    ],
  },
];

/** One app assignment, as `getUserApps` returns it. */
const assignment = (n: number, over: Partial<UserAppAssignment> = {}): UserAppAssignment => {
  const app = demoApp(n);
  return {
    id: app.id,
    label: appDisplayLabel(app),
    name: app.name,
    isProfileSource: false,
    ...over,
  };
};

/** Zoom by hand; Slack by hand and through a group; GitHub through a group; PagerDuty through a group Okta did not name. */
export const userApps = summarizeAppSources(
  [
    assignment(5, { scope: 'USER' }),
    assignment(4, { scope: 'USER', grantGroupId: ENGINEERING_ALL }),
    assignment(3, { scope: 'GROUP', grantGroupId: GITHUB_ENGINEERING }),
    assignment(12, { scope: 'GROUP' }),
  ],
  memberships,
);

/** The four rows, and the pane's own accounting line above them ("2 direct, 2 via group"). */
export const userAppRows = userApps.rows;
