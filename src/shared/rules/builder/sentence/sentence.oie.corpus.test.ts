/**
 * @module shared/rules/builder/sentence/sentence.oie.corpus.test
 * @description The proof for the Identity Engine dialect: every documented
 * app sign-in expression (Okta's Identity Engine EL reference and help center,
 * okta-expression-language skill `identity-engine-policies.md` §11) projects with
 * no island, reads as sentences with nothing kept as written, and prints back,
 * from its tree alone, to text that re-projects to the same tree.
 */

import { describe, expect, it } from 'vitest';
import { createDoc } from '../document';
import type { DraftNode } from '../tree/draft';
import { sameNode } from '../tree/draft';
import { allNodes } from '../tree/navigate';
import { printNode } from '../tree/print';
import { projectTree } from '../tree/project';
import type { AttributeTypeLookup, TreeNode } from '../tree/types';
import { projectSentence } from './project';

/** Fake org schema: the profile attributes the corpus reads, typed. */
const schema: AttributeTypeLookup = (source, path) =>
  source === 'user'
    ? ({ department: 'string', userType: 'string', email: 'string', title: 'string' } as const)[
        path
      ]
    : undefined;

const CORPUS: readonly string[] = [
  "security.risk.level == 'HIGH'",
  "security.risk.level != 'LOW'",
  "security.behaviors.contains('New IP') && security.behaviors.contains('New Device')",
  'device.profile.registered == true && device.profile.managed == true && device.profile.secureHardwarePresent == true',
  "device.provider.oktaVerify.version.versionGreaterThan('9.43') == true",
  "device.assurance.screenLockType == 'BIOMETRIC'",
  'device.provider.zta.overall >= 60',
  "user.profile.userType == 'Contractor' && user.isMemberOf({'group.id': {'00gFAKE1'}})",
  "user.isMemberOf({'group.profile.name': 'Admins', 'operator': 'EXACT'}) && device.profile.registered == true && device.profile.managed == true",
  'user.profile.department != null && user.profile.department.contains("Finance")',
  'user.isMemberOf({\'group.profile.name\': {"Interns", "Contractors", "Partners"}, \'operator\': \'EXACT\'})',
  "user.isMemberOf({'group.profile.name': 'West Coast'})",
  "user.status == 'ACTIVE'",
  "session.amr.contains('mfa')",
  "user.profile.email.substringAfter('@') == 'example.com'",
  "user.profile.title.toLowerCase().contains('director') || security.risk.level == 'HIGH'",
  "!(device.profile.platform == 'IOS')",
  "(security.risk.level == 'HIGH' || security.risk.level == 'MEDIUM') && user.isMemberOf({'group.id': '00gFAKE2'})",
  // Okta's Identity Engine reference, group functions.
  "user.isMemberOf({'group.id': {'00gFAKE1', '00gFAKE2'}}, {'group.type': 'APP_GROUP'})",
  "user.isMemberOf({'group.profile.name': 'West Coast', 'operator': 'STARTS_WITH'})",
  "user.isMemberOf({'group.source.id': '0oaFAKE1'}, {'group.profile.name': {'Engineering Users'}})",
  'user.isMemberOf({"group.type": {"OKTA_GROUP"}}, {"group.profile.name": "Sales", "operator": "STARTS_WITH"})',
  "user.getGroups({'group.profile.name': 'Admins'}).size() > 0",
  "!user.getGroups({'group.type': 'APP_GROUP'}).isEmpty()",
  // Okta's Identity Engine reference: time functions and custom device profile properties.
  'user.profile.isContractor == true || user.created.withinSeconds(0)',
  "user.lastLogin.withinDays(30) && device.profile.customFoo == 'x'",
  // SpEL's grammar, which Okta EL is built on.
  "user.profile.lastName == 'O''Brien' OR security.risk.level EQ 'HIGH'",
];

/** A tree node as a draft, all the way down — what an edit would print. */
function toDraft(node: TreeNode): DraftNode {
  switch (node.kind) {
    case 'group':
      return node.implicit && node.children.length === 1
        ? toDraft(node.children[0])
        : { kind: 'group', connective: node.connective, children: node.children.map(toDraft) };
    case 'not':
      return { kind: 'not', operand: toDraft(node.operand) };
    case 'compare':
      return {
        kind: 'compare',
        operator: node.operator,
        left: toDraft(node.left),
        right: toDraft(node.right),
      };
    case 'concat':
      return { kind: 'concat', parts: node.parts.map(toDraft) };
    case 'call':
      return {
        kind: 'call',
        callee: node.callee,
        args: node.args.map(toDraft),
        ...(node.criteria ? { criteria: node.criteria } : {}),
      };
    case 'attribute':
      return node.internal !== undefined
        ? { kind: 'attribute', source: node.source, internal: node.internal }
        : { kind: 'attribute', source: node.source, path: node.path };
    case 'literal':
      return { kind: 'literal', value: node.value };
    case 'list':
      return { kind: 'list', items: node.items.map(toDraft) };
    case 'index':
      return { kind: 'index', target: toDraft(node.target), position: toDraft(node.position) };
    case 'elvis':
      return { kind: 'elvis', value: toDraft(node.value), fallback: toDraft(node.fallback) };
    case 'conditional':
      return {
        kind: 'conditional',
        test: toDraft(node.test),
        consequent: toDraft(node.consequent),
        alternate: toDraft(node.alternate),
      };
    case 'island':
      throw new Error(`island ${node.reason}`);
  }
}

/** The island reasons in a tree. */
const islandsOf = (tree: TreeNode): string[] =>
  allNodes(tree).flatMap(({ node }) => (node.kind === 'island' ? [node.reason] : []));

/** Whether a sentence holds anything kept as written. */
const keepsText = (value: unknown): boolean => JSON.stringify(value).includes('"kind":"kept"');

describe.each(CORPUS)('%s', (source) => {
  const tree = projectTree(createDoc(source), 'appSignIn', schema);

  it('projects with no island', () => {
    expect(islandsOf(tree)).toEqual([]);
  });

  it('reads as sentences with nothing kept as written', () => {
    expect(keepsText(projectSentence(tree, source, 'appSignIn'))).toBe(false);
  });

  it('prints back from its tree to text that re-projects to the same tree', () => {
    const printed = printNode(toDraft(tree), 'appSignIn', schema);
    if (!printed.ok) throw new Error(`refused: ${printed.reason}`);
    const again = projectTree(createDoc(printed.text), 'appSignIn', schema);
    expect(sameNode(again, printed.text, tree, source)).toBe(true);
  });
});

describe('the proof is not vacuous', () => {
  it('fails all three checks for text the dialect does not read', () => {
    const source = "String.toLowerCase(user.department) == 'x' && user.getGroups({}).size() > 0";
    const tree = projectTree(createDoc(source), 'appSignIn', schema);
    expect(islandsOf(tree).length).toBeGreaterThan(0);
    expect(keepsText(projectSentence(tree, source, 'appSignIn'))).toBe(true);
    expect(() => toDraft(tree)).toThrow(/island/);
  });
});

/** Okta's account management policy guide's rule expressions. */
const ACCOUNT_MANAGEMENT_CORPUS: readonly string[] = [
  "accessRequest.operation == 'enroll' || accessRequest.operation == 'unenroll'",
  "accessRequest.authenticator.key == 'okta_password' && accessRequest.operation == 'recover'",
  "accessRequest.operation == 'recover' && accessRequest.metadata.type == 'expiry'",
  "accessRequest.operation == 'enroll' && (accessRequest.authenticator.key == 'okta_verify' || accessRequest.authenticator.key == 'webauthn')",
  "device.profile.registered == true && accessRequest.operation == 'recover'",
];

describe.each(ACCOUNT_MANAGEMENT_CORPUS)('account management: %s', (source) => {
  const tree = projectTree(createDoc(source), 'accountManagement', schema);

  it('projects with no island and prints back to the same tree', () => {
    expect(islandsOf(tree)).toEqual([]);
    const printed = printNode(toDraft(tree), 'accountManagement', schema);
    if (!printed.ok) throw new Error(`refused: ${printed.reason}`);
    const again = projectTree(createDoc(printed.text), 'accountManagement', schema);
    expect(sameNode(again, printed.text, tree, source)).toBe(true);
  });
});
