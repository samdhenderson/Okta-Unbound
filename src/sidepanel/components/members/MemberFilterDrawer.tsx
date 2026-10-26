/**
 * @module sidepanel/components/members/MemberFilterDrawer
 * @description Everything the member explorer can filter by, behind one disclosure.
 *
 * Holds, in the order a reader asks for it: the membership **source** meter and
 * this group's commentary, then {@link MemberFilterPanel} (status, MFA factors,
 * last login, sort), then {@link AttributeFilterList}, then a pointer to Insights.
 *
 * `.disclose` is the shared height animation. The contents **stay mounted**, so a
 * factor mode survives closing and reopening the drawer, and the region is
 * `inert` while closed so its controls leave both the tab order and the
 * accessible tree. `tailwind.css` flattens the transition for reduced motion
 * globally, so there is no second motion path here.
 *
 * The trigger is `FilterToggle` with `controls` set to this region's `id`, so it
 * announces `aria-expanded`/`aria-controls` — a region that opens, not a setting
 * that is on.
 */
import React from 'react';
import { Button } from '../shared';
import MemberFilterPanel from './MemberFilterPanel';
import MemberSourceFilterBar from './MemberSourceFilterBar';
import AttributeFilterList from './AttributeFilterList';
import type { MemberFiltersApi } from '../../hooks/useMemberFilters';
import type { MemberMfaResult, MfaScanStatus } from '../../../shared/types';
import type { AttributeSummary, BreakdownRow, SortField } from './memberAnalytics';
import type { MemberSourceContext } from './memberSourceContext';

/** Props for {@link MemberFilterDrawer}. */
export interface MemberFilterDrawerProps {
  /** `id` of the disclosed region — the trigger's `aria-controls` target. */
  id: string;
  /** Whether the drawer is open. */
  open: boolean;
  /** The explorer's filter set and its mutators. */
  memberFilters: MemberFiltersApi;
  /** Per-member membership source. Absent ⇒ no source section at all. */
  memberSource?: MemberSourceContext;
  /** This group's commentary about its own split, under the source strip. */
  sourceDetail?: React.ReactNode;
  /** Status distribution used to build the status pills. */
  statusRows: BreakdownRow[];
  /** Per-member MFA scan results, or `null` before a scan has run. */
  mfaResults: Map<string, MemberMfaResult> | null;
  /** Observed factor labels across the group. */
  factorLabels: string[];
  /** Member count; drives the scan button's disabled/confirm behaviour. */
  memberCount: number;
  /** Current MFA scan lifecycle status. */
  scanStatus: MfaScanStatus;
  /** Start (or confirm) the MFA scan. */
  onRunScanClick: () => void;
  /** Current sort field. */
  sortBy: SortField;
  /** Whether the current sort is descending. */
  sortDesc: boolean;
  /** Toggle the sort field, or flip its direction. */
  onToggleSort: (field: SortField) => void;
  /** Discovered profile attributes, in discovery order. */
  attributes: AttributeSummary[];
  /** Dimensions with at least one active filter, for the attribute rows' state. */
  filteredDimensions: ReadonlySet<string>;
  /** Open the value reveal for one attribute key. */
  onSelectAttribute: (attributeKey: string) => void;
  /** Moves to the group's Insights tab. Absent ⇒ no pointer is drawn. */
  onOpenInsights?: () => void;
}

/** The member explorer's filter controls, as one disclosed region. */
const MemberFilterDrawer: React.FC<MemberFilterDrawerProps> = ({
  id,
  open,
  memberFilters,
  memberSource,
  sourceDetail,
  statusRows,
  mfaResults,
  factorLabels,
  memberCount,
  scanStatus,
  onRunScanClick,
  sortBy,
  sortDesc,
  onToggleSort,
  attributes,
  filteredDimensions,
  onSelectAttribute,
  onOpenInsights,
}) => (
  <div id={id} className="disclose" data-open={open} inert={!open || undefined}>
    {/* The `.disclose` contract: one direct child, which the CSS clips; the
        padding lives one level further in so it is clipped with the content
        rather than holding the collapsed row open. */}
    <div>
      <div className="space-y-(--sp-rung) rounded-md border border-neutral-200 bg-white p-(--sp-card)">
        {/* Where these members came from: proportion at a glance, a filter per
            slice, and this group's own commentary under it. */}
        {memberSource && (
          <div className="space-y-3">
            <h4 className="text-xs font-medium text-neutral-600">Source</h4>
            <MemberSourceFilterBar
              segments={memberSource.segments}
              activeKeys={memberFilters.sourceKeys}
              onToggle={memberFilters.toggleSource}
              onClearAll={memberFilters.clearSource}
              total={memberSource.index.byUserId.size}
            />
            {sourceDetail}
          </div>
        )}

        <MemberFilterPanel
          filters={memberFilters.filters}
          statusRows={statusRows}
          mfaResults={mfaResults}
          factorLabels={factorLabels}
          memberCount={memberCount}
          scanStatus={scanStatus}
          onRunScanClick={onRunScanClick}
          sortBy={sortBy}
          sortDesc={sortDesc}
          onToggleStatus={memberFilters.toggleStatus}
          onClearStatus={memberFilters.clearStatus}
          onToggleMfaValue={memberFilters.toggleMfaValue}
          onSetFactorMode={memberFilters.setFactorMode}
          onSetLastLogin={memberFilters.setLastLogin}
          onToggleSort={onToggleSort}
        />

        {/* An attribute is a route to a value, not a report: picking one opens
            the same reveal the Insights tab uses, and picking a value there
            filters the list. */}
        <div className="space-y-1.5">
          <h4 className="text-xs font-medium text-neutral-600">Profile attributes</h4>
          <AttributeFilterList
            attributes={attributes}
            filteredKeys={filteredDimensions}
            onSelect={onSelectAttribute}
          />
        </div>

        {/* The composition reports live on Insights: analysis, not a member
            control. A pointer stays, and is omitted rather than drawn dead when
            the caller cannot honour it. */}
        {onOpenInsights && (
          <div className="space-y-1.5">
            <p className="text-xs text-neutral-500">
              Attribute and MFA-factor distributions for this group are on the Insights tab.
            </p>
            <Button variant="secondary" size="sm" onClick={onOpenInsights}>
              Open Insights
            </Button>
          </div>
        )}
      </div>
    </div>
  </div>
);

export default MemberFilterDrawer;
