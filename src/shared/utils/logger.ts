/**
 * @module shared/utils/logger
 * @description The one sanctioned logging surface. Create a scoped logger with `createLogger` instead of calling `console.*`.
 *
 * @remarks
 * - Never log secrets or payloads: no XSRF tokens, no request/response bodies, no user PII. Identifiers and outcomes only.
 * - `debug` and `info` are silenced in production builds; `warn` and `error` always emit.
 * - Silencing a line does not stop its arguments being built: `log.debug(a, f())` still runs `f()` in production. On a hot path (per member, per request, per rule) build the arguments inside {@link Logger.debugLazy}, or behind {@link Logger.isDebugEnabled}.
 * - `import.meta.env.DEV` is provided by Vite in every bundled context.
 *
 * @example
 * const log = createLogger('Background');
 * log.info('Extension updated', { from: previousVersion, to: version });
 *
 * @see docs/development.md
 */

/* eslint-disable no-console -- this module is the one sanctioned console wrapper */

type LogArgs = unknown[];

const isDev = (() => {
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
})();

/**
 * A scoped logging surface. `debug`/`info` emit only in dev builds;
 * `warn`/`error` always emit.
 */
export interface Logger {
  debug: (...args: LogArgs) => void;
  /**
   * `debug`, with the arguments built by `thunk` only when the line will
   * actually be written. Use it wherever building the arguments costs work (a
   * template string, an object literal, a `filter`) on a hot path.
   */
  debugLazy: (thunk: () => LogArgs) => void;
  /**
   * Whether `debug` lines are written in this build. For guarding a block of
   * several debug lines, or one whose arguments are built over several
   * statements; a single line reads better as {@link Logger.debugLazy}.
   */
  isDebugEnabled: () => boolean;
  info: (...args: LogArgs) => void;
  warn: (...args: LogArgs) => void;
  error: (...args: LogArgs) => void;
}

/**
 * Create a logger scoped to a subsystem. The scope is prefixed to every line,
 * e.g. `createLogger('ApiScheduler')` gives `[ApiScheduler] …`.
 *
 * @param scope - Subsystem name used as the bracketed line prefix.
 * @returns A {@link Logger} bound to `scope`.
 */
export function createLogger(scope: string): Logger {
  const prefix = `[${scope}]`;
  return {
    debug: (...args) => {
      if (isDev) console.debug(prefix, ...args);
    },
    debugLazy: (thunk) => {
      if (isDev) console.debug(prefix, ...thunk());
    },
    isDebugEnabled: () => isDev,
    info: (...args) => {
      if (isDev) console.info(prefix, ...args);
    },
    warn: (...args) => console.warn(prefix, ...args),
    error: (...args) => console.error(prefix, ...args),
  };
}

/** Default unscoped logger for quick use; prefer a scoped `createLogger`. */
export const logger = createLogger('App');
