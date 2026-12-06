/**
 * @module sidepanel/hooks/useOktaApi/types
 * @description Shared types for the modular `useOktaApi` hook: the operation callbacks, the hook
 * options, and re-exports of the domain types the operation modules use.
 *
 * @see docs/architecture.md
 */

import type {
  MessageRequest,
  MessageResponse,
  OktaUser,
  UserStatus,
  AuditLogEntry,
  OktaApp,
  OktaFactor,
  MemberMfaResult,
  MfaScanStatus,
  ResultType,
} from '../../../shared/types';

export type {
  MessageRequest,
  MessageResponse,
  OktaUser,
  UserStatus,
  AuditLogEntry,
  OktaApp,
  OktaFactor,
  MemberMfaResult,
  MfaScanStatus,
  ResultType,
};

/**
 * One user-facing status line emitted by an operation.
 *
 * An object, not a positional `(message, type)` pair: TypeScript lets a function
 * ignore trailing parameters, so a `(message: string) => void` handler would
 * satisfy a positional signature while silently dropping `type`.
 */
export interface OperationResult {
  /** The line to show the user. */
  message: string;
  /** Severity, in this layer's vocabulary (note: `error`, not `danger`). */
  type: ResultType;
}

/** Callbacks operations use to stream feedback to the UI as work proceeds. */
export interface OperationCallbacks {
  /** Emit a discrete status line (toast/log). See {@link OperationResult}. */
  onResult?: (result: OperationResult) => void;
  /** Report progress toward completion; `apiCalls` optionally surfaces the running API-request count. */
  onProgress?: (current: number, total: number, message: string, apiCalls?: number) => void;
}

/**
 * Options accepted by the `useOktaApi` hook.
 *
 * @remarks Carries the target tab plus the same `onResult`/`onProgress` callbacks
 * that {@link OperationCallbacks} exposes to operations.
 */
export interface UseOktaApiOptions {
  /** Content-script tab connected to Okta, or `null` when no Okta page is attached. */
  targetTabId: number | null;
  /**
   * Connected org origin, used by operations that read the org snapshot
   * imperatively. Omitting it, or passing `null` before the origin resolves,
   * degrades those operations to their paginated fetch rather than reading
   * another org's rows.
   */
  oktaOrigin?: string | null;
  /** See {@link OperationCallbacks.onResult}. */
  onResult?: (result: OperationResult) => void;
  /** See {@link OperationCallbacks.onProgress}. */
  onProgress?: (current: number, total: number, message: string, apiCalls?: number) => void;
}
