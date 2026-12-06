/**
 * @module shared/storage/auditSchema
 * @description Zod schema for an audit-trail row as read back out of IndexedDB. Reach for it
 * when validating rows before a caller branches on them.
 *
 * @remarks
 * - IndexedDB read-back is a validation boundary: the database is plaintext, long-lived,
 *   writable by anyone with devtools, and a row can predate the current shape.
 * - Drop versus degrade is decided per field, not per row. `actorResolution` is the one field
 *   the type models as legacy-absent (`PersistedAuditLogEntry.actorResolution?`), so a garbage
 *   value there degrades to `undefined`, the same "attribution unknown" a pre-`actorResolution`
 *   row reports. Coercing it to `'resolved'` or `'unavailable'` would attach a claim nobody
 *   made.
 * - Every other field is required and feeds display or arithmetic a caller trusts, so a row
 *   failing any of them is dropped whole.
 * - A drop is never silent: {@link parsePersistedAuditRows} logs one counts-only warning,
 *   never the row or a field value, since audit rows carry actor emails and names.
 */

import { z } from 'zod';
import { createLogger } from '../utils/logger';
import type { PersistedAuditLogEntry } from '../types';

const log = createLogger('AuditSchema');

/** Mirrors {@link AuditLogEntry.action}'s closed union. */
const auditActionSchema = z.enum([
  'remove_users',
  'add_users',
  'export',
  'activate_rule',
  'deactivate_rule',
  'update_rule_targets',
  'update_rule_condition',
  'create_rule',
  'merge_rules',
]);

/** Mirrors {@link AuditLogEntry.result}'s closed union. */
const auditResultSchema = z.enum(['success', 'partial', 'failed']);

/** Mirrors {@link ActorResolution}. Applied leniently below via `.catch()`. */
const actorResolutionSchema = z.enum(['resolved', 'unavailable']);

/**
 * A `Date` that is a valid instant. `getHistory` sorts and range-filters on this
 * field, so an Invalid Date is rejected rather than silently sorting first/last.
 */
const timestampSchema = z
  .date()
  .refine((value) => !Number.isNaN(value.getTime()), { message: 'invalid timestamp' });

/** Mirrors {@link AuditLogEntry.details}. */
const auditDetailsSchema = z.object({
  usersSucceeded: z.number(),
  usersFailed: z.number(),
  apiRequestCount: z.number(),
  durationMs: z.number(),
  errorMessages: z.array(z.string()).optional(),
});

/**
 * The row shape {@link auditStore.getHistory} and {@link auditStore.getStats}
 * trust back out of the `operations` store. See the module doc for the
 * drop-vs-degrade split between `actorResolution` and everything else.
 */
export const persistedAuditLogEntrySchema = z.object({
  id: z.string(),
  timestamp: timestampSchema,
  action: auditActionSchema,
  groupId: z.string(),
  groupName: z.string(),
  performedBy: z.string().nullable(),
  actorResolution: actorResolutionSchema.optional().catch(undefined),
  affectedUsers: z.array(z.string()),
  result: auditResultSchema,
  details: auditDetailsSchema,
});

/**
 * Validate an array of raw rows read out of the audit `operations` store,
 * dropping (never throwing on) a row that fails validation.
 *
 * @param rows - The raw array `idb` returned (`db.getAll` / `db.getAllFromIndex`).
 * @param context - Human-readable label for the log line (e.g. `'getHistory'`).
 * @returns The rows that validated, in their original order. Never throws.
 * @remarks On a drop, logs one counts-only warning (`{ context, dropped, total }`),
 * never the offending row or any field value, since audit rows carry actor
 * emails and entity names (PII).
 */
export function parsePersistedAuditRows(
  rows: unknown[],
  context: string,
): PersistedAuditLogEntry[] {
  const valid: PersistedAuditLogEntry[] = [];
  let dropped = 0;

  for (const row of rows) {
    const result = persistedAuditLogEntrySchema.safeParse(row);
    if (result.success) {
      valid.push(result.data);
    } else {
      dropped += 1;
    }
  }

  if (dropped > 0) {
    log.warn('Dropped malformed audit rows on read', { context, dropped, total: rows.length });
  }

  return valid;
}
