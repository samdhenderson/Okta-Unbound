/**
 * @module guide/chapters/apps
 * @description The Apps chapter: who can reach an app, and through what.
 *
 * @remarks
 * - The show walks the three routes into an app in four beats: the inventory rows land, a
 *   group's Access rows land and the pushed one opens on its mapping, then a person's four rows
 *   land with the source of each. The storyboard in `docs/guide.md` names three phases; the
 *   second is split in two so the pushed row lands closed and then opens, the way a click opens
 *   it. Three poke-able reader scenes follow, one per route.
 * - Every piece is a real leaf component fed the same fixtures, under the frame rule
 *   (`docs/guide.md`): nothing here, or anything it imports, reaches the API, storage, or
 *   `chrome`.
 * - The list scene hands the demo inventory to shared primitives rather than to `AppListItem`,
 *   because that row counts assignments through the entity cache the moment it opens, and the
 *   guide may not carry that cache.
 * - `GroupAppRow` and `UserAppRow` render as `<li>` and take no wrapper, so the Access and Apps
 *   scenes keep them in one `<ul>` each, as the panel does. `RowList` measures the rows to set
 *   the markers beside them and lights a row from the list rather than from a wrapper of its own.
 * - Every frame is the pane's own chrome and no more of it: rows are cards on the stage's canvas,
 *   each list takes the gap its pane takes (`ROW_GAP`), and the two panes keep the furniture
 *   they draw above their rows. Nothing is boxed in a card the panel does not have.
 *
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import GroupAppRow from '../../sidepanel/components/groups/detail/GroupAppRow';
import UserAppRow from '../../sidepanel/components/users/UserAppRow';
import { DEMO_ORIGIN } from '../../sidepanel/demo/org';
import { groupAppRows, inventory, showInventory, userApps, userAppRows } from './apps/fixtures';
import { InventoryRow } from './apps/InventoryRow';
import { ROW_GAP, useLit } from './apps/lit';
import { RowList, Sentence, Target } from './apps/rowLinks';

/**
 * The subhead the Access pane puts over the apps a group is assigned to,
 * count included, in the pane's own type. The pane draws it whether the guide
 * frames it or not, so the frame draws it too.
 */
const AssignedAppsHeading: React.FC = () => (
  <h3 className="text-xs font-medium text-neutral-600">Assigned apps ({groupAppRows.length})</h3>
);

/**
 * The Apps pane's accounting line, from the pane's own summarizer rather than
 * counted here, so the line and the rows below it cannot disagree.
 */
const AppSourceSummaryLine: React.FC = () => (
  <p className="text-xs text-neutral-600">{userApps.summary}</p>
);

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

const noop = () => {};

/**
 * The beats. Each pose is one of the three surfaces the reader scenes frame,
 * fed the same fixtures, so the still is the last reader scene at rest. The
 * stage swaps surface between beats rather than stacking them: three lists
 * on one 440px frame would push the still below the fold. The GitHub row is
 * mounted closed on beat 1 and opened on beat 2, so its disclosure plays the
 * way a click plays it. Each pose carries the furniture its pane carries in
 * the panel, the Access subhead and the Apps pane's source line, so a beat is
 * the pane rather than a list lifted out of it. `minHeight` is the tallest
 * pose on the stage, the open Access pane plus the frame's padding, plus the
 * subhead line and its gap that now stand over it, so no beat moves the
 * frame.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Apps',
  minHeight: 432,
  beats: [
    { caption: 'Every app in the org on one list, the deactivated ones included.', hold: 3 },
    { caption: 'Open a group, and Access lists every app that membership buys.', hold: 2 },
    {
      caption: 'GitHub Enterprise is pushed, so the row names the group it writes into.',
      hold: 3,
    },
    { caption: 'Open a person, and every app names the route she got it by.' },
  ],
  render: (beat) => {
    if (beat === 0) {
      return (
        <Assemble className={`flex flex-col ${ROW_GAP.rung}`}>
          {showInventory.map((app) => (
            <InventoryRow key={app.id} app={app} />
          ))}
        </Assemble>
      );
    }
    if (beat <= 2) {
      return (
        <div className={`flex flex-col ${ROW_GAP.access}`}>
          <AssignedAppsHeading />
          <Assemble as="ul" className={`flex flex-col ${ROW_GAP.access}`}>
            {groupAppRows.map((row) => (
              <GroupAppRow
                key={row.id}
                row={row}
                expanded={beat === 2 && row.push.state === 'pushed'}
                onToggle={noop}
                oktaOrigin={DEMO_ORIGIN}
              />
            ))}
          </Assemble>
        </div>
      );
    }
    return (
      <div className={`flex flex-col ${ROW_GAP.rung}`}>
        <AppSourceSummaryLine />
        <Assemble as="ul" className={`flex flex-col ${ROW_GAP.rung}`}>
          {userAppRows.map((row) => (
            <UserAppRow key={row.id} row={row} oktaOrigin={DEMO_ORIGIN} />
          ))}
        </Assemble>
      </div>
    );
  },
};

/* ------------------------------------------------------------------------ */
/* The chapter                                                               */
/* ------------------------------------------------------------------------ */

const AppsChapter: React.FC = () => {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (appId: string) => setOpen((current) => (current === appId ? null : appId));
  const inventoryLink = useLit();
  const groupLink = useLit();
  const userLink = useLit();

  return (
    <ChapterPage id="apps" show={SHOW}>
      <Scene
        title="Inventory"
        intro="An app is the thing people actually reach. The Apps tab lists every one in your org, live or not, and the Groups and Users tabs answer the question that matters: who can get in, and by which route. Search by label or app key, filter by status, and click a row to open the app's own page: Access, for which groups grant it and what fills them; Profiles, which scans for the people assigned it individually whose app profile a group could hold instead; and Activity, for who changed it in the last 90 days."
        legend={[
          {
            text: (
              <Sentence n={1} link={inventoryLink}>
                Salesforce, as an admin sees it: the display label, the sign-on mode beside its
                status, the app key in mono underneath, and when the instance was created.
              </Sentence>
            ),
          },
          {
            text: (
              <Sentence n={2} link={inventoryLink}>
                NetSuite is deactivated and still lists, badge and all. An app you are about to turn
                off is exactly the one you came here to find.
              </Sentence>
            ),
          },
        ]}
      >
        <div className={`flex flex-col ${ROW_GAP.rung}`}>
          {inventory.map((app, index) => {
            const marker = index === 0 ? 1 : index === inventory.length - 1 ? 2 : null;
            return marker ? (
              <Marker key={app.id} n={marker} align="top">
                <Target n={marker} link={inventoryLink}>
                  <InventoryRow app={app} />
                </Target>
              </Marker>
            ) : (
              <InventoryRow key={app.id} app={app} />
            );
          })}
        </div>
      </Scene>

      <Scene
        title="Group Apps"
        intro="Open a group and its Access tab lists every app the group is assigned to, under a count of them. Click a row's chevron to open it."
        legend={[
          {
            text: (
              <Sentence n={1} link={groupLink}>
                GitHub Enterprise is pushed: this group&apos;s membership is written into a group
                inside the app. Open the row for the group it writes into and its priority.
              </Sentence>
            ),
          },
          {
            text: (
              <Sentence n={2} link={groupLink}>
                Slack is assigned only: members can sign in, and nothing about the group is written
                into Slack.
              </Sentence>
            ),
          },
        ]}
        outro="Open a row in that pane and you get the app id to copy, the sign-on mode, the date Okta last updated the app, and the way out to it in Okta. Assignment and push are two different facts: a group can be assigned to an app it pushes nothing into, and pushed into an app it is not assigned to, so the Access pane annotates the apps it lists and the Push section stays the complete account."
        minHeight={300}
      >
        <div className={`flex flex-col ${ROW_GAP.access}`}>
          <AssignedAppsHeading />
          <RowList link={groupLink} gap="access">
            {groupAppRows.map((row) => (
              <GroupAppRow
                key={row.id}
                row={row}
                expanded={open === row.id}
                onToggle={toggle}
                oktaOrigin={DEMO_ORIGIN}
              />
            ))}
          </RowList>
        </div>
      </Scene>

      <Scene
        title="User Apps"
        intro="Open a person and the Apps pane lists each app with the way they got it, over a line counting the sources. Okta reports one scope per app, and the row says exactly what it reported."
        legend={[
          {
            text: (
              <Sentence n={1} link={userLink}>
                Zoom is direct: someone assigned it to her by hand, and Okta named no group.
              </Sentence>
            ),
          },
          {
            text: (
              <Sentence n={2} link={userLink}>
                Slack is direct and through a group. Okta reports the direct assignment and credits
                Engineering - All as well, so the row shows both.
              </Sentence>
            ),
          },
          {
            text: (
              <Sentence n={3} link={userLink}>
                GitHub Enterprise comes through GitHub - Engineering. Open the row to see how she
                came to be in that group.
              </Sentence>
            ),
          },
          {
            text: (
              <Sentence n={4} link={userLink}>
                PagerDuty comes through a group Okta did not name. The row says so rather than
                picking one.
              </Sentence>
            ),
          },
        ]}
        outro="Open a row here and you get the group that grants the app, the same source line the Groups pane shows for that group, and a link to the app in Okta. The same routes, read from the app's side, are on its Access page in the Apps tab: every group that grants it, in priority order."
        minHeight={320}
      >
        <div className={`flex flex-col ${ROW_GAP.rung}`}>
          <AppSourceSummaryLine />
          <RowList link={userLink} gap="rung">
            {userAppRows.map((row) => (
              <UserAppRow key={row.id} row={row} oktaOrigin={DEMO_ORIGIN} />
            ))}
          </RowList>
        </div>
      </Scene>
    </ChapterPage>
  );
};

export default AppsChapter;
