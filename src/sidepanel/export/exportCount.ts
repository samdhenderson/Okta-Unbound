/**
 * @module sidepanel/export/exportCount
 * @description What the Export footer can state about how many rows an export holds.
 *
 * @remarks
 * - Absent is not zero: every state that is not a number says why there is no
 *   number, and the footer renders that reason instead of a `0`.
 */

/**
 * What one first-page probe of a filtered list returned.
 *
 * - `counted`: Okta answered; `count` rows are on the first page, `hasMore`
 *   says a further page exists, so the total is at least `count`.
 * - `rejected`: Okta answered 400: the filter is malformed or names something
 *   this list does not support. `summary` and `causes` are Okta's own text,
 *   validated and bounded at the content-script boundary, rendered as text only
 *   and never logged.
 * - `failed`: no usable answer (network, 401, 403, 429, 5xx). Says nothing
 *   about the filter.
 */
export type CountOutcome =
  | { kind: 'counted'; count: number; hasMore: boolean }
  | { kind: 'rejected'; summary: string; causes: string[] }
  | { kind: 'failed' };

/**
 * The footer's count line, when nothing blocks the export.
 *
 * - `checking`: a probe is in flight.
 * - `counted`: the probe's answer. `raw` is true when the expression was
 *   typed by hand, so the line says what Okta returned for it rather than that
 *   the filter matched: Okta may ignore an attribute it does not support.
 * - `unread`: the probe failed, so there is no count.
 * - `cohort`: a selection export: exactly this many ticked entities are read.
 * - `scoped`: an id-scoped export (`ExportRequest.ids`): exactly this many
 *   entities a list forwarded. Distinct from `cohort` because nothing was ticked,
 *   so the line must not say so.
 * - `snapshot`: a report joined out of the snapshot: exactly this many rows.
 * - `unprobed`: an export with no filter is not probed; its size is known
 *   once Preview reads it.
 */
export type ExportCountState =
  | { kind: 'checking' }
  | { kind: 'counted'; count: number; hasMore: boolean; raw: boolean }
  | { kind: 'unread' }
  | { kind: 'cohort'; count: number; noun: string }
  | { kind: 'scoped'; count: number; noun: string; from: string }
  | { kind: 'snapshot'; count: number }
  | { kind: 'unprobed' };
