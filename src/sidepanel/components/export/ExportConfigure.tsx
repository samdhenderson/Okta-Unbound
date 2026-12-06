/**
 * @module sidepanel/components/export/ExportConfigure
 * @description The Export tab's `configure` phase: scope, filter, columns, preview, footer.
 *
 *
 * @remarks
 * - Sections run in the order an admin decides them: the export's name and what it reads,
 *   the group or app it is scoped to (search-to-select), a saved preset, the filter
 *   ({@link FilterBuilder} for an expression, {@link QueryFilterField} for a `q`), the
 *   columns (collapsed, with a one-line summary), the preview, and the sticky
 *   {@link ExportFooter} holding the count or the one reason Download is off.
 * - Presentational: every value and handler comes from `useExportTab`.
 * - The body keeps focused controls clear of the footer through `scroll-margin-bottom`,
 *   consuming the `--export-footer-h` the footer publishes.
 */
import React from 'react';
import { AlertMessage, Button } from '../shared';
import type { UseExportTab } from '../../hooks/useExportTab';
import ExportContextBar from './ExportContextBar';
import FilterBuilder from './FilterBuilder';
import QueryFilterField from './QueryFilterField';
import ColumnPicker from './ColumnPicker';
import PresetControls from './PresetControls';
import ExportPreviewTable from './ExportPreviewTable';
import ExportFooter from './ExportFooter';
import { tickedNoun } from './exportCopy';

/** Props for {@link ExportConfigure}. */
export interface ExportConfigureProps {
  /** The Export tab hook's state and actions. */
  tab: UseExportTab;
  /** Okta org origin, for per-row deep links in the preview. */
  oktaOrigin?: string;
  /** Whether the Export tab is the visible one. */
  isActive: boolean;
}

/** Keeps a focused control scrolled clear of the sticky footer and the activity bar. */
const CLEAR_OF_FOOTER =
  '[&_:is(input,select,textarea,button)]:scroll-mb-[calc(var(--export-footer-h,72px)+var(--activity-h,36px))]';

/** The configure phase of the Export tab. */
const ExportConfigure: React.FC<ExportConfigureProps> = ({ tab, oktaOrigin, isActive }) => {
  const descriptor = tab.descriptor;
  if (!descriptor) return null;
  const { filter } = tab;
  const scopeMissing = descriptor.context.kind === 'search-to-select' && tab.contextId === null;

  return (
    <div className={`flex flex-col gap-(--sp-rung) ${CLEAR_OF_FOOTER}`}>
      <div>
        <Button variant="secondary" size="sm" icon="chevron-left" onClick={tab.backToPick}>
          All exports
        </Button>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-neutral-900">{descriptor.displayName}</h2>
        <p className="mt-0.5 text-sm text-neutral-600">{descriptor.description}</p>
      </div>

      {tab.selectionCount !== null && tab.selectionLabel !== null && (
        <p className="text-sm text-neutral-700">
          {`This export is exactly the ${tab.selectionCount} ${tickedNoun(
            tab.selectionCount,
            tab.selectionLabel,
          )} ticked in the selection basket.`}
        </p>
      )}

      {tab.idScope && descriptor.rowId && (
        <p className="text-sm text-neutral-700">
          {`This export is exactly the ${tab.idScope.ids.length.toLocaleString()} ${tickedNoun(
            tab.idScope.ids.length,
            descriptor.displayName.toLowerCase(),
          )} from ${tab.idScope.from}. Reading them walks the org's whole list${
            typeof descriptor.defaultQuery?.limit === 'number'
              ? `, one request per ${descriptor.defaultQuery.limit} rows`
              : ''
          }.`}
        </p>
      )}

      {tab.idScope && tab.idScopeMissing !== null && tab.idScopeMissing > 0 && (
        <AlertMessage
          message={{
            type: 'warning',
            text: `${tab.idScopeMissing} of the ${tab.idScope.ids.length} were not in Okta's list when it was read, and are not in this file.`,
          }}
        />
      )}

      {/* The shortfall does not block the download: the rows read are rows the
          reader ticked, and the filename carries the same shortfall. */}
      {tab.selectionShortfall && tab.selectionLabel !== null && (
        <AlertMessage
          message={{
            type: 'warning',
            text: `${tab.selectionShortfall.missing} of the ${tab.selectionShortfall.requested} ticked ${tickedNoun(
              tab.selectionShortfall.requested,
              tab.selectionLabel,
            )} could not be read from Okta and are not in this file. Its name records the shortfall.`,
          }}
        />
      )}

      {descriptor.context.kind === 'search-to-select' && (
        <ExportContextBar
          key={descriptor.id}
          label={descriptor.context.label}
          placeholder={descriptor.context.placeholder}
          search={tab.contextSearch}
          onSelect={tab.setContext}
          initialSelected={
            tab.contextId ? { id: tab.contextId, label: tab.contextLabel ?? tab.contextId } : null
          }
        />
      )}

      <PresetControls
        presets={tab.presets}
        activePresetId={tab.activePresetId}
        onApply={tab.applyPreset}
        onSave={tab.savePreset}
        onDelete={tab.deletePreset}
        canSave={tab.enabledCount > 0}
      />

      {descriptor.filter.kind === 'q' && (
        <QueryFilterField
          label={descriptor.filter.label}
          reach={descriptor.filter.reach}
          placeholder={descriptor.filter.placeholder}
          value={filter.qText}
          onChange={tab.setQText}
          rejection={tab.rejection}
          disabled={scopeMissing}
        />
      )}

      {(descriptor.filter.kind === 'search' || descriptor.filter.kind === 'filter') && (
        <FilterBuilder
          param={descriptor.filter.kind}
          fields={filter.fields}
          draft={filter.draft}
          issues={filter.issues}
          compiled={filter.compiled}
          mode={filter.mode}
          rawText={filter.rawText}
          refusal={filter.refusal}
          placeholder={descriptor.filter.placeholder}
          profile={tab.profileFields}
          rejection={tab.rejection}
          advancedOpen={tab.advancedOpen}
          onAdvancedOpenChange={tab.setAdvancedOpen}
          onAdd={tab.addCondition}
          onChange={tab.updateCondition}
          onRemove={tab.removeCondition}
          onJoin={tab.setJoin}
          onRawText={tab.setRawText}
          onRestoreConditions={tab.restoreConditions}
          disabled={scopeMissing}
        />
      )}

      <ColumnPicker
        catalog={descriptor.columnCatalog}
        enabled={tab.enabledColumnIds}
        onToggle={tab.toggleColumn}
      />

      {/* A report whose collections cannot support an answer has no export —
          the controls are omitted, not disabled, and the note names the missing read. */}
      {tab.snapshotStatus === 'unavailable' && (
        <AlertMessage message={{ type: 'info', text: tab.snapshotNote ?? '' }} />
      )}
      {tab.snapshotStatus === 'partial' && tab.snapshotNote && (
        <AlertMessage message={{ type: 'warning', text: tab.snapshotNote }} />
      )}

      {tab.previewRows !== null && (
        <ExportPreviewTable
          columns={tab.enabledColumns}
          rows={tab.previewRows}
          fetched={tab.fetched}
          dropped={tab.dropped}
          capped={tab.capped}
          linkify={descriptor.linkify}
          oktaOrigin={oktaOrigin}
        />
      )}

      {tab.snapshotStatus !== 'unavailable' && (
        <ExportFooter
          block={tab.block}
          count={tab.count}
          busy={tab.isBusy}
          onPreview={tab.loadPreview}
          onDownload={tab.download}
          isActive={isActive}
        />
      )}
    </div>
  );
};

export default ExportConfigure;
