/**
 * @module sidepanel/activity/digest/trouble
 * @description The org's sign-in trouble for one stretch: the people refused at sign-in or at
 * MFA, or locked out, and what two or more of them share: an address, a reason, a device, or
 * a password changed in the hour before their first refusal.
 *
 * @remarks
 * - People are counted as people, not events.
 * - A shared trait is stated as what the events show, never as a cause.
 *
 * @see docs/activity.md
 */
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import { deviceOf, entityLabel } from './eventFacts';
import { outcomeClassOf } from '../outcome';

/** What kind of trouble an event is. */
export type TroubleTopic = 'sign-in' | 'mfa' | 'lockout';

/** The events the report reads, by topic; `null` for the password changes it reads alongside. */
export const TROUBLE_TOPIC_OF: Readonly<Record<string, TroubleTopic | null>> = {
  'user.session.start': 'sign-in',
  'user.authentication.auth_via_mfa': 'mfa',
  'user.mfa.okta_verify.deny_push': 'mfa',
  'user.account.lock': 'lockout',
  'user.account.update_password': null,
};

/** A password change this close before a first refusal is stated beside it. */
export const PASSWORD_CHANGE_BEFORE_MS = 60 * 60_000;

/** One refusal or lockout. */
export interface TroubleEvent {
  at: number;
  topic: TroubleTopic;
  reason: string | null;
  ip: string | null;
  device: string | null;
}

/** One person in trouble, across the read. */
export interface TroublePerson {
  person: { id: string; name: string };
  /** Their refusals and lockouts, newest first. */
  events: TroubleEvent[];
  /** Their first refusal or lockout read, epoch ms. */
  first: number;
  /** Their newest, epoch ms. */
  last: number;
  /** Whether they changed their password in the hour before {@link first}. */
  changedPasswordBefore: boolean;
}

/** A trait two or more people in trouble share. */
export interface SharedTrait {
  kind: 'ip' | 'reason' | 'device' | 'password-change';
  /** The value shared; empty for a password change. */
  value: string;
  people: TroublePerson[];
}

/** Whether an event is trouble: a refusal of a sign-in or MFA, or a lockout. */
function troubleOf(event: SystemLogEvent): TroubleTopic | null {
  const topic = TROUBLE_TOPIC_OF[event.eventType] ?? null;
  if (topic === null) return null;
  if (topic === 'lockout' || event.eventType === 'user.mfa.okta_verify.deny_push') return topic;
  const result = event.outcome?.result;
  return outcomeClassOf(result) === 'refused' ? topic : null;
}

/**
 * Fold the read by person, most recently in trouble first.
 *
 * @param events - The read: refusals, lockouts and password changes, any order.
 */
export function toTrouble(events: readonly SystemLogEvent[]): TroublePerson[] {
  const byPerson = new Map<string, TroublePerson>();
  const changes = new Map<string, number[]>();
  for (const event of events) {
    const actor = event.actor;
    if (!actor?.id || actor.type !== 'User') continue;
    const at = Date.parse(event.published);
    if (event.eventType === 'user.account.update_password') {
      if (event.outcome?.result === 'SUCCESS') {
        changes.set(actor.id, [...(changes.get(actor.id) ?? []), at]);
      }
      continue;
    }
    const topic = troubleOf(event);
    if (!topic) continue;
    const person = byPerson.get(actor.id) ?? {
      person: { id: actor.id, name: entityLabel(actor) ?? 'Name not logged' },
      events: [],
      first: at,
      last: at,
      changedPasswordBefore: false,
    };
    person.events.push({
      at,
      topic,
      reason: event.outcome?.reason ?? null,
      ip: event.client?.ipAddress ?? null,
      device: deviceOf(event),
    });
    person.first = Math.min(person.first, at);
    person.last = Math.max(person.last, at);
    byPerson.set(actor.id, person);
  }
  for (const person of byPerson.values()) {
    person.events.sort((a, b) => b.at - a.at);
    person.changedPasswordBefore = (changes.get(person.person.id) ?? []).some(
      (at) => at < person.first && person.first - at <= PASSWORD_CHANGE_BEFORE_MS,
    );
  }
  return [...byPerson.values()].sort((a, b) => b.last - a.last);
}

/**
 * What two or more people share, most people first.
 *
 * @param people - {@link toTrouble}'s answer.
 * @param min - The fewest people a trait needs.
 */
export function sharedTraits(people: readonly TroublePerson[], min = 2): SharedTrait[] {
  const traits = new Map<string, SharedTrait>();
  const add = (kind: SharedTrait['kind'], value: string, person: TroublePerson) => {
    const key = `${kind}|${value}`;
    const trait = traits.get(key) ?? { kind, value, people: [] };
    if (!trait.people.includes(person)) trait.people.push(person);
    traits.set(key, trait);
  };
  for (const person of people) {
    for (const event of person.events) {
      if (event.ip) add('ip', event.ip, person);
      if (event.reason) add('reason', event.reason, person);
      if (event.device) add('device', event.device, person);
    }
    if (person.changedPasswordBefore) add('password-change', '', person);
  }
  return [...traits.values()]
    .filter((trait) => trait.people.length >= min)
    .sort((a, b) => b.people.length - a.people.length);
}

/**
 * People in trouble per slot, by topic: one person counts once per slot
 * however many times they were refused in it.
 *
 * @param people - {@link toTrouble}'s answer.
 * @param slotMs - The slot's length.
 * @returns For each topic, each slot's start and the people in it, oldest first.
 */
export function peoplePerSlot(
  people: readonly TroublePerson[],
  slotMs: number,
): Record<TroubleTopic, Array<{ at: number; people: TroublePerson[] }>> {
  const slots: Record<TroubleTopic, Map<number, TroublePerson[]>> = {
    'sign-in': new Map(),
    mfa: new Map(),
    lockout: new Map(),
  };
  for (const person of people) {
    for (const event of person.events) {
      const start = Math.floor(event.at / slotMs) * slotMs;
      const list = slots[event.topic].get(start) ?? [];
      if (!list.includes(person)) list.push(person);
      slots[event.topic].set(start, list);
    }
  }
  const sorted = (map: Map<number, TroublePerson[]>) =>
    [...map.entries()].sort((a, b) => a[0] - b[0]).map(([at, list]) => ({ at, people: list }));
  return {
    'sign-in': sorted(slots['sign-in']),
    mfa: sorted(slots.mfa),
    lockout: sorted(slots.lockout),
  };
}
