/**
 * @module sidepanel/hooks/useSamlTrace
 * @description One app, one assertion, plus the in-flight flag a button needs.
 *
 * @remarks
 * - The work lives in `useOktaApi/samlOperations`. This is the panel-side wrapper that
 *   holds `isTracing` and keeps concurrent presses from stacking.
 * - The `samlOperations` module says what a trace does, and why fetching an assertion is a
 *   write-shaped act rather than a read.
 */
import { useCallback, useRef, useState } from 'react';
import { useOktaApi } from './useOktaApi';
import type { SamlTraceResult, SamlTraceReason } from './useOktaApi/samlOperations';

export type { SamlTraceResult, SamlTraceReason };

/** What {@link useSamlTrace} exposes. */
export interface UseSamlTraceResult {
  /** Run a trace against one app. */
  trace: (appId: string) => Promise<SamlTraceResult>;
  /** Whether a trace is running. */
  isTracing: boolean;
}

/** Options for {@link useSamlTrace}. */
export interface UseSamlTraceOptions {
  /** Connected Okta tab, or `null`. */
  targetTabId: number | null;
  /** Org origin, used to require the sign-on link belongs to this org. */
  oktaOrigin?: string;
}

/**
 * Fetch an assertion for one app.
 *
 * @example
 * ```tsx
 * const { trace, isTracing } = useSamlTrace({ targetTabId, oktaOrigin });
 * const result = await trace('0oaFAKE000000000000');
 * ```
 */
export function useSamlTrace({ targetTabId, oktaOrigin }: UseSamlTraceOptions): UseSamlTraceResult {
  const { fetchAppAssertion } = useOktaApi({ targetTabId, oktaOrigin });
  const [isTracing, setIsTracing] = useState(false);
  // A ref as well as state: a second press lands before React has re-rendered
  // with the flag set, and each trace signs in for real.
  const inFlight = useRef(false);

  const trace = useCallback(
    async (appId: string): Promise<SamlTraceResult> => {
      if (inFlight.current) return { ok: false, reason: 'fetch-failed' };
      inFlight.current = true;
      setIsTracing(true);
      try {
        return await fetchAppAssertion(appId, oktaOrigin);
      } finally {
        inFlight.current = false;
        setIsTracing(false);
      }
    },
    [fetchAppAssertion, oktaOrigin],
  );

  return { trace, isTracing };
}
