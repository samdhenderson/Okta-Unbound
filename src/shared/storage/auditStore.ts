/**
 * @module shared/storage/auditStore
 * @description IndexedDB-backed store for the operation audit trail.
 *
 * Persists {@link AuditLogEntry} records (indexed by timestamp, group, action,
 * actor, and result) plus a single settings row. Supports filtered queries,
 * statistics, CSV export, retention-based and full clears. Logging is
 * fire-and-forget: failures are logged and never propagate to callers. Exposed as
 * the {@link auditStore} singleton.
 *
 * An entry's actor is nullable: when the signed-in admin could not be resolved
 * the trail records `performedBy: null` rather than a placeholder identity, and
 * the CSV export says so explicitly ({@link ACTOR_UNAVAILABLE_LABEL}).
 *
 * Writes take {@link AuditLogEntry}; reads return {@link PersistedAuditLogEntry},
 * whose `actorResolution` is optional — a row written before `D-013a` has no
 * value for it, and this store never invents one on the way out (`D-032`).
 *
 * Every row `getHistory`/`getStats` read back is validated through
 * `auditSchema.ts` before reaching a caller: IndexedDB is plaintext and
 * long-lived, so a row can be tampered with or predate the current shape
 * (`D-043`). See `auditSchema.ts` for the drop-vs-degrade decision.
 */

import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { createLogger } from '../utils/logger';
import { escapeCSV } from '../utils/csvUtils';
import { parsePersistedAuditRows } from './auditSchema';
import type {
  AuditLogEntry,
  PersistedAuditLogEntry,
  AuditFilters,
  AuditStats,
  AuditSettings,
} from '../types';

const log = createLogger('AuditStore');

interface AuditDB extends DBSchema {
  operations: {
    key: string;
    /**
     * The row shape, not the write shape: rows older than `D-013a` carry no
     * `actorResolution`. A full {@link AuditLogEntry} is assignable to this.
     */
    value: PersistedAuditLogEntry;
    indexes: {
      timestamp: Date;
      groupId: string;
      action: string;
      /**
       * Actor index. `performedBy` is nullable and IndexedDB does not index null
       * keys, so an entry with no resolved actor is absent here and a
       * `performedBy`-filtered {@link AuditStore.getHistory} never returns it —
       * it has no actor to filter by. Unfiltered and date-scoped reads see it.
       */
      performedBy: string;
      result: string;
    };
  };
  settings: {
    key: string;
    value: AuditSettings;
  };
}

/**
 * What the CSV export shows in "Performed By" when an entry has no resolved
 * actor — an explicit statement, not a blank cell and not a fabricated address.
 */
export const ACTOR_UNAVAILABLE_LABEL = '(actor unavailable)';

const DB_NAME = 'okta-unbound-audit';
const DB_VERSION = 1;
const STORE_NAME = 'operations';
const SETTINGS_STORE = 'settings';

/**
 * IndexedDB audit-trail store. Lazily opens the database on first use and reuses
 * the connection. Prefer the shared {@link auditStore} singleton over constructing
 * new instances.
 */
class AuditStore {
  private dbPromise: Promise<IDBPDatabase<AuditDB>> | null = null;

  /**
   * In-memory settings snapshot, written only by {@link updateSettings}, so
   * per-write reads in {@link logOperation} skip the DB round-trip. Never
   * populated from plain reads: those must observe out-of-band DB state.
   */
  private settingsCache: AuditSettings | null = null;

  /**
   * Builds an inclusive timestamp key range for the given bounds, or null when
   * neither bound is set (matching the JS filter's `< start` / `> end` exclusions).
   */
  private static timestampRange(startDate?: Date, endDate?: Date): IDBKeyRange | null {
    if (startDate && endDate) return IDBKeyRange.bound(startDate, endDate);
    if (startDate) return IDBKeyRange.lowerBound(startDate);
    if (endDate) return IDBKeyRange.upperBound(endDate);
    return null;
  }

  private async getDB(): Promise<IDBPDatabase<AuditDB>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<AuditDB>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const operationsStore = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            operationsStore.createIndex('timestamp', 'timestamp');
            operationsStore.createIndex('groupId', 'groupId');
            operationsStore.createIndex('action', 'action');
            operationsStore.createIndex('performedBy', 'performedBy');
            operationsStore.createIndex('result', 'result');
          }

          if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
            db.createObjectStore(SETTINGS_STORE, { keyPath: 'id' });
          }
        },
      });
    }
    return this.dbPromise;
  }

  /**
   * Append an operation to the audit trail. Fire-and-forget: a failure is logged
   * and never propagates, because auditing must not block the operation.
   */
  async logOperation(entry: AuditLogEntry): Promise<void> {
    try {
      const settings = await this.getSettings();
      if (!settings.enabled) {
        log.debug('Audit logging is disabled, skipping log entry');
        return;
      }

      const db = await this.getDB();

      const entryToStore = {
        ...entry,
        timestamp: entry.timestamp instanceof Date ? entry.timestamp : new Date(entry.timestamp),
      };

      await db.add(STORE_NAME, entryToStore);
      log.debug('Logged operation:', entry.action, entry.id);
    } catch {
      // Throws: IndexedDB open/read/write failures only. Fixed string only (D-187).
      log.error('Failed to log operation');
    }
  }

  /**
   * Get audit history with optional filtering and limit.
   *
   * Rows are handed back exactly as stored, so one written before `D-013a` comes
   * out with **no** `actorResolution`: back-filling it would attach a claim its
   * writer never made (`D-032`). Callers that display attribution branch on all
   * three cases.
   *
   * Sorted newest-first, after filtering and before `limit` is applied.
   */
  async getHistory(filters: AuditFilters = {}, limit?: number): Promise<PersistedAuditLogEntry[]> {
    try {
      const db = await this.getDB();
      let results: PersistedAuditLogEntry[] = [];

      // An equality filter that has an index uses it.
      if (filters.groupId) {
        results = await db.getAllFromIndex(STORE_NAME, 'groupId', filters.groupId);
      } else if (filters.action) {
        results = await db.getAllFromIndex(STORE_NAME, 'action', filters.action);
      } else if (filters.performedBy) {
        results = await db.getAllFromIndex(STORE_NAME, 'performedBy', filters.performedBy);
      } else if (filters.result) {
        results = await db.getAllFromIndex(STORE_NAME, 'result', filters.result);
      } else {
        // No equality filter: date-scoped reads go through the timestamp index
        // so only the range is materialized, instead of getAll + JS filtering.
        const range = AuditStore.timestampRange(filters.startDate, filters.endDate);
        results = range
          ? await db.getAllFromIndex(STORE_NAME, 'timestamp', range)
          : await db.getAll(STORE_NAME);
      }

      // Validate at this storage boundary before a caller branches on the
      // fields (`D-043`). A failing row is dropped, never thrown on.
      results = parsePersistedAuditRows(results, 'getHistory');

      results = results.filter((entry) => {
        if (filters.groupId && entry.groupId !== filters.groupId) return false;
        if (filters.action && entry.action !== filters.action) return false;
        if (filters.performedBy && entry.performedBy !== filters.performedBy) return false;
        if (filters.result && entry.result !== filters.result) return false;

        const entryDate = new Date(entry.timestamp);
        if (filters.startDate && entryDate < filters.startDate) return false;
        if (filters.endDate && entryDate > filters.endDate) return false;

        return true;
      });

      results.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      if (limit && limit > 0) {
        results = results.slice(0, limit);
      }

      return results;
    } catch {
      // Throws: IndexedDB open/read/write failures only. Fixed string only (D-187).
      log.error('Failed to get history');
      return [];
    }
  }

  /**
   * Export audit log to CSV blob.
   *
   * Every cell goes through {@link escapeCSV} (RFC 4180 quoting plus the
   * formula-injection guard) — group names, actor emails, and error messages
   * are all end-user-controllable. An entry with no resolved actor renders
   * {@link ACTOR_UNAVAILABLE_LABEL} rather than an empty or invented cell.
   *
   * The "Performed By" cell is decided by `performedBy` alone, never by
   * `actorResolution`: only a `null` actor produces the label.
   */
  async exportAuditLog(startDate: Date, endDate: Date): Promise<Blob> {
    try {
      const entries = await this.getHistory({ startDate, endDate });

      const header =
        'Timestamp,Action,Group,Performed By,Result,Users Affected,Users Succeeded,Users Failed,Duration (ms),API Requests,Errors\n';

      const rows = entries.map((entry) => {
        const timestamp = new Date(entry.timestamp).toISOString();
        const errors = entry.details.errorMessages?.join('; ') || '';

        return [
          timestamp,
          entry.action,
          entry.groupName,
          entry.performedBy ?? ACTOR_UNAVAILABLE_LABEL,
          entry.result,
          entry.affectedUsers.length,
          entry.details.usersSucceeded,
          entry.details.usersFailed,
          entry.details.durationMs,
          entry.details.apiRequestCount,
          errors,
        ]
          .map((cell) => escapeCSV(cell))
          .join(',');
      });

      const csvContent = header + rows.join('\n');
      return new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    } catch (error) {
      // Throws: building a CSV Blob over stored audit rows; no Okta call. Fixed string only (D-187).
      log.error('Failed to export audit log');
      throw error;
    }
  }

  /** Delete entries older than `retentionDays`. */
  async clearOldLogs(retentionDays: number): Promise<void> {
    try {
      const db = await this.getDB();
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

      // Walk only the expired range via the timestamp index (open upper bound =
      // strictly older than the cutoff), deleting at the cursor — no full-table
      // read, no per-entry key lookups.
      const tx = db.transaction(STORE_NAME, 'readwrite');
      let deleted = 0;
      let cursor = await tx.store
        .index('timestamp')
        .openCursor(IDBKeyRange.upperBound(cutoffDate, true));
      while (cursor) {
        await cursor.delete();
        deleted++;
        cursor = await cursor.continue();
      }
      await tx.done;

      log.debug(`Cleared ${deleted} old log entries`);
    } catch {
      // Throws: IndexedDB open/read/write failures only. Fixed string only (D-187).
      log.error('Failed to clear old logs');
    }
  }

  /** Aggregate counts over the whole trail. */
  async getStats(): Promise<AuditStats> {
    try {
      const db = await this.getDB();
      // Validated as in `getHistory` (`D-043`): an invalid row must not corrupt
      // an aggregate below — a non-numeric `apiRequestCount` would turn `+=`
      // into string concatenation.
      const allEntries = parsePersistedAuditRows(await db.getAll(STORE_NAME), 'getStats');

      const totalOperations = allEntries.length;
      const operationsByType: Record<string, number> = {};
      let totalUsersAffected = 0;
      let totalApiRequests = 0;
      let successfulOperations = 0;

      const lastWeekDate = new Date();
      lastWeekDate.setDate(lastWeekDate.getDate() - 7);
      let lastWeekOperations = 0;

      for (const entry of allEntries) {
        operationsByType[entry.action] = (operationsByType[entry.action] || 0) + 1;
        totalUsersAffected += entry.affectedUsers.length;
        totalApiRequests += entry.details.apiRequestCount;

        if (entry.result === 'success') {
          successfulOperations++;
        }

        if (new Date(entry.timestamp) >= lastWeekDate) {
          lastWeekOperations++;
        }
      }

      const successRate = totalOperations > 0 ? (successfulOperations / totalOperations) * 100 : 0;

      return {
        totalOperations,
        operationsByType,
        successRate,
        totalUsersAffected,
        totalApiRequests,
        lastWeekOperations,
      };
    } catch {
      // Throws: IndexedDB open/read/write failures only. Fixed string only (D-187).
      log.error('Failed to get stats');
      return {
        totalOperations: 0,
        operationsByType: {},
        successRate: 0,
        totalUsersAffected: 0,
        totalApiRequests: 0,
        lastWeekOperations: 0,
      };
    }
  }

  /**
   * Get current audit settings. Served from the in-memory snapshot when
   * {@link updateSettings} has written one this session (so per-write reads in
   * {@link logOperation} skip the DB); otherwise read from the DB.
   */
  async getSettings(): Promise<AuditSettings> {
    if (this.settingsCache) {
      return this.settingsCache;
    }
    try {
      const db = await this.getDB();
      const settings = await db.get(SETTINGS_STORE, 'default');
      return settings || { enabled: true, retentionDays: 90 };
    } catch {
      // Throws: IndexedDB open/read/write failures only. Fixed string only (D-187).
      log.error('Failed to get settings');
      return { enabled: true, retentionDays: 90 };
    }
  }

  /**
   * Update audit settings. On success the in-memory snapshot is replaced with
   * the new value (this store is the settings' only writer), which both
   * invalidates any previous snapshot and lets subsequent reads skip the DB.
   */
  async updateSettings(settings: AuditSettings): Promise<void> {
    try {
      const db = await this.getDB();
      const storedSettings = { ...settings, id: 'default' as const };
      await db.put(SETTINGS_STORE, storedSettings);
      this.settingsCache = { ...settings };
      log.debug('Updated settings:', settings);
    } catch (error) {
      // Throws: IndexedDB open/read/write failures only. Fixed string only (D-187).
      log.error('Failed to update settings');
      throw error;
    }
  }

  /** Delete the entire audit trail. */
  async clearAllLogs(): Promise<void> {
    try {
      const db = await this.getDB();
      await db.clear(STORE_NAME);
      log.info('Cleared all audit logs');
    } catch (error) {
      // Throws: IndexedDB open/read/write failures only. Fixed string only (D-187).
      log.error('Failed to clear all logs');
      throw error;
    }
  }

  /** Browser storage estimate, or zeroes when the API is unavailable. */
  async getStorageUsage(): Promise<{ used: number; quota: number }> {
    try {
      if ('storage' in navigator && 'estimate' in navigator.storage) {
        const estimate = await navigator.storage.estimate();
        return {
          used: estimate.usage || 0,
          quota: estimate.quota || 0,
        };
      }
      return { used: 0, quota: 0 };
    } catch {
      // Throws: navigator.storage.estimate failures only. Fixed string only (D-187).
      log.error('Failed to get storage usage');
      return { used: 0, quota: 0 };
    }
  }
}

/** Shared audit-trail store singleton — use this rather than `new AuditStore()`. */
export const auditStore = new AuditStore();
export default auditStore;
