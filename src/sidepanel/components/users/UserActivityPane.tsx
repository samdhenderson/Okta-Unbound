/**
 * @module sidepanel/components/users/UserActivityPane
 * @description The user rung's Activity pane: three questions about one person, each its own
 * System Log read. What was done to them, their sign-ins and the apps they opened, and what they
 * did themselves.
 *
 * @remarks
 * - Each view reads its own scope and keeps its own range.
 * - A view is mounted the first time it is chosen (its opening read is up to 3 pages) and kept,
 *   hidden, after that, so switching back costs nothing and keeps its range, filters and
 *   playhead. Only the view on screen is active.
 * - Events live in memory for as long as the rung is open and are discarded with it.
 *
 * @see docs/activity.md
 */
import React, { useState } from 'react';
import { Select } from '../shared';
import SignInsPicture from '../entityActivity/signIns/SignInsPicture';
import AboutPicture from '../entityActivity/about/AboutPicture';
import DoneByPicture from '../entityActivity/doneBy/DoneByPicture';
import type { AccessNow } from '../../activity/digest/rewind';
import EntityActivitySection from '../entityActivity/EntityActivitySection';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import type { OktaUser } from '../../../shared/types';
import type { ActivityRangePreset } from '../../activity/activityWindow';

/** The three questions the pane answers. */
export type UserActivityView = 'about' | 'signins' | 'doneby';

/** Props for {@link UserActivityPane}. */
export interface UserActivityPaneProps {
  user: OktaUser;
  targetTabId?: number | null;
  oktaOrigin?: string | null;
  /** The Users tab is visible, the rung open, and this pane on screen. */
  isActive: boolean;
  /** The view to open on. Defaults to *About*. */
  initialView?: UserActivityView;
  /** What the page holds about the person today, for About's access rewind. */
  access?: AccessNow;
}

/** The views, in the switcher's order. */
const VIEWS_IN_ORDER: readonly UserActivityView[] = ['about', 'signins', 'doneby'];

/** One view's read, range and copy. */
const VIEWS: Record<
  UserActivityView,
  {
    label: (name: string) => string;
    by: 'user-about' | 'user-signins' | 'user-doneby';
    preset: ActivityRangePreset;
    note: string;
    empty: (name: string, since: string) => string;
  }
> = {
  about: {
    label: (name) => `Changes to ${name}`,
    by: 'user-about',
    preset: '90d',
    note: 'Group, app, status, account and factor changes.',
    empty: (name, since) => `No changes to ${name} since ${since}`,
  },
  signins: {
    label: (name) => `${name}'s sign-ins`,
    by: 'user-signins',
    preset: '7d',
    note: 'Sign-ins to Okta, apps opened, and lockouts.',
    empty: (name, since) => `No sign-ins by ${name} since ${since}`,
  },
  doneby: {
    label: (name) => `Done by ${name}`,
    by: 'user-doneby',
    preset: '90d',
    note: 'Everything this person did, to anyone. Their own sign-ins are under Sign-ins.',
    empty: (name, since) => `Nothing done by ${name} since ${since}`,
  },
};

/** The pane. */
const UserActivityPane: React.FC<UserActivityPaneProps> = ({ initialView = 'about', ...props }) => {
  const [view, setView] = useState<UserActivityView>(initialView);
  // Views chosen so far: mounted once, then kept.
  const [opened, setOpened] = useState<UserActivityView[]>([initialView]);
  const choose = (next: UserActivityView) => {
    setView(next);
    setOpened((was) => (was.includes(next) ? was : [...was, next]));
  };
  const name = userDisplayName(props.user);
  const switcher = (
    <Select
      size="sm"
      ariaLabel="Show"
      value={view}
      onChange={(value) => choose(value as UserActivityView)}
      options={(Object.keys(VIEWS) as UserActivityView[]).map((key) => ({
        value: key,
        label: VIEWS[key].label(name),
      }))}
    />
  );
  const section = (key: UserActivityView) => {
    const spec = VIEWS[key];
    return (
      <EntityActivitySection
        scope={{ by: spec.by, id: props.user.id }}
        viewpoint={key === 'doneby' ? 'actor' : 'user'}
        hideActor={key === 'doneby'}
        subjectLabel={name}
        targetTabId={props.targetTabId}
        oktaOrigin={props.oktaOrigin}
        isActive={props.isActive && key === view}
        emptyTitle={(since) => spec.empty(name, since)}
        scopeNote={`${spec.note} The first switch to a view reads up to 3 pages of the System Log.`}
        leading={switcher}
        initialPreset={spec.preset}
        picture={
          key === 'signins'
            ? ({ state, readLogQueries }) => (
                <SignInsPicture
                  userId={props.user.id}
                  name={name}
                  state={state}
                  readLogQueries={readLogQueries}
                />
              )
            : key === 'about' && props.access
              ? ({ state, ruleNames }) =>
                  props.access && (
                    <AboutPicture
                      name={name}
                      state={state}
                      now={props.access}
                      ruleNames={ruleNames}
                    />
                  )
              : key === 'doneby'
                ? ({ state, listGroupApps }) => (
                    <DoneByPicture
                      userId={props.user.id}
                      name={name}
                      state={state}
                      oktaOrigin={props.oktaOrigin ?? null}
                      listGroupApps={listGroupApps}
                    />
                  )
                : undefined
        }
      />
    );
  };
  return (
    <>
      {VIEWS_IN_ORDER.filter((key) => opened.includes(key)).map((key) => (
        <div key={key} hidden={key !== view}>
          {section(key)}
        </div>
      ))}
    </>
  );
};

export default UserActivityPane;
