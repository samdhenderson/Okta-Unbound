/**
 * Unit tests for the event-field readers: app labels, the token endpoint,
 * Okta's `{k=v}` fields, verdicts, risk, ThreatInsight, changed attributes,
 * place, device and join keys.
 */
import { describe, it, expect } from 'vitest';
import {
  behaviorVerdicts,
  changedAttributes,
  clientProduct,
  browserName,
  deviceOf,
  entityLabel,
  eventApp,
  isTokenEndpoint,
  joinKeys,
  parseBraceMap,
  placeOf,
  riskLevel,
  threatSuspected,
  verifiedWith,
} from './eventFacts';
import { ALEX, browserSignIn, fakeEvent, passportCheck, PASSPORT_APP } from './digest.fixtures';

describe('entityLabel', () => {
  it("names an app by its label, not Okta's catalog type", () => {
    expect(entityLabel(PASSPORT_APP)).toBe('Kandji Passport');
  });

  it('falls back to the display name when an app has no label', () => {
    expect(entityLabel({ type: 'AppInstance', displayName: 'NetSuite' })).toBe('NetSuite');
  });

  it("names a person by display name and treats Okta's 'unknown' as absent", () => {
    expect(entityLabel(ALEX)).toBe('Alex Rivera');
    expect(entityLabel({ type: 'UserGroup', alternateId: 'unknown' })).toBeNull();
  });
});

describe('a background check', () => {
  const [factor, policy, sso] = passportCheck('2026-12-03T15:55:00.000Z');

  it('is recognised by its token-endpoint request path', () => {
    expect(isTokenEndpoint(sso)).toBe(true);
    expect(isTokenEndpoint(browserSignIn('2026-12-03T15:42:00.000Z')[0])).toBe(false);
  });

  it('recognises a custom authorization server and ignores a query string', () => {
    const custom = fakeEvent({
      published: 'x',
      eventType: 'user.authentication.sso',
      debugContext: { debugData: { requestUri: '/oauth2/ausFAKE1/v1/token?grant_type=password' } },
    });
    expect(isTokenEndpoint(custom)).toBe(true);
  });

  it('names its app and what was verified', () => {
    expect(eventApp(policy)).toEqual({ id: '0oaFAKEpassport', label: 'Kandji Passport' });
    expect(verifiedWith(factor)).toBe('Password');
  });

  it('reads the client product from the raw user agent', () => {
    expect(clientProduct(sso)).toBe('Iru Daemon');
  });

  it("leaves out a browser Okta couldn't name", () => {
    expect(deviceOf(sso)).toBe('Mac OS X');
    expect(placeOf(sso)).toBe('Denver, United States');
  });

  it("names a browser by its product, not Okta's code", () => {
    expect(browserName('CHROME')).toBe('Chrome');
    expect(browserName('CHROMIUM_EDGE')).toBe('Edge');
    expect(browserName('MOBILE_SAFARI')).toBe('Mobile Safari');
  });

  it('carries one request id across its events', () => {
    expect(joinKeys(factor).transaction).toBe(joinKeys(sso).transaction);
  });
});

describe("Okta's {key=value} fields", () => {
  it('keeps a value that holds commas whole', () => {
    const pairs = parseBraceMap('{reasons=Anomalous Device, Anomalous Location, level=MEDIUM}');
    expect(pairs?.get('reasons')).toBe('Anomalous Device, Anomalous Location');
    expect(pairs?.get('level')).toBe('MEDIUM');
  });

  it('refuses text that is not in that shape', () => {
    expect(parseBraceMap('level=HIGH')).toBeNull();
    expect(parseBraceMap('{}')).toBeNull();
    expect(parseBraceMap(undefined)).toBeNull();
  });

  it("reads Okta's verdicts, with UNKNOWN and BAD_REQUEST as couldn't tell", () => {
    const [start] = browserSignIn('2026-12-02T21:03:00.000Z', {
      behaviors: '{New Geo-Location=POSITIVE, New Device=BAD_REQUEST, New IP=NEGATIVE}',
      risk: '{level=MEDIUM, reasons=Anomalous Location}',
      threatSuspected: 'false',
    });
    expect(behaviorVerdicts(start)).toEqual({
      device: 'unknown',
      place: 'new',
      ip: 'known',
      velocity: null,
    });
    expect(riskLevel(start)).toBe('MEDIUM');
    expect(threatSuspected(start)).toBe(false);
  });

  it('reports nothing when the event carries no verdicts', () => {
    const [start] = browserSignIn('2026-12-02T08:00:00.000Z');
    expect(behaviorVerdicts(start)).toBeNull();
    expect(riskLevel(start)).toBeNull();
    expect(threatSuspected(start)).toBeNull();
  });
});

describe('changedAttributes', () => {
  it('lists the attribute names once each', () => {
    const update = fakeEvent({
      published: 'x',
      eventType: 'user.account.update_profile',
      debugContext: { debugData: { changedAttributes: 'department, title,department' } },
    });
    expect(changedAttributes(update)).toEqual(['department', 'title']);
  });

  it('is empty when the event lists none', () => {
    expect(
      changedAttributes(fakeEvent({ published: 'x', eventType: 'user.account.update_profile' })),
    ).toEqual([]);
  });
});
