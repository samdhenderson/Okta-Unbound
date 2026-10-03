/**
 * @module sidepanel/demo/appUser.test
 * @description The demo transport answers Ask's per-app assignment read the way
 * Okta does: a record Ask's own reader accepts for an app a user's groups grant,
 * and a 404 for one they do not — so Access in demo mode answers rather than
 * withholding every question.
 */
import { describe, expect, it } from 'vitest';
import { readAppUser } from '../ask/engines/reads';
import type { AskApi } from '../ask/engines/types';
import { demoApps } from './snapshot';
import { demoGetUserApps, demoMakeApiRequest } from './api';
import { demoUsers } from './users';

const api = { makeApiRequest: demoMakeApiRequest } as unknown as AskApi;

describe('demo app-user read', () => {
  it('returns a record Ask accepts when the user’s groups grant the app, and a 404 when not', async () => {
    const user = demoUsers[0];
    const { apps } = await demoGetUserApps(user.id);
    const [held] = apps;
    const unheld = demoApps.find((app) => !apps.some((assigned) => assigned.id === app.id));
    if (!held || !unheld) throw new Error('the demo user must hold one app and lack another');

    await expect(readAppUser(api, held.id, user.id)).resolves.toEqual({
      kind: 'assigned',
      scope: 'GROUP',
      grantGroupId: held.groupId,
    });
    await expect(readAppUser(api, unheld.id, user.id)).resolves.toEqual({ kind: 'unassigned' });
  });
});
