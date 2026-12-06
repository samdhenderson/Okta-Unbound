/**
 * @module sidepanel/app/useAppNavigation
 * @description The panel's cross-tab navigation: the one-shot requests a tab consumes, the
 * persisted tab selection, and the handlers that publish them.
 *
 * @see docs/page-shell.md
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { migrateLegacyTabId, type TabType } from '../tabs';
import type { ExportRequest } from '../components/export';
import type { RuleBuilderSeed } from '../components/rules/builder/ruleBuilderSeed';
import type {
  AppDestination,
  GroupDestination,
  RuleDestination,
  UserDestination,
  UsersReport,
} from '../contexts/NavigationContext';

/** Storage key under which the last-active tab is persisted in `chrome.storage.local`. */
const SELECTED_TAB_KEY = 'okta_unbound_selected_tab';

/** What {@link useAppNavigation} hands the shell and the tab panels. */
export type AppNavigation = ReturnType<typeof useAppNavigation>;

/**
 * Owns the one-shot navigation requests and the handlers that set them.
 *
 * Restores the saved tab on mount (migrating retired tab ids such as
 * `dashboard`/`operations`/`undo` to their current equivalents), routes tab
 * changes, and supports cross-tab navigation to a specific rule, group, user, app,
 * policy or export.
 *
 * @param setActiveTab - Setter for the active tab, which the shell holds.
 */
export function useAppNavigation(setActiveTab: (tab: TabType) => void) {
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  // Where inside the selected rule to land; spent with the selection.
  const [ruleDestination, setRuleDestination] = useState<RuleDestination | undefined>(undefined);
  const [groupNav, setGroupNav] = useState<({ id: string } & GroupDestination) | null>(null);
  // A one-shot request to open the Rules tab's builder on a seeded new rule (a group's
  // Create feeding rule, Home's Build); cleared by the tab once consumed.
  const [ruleSeed, setRuleSeed] = useState<RuleBuilderSeed | null>(null);
  // A one-shot request to open a specific user in the Users tab (e.g. from the
  // a jump into a user); cleared by the tab once consumed.
  const [userNav, setUserNav] = useState<{ id: string; destination?: UserDestination } | null>(
    null,
  );
  // One-shot requests to open a specific app or policy on its own tab (from the
  // launchpad's entity search); cleared by the tab once consumed.
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  // Where inside the selected app to land; spent with the selection.
  const [appDestination, setAppDestination] = useState<AppDestination | undefined>(undefined);
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(null);
  // A one-shot request to open the Export tab pre-scoped (e.g. from the group
  // a detail rung's export action); cleared by the tab once consumed.
  const [exportRequest, setExportRequest] = useState<ExportRequest | null>(null);

  // Load saved tab preference on mount with legacy migration
  useEffect(() => {
    chrome.storage.local.get([SELECTED_TAB_KEY], (result) => {
      if (result[SELECTED_TAB_KEY]) {
        const savedTab = result[SELECTED_TAB_KEY] as string;
        const migratedTab = migrateLegacyTabId(savedTab);

        setActiveTab(migratedTab);
        if (migratedTab !== savedTab) {
          chrome.storage.local.set({ [SELECTED_TAB_KEY]: migratedTab });
        }
      }
    });
  }, [setActiveTab]);

  // The panel's Back shows a section, then puts its rung back. Stable, so Back's
  // handler keeps its identity across renders.
  const showSection = useCallback(
    (tab: TabType) => {
      setActiveTab(tab);
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: tab });
    },
    [setActiveTab],
  );

  const handleTabChange = (tab: TabType, selectedRuleId?: string) => {
    setActiveTab(tab);
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: tab });

    if (tab === 'rules' && selectedRuleId) {
      setSelectedRuleId(selectedRuleId);
    }
  };

  // Routes through the same handler every other destination does, so the basket's
  // section is persisted and restored like any other.
  const handleOpenSelection = () => {
    handleTabChange('selection');
  };

  // The cross-entity jumps, and the seeded new rule. Wrapped in `useCallback` so `navigationHandlers`
  // below keeps a stable identity — `NavigationProvider` memoizes on it.
  const handleNavigateToRule = useCallback(
    (ruleId: string, destination?: RuleDestination) => {
      setSelectedRuleId(ruleId);
      setRuleDestination(destination);
      setActiveTab('rules');
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'rules' });
    },
    [setActiveTab],
  );

  const handleDraftRule = useCallback(
    (seed: RuleBuilderSeed) => {
      setRuleSeed(seed);
      setActiveTab('rules');
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'rules' });
    },
    [setActiveTab],
  );
  const clearRuleSeed = useCallback(() => setRuleSeed(null), []);

  const [usersReport, setUsersReport] = useState<UsersReport | null>(null);
  const handleOpenUsersReport = useCallback(
    (report: UsersReport) => {
      setUsersReport(report);
      setActiveTab('users');
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'users' });
    },
    [setActiveTab],
  );
  const clearUsersReport = useCallback(() => setUsersReport(null), []);

  // A destination's `pane` opens the group *at* a detail rung; a plain link omits
  // it and lands on the row as before.
  const handleNavigateToGroup = useCallback(
    (groupId: string, destination?: GroupDestination) => {
      setGroupNav({ id: groupId, ...destination });
      setActiveTab('groups');
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'groups' });
    },
    [setActiveTab],
  );

  const handleNavigateToUser = useCallback(
    (userId: string, destination?: UserDestination) => {
      setUserNav({ id: userId, destination });
      setActiveTab('users');
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'users' });
    },
    [setActiveTab],
  );

  const handleNavigateToApp = useCallback(
    (appId: string, destination?: AppDestination) => {
      setSelectedAppId(appId);
      setAppDestination(destination);
      setActiveTab('apps');
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'apps' });
    },
    [setActiveTab],
  );

  const handleNavigateToPolicy = useCallback(
    (policyId: string) => {
      setSelectedPolicyId(policyId);
      setActiveTab('policies');
      chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'policies' });
    },
    [setActiveTab],
  );

  /**
   * What `EntityLink` can reach: every `EntityType` has a handler.
   *
   * `apps` and `policies` are flat filtered lists rather than detail rungs, so
   * navigating to one means arriving with the list filtered to it.
   */
  const navigationHandlers = useMemo(
    () => ({
      rule: handleNavigateToRule,
      ruleDraft: handleDraftRule,
      usersReport: handleOpenUsersReport,
      group: handleNavigateToGroup,
      user: handleNavigateToUser,
      app: handleNavigateToApp,
      policy: handleNavigateToPolicy,
    }),
    [
      handleNavigateToRule,
      handleDraftRule,
      handleOpenUsersReport,
      handleNavigateToGroup,
      handleNavigateToUser,
      handleNavigateToApp,
      handleNavigateToPolicy,
    ],
  );

  // Open the Export tab pre-scoped to a descriptor + context entity (deep-linked
  // from an entity's page-level export action).
  const handleNavigateToExport = (request: ExportRequest) => {
    setExportRequest(request);
    setActiveTab('export');
    chrome.storage.local.set({ [SELECTED_TAB_KEY]: 'export' });
  };

  const handleExportGroup = (groupId: string, groupName: string) =>
    handleNavigateToExport({
      descriptorId: 'group-memberships',
      contextId: groupId,
      contextLabel: groupName,
    });

  /**
   * The Rules rung's *Export rules* verb.
   *
   * No context id: the Group Rules descriptor is whole-org and carries
   * `filter: { kind: 'none' }`, so it fetches its own rows rather than exporting whatever
   * the Rules tab happens to have loaded. That is why the strip never disables the verb.
   */
  const handleExportRules = () => handleNavigateToExport({ descriptorId: 'group-rules' });

  return {
    selectedRuleId,
    ruleDestination,
    groupNav,
    ruleSeed,
    userNav,
    selectedAppId,
    appDestination,
    selectedPolicyId,
    exportRequest,
    usersReport,
    // Each tab calls its own back once it has consumed the request.
    onRuleSelected: () => {
      setSelectedRuleId(null);
      setRuleDestination(undefined);
    },
    onGroupSelected: () => setGroupNav(null),
    onUserSelected: () => setUserNav(null),
    onAppSelected: () => {
      setSelectedAppId(null);
      setAppDestination(undefined);
    },
    onPolicySelected: () => setSelectedPolicyId(null),
    onExportRequestConsumed: () => setExportRequest(null),
    clearRuleSeed,
    clearUsersReport,
    showSection,
    handleTabChange,
    handleOpenSelection,
    handleNavigateToRule,
    handleNavigateToGroup,
    handleNavigateToExport,
    handleExportGroup,
    handleExportRules,
    navigationHandlers,
  };
}
