/**
 * @module sidepanel/components/home/jumpDestinations.test
 * @description Unit tests for the entity-kind → destination-tab mapping.
 */
import { describe, it, expect } from 'vitest';
import { DESTINATION_TAB, KIND_ICON, destinationLabel, navigationTarget } from './jumpDestinations';
import type { JumpKind } from '../../hooks/useJumpResolver';
import { TAB_DEFS } from '../../tabs';

// Every searchable kind, not every identifiable one: `policy` is searchable by
// name but deliberately unclassifiable from an id prefix (see `oktaId.ts`).
const ALL_KINDS: JumpKind[] = ['group', 'user', 'app', 'rule', 'policy'];

describe('DESTINATION_TAB', () => {
  it('sends each kind to the tab that owns it', () => {
    expect(DESTINATION_TAB).toEqual({
      group: 'groups',
      user: 'users',
      app: 'apps',
      rule: 'rules',
      policy: 'policies',
    });
  });

  it('names only tabs that exist in the registry', () => {
    const railIds = TAB_DEFS.map((def) => def.id);
    for (const kind of ALL_KINDS) {
      expect(railIds).toContain(DESTINATION_TAB[kind]);
    }
  });
});

describe('destinationLabel', () => {
  it('reads the label from the registry rather than restating it', () => {
    // Resolved through TAB_DEFS rather than hardcoded strings, since that is
    // the only place a tab is named: a rename in tabs.ts moves both or neither.
    for (const kind of ALL_KINDS) {
      const railLabel = TAB_DEFS.find((def) => def.id === DESTINATION_TAB[kind])?.label;
      expect(destinationLabel(kind)).toBe(railLabel);
    }
  });

  it('produces the labels the design specifies', () => {
    // The one place the expected copy is written down, so a rail rename is
    // visible here.
    expect(destinationLabel('group')).toBe('Groups');
    expect(destinationLabel('rule')).toBe('Rules');
    expect(destinationLabel('user')).toBe('Users');
    expect(destinationLabel('app')).toBe('Apps');
    expect(destinationLabel('policy')).toBe('Policies');
  });
});

describe('navigationTarget', () => {
  it('maps each kind to its navigable entity type', () => {
    for (const kind of ALL_KINDS) {
      expect(navigationTarget(kind)).toBe(kind);
    }
  });
});

describe('KIND_ICON', () => {
  it('gives every kind a glyph', () => {
    for (const kind of ALL_KINDS) {
      expect(KIND_ICON[kind]).toBeTruthy();
    }
  });

  it('reuses the destination tab’s own rail glyph, so a row looks like where it goes', () => {
    for (const kind of ALL_KINDS) {
      const railIcon = TAB_DEFS.find((def) => def.id === DESTINATION_TAB[kind])?.icon;
      expect(KIND_ICON[kind]).toBe(railIcon);
    }
  });
});
