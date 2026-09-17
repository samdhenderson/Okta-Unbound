/**
 * @module sidepanel/apiCatalog/types
 * @description The shapes the API Explorer's endpoint and parameter catalog is
 * written in.
 *
 * The catalog exists so the path field can suggest rather than expect recall:
 * ~60 endpoint families and a parameter vocabulary most admins have never seen
 * written down in one place. Everything here is **data about the Okta API**, not
 * about this app — no component imports, no React, no request code.
 *
 * Two deliberate omissions:
 *
 * - **No risk or provenance field.** A stored `source: 'undocumented'` is an
 *   invitation to render a badge later, and a badge is a claim this app cannot
 *   stand behind for an arbitrary org. Where an entry came from is stated in the
 *   owning file's module JSDoc, which is where a maintainer looks.
 * - **No "this will break things" marking.** The Explorer sends what it is asked
 *   to send; the confirm for a non-GET already lives in the request panel.
 */

/** HTTP methods the content script's allow-list accepts (`src/content/apiRequest.ts`). */
export type CatalogMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** What a parameter's value looks like, which decides how it is suggested. */
export type CatalogParamKind =
  /** A free-text value the suggester cannot enumerate. */
  | 'string'
  /** An integer; `defaultValue` and `max` are offered as the two rows. */
  | 'number'
  /** One of `values`, offered verbatim. */
  | 'enum'
  /** An ISO-8601 timestamp. */
  | 'timestamp'
  /** A SCIM-style expression — `search`, `filter`. Offered with its operators. */
  | 'expression'
  /** A bare flag with no `=`, inserted alone. */
  | 'none';

/**
 * Which endpoints a library parameter belongs to.
 *
 * Scope is declared on the parameter rather than listed on each endpoint because
 * `limit` and `after` apply to every collection in the API — restating them ~40
 * times is how a catalog goes stale in one place and not the others.
 */
export type ParamScope =
  /** Every endpoint whose {@link CatalogEndpoint.collection} is true. */
  | { readonly kind: 'all-collections' }
  /** Exactly these endpoint ids. */
  | { readonly kind: 'endpoints'; readonly ids: readonly string[] }
  /** Every endpoint whose path starts with one of these prefixes. */
  | { readonly kind: 'prefix'; readonly prefixes: readonly string[] };

/** Heading a parameter is browsed under, inside one endpoint's suggestion list. */
export type ParamGroup = 'Paging' | 'Filtering' | 'Embedding' | 'Time' | 'Other';

/** One query parameter. */
export interface CatalogParam {
  /** The name as it appears in the query string. */
  readonly name: string;
  /** How the value is shaped, and therefore how it is suggested. */
  readonly kind: CatalogParamKind;
  /** One sentence, written for someone who has not met this parameter. */
  readonly description: string;
  /** The accepted values, for `kind: 'enum'`. */
  readonly values?: readonly string[];
  /** What Okta uses when the parameter is absent. Offered as a suggestion row. */
  readonly defaultValue?: string;
  /** The largest accepted value, for `kind: 'number'`. Offered as the second row. */
  readonly max?: number;
  /** Whether naming it twice is meaningful; a repeatable param is never filtered out. */
  readonly repeatable?: true;
  /** Heading it browses under. */
  readonly group: ParamGroup;
  /** Which endpoints it belongs to. */
  readonly appliesTo: ParamScope;
  /** A caveat that changes what the parameter does or costs. */
  readonly note?: string;
}

/**
 * A per-endpoint correction to a library parameter.
 *
 * Earns its keep on `limit` alone: 200 in general, 1000 on a group's members,
 * 100-with-a-1000-max on the System Log. Without it the catalog either states one
 * number and is wrong twice, or copies the parameter into three files.
 */
export interface CatalogParamOverride {
  readonly defaultValue?: string;
  readonly max?: number;
  readonly note?: string;
}

/** One endpoint the Explorer can suggest. */
export interface CatalogEndpoint {
  /** Stable id, unique across the catalog. Used by {@link ParamScope}. */
  readonly id: string;
  /** The path, holes included — `/api/v1/groups/{groupId}/users`. */
  readonly path: string;
  /** The method this row sends. One row per method, never a list. */
  readonly method: CatalogMethod;
  /** Browse heading (`apiCatalog/groups`). */
  readonly group: CatalogGroupId;
  /** One sentence naming what comes back, or what changes. */
  readonly summary: string;
  /** Whether the response is a paginated collection — drives `all-collections`. */
  readonly collection: boolean;
  /** Extra words that should match this row. Never rendered. */
  readonly keywords?: readonly string[];
  /** Parameters belonging only to this endpoint, beyond the library's. */
  readonly params?: readonly CatalogParam[];
  /** Corrections to library parameters, keyed by parameter name. */
  readonly paramOverrides?: Readonly<Record<string, CatalogParamOverride>>;
}

/** Browse headings, as a closed union — see `apiCatalog/groups`. */
export type CatalogGroupId = 'users' | 'groups' | 'rules' | 'apps' | 'policies' | 'logs' | 'org';
