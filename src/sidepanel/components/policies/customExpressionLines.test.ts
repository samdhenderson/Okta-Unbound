/**
 * @module sidepanel/components/policies/customExpressionLines.test
 * @description Pins the read view's lines for app sign-in custom expressions:
 * the structure in the sentence editor's words, every value as written, and
 * unread text kept with its reason.
 */

import { describe, expect, it } from 'vitest';
import type { AttributeTypeLookup } from '../../../shared/rules/builder/tree/types';
import { customExpressionLines } from './customExpressionLines';

const schema: AttributeTypeLookup = (source, path) =>
  source === 'user' && path === 'department' ? 'string' : undefined;

const lines = (source: string, withSchema?: AttributeTypeLookup) =>
  customExpressionLines(source, withSchema).map(
    ({ depth, text, kept }) => `${'  '.repeat(depth)}${text}${kept ? ` [${kept}]` : ''}`,
  );

describe('customExpressionLines', () => {
  it('reads a lone condition under the root phrase', () => {
    expect(lines("security.risk.level == 'HIGH'")).toEqual([
      'Sign-ins that match:',
      "  security.risk.level is 'HIGH'",
    ]);
  });

  it('reads groups in the editor’s words, nested by depth', () => {
    expect(
      lines(
        "device.profile.managed == true && (security.risk.level == 'LOW' || user.profile.department.contains('IT'))",
        schema,
      ),
    ).toEqual([
      'Sign-ins that match all of:',
      '  device.profile.managed is true',
      '  Any of:',
      "    security.risk.level is 'LOW'",
      "    user.profile.department contains 'IT'",
    ]);
  });

  it('reads membership criteria as the membership they state', () => {
    expect(lines("user.isMemberOf({'group.profile.name': 'West'})")).toEqual([
      'Sign-ins that match:',
      "  Member of a group whose name starts with 'West'",
    ]);
    expect(lines("!user.isMemberOf({'group.id': {'00gFAKE1', '00gFAKE2'}})")).toEqual([
      'Sign-ins that match:',
      '  Not a member of these groups 00gFAKE1, 00gFAKE2',
    ]);
  });

  it('keeps what the dialect does not read, with its reason', () => {
    expect(lines("user.getGroups({}).size() > 0 && user.status == 'ACTIVE'")).toEqual([
      'Sign-ins that match all of:',
      '  user.getGroups({}).size() > 0 [membership-criteria]',
      "  user.status is 'ACTIVE'",
    ]);
  });

  it('keeps contains on an untyped profile attribute until the schema types it', () => {
    expect(lines("user.profile.department.contains('IT')")).toEqual([
      'Sign-ins that match:',
      "  user.profile.department.contains('IT') [receiver-type-unknown]",
    ]);
  });

  it('keeps unparseable text whole', () => {
    expect(lines("user.profile.x == 'a' &&")).toEqual(["user.profile.x == 'a' && [unparseable]"]);
  });
});

describe('customExpressionLines on hostile input', () => {
  it.each([
    ['a run of open braces', '{'.repeat(4096)],
    ['deeply nested groups', `${'('.repeat(2000)}user.status == 'ACTIVE'${')'.repeat(2000)}`],
    ['a long negation chain', `${'!'.repeat(4000)}device.profile.managed`],
  ])('never throws on %s', (_label, source) => {
    expect(() => customExpressionLines(source)).not.toThrow();
  });
});

describe('customExpressionLines never states a meaning the expression lacks', () => {
  it('does not read a list containing a list as "is one of"', () => {
    expect(lines("{'pwd', 'mfa'}.contains(session.amr)")).toEqual([
      'Sign-ins that match:',
      "  {'pwd', 'mfa'}.contains(session.amr)",
    ]);
    expect(lines("{'pwd', 'mfa'}.contains(security.risk.level)")).toEqual([
      'Sign-ins that match:',
      "  security.risk.level is one of 'pwd', 'mfa'",
    ]);
  });

  it('does not read text ordered with < or > as a quantity', () => {
    expect(lines("device.profile.osVersion > '14.2'")).toEqual([
      'Sign-ins that match:',
      "  device.profile.osVersion > '14.2' [string-ordering]",
    ]);
    expect(lines('device.provider.zta.overall >= 60')).toEqual([
      'Sign-ins that match:',
      '  device.provider.zta.overall is at least 60',
    ]);
  });
});

describe('customExpressionLines reads the full criteria grammar', () => {
  it('states several criteria as one group meeting all of them', () => {
    expect(
      lines("user.isMemberOf({'group.id': {'00gFAKE1', '00gFAKE2'}}, {'group.type': 'APP_GROUP'})"),
    ).toEqual([
      'Sign-ins that match:',
      "  Member of a group whose id is one of '00gFAKE1', '00gFAKE2', and whose type is 'APP_GROUP'",
    ]);
  });

  it('states a name with no operator as starts with, and EXACT as is', () => {
    expect(
      lines("user.isMemberOf({'group.source.id': '0oaFAKE1'}, {'group.profile.name': {'Eng'}})"),
    ).toEqual([
      'Sign-ins that match:',
      "  Member of a group whose source id is '0oaFAKE1', and whose name starts with 'Eng'",
    ]);
    expect(
      lines(
        "user.isMemberOf({'group.type': 'OKTA_GROUP'}, {'group.profile.name': {'A', 'B'}, 'operator': 'EXACT'})",
      ),
    ).toEqual([
      'Sign-ins that match:',
      "  Member of a group whose type is 'OKTA_GROUP', and whose name is one of 'A', 'B'",
    ]);
  });

  it('withholds a starts-with name that reads as a pattern', () => {
    expect(lines("user.isMemberOf({'group.profile.name': 'Engineering.*'})")).toEqual([
      'Sign-ins that match:',
      "  user.isMemberOf({'group.profile.name': 'Engineering.*'}) [membership-criteria]",
    ]);
  });
});

describe('customExpressionLines on the account management policy', () => {
  it('reads accessRequest under the account management surface, with its own phrase', () => {
    expect(
      customExpressionLines(
        "accessRequest.authenticator.key == 'okta_password' && accessRequest.operation == 'recover'",
        undefined,
        'accountManagement',
      ).map(({ depth, text }) => `${'  '.repeat(depth)}${text}`),
    ).toEqual([
      'Account requests that match all of:',
      "  accessRequest.authenticator.key is 'okta_password'",
      "  accessRequest.operation is 'recover'",
    ]);
  });

  it('keeps accessRequest as outside the sources of an app sign-in policy', () => {
    expect(lines("accessRequest.operation == 'enroll'")).toEqual([
      'Sign-ins that match:',
      "  accessRequest.operation == 'enroll' [outside-sources]",
    ]);
  });
});
