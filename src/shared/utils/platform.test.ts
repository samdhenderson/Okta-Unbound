/**
 * The chord label: ⌘ on macOS, Ctrl+ elsewhere, read from client hints first and
 * the legacy platform field second.
 */
import { describe, expect, it } from 'vitest';
import { chordPlatformOf, shortcutLabel } from './platform';

describe('chordPlatformOf', () => {
  it('reads macOS from User-Agent Client Hints', () => {
    expect(chordPlatformOf({ userAgentData: { platform: 'macOS' } })).toBe('mac');
  });

  it('prefers client hints over the legacy platform field', () => {
    expect(chordPlatformOf({ userAgentData: { platform: 'Windows' }, platform: 'MacIntel' })).toBe(
      'other',
    );
  });

  it('falls back to the legacy platform field without client hints', () => {
    expect(chordPlatformOf({ platform: 'MacIntel' })).toBe('mac');
    expect(chordPlatformOf({ platform: 'Linux x86_64' })).toBe('other');
  });

  it('treats an unknown platform as not a Mac', () => {
    expect(chordPlatformOf(undefined)).toBe('other');
    expect(chordPlatformOf({})).toBe('other');
  });
});

describe('shortcutLabel', () => {
  it('prints ⌘K on macOS and Ctrl+K elsewhere', () => {
    expect(shortcutLabel('k', 'mac')).toBe('⌘K');
    expect(shortcutLabel('k', 'other')).toBe('Ctrl+K');
  });
});
