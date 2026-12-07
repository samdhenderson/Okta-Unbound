/**
 * @module shared/tabState/tabStateManager
 * @description Persists and restores per-tab UI state across side-panel navigation. Reach for
 * {@link TabStateManager} to save or load one tab's state.
 *
 * @remarks
 * - Each tab's state lives in `chrome.storage.session` under a per-tab key with an embedded
 *   `_metadata` envelope (version, last-updated, expiry). Session storage is memory only: the
 *   state is never written to disk and is gone when the browser closes.
 * - A version mismatch or a passed expiry clears the record on read. That is the whole
 *   migration story.
 */

import { createLogger } from '../utils/logger';
import type {
  TabName,
  AllTabStates,
  BaseTabState,
  RulesTabState,
  StatePersistOptions,
  StoredStateMetadata,
} from './types';

const log = createLogger('TabStateManager');

const STORAGE_KEY_PREFIX = 'tab_state_';
const STATE_VERSION = 1;
const DEFAULT_TTL = 30 * 60 * 1000; // 30 minutes

/**
 * Static API for reading and writing persisted per-tab UI state. All methods are
 * keyed by {@link TabName} and operate on `chrome.storage.session`.
 */
export class TabStateManager {
  /**
   * Save state for a specific tab
   */
  static async saveTabState<T extends BaseTabState>(
    tabName: TabName,
    state: T,
    options: StatePersistOptions = {},
  ): Promise<void> {
    const ttl = options.ttl ?? DEFAULT_TTL;
    const now = Date.now();

    const metadata: StoredStateMetadata = {
      version: STATE_VERSION,
      lastUpdated: now,
      expiresAt: ttl ? now + ttl : null,
    };

    const storageKey = `${STORAGE_KEY_PREFIX}${tabName}`;
    const storageValue = {
      ...state,
      _metadata: metadata,
    };

    try {
      await chrome.storage.session.set({ [storageKey]: storageValue });
      log.debug(`Saved state for tab: ${tabName}`, {
        ttl: ttl ? `${ttl / 1000}s` : 'forever',
        expiresAt: metadata.expiresAt ? new Date(metadata.expiresAt).toISOString() : 'never',
      });
    } catch {
      // Throws: chrome.storage.session failures only. Fixed string only.
      log.error(`Failed to save state for tab: ${tabName}`);
    }
  }

  /**
   * Load state for a specific tab
   */
  static async loadTabState<T extends BaseTabState>(tabName: TabName): Promise<T | null> {
    const storageKey = `${STORAGE_KEY_PREFIX}${tabName}`;

    try {
      const result = await chrome.storage.session.get([storageKey]);
      const stored = result[storageKey] as
        ({ _metadata: StoredStateMetadata } & Record<string, unknown>) | undefined;

      if (!stored || typeof stored !== 'object') {
        log.debug(`No state found for tab: ${tabName}`);
        return null;
      }

      const metadata: StoredStateMetadata = stored._metadata;

      // Check version
      if (metadata.version !== STATE_VERSION) {
        log.warn(`State version mismatch for tab: ${tabName}. Clearing.`);
        await this.clearTabState(tabName);
        return null;
      }

      // Check expiration
      if (metadata.expiresAt && Date.now() > metadata.expiresAt) {
        log.debug(`State expired for tab: ${tabName}`);
        await this.clearTabState(tabName);
        return null;
      }

      // Remove metadata before returning
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { _metadata, ...state } = stored;

      log.debug(`Loaded state for tab: ${tabName}`, {
        age: `${Math.round((Date.now() - metadata.lastUpdated) / 1000)}s`,
      });

      return state as unknown as T;
    } catch {
      // Throws: chrome.storage.session failures only. Fixed string only.
      log.error(`Failed to load state for tab: ${tabName}`);
      return null;
    }
  }

  /**
   * Clear state for a specific tab
   */
  static async clearTabState(tabName: TabName): Promise<void> {
    const storageKey = `${STORAGE_KEY_PREFIX}${tabName}`;

    try {
      await chrome.storage.session.remove([storageKey]);
      log.debug(`Cleared state for tab: ${tabName}`);
    } catch {
      // Throws: chrome.storage.session failures only. Fixed string only.
      log.error(`Failed to clear state for tab: ${tabName}`);
    }
  }

  /**
   * Remove the tab state an earlier version kept on disk in the local storage
   * area. Run once on update.
   */
  static async removeLegacyDiskStates(): Promise<void> {
    try {
      // The one use of the on-disk area this module still makes.
      const onDisk = chrome.storage.local;
      const allKeys = await onDisk.get(null);
      const legacyKeys = Object.keys(allKeys).filter((key) => key.startsWith(STORAGE_KEY_PREFIX));
      if (legacyKeys.length > 0) await onDisk.remove(legacyKeys);
    } catch {
      // Throws: storage failures only. Fixed string only.
      log.error('Failed to remove on-disk tab states');
    }
  }

  /**
   * Clear all tab states
   */
  static async clearAllTabStates(): Promise<void> {
    try {
      const allKeys = await chrome.storage.session.get(null);
      const tabStateKeys = Object.keys(allKeys).filter((key) => key.startsWith(STORAGE_KEY_PREFIX));

      if (tabStateKeys.length > 0) {
        await chrome.storage.session.remove(tabStateKeys);
        log.debug(`Cleared ${tabStateKeys.length} tab states`);
      }
    } catch {
      // Throws: chrome.storage.session failures only. Fixed string only.
      log.error('Failed to clear all tab states');
    }
  }

  /**
   * Get all tab states
   */
  static async getAllTabStates(): Promise<Partial<AllTabStates>> {
    const tabNames: TabName[] = ['home', 'rules', 'users', 'groups', 'history'];
    const states: Partial<Record<TabName, BaseTabState>> = {};

    for (const tabName of tabNames) {
      const state = await this.loadTabState(tabName);
      if (state) {
        states[tabName] = state;
      }
    }

    return states as unknown as Partial<AllTabStates>;
  }

  /**
   * Mark tab as visited
   */
  static async markTabVisited(tabName: TabName): Promise<void> {
    const currentState = await this.loadTabState(tabName);
    if (currentState) {
      await this.saveTabState(tabName, {
        ...currentState,
        lastVisited: Date.now(),
      });
    }
  }

  /**
   * Clean up expired states
   */
  static async cleanupExpiredStates(): Promise<void> {
    try {
      const allKeys = await chrome.storage.session.get(null);
      const now = Date.now();
      const keysToRemove: string[] = [];

      for (const [key, value] of Object.entries(allKeys)) {
        if (key.startsWith(STORAGE_KEY_PREFIX) && value && typeof value === 'object') {
          const metadata = (value as { _metadata?: StoredStateMetadata })._metadata;
          if (metadata && metadata.expiresAt && now > metadata.expiresAt) {
            keysToRemove.push(key);
          }
        }
      }

      if (keysToRemove.length > 0) {
        await chrome.storage.session.remove(keysToRemove);
        log.debug(`Cleaned up ${keysToRemove.length} expired states`);
      }
    } catch {
      // Throws: chrome.storage.session failures only. Fixed string only.
      log.error('Failed to cleanup expired states');
    }
  }

  /**
   * Get state age in milliseconds
   */
  static async getStateAge(tabName: TabName): Promise<number | null> {
    const storageKey = `${STORAGE_KEY_PREFIX}${tabName}`;

    try {
      const result = await chrome.storage.session.get([storageKey]);
      const stored = result[storageKey] as { _metadata?: StoredStateMetadata } | undefined;

      if (!stored || !stored._metadata) {
        return null;
      }

      return Date.now() - stored._metadata.lastUpdated;
    } catch {
      // Throws: chrome.storage.session failures only. Fixed string only.
      log.error(`Failed to get state age for tab: ${tabName}`);
      return null;
    }
  }

  /**
   * Check if state exists and is valid
   */
  static async hasValidState(tabName: TabName): Promise<boolean> {
    const state = await this.loadTabState(tabName);
    return state !== null;
  }

  /**
   * Get storage usage info
   */
  static async getStorageInfo(): Promise<{
    totalStates: number;
    totalBytes: number;
    states: Array<{ tabName: string; age: number; size: number }>;
  }> {
    try {
      const allKeys = await chrome.storage.session.get(null);
      const tabStateEntries = Object.entries(allKeys).filter(([key]) =>
        key.startsWith(STORAGE_KEY_PREFIX),
      );

      const states = tabStateEntries.map(([key, value]) => {
        const tabName = key.replace(STORAGE_KEY_PREFIX, '');
        const metadata = (value as { _metadata?: StoredStateMetadata })._metadata;
        const size = JSON.stringify(value).length;
        const age = metadata ? Date.now() - metadata.lastUpdated : 0;

        return { tabName, age, size };
      });

      const totalBytes = states.reduce((sum, s) => sum + s.size, 0);

      return {
        totalStates: states.length,
        totalBytes,
        states,
      };
    } catch {
      // Throws: chrome.storage.session failures only. Fixed string only.
      log.error('Failed to get storage info');
      return { totalStates: 0, totalBytes: 0, states: [] };
    }
  }
}

// Convenience functions for specific tab types

/**
 * Merge a partial update into the persisted Rules-tab state, filling defaults for
 * any fields not already stored.
 *
 * @param state - Fields to update; unspecified fields keep their current value.
 */
export async function saveRulesTabState(state: Partial<RulesTabState>): Promise<void> {
  const currentState = await TabStateManager.loadTabState<RulesTabState>('rules');
  const newState: RulesTabState = {
    lastVisited: Date.now(),
    searchQuery: '',
    statusFilter: 'all',
    showFilter: 'all',
    sortMode: 'default',
    cachedRules: null,
    cachedStats: null,
    lastFetchTime: null,
    ...currentState,
    ...state,
  };
  await TabStateManager.saveTabState('rules', newState);
}
