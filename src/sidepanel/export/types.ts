/**
 * @module sidepanel/export/types
 * @description The declarative contract for the descriptor-driven Export Engine. An
 * {@link EntityExport} describes one exportable Okta entity; you write one to add an export.
 *
 * @remarks
 * - A descriptor fully describes an export: where to fetch it, how to validate each row, which
 *   columns exist, how it is scoped, and how to deep-link a row into the Okta Admin Console.
 * - The engine and the Export tab consume nothing entity-specific beyond the descriptor, so a
 *   new export is a new descriptor and not a change to a pipeline.
 * - Descriptors are assembled in {@link module:sidepanel/export/registry}.
 */

import type { z } from 'zod';
import type { OktaAdminTarget } from '@/shared/utils/oktaUrl';
import type { IconType } from '@/sidepanel/components/shared/Icon';
import type { CountResolution } from '@/sidepanel/export/countResolution';
import type { OrgSnapshotView } from './snapshot';
import type { SelectionKind } from '@/sidepanel/selection/selectionStore';

/** Column grouping bucket shown in the picker (base identity vs. profile vs. org-custom). */
export type ColumnGroup = 'base' | 'profile' | 'custom';

/**
 * A CSV cell value the engine can serialize. Mirrors the cell type accepted by
 * {@link module:shared/utils/csvUtils.generateCSV}, so a column formatter can
 * return a value directly.
 */
export type CellValue = string | number | boolean | null | undefined;

/**
 * One exportable column: how to derive a single CSV cell from a validated row.
 *
 * @typeParam Row - The validated row shape (the descriptor's `z.infer<schema>`).
 */
export interface ExportColumn<Row> {
  /** Stable id, persisted in presets and last-used selections; never rename. */
  id: string;
  /** CSV header text and picker-chip label. */
  label: string;
  /** Which group the column is displayed under in the picker. */
  group: ColumnGroup;
  /** Whether this column is enabled by default when no preset/last-used applies. */
  defaultEnabled: boolean;
  /**
   * Pull the raw value for this column from a validated row.
   *
   * Declared as a method (not an arrow property) so `ExportColumn<Specific>` stays
   * assignable to `ExportColumn<unknown>`: the registry is a heterogeneous
   * collection, which needs bivariant parameter checking here.
   */
  accessor(row: Row): unknown;
  /**
   * Optional formatter turning the raw value into the final CSV cell. Defaults to
   * a safe string coercion (`null`/`undefined` → `''`).
   */
  format?(value: unknown, row: Row): CellValue;
  /** Optional tooltip shown on the picker chip. */
  description?: string;
}

/** A pickable context entity (a specific group, app, …) in the search-to-select flow. */
export interface EntityContextOption {
  /** The entity's Okta id, used to build the list endpoint. */
  id: string;
  /** Label shown in the dropdown and used in the export filename. */
  label: string;
  /** Optional secondary line (e.g. group type). */
  sublabel?: string;
}

/** The identity of one ticked entity, as a `from-selection` endpoint builder sees it. */
export interface SelectionTarget {
  /** Which basket partition the entity was ticked in. */
  kind: SelectionKind;
  /** The entity's Okta id. */
  id: string;
}

/**
 * Scoping an export to the entities currently ticked in the selection basket.
 *
 * The row set is **exactly** the accepted partitions of the basket, never a
 * superset and never a truncated subset. There is no picker and no filter box:
 * a filter could only remove ticked rows, and an export that silently ships
 * fewer rows than were ticked is the confidently-wrong claim `docs/claims.md`
 * forbids. Columns are unchanged; only the row set is scoped.
 *
 * With no entry of an accepted `kind` in the basket there is nothing to export,
 * so the descriptor is **absent** from the hub rather than listed and disabled
 * (see {@link module:sidepanel/export/registry.listDescriptors}).
 *
 * @typeParam Row - The validated row shape this descriptor's columns read.
 */
export interface FromSelectionContext<Row = unknown> {
  kind: 'from-selection';
  /**
   * Which basket partitions this export can be built from. Entries of any other
   * kind are ignored: a ticked rule is not a user this export could fetch.
   */
  kinds: readonly SelectionKind[];
  /** Plural noun for the ticked entities, used in copy and the filename stem. */
  label: string;
  /**
   * What one ticked entity yields:
   * - `entity`: a single object (`/api/v1/users/{id}`), one row per tick.
   * - `list`: a paginated collection to walk (`/api/v1/groups/{id}/users`),
   *   many rows per tick.
   *
   * This is the analogue of {@link EntityRowSource}'s endpoint-vs-snapshot axis
   * for the per-tick fetch, so the engine never has to guess from the URL shape.
   */
  rows: 'entity' | 'list';
  /**
   * Build the endpoint for one ticked entity.
   *
   * Declared as a method for the same bivariance reason as
   * {@link ExportColumn.accessor}.
   */
  endpoint(ref: SelectionTarget): string;
  /**
   * Query params merged into each per-tick request. Deliberately separate from
   * {@link EntityExport.defaultQuery}: a single-entity GET takes no `limit`, and
   * a per-tick list walk may need a different page size than the whole-org walk.
   * Omitted means no params.
   */
  query?: Record<string, string | number>;
  /**
   * Identity of a row, for de-duplicating a `rows: 'list'` walk where one entity
   * can appear under two ticked parents (a user in two ticked groups). Omitted
   * means every fetched row is kept.
   *
   * Declared as a method for the same bivariance reason as
   * {@link ExportColumn.accessor}.
   */
  identity?(row: Row): string;
  /**
   * Shape one fetched row with the ticked entity it was read under. This is the
   * one-row-per-membership mode, where a member row carries its group. Applied
   * before {@link FromSelectionContext.identity}, so a person in two ticked groups
   * stays two rows when the identity includes the parent. Omitted means rows are
   * published as fetched.
   *
   * The parent's `name` is the basket's, as it read when ticked: a display value
   * only, never the identity a row is keyed on.
   *
   * Declared as a method for the same bivariance reason as
   * {@link ExportColumn.accessor}.
   */
  withParent?(row: Row, parent: SelectionParent): Row;
}

/** The ticked entity a `from-selection` list row was read under. */
export interface SelectionParent extends SelectionTarget {
  /** Its display name, as it read when ticked. */
  name: string;
}

/**
 * How an entity is scoped before its rows are fetched.
 *
 * - `whole-org`: export everything (all users, all apps); no picker.
 * - `search-to-select`: the admin first picks a parent entity via off-page
 *   search, and the list endpoint is built from that entity's id.
 * - `from-selection`: the rows are the entities already ticked in the selection
 *   basket; see {@link FromSelectionContext}.
 *
 * @typeParam Row - The validated row shape this descriptor's columns read.
 */
export type EntityContextMode<Row = unknown> =
  | { kind: 'whole-org' }
  | {
      kind: 'search-to-select';
      /** Field label for the picker (e.g. `'Group'`). */
      label: string;
      /** Placeholder for the search input. */
      placeholder: string;
      /** Build the list endpoint once a context entity has been chosen. */
      endpoint: (contextId: string) => string;
    }
  | FromSelectionContext<Row>;

/**
 * A comparison operator Okta documents for one attribute on one endpoint.
 *
 * Deliberately narrow. `pr`, `ge`, `le` and `ne` are absent: no endpoint this app
 * exports names them in its own `search` description (and `ne` is documented as
 * unsupported). Adding one here needs a citation for the endpoint that offers it.
 */
export type FilterOperator = 'eq' | 'sw' | 'co' | 'lt' | 'gt';

/**
 * How a filterable attribute's value is written and validated:
 * - `string`: a double-quoted JSON string.
 * - `enum`: a double-quoted string chosen from {@link FilterField.values}.
 * - `date`: an ISO-8601 instant at UTC midnight, double-quoted.
 * - `number`: an unquoted numeric literal.
 * - `boolean`: unquoted `true` / `false`.
 */
export type FilterFieldType = 'string' | 'enum' | 'date' | 'number' | 'boolean';

/**
 * One attribute the condition builder may offer for an export, with exactly the
 * operators Okta documents for it on that endpoint.
 *
 * `operators` maps each offered operator to the citation that documents it
 * (`export/filter/citations.ts`). An operator with no citation is not declared,
 * and an undeclared pair is never offered, because Okta can ignore an unsupported
 * attribute and answer 200 with every row.
 */
export interface FilterField {
  /** Okta attribute path, exactly as sent: `'status'`, `'profile.department'`. */
  path: string;
  /** Picker label. */
  label: string;
  /** How the value is written, validated and parsed back. */
  type: FilterFieldType;
  /** Offered operator → the doc citation that establishes it for this attribute. */
  operators: Readonly<Partial<Record<FilterOperator, string>>>;
  /** The values an `enum` (or `boolean`) field offers. */
  values?: readonly { value: string; label: string }[];
  /** True for an org-defined attribute read from the profile schema. */
  custom?: boolean;
}

/**
 * How an export can be narrowed before its rows are fetched.
 *
 * - `none`: no filter: the rows are the whole scope.
 * - `q`: Okta's starts-with `q=`, which has no operators and no attribute choice.
 *   One field, and one sentence stating its reach.
 * - `search` / `filter`: an expression appended as `search=` / `filter=`, built by
 *   the condition builder from {@link FilterField}s (and, with `profileSchema`,
 *   the org's custom user attributes), or typed by hand under Advanced.
 */
export type FilterSupport =
  | { kind: 'none' }
  | {
      kind: 'q';
      /** The field's label: what the value is matched against. */
      label: string;
      /** One plain sentence stating everything `q` can and cannot narrow on this export. */
      reach: string;
      /** Example value shown as the input placeholder. */
      placeholder: string;
      /** The doc citation for the `q` semantics stated in `reach`. */
      source: string;
    }
  | {
      /** Which query parameter the expression is appended as. */
      kind: 'search' | 'filter';
      /** Example expression shown in the Advanced box while it is empty. */
      placeholder: string;
      /** The attributes the builder offers, each with its cited operators. */
      fields: readonly FilterField[];
      /**
       * `'user'` adds the org's custom user-profile attributes, read from
       * `GET /api/v1/meta/schemas/user/default`, to {@link fields}.
       */
      profileSchema?: 'user';
    };

/**
 * What a snapshot-sourced descriptor produced: the rows, and the verdict on
 * whether they may be published at all.
 *
 * The resolution is not advisory. `status: 'unavailable'` means there is no
 * export (not an empty CSV and not a partial one), and the source returns no
 * rows in that state, so the verdict cannot leak names even if a caller ignores it.
 *
 * @typeParam Row - The row shape this descriptor's columns read.
 */
export interface SnapshotRows<Row> {
  /** Every matching row, uncapped. */
  rows: Row[];
  /**
   * The {@link module:sidepanel/export/countResolution.resolveCount} verdict
   * over the collections behind these rows.
   */
  resolution: CountResolution;
  /** Snapshot rows dropped for failing schema validation. */
  dropped: number;
}

/**
 * Where a descriptor's rows come from. **Absent means `{ kind: 'endpoint' }`.**
 *
 * Row acquisition is a separate axis from {@link EntityContextMode}: `context`
 * answers what the export is scoped to and drives a picker, this answers where
 * the rows arrive from, and one export can need both.
 *
 * @typeParam Row - The row shape this descriptor's columns read.
 */
export type EntityRowSource<Row> =
  | {
      /** Rows are walked from `endpoint` over the rate-limited scheduler path. */
      kind: 'endpoint';
    }
  | {
      /** Rows are joined out of the mounted org snapshot. Zero requests. */
      kind: 'snapshot';
      /**
       * The `columnCatalog` id of the column carrying the resolution's own
       * completeness `note`.
       *
       * The engine appends this column whenever the resolution is `partial`,
       * even if the reader deselected it: the incompleteness of the answer is
       * not a column preference, and a CSV outlives the screen that would have
       * caveated it.
       */
      completenessColumnId: string;
      /**
       * Join the rows out of the snapshot, synchronously.
       *
       * Read-only by construction: {@link module:sidepanel/export/snapshot.OrgSnapshotView}
       * exposes no `sync`. Declared as a method for the same bivariance reason as
       * {@link ExportColumn.accessor}.
       */
      read(snapshot: OrgSnapshotView): SnapshotRows<Row>;
    };

/** Deep-link configuration for turning a row into an "Open in Okta" link. */
export interface IdLinkify<Row = unknown> {
  /** The `columnCatalog` column id whose cell is rendered as the link. */
  idColumnId: string;
  /**
   * Build the deep-link target from the **raw row**, not from the projected cell.
   *
   * A target is not always one field. An app's route is
   * `/admin/app/{name}/instance/{id}`, and `name` may be a disabled column, so
   * reading the row keeps the link working whichever columns are enabled.
   *
   * Declared as a method for the same bivariance reason as
   * {@link ExportColumn.accessor}.
   *
   * @returns The target, or `null` when this row has nothing to link to.
   */
  target(row: Row): OktaAdminTarget | null;
}

/**
 * The single source of truth for one exportable entity: one descriptor is one
 * export. The engine and Export tab consume nothing entity-specific beyond this.
 *
 * @typeParam Row - The validated row shape produced by `schema` (`z.infer`).
 */
export interface EntityExport<Row = unknown> {
  /** Stable registry key; also the preset/last-used key and audit surrogate id. */
  id: string;
  /** Display name in the entity hub and the CSV filename stem. */
  displayName: string;
  /** Icon for the hub list (a member of the shared `Icon` registry). */
  icon: IconType;
  /** One-line description shown in the hub list. */
  description: string;

  /** How the entity is scoped before fetching. */
  context: EntityContextMode<Row>;

  /** Where the rows come from. Omit for a list endpoint. */
  source?: EntityRowSource<Row>;

  /**
   * Base list endpoint for `whole-org` entities. Ignored for `search-to-select`
   * and `from-selection`, which build their endpoints per context entity / per
   * ticked entity.
   */
  endpoint?: string;
  /**
   * Default query params merged into the first page (e.g. `limit`, `expand`).
   * A `from-selection` context uses its own `query` instead.
   */
  defaultQuery: Record<string, string | number>;

  /** Zod list-item schema; each fetched row is validated with `parseOktaList`. */
  schema: z.ZodTypeAny;

  /**
   * The Okta id of a row, which an id-scoped export (`ExportRequest.ids`, the
   * Groups list's *Export list*) keeps or drops it by. Omitted means the
   * descriptor cannot be id-scoped. Declared as a method for the same bivariance
   * reason as {@link ExportColumn.accessor}.
   */
  rowId?(row: Row): string;
  /** The grouped catalog of available columns. */
  columnCatalog: ExportColumn<Row>[];

  /** Raw filter-box behavior. */
  filter: FilterSupport;

  /** Optional deep-link column. */
  linkify?: IdLinkify<Row>;

  /**
   * Hard cap on total rows fetched, as a memory/runaway guard. The engine applies
   * a default (50k) when omitted.
   */
  maxRows?: number;
}
