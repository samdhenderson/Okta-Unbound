/**
 * Unit tests for the per-org record of what the System Log filter accepts.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  getSystemLogCapabilities,
  learnRequestUri,
  resetSystemLogCapabilities,
  subscribeSystemLogCapabilities,
  triesRequestUri,
} from './systemLogCapabilities';

const ORG = 'https://example.okta.com';
const OTHER = 'https://other.example.com';

afterEach(() => resetSystemLogCapabilities());

describe('systemLogCapabilities', () => {
  it('tries the clause until an org shows otherwise', () => {
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('unknown');
    expect(triesRequestUri(getSystemLogCapabilities(ORG))).toBe(true);
    learnRequestUri(ORG, 'accepted');
    expect(triesRequestUri(getSystemLogCapabilities(ORG))).toBe(true);
  });

  it('falls back for the rest of the session once refused or ignored', () => {
    learnRequestUri(ORG, 'rejected');
    learnRequestUri(ORG, 'accepted');
    expect(getSystemLogCapabilities(ORG).requestUri).toBe('rejected');
    expect(triesRequestUri(getSystemLogCapabilities(ORG))).toBe(false);
    learnRequestUri(OTHER, 'ignored');
    expect(triesRequestUri(getSystemLogCapabilities(OTHER))).toBe(false);
  });

  it('keeps each org apart, and learns nothing without an origin', () => {
    learnRequestUri(ORG, 'rejected');
    learnRequestUri(null, 'rejected');
    expect(getSystemLogCapabilities(OTHER).requestUri).toBe('unknown');
    expect(getSystemLogCapabilities(null).requestUri).toBe('unknown');
  });

  it('tells listeners about a change, and only a change', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSystemLogCapabilities(listener);
    learnRequestUri(ORG, 'accepted');
    learnRequestUri(ORG, 'accepted');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    learnRequestUri(ORG, 'rejected');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
