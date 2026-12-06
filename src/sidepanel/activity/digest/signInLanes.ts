/**
 * @module sidepanel/activity/digest/signInLanes
 * @description The lanes of the Sign-ins picture: one per background client, then one per
 * device the person signed in from.
 *
 * @remarks
 * - A client lane shows its stretches of check-ins and its failed checks.
 * - A device lane shows each sign-in, refusal and failure.
 * - Every mark is labelled in words, from the facts.
 *
 * @see docs/activity.md
 */
import { uncovered, type InstrumentLane, type InstrumentMark, type TimeRange } from '../instrument';
import type { ActivityWindow } from '../activityReadPlan';
import { ATTENTION_LABELS, type Attention } from './attention';
import type { BackgroundClient } from './background';
import { toPresence } from './presence';
import type { SignInFact } from './signIns';

/** Reasons that colour a sign-in as worth a look; each is also said in its label. */
const LOOK: readonly Attention[] = ['threat', 'risk-high', 'new-device', 'new-place', 'new-ip'];

/** The words for one sign-in. */
export function signInLabel(signIn: SignInFact): string {
  const apps = signIn.apps.map((open) => open.app.label).join(', ');
  const where = [signIn.place, signIn.ip].filter(Boolean).join(' · ');
  const look = signIn.attention
    .filter((reason) => LOOK.includes(reason))
    .map((reason) => ATTENTION_LABELS[reason].toLowerCase());
  const tail = [where, ...look].filter(Boolean).join(' · ');
  const denial = signIn.denials[0];
  const head = (() => {
    switch (signIn.result) {
      case 'locked':
        return 'Account locked';
      case 'failed':
        return signIn.pushRejected && !signIn.reason
          ? 'Okta Verify push rejected'
          : `Sign-in failed${signIn.reason ? ` · ${signIn.reason}` : ''}`;
      case 'denied':
        return `Refused ${denial?.app?.label ?? 'an app'} · ${
          denial?.how === 'unassigned' ? 'not assigned' : 'by a sign-on policy'
        }`;
      case 'continued':
        return apps ? `Opened ${apps}` : 'Signed in earlier than what was read';
      case 'succeeded':
        return apps ? `Signed in · ${apps}` : 'Signed in';
    }
  })();
  return tail ? `${head} · ${tail}` : head;
}

/** One sign-in as a mark. */
function signInMark(signIn: SignInFact): InstrumentMark {
  const at = Date.parse(signIn.started ?? signIn.at);
  const label = signInLabel(signIn);
  const named = { key: signIn.key, itemIds: signIn.events.map((event) => event.uuid), at, label };
  if (signIn.result === 'failed' || signIn.result === 'denied' || signIn.result === 'locked') {
    return { ...named, kind: 'tick', tone: 'danger' };
  }
  const look = signIn.attention.some((reason) => LOOK.includes(reason));
  return { ...named, kind: 'point', tone: look ? 'danger' : 'primary', strong: look };
}

/** One background client's lane; `unread` is where its checks were not read. */
function clientLane(client: BackgroundClient, unread: TimeRange[]): InstrumentLane {
  const name = client.label ?? 'Unnamed client';
  const marks: InstrumentMark[] = toPresence(client).map((stretch) => ({
    kind: 'span',
    key: `stretch:${stretch.from}`,
    // A stretch stands for many checks; it is read from the checks, not the list.
    itemIds: [],
    from: stretch.from,
    to: stretch.to,
    tone: stretch.elsewhere ? 'warning' : 'primary',
    label:
      `Checking in${stretch.place ? ` from ${stretch.place}` : ''}` +
      `${stretch.ip ? ` · ${stretch.ip}` : ''} · ${stretch.checks.toLocaleString()} ` +
      `${stretch.checks === 1 ? 'check' : 'checks'}` +
      `${stretch.elsewhere ? ' · not its most common place' : ''}`,
  }));
  for (const check of client.all) {
    if (!check.failed) continue;
    marks.push({
      kind: 'tick',
      key: `check:${check.key}`,
      itemIds: check.events.map((event) => event.uuid),
      at: Date.parse(check.at),
      tone: 'danger',
      label: `Check failed · ${check.reason ?? 'no reason logged'}`,
    });
  }
  return {
    key: `client:${client.key}`,
    label: `${name} checks`,
    noun: ['failed check', 'failed checks'],
    marks,
    unread,
  };
}

/**
 * The lanes, background clients first, then devices by their latest sign-in.
 *
 * @param signIns - Interactive sign-ins, newest first.
 * @param checksRead - Where background checks were read.
 */
export function signInLanes(
  signIns: readonly SignInFact[],
  clients: readonly BackgroundClient[],
  window: ActivityWindow,
  checksRead: readonly TimeRange[],
): InstrumentLane[] {
  const checksUnread = uncovered(window, checksRead);
  const byDevice = new Map<string, SignInFact[]>();
  for (const signIn of signIns) {
    const device = signIn.device ?? 'Device not logged';
    const list = byDevice.get(device);
    if (list) list.push(signIn);
    else byDevice.set(device, [signIn]);
  }
  const deviceLanes = [...byDevice.entries()].map(([device, list]) => ({
    key: `device:${device}`,
    label: device,
    noun: ['sign-in', 'sign-ins'] as const,
    marks: list.map(signInMark),
  }));
  return [...clients.map((client) => clientLane(client, checksUnread)), ...deviceLanes];
}
