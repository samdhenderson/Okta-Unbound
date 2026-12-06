/**
 * @module sidepanel/app/AppTabs
 * @description The side panel's per-tab content: each tab's panel, mounted on first
 * activation and hidden, never unmounted, thereafter, with the code-split tab chunks.
 *
 * @see docs/page-shell.md
 */
import React, { lazy } from 'react';
import PageHeader from '../components/shared/PageHeader';
import TabPanel from '../components/TabPanel';
import HomeTab from '../components/HomeTab';
import { FEATURE_FLAGS } from '../featureFlags';
import type { TabType } from '../tabs';
import type { FirstRun } from '../hooks/useFirstRun';
import type { OktaPageContext } from '../hooks/useOktaPageContext';
import type { TabEntity } from '../hooks/useHoleCandidates';
import type { AppNavigation } from './useAppNavigation';

// Code-split the non-default tabs so the initial load only ships the Home tab.
// Each chunk is fetched on first activation, behind that tab's own Suspense
// boundary in `TabPanel`. ExportTab is a named export, so it is re-shaped into a
// default export for React.lazy.
const RulesTab = lazy(() => import('../components/RulesTab'));
const UsersTab = lazy(() => import('../components/UsersTab'));
const GroupsTab = lazy(() => import('../components/GroupsTab'));
const AppsTab = lazy(() => import('../components/AppsTab'));
const AuthPoliciesTab = lazy(() => import('../components/AuthPoliciesTab'));
const ExportTab = lazy(() =>
  import('../components/export').then((m) => ({ default: m.ExportTab })),
);
const ApiExplorerTab = lazy(() => import('../components/ApiExplorerTab'));
const AuditLogViewer = lazy(() => import('../components/AuditLogViewer'));
const SelectionTab = lazy(() => import('../components/selection/SelectionTab'));

interface AppTabsProps {
  activeTab: TabType;
  /** Tabs activated at least once, and therefore mounted. */
  mountedTabs: ReadonlySet<TabType>;
  /** The shared root scroller every `TabPanel` banks its offset on. */
  scrollRootRef: React.RefObject<HTMLDivElement | null>;
  page: OktaPageContext;
  /** The live tab context the feature tabs operate on. */
  tabContext: {
    targetTabId: number | null | undefined;
    currentGroupId: string | undefined;
    oktaOrigin: string | null | undefined;
  };
  firstRun: FirstRun;
  nav: AppNavigation;
}

export const AppTabs: React.FC<AppTabsProps> = ({
  activeTab,
  mountedTabs,
  scrollRootRef,
  page,
  tabContext,
  firstRun,
  nav,
}) => {
  /**
   * The live tab's entity, in the one shape a path hole cares about: a kind, an
   * id, and something to call it. Built here because this is where the page is
   * detected; the Explorer takes it as a prop rather than detecting it again.
   */
  const tabEntity: TabEntity | null =
    page.pageType === 'group' && page.groupInfo
      ? { kind: 'group', id: page.groupInfo.groupId, label: page.groupInfo.groupName }
      : page.pageType === 'user' && page.userInfo
        ? { kind: 'user', id: page.userInfo.userId, label: page.userInfo.userName }
        : page.pageType === 'app' && page.appInfo
          ? {
              kind: 'app',
              id: page.appInfo.appId,
              label: page.appInfo.appLabel ?? page.appInfo.appName,
            }
          : page.pageType === 'policy' && page.policyInfo
            ? {
                kind: 'policy',
                id: page.policyInfo.policyId,
                label: page.policyInfo.policyName ?? page.policyInfo.policyId,
              }
            : null;

  /**
   * Render one tab panel: nothing until the tab has been activated once, then a
   * permanently mounted {@link TabPanel}: visibility, its own Suspense boundary,
   * and its own slice of the shared root scroller's offset all live in there.
   *
   * @param tab - The tab this panel hosts.
   * @param content - Builds the tab's element, given whether it is currently active.
   */
  const renderTabPanel = (tab: TabType, content: (isActive: boolean) => React.ReactNode) => {
    if (!mountedTabs.has(tab)) return null;
    const isActive = tab === activeTab;
    return (
      <TabPanel isActive={isActive} scrollRef={scrollRootRef}>
        {content(isActive)}
      </TabPanel>
    );
  };

  return (
    <>
      {/* Each tab mounts on first activation and is hidden — never unmounted —
              thereafter, so its local state survives leaving the tab. */}
      {renderTabPanel('home', (isActive) => (
        <HomeTab
          isActive={isActive}
          targetTabId={tabContext.targetTabId ?? null}
          oktaOrigin={tabContext.oktaOrigin ?? undefined}
          tabEntity={tabEntity}
          firstRun={firstRun}
          connection={page.connectionStatus}
        />
      ))}
      {renderTabPanel('rules', (isActive) => (
        <RulesTab
          isActive={isActive}
          targetTabId={tabContext.targetTabId ?? undefined}
          currentGroupId={tabContext.currentGroupId}
          oktaOrigin={tabContext.oktaOrigin ?? undefined}
          selectedRuleId={nav.selectedRuleId}
          selectedRuleDestination={nav.ruleDestination}
          onRuleSelected={nav.onRuleSelected}
          ruleSeed={nav.ruleSeed}
          onRuleSeedOpened={nav.clearRuleSeed}
          onNavigateToGroup={nav.handleNavigateToGroup}
          onExportRules={nav.handleExportRules}
          scrollRootRef={scrollRootRef}
          pageUser={page.pageType === 'user' ? page.userInfo : null}
        />
      ))}
      {renderTabPanel('users', (isActive) => (
        <UsersTab
          isActive={isActive}
          // The search rung scrolls this, so the offset that survives a
          // push to the report rung lives here.
          scrollRootRef={scrollRootRef}
          targetTabId={tabContext.targetTabId ?? undefined}
          currentGroupId={tabContext.currentGroupId}
          selectedUserId={nav.userNav?.id ?? null}
          selectedUserDestination={nav.userNav?.destination}
          onUserSelected={nav.onUserSelected}
          report={nav.usersReport}
          onReportOpened={nav.clearUsersReport}
        />
      ))}
      {renderTabPanel('groups', (isActive) => (
        <GroupsTab
          isActive={isActive}
          // The rung's list scrolls this, not a box of its own, so the
          // offset that survives a push into a group's detail view lives
          // here.
          scrollRootRef={scrollRootRef}
          targetTabId={tabContext.targetTabId ?? null}
          oktaOrigin={tabContext.oktaOrigin ?? undefined}
          onNavigateToRule={nav.handleNavigateToRule}
          selectedGroupId={nav.groupNav?.id ?? null}
          selectedGroupPane={nav.groupNav?.pane}
          selectedGroupMemberFilter={nav.groupNav?.memberFilter}
          selectedGroupSection={nav.groupNav?.section}
          onGroupSelected={nav.onGroupSelected}
          // The descriptor-driven Export Engine route. Without it the
          // drilled-in group's "Export members" greys itself out.
          onExportGroup={nav.handleExportGroup}
          // The list's two exports forward here too: one export path.
          onNavigateToExport={nav.handleNavigateToExport}
        />
      ))}
      {renderTabPanel('apps', (isActive) => (
        <AppsTab
          isActive={isActive}
          // The list scrolls this, so the offset that survives a push
          // into an app's detail rung lives here.
          scrollRootRef={scrollRootRef}
          targetTabId={tabContext.targetTabId ?? null}
          oktaOrigin={tabContext.oktaOrigin ?? undefined}
          selectedAppId={nav.selectedAppId}
          selectedAppDestination={nav.appDestination}
          onAppSelected={nav.onAppSelected}
        />
      ))}
      {renderTabPanel('policies', (isActive) => (
        <AuthPoliciesTab
          isActive={isActive}
          targetTabId={tabContext.targetTabId ?? undefined}
          oktaOrigin={tabContext.oktaOrigin ?? undefined}
          selectedPolicyId={nav.selectedPolicyId}
          onPolicySelected={nav.onPolicySelected}
        />
      ))}
      {renderTabPanel('export', (isActive) => (
        <ExportTab
          isActive={isActive}
          targetTabId={tabContext.targetTabId ?? undefined}
          oktaOrigin={tabContext.oktaOrigin ?? undefined}
          exportRequest={nav.exportRequest}
          onExportRequestConsumed={nav.onExportRequestConsumed}
        />
      ))}
      {FEATURE_FLAGS.explorer &&
        renderTabPanel('explorer', (isActive) => (
          <ApiExplorerTab
            isActive={isActive}
            targetTabId={tabContext.targetTabId ?? null}
            oktaOrigin={tabContext.oktaOrigin ?? undefined}
            tabEntity={tabEntity}
          />
        ))}
      {renderTabPanel('history', (isActive) => (
        <div
          className="tab-content active"
          style={{ fontFamily: 'var(--font-primary)', padding: 0 }}
        >
          <PageHeader
            title="Audit Log"
            subtitle="View history of actions performed"
            tabId="history"
            isActive={isActive}
          />
          <div className="max-w-7xl mx-auto px-6 py-6">
            <AuditLogViewer isActive={isActive} targetTabId={tabContext.targetTabId ?? null} />
          </div>
        </div>
      ))}
      {/* Listed on the spine, and reached from the panel top's Selection
                count too, because the count is the thing that tells you there
                is anything here. */}
      {renderTabPanel('selection', (isActive) => (
        <SelectionTab
          isActive={isActive}
          oktaOrigin={tabContext.oktaOrigin ?? undefined}
          targetTabId={tabContext.targetTabId ?? null}
        />
      ))}
    </>
  );
};
