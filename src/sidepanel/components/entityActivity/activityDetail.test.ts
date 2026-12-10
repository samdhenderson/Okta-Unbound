/**
 * Unit tests for the detail sheet's section model: what is omitted when the event did not
 * carry it, and when an Okta link may exist.
 */
import { describe, it, expect } from 'vitest';
import type { SystemLogEvent } from '../../../shared/schemas/okta';
import { toActivityItems, type ActivityItem } from '../../activity/activityItems';
import { deriveDetail } from './activityDetail';

const ORIGIN = 'https://acme.okta.com';
const USER_ID = '00uFAKEpriya0000001';
const GROUP_ID = '00gFAKEfinap0000001';

/** One event as an item; every id, name and address is invented. */
function itemOf(over: Partial<SystemLogEvent> = {}): ActivityItem {
  const event = {
    uuid: 'e1',
    published: '2026-12-03T08:14:02.000Z',
    eventType: 'group.user_membership.add',
    actor: { id: USER_ID, type: 'User', displayName: 'Marcus Lee', alternateId: 'm@example.com' },
    target: [
      { id: '00uFAKEsam00000002', type: 'User', displayName: 'Sam Ortiz' },
      { id: GROUP_ID, type: 'UserGroup', displayName: 'Finance – AP' },
    ],
    client: {
      ipAddress: '192.0.2.77',
      geographicalContext: { city: 'Lisbon', country: 'Portugal' },
      userAgent: { browser: 'CHROME', os: 'Mac OS X' },
    },
    outcome: { result: 'SUCCESS' },
    ...over,
  } as SystemLogEvent;
  return toActivityItems([event], { viewpoint: 'user', subjectId: 'x' })[0];
}

const bare = (over: Partial<SystemLogEvent> = {}) =>
  itemOf({ actor: undefined, target: undefined, client: undefined, outcome: undefined, ...over });

describe('outcome', () => {
  it('is absent when the event carries no result, and no raw result either', () => {
    const d = deriveDetail(bare(), ORIGIN);
    expect(d.outcome).toBeNull();
    expect(d.raw.result).toBeNull();
    expect(d.badge).toBeNull();
  });

  it('states the house word and the reason for a refusal; the raw result is in Raw', () => {
    const d = deriveDetail(
      itemOf({ outcome: { result: 'FAILURE', reason: 'INVALID_CREDENTIALS' } }),
      ORIGIN,
    );
    expect(d.outcome).toEqual({
      word: 'Refused',
      reason: 'INVALID_CREDENTIALS',
      refused: true,
    });
    expect(d.raw.result).toBe('FAILURE');
  });

  it('says Succeeded for a landed result and Okta’s own word for another', () => {
    expect(deriveDetail(itemOf(), ORIGIN).outcome?.word).toBe('Succeeded');
    const other = deriveDetail(itemOf({ outcome: { result: 'SKIPPED' } }), ORIGIN).outcome;
    expect(other?.word).toBe('Skipped');
  });
});

describe('headline and time', () => {
  it('badges a refusal and shows the sentence the item holds', () => {
    const d = deriveDetail(itemOf({ outcome: { result: 'DENY' } }), ORIGIN);
    expect(d.badge).toEqual({ word: 'Refused', tone: 'danger' });
  });

  it('marks a tier-one event that landed as notable', () => {
    const d = deriveDetail(itemOf({ eventType: 'user.account.lock' }), ORIGIN);
    expect(d.badge).toEqual({ word: 'Notable', tone: 'neutral' });
  });

  it('has no badge for an ordinary landed event', () => {
    expect(deriveDetail(itemOf(), ORIGIN).badge).toBeNull();
  });

  it('has no time when the event’s time does not parse', () => {
    expect(deriveDetail(itemOf({ published: 'garbled' }), ORIGIN).when).toBeNull();
    expect(deriveDetail(itemOf(), ORIGIN).when?.at).toBe(Date.parse('2026-12-03T08:14:02.000Z'));
  });
});

describe('Okta links', () => {
  it('is built for a person and a group when the origin and ids are valid', () => {
    const d = deriveDetail(itemOf(), ORIGIN);
    expect(d.actor.okta).toEqual({ type: 'user', id: USER_ID });
    expect(d.targets.map((t) => t.okta)).toEqual([
      { type: 'user', id: '00uFAKEsam00000002' },
      { type: 'group', id: GROUP_ID },
    ]);
  });

  it('is omitted when there is no origin', () => {
    const d = deriveDetail(itemOf(), null);
    expect(d.actor.okta).toBeNull();
    expect(d.targets.every((t) => t.okta === null)).toBe(true);
  });

  it.each(['https://evil.example.com', 'https://okta.com.evil.com', 'http://acme.okta.com', ''])(
    'is omitted for an origin that is not an Okta host: %s',
    (origin) => {
      const d = deriveDetail(itemOf(), origin);
      expect(d.actor.okta).toBeNull();
      expect(d.targets.every((t) => t.okta === null)).toBe(true);
    },
  );

  it.each(['00u"><x', '00u/../admin', '00u?x=1', '00u 1', '00u#frag'])(
    'is omitted, and so is the in-panel id, for a hostile id: %s',
    (id) => {
      const d = deriveDetail(
        itemOf({
          actor: { id, type: 'User', displayName: 'Marcus Lee' },
          target: [{ id, type: 'UserGroup', displayName: 'Finance – AP' }],
        }),
        ORIGIN,
        { offerPivots: true },
      );
      expect(d.actor.okta).toBeNull();
      expect(d.actor.navId).toBeNull();
      expect(d.actor.menuValue).toBeNull();
      expect(d.targets[0].okta).toBeNull();
      expect(d.targets[0].navId).toBeNull();
      expect(d.request.pivots.some((p) => p.pivot.by === 'actor')).toBe(false);
    },
  );

  it('is never built for an app, which has no app-type key here', () => {
    const d = deriveDetail(
      itemOf({
        target: [{ id: '0oaFAKEnetsuite0001', type: 'AppInstance', displayName: 'NetSuite' }],
      }),
      ORIGIN,
    );
    expect(d.targets[0].okta).toBeNull();
    expect(d.targets[0].entityType).toBe('app');
  });

  it('is never built for an actor that is not a person', () => {
    const d = deriveDetail(
      itemOf({
        actor: { id: '0oaFAKEsystem0000001', type: 'SystemPrincipal', displayName: 'Okta System' },
      }),
      ORIGIN,
    );
    expect(d.actor.okta).toBeNull();
  });
});

describe('actor', () => {
  it('names a login only when it adds to the name', () => {
    expect(deriveDetail(itemOf(), ORIGIN).actor.login).toBe('m@example.com');
    const same = itemOf({ actor: { id: USER_ID, type: 'User', alternateId: 'm@example.com' } });
    expect(deriveDetail(same, ORIGIN).actor.login).toBeNull();
  });

  it('holds no name and no id when the event names no actor', () => {
    const a = deriveDetail(bare(), ORIGIN).actor;
    expect(a.name).toBeNull();
    expect(a.id).toBeNull();
    expect(a.okta).toBeNull();
  });
});

describe('targets', () => {
  it('names a mapped type by its noun and leaves its raw type out', () => {
    const [sam] = deriveDetail(itemOf(), ORIGIN).targets;
    expect(sam.noun).toBe('Person');
    expect(sam.rawType).toBeNull();
    expect(sam.facet).toBe('user');
  });

  it('shows the name and raw type of a type the panel does not map', () => {
    const [t] = deriveDetail(
      itemOf({ target: [{ id: 'x1', type: 'SomethingNew', displayName: 'Thing' }] }),
      ORIGIN,
    ).targets;
    expect(t.noun).toBeNull();
    expect(t.rawType).toBe('SomethingNew');
    expect(t.name).toBe('Thing');
    expect(t.entityType).toBeNull();
    expect(t.facet).toBeNull();
  });

  it('keeps a target with no name as absent, not as an empty string', () => {
    const [t] = deriveDetail(itemOf({ target: [{ type: 'User' }] }), ORIGIN).targets;
    expect(t.name).toBeNull();
    expect(t.id).toBeNull();
  });

  it('is empty when the event has none', () => {
    expect(deriveDetail(bare(), ORIGIN).targets).toEqual([]);
  });
});

describe('source', () => {
  it('collects the IP, place, device, network and proxy flag', () => {
    const s = deriveDetail(
      itemOf({
        client: {
          ipAddress: '192.0.2.77',
          zone: 'Office',
          geographicalContext: { city: 'Lisbon', country: 'Portugal' },
          userAgent: { browser: 'CHROMIUM_EDGE', os: 'Windows 11' },
        },
        securityContext: { isp: 'Example ISP', asOrg: 'Example AS', isProxy: true },
      }),
      ORIGIN,
    ).source;
    expect(s).toMatchObject({
      ip: '192.0.2.77',
      place: 'Lisbon, Portugal',
      device: 'Windows 11 · Edge',
      network: 'Example ISP · Example AS · Proxy',
      zone: 'Office',
    });
  });

  it('leaves a fact out when the event lacks it, and never prints a guess', () => {
    const s = deriveDetail(
      itemOf({
        client: {
          ipAddress: '192.0.2.77',
          zone: 'null',
          userAgent: { browser: 'UNKNOWN', os: 'unknown' },
        },
      }),
      ORIGIN,
    ).source;
    expect(s).toMatchObject({
      ip: '192.0.2.77',
      place: null,
      device: null,
      network: null,
      zone: null,
    });
  });

  it('does not call a missing proxy flag a no', () => {
    expect(deriveDetail(itemOf(), ORIGIN).source?.network).toBeNull();
    const n = deriveDetail(itemOf({ securityContext: { isProxy: false } }), ORIGIN).source?.network;
    expect(n).toBeNull();
  });

  it('is omitted for a background job', () => {
    const d = deriveDetail(itemOf({ transaction: { id: 'JOBFAKE1', type: 'JOB' } }), ORIGIN);
    expect(d.source).toBeNull();
  });

  it('offers the IP menu only for an address that is safe to filter by', () => {
    const bad = deriveDetail(itemOf({ client: { ipAddress: '<img src=x>' } }), ORIGIN).source;
    expect(bad?.ip).toBe('<img src=x>');
    expect(bad?.ipMenu).toBe(false);
    expect(deriveDetail(itemOf(), ORIGIN).source?.ipMenu).toBe(true);
  });
});

describe('verdicts', () => {
  it('has none when the event carries none, never a no-risk row', () => {
    expect(deriveDetail(itemOf(), ORIGIN).verdicts).toEqual([]);
  });

  it('lists only the keys present', () => {
    const rows = deriveDetail(
      itemOf({
        debugContext: {
          debugData: {
            risk: '{level=HIGH, reasons=Anomalous Device}',
            behaviors: '{New Device=POSITIVE, New IP=NEGATIVE, New Geo-Location=UNKNOWN}',
            threatSuspected: 'false',
          },
        },
      }),
      ORIGIN,
    ).verdicts;
    expect(rows.map((r) => r.label)).toEqual([
      'Risk',
      'New device',
      'New place',
      'New IP',
      'Threat suspected',
    ]);
    expect(rows.find((r) => r.label === 'Risk')?.value).toBe('High');
    expect(rows.find((r) => r.label === 'New IP')?.value).toBe('No');
    expect(rows.find((r) => r.label === 'Threat suspected')?.value).toBe('No');
  });
});

describe('request and session', () => {
  it('offers no pivot without a handler', () => {
    const d = deriveDetail(itemOf({ transaction: { id: 'YFAKEreq01' } }), ORIGIN);
    expect(d.request.pivots).toEqual([]);
    expect(d.request.transactionId).toBe('YFAKEreq01');
  });

  it('offers request, session and actor pivots, and not the one this pane already is', () => {
    const event = {
      transaction: { id: 'YFAKEreq01' },
      authenticationContext: { externalSessionId: 'idxFAKEsess1' },
    };
    const all = deriveDetail(itemOf(event), ORIGIN, { offerPivots: true }).request.pivots;
    expect(all.map((p) => p.text)).toEqual([
      "This request's events",
      "This session's events",
      "Marcus Lee's events",
    ]);
    const some = deriveDetail(itemOf(event), ORIGIN, {
      offerPivots: true,
      currentPivot: { by: 'transaction', id: 'YFAKEreq01' },
    }).request.pivots;
    expect(some.map((p) => p.pivot.by)).toEqual(['session', 'actor']);
  });

  it('refuses a pivot id that could close a filter literal', () => {
    const d = deriveDetail(itemOf({ transaction: { id: 'a" or "b' } }), ORIGIN, {
      offerPivots: true,
    });
    expect(d.request.pivots.some((p) => p.pivot.by === 'transaction')).toBe(false);
  });

  it('has no section when the event has no ids and no pivot applies', () => {
    expect(deriveDetail(bare(), ORIGIN).request.transactionId).toBeNull();
    expect(deriveDetail(bare(), ORIGIN).request.sessionId).toBeNull();
  });
});

describe('raw', () => {
  it('carries the type, the severity and the changed attribute names', () => {
    const d = deriveDetail(
      itemOf({
        eventType: 'user.account.update_profile',
        severity: 'INFO',
        debugContext: { debugData: { changedAttributes: 'title, department, title' } },
      }),
      ORIGIN,
    );
    expect(d.raw).toEqual({
      eventType: 'user.account.update_profile',
      result: 'SUCCESS',
      severity: 'INFO',
      changed: ['title', 'department'],
    });
  });

  it('leaves severity out when absent', () => {
    expect(deriveDetail(itemOf(), ORIGIN).raw.severity).toBeNull();
  });
});

describe('type lookup', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    'does not map an Okta-supplied type that names an Object member: %s',
    (type) => {
      const d = deriveDetail(
        itemOf({ target: [{ id: GROUP_ID, type, displayName: 'Odd' }] }),
        ORIGIN,
      );
      expect(d.targets[0].noun).toBeNull();
      expect(d.targets[0].entityType).toBeNull();
      expect(d.targets[0].rawType).toBe(type);
    },
  );
});

describe('actor evidence', () => {
  it('is left out where the class badge says it all', () => {
    expect(deriveDetail(itemOf(), ORIGIN).actor.evidence).toBeNull();
  });

  it('names a rule by its name when the snapshot holds it, else by its id', () => {
    const rule = itemOf({
      actor: { id: '00uFAKEsystem00001', type: 'SystemPrincipal', displayName: 'Okta System' },
      debugContext: { debugData: { triggeredByGroupRuleId: '0prFAKEdeptfin' } },
    });
    const named = deriveDetail(rule, ORIGIN, {
      ruleNames: new Map([['0prFAKEdeptfin', 'Dept is Finance']]),
    });
    expect(named.actor.evidence).toBe('Rule Dept is Finance, recorded by Okta as the trigger.');
    expect(deriveDetail(rule, ORIGIN).actor.evidence).toBe(
      'Rule 0prFAKEdeptfin, recorded by Okta as the trigger.',
    );
  });
});
