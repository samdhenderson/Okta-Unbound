/**
 * @module docsite/internals/types
 * @description The data contract between the Internals generator and the pages that render it.
 * @see docs/docs-site.md
 */

/**
 * One run of signature or type text: `[text, class?, href?]`. The class is one letter:
 * `k` keyword, `t` type name, `s` string, `n` number, `p` punctuation, `c` comment.
 */
export type CodeToken = [string] | [string, string] | [string, string, string];

/** What a declaration is, as the page labels it. */
export type EntryKind =
  | 'function'
  | 'hook'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'constant'
  | 'variable'
  | 'namespace'
  | 'reexport';

/** The kind groups a module page shows, in order. */
export type EntryGroup = 'functions' | 'hooks' | 'classes' | 'types' | 'constants' | 'reexports';

/**
 * `export` is public; `internal` is an `@internal` export or a file-local declaration;
 * `private` is a private or protected class member.
 */
export type Visibility = 'export' | 'internal' | 'private';

/** A link with its label. `href` is absent when the target has no page. */
export interface DocRef {
  label: string;
  href?: string;
}

/** A doc that explains a module, with the section when the header names one. */
export interface ExplainedDoc {
  label: string;
  section?: string;
  href: string;
  path: string;
}

export interface ParamRow {
  name: string;
  optional?: boolean;
  type?: CodeToken[];
  defaultValue?: string;
  doc?: string;
}

export interface MemberRow {
  anchor: string;
  name: string;
  /** `optional`, `readonly`, `static`, `abstract`, `protected`, `private`. */
  flags?: string[];
  type?: CodeToken[];
  doc?: string;
  visibility: Visibility;
}

export interface ReturnsBlock {
  type?: CodeToken[];
  doc?: string;
  members?: MemberRow[];
}

/** One declaration on a module page. Markdown fields are already link-resolved. */
export interface Entry {
  anchor: string;
  name: string;
  kind: EntryKind;
  group: EntryGroup;
  visibility: Visibility;
  /** Declared in the file and not exported. */
  local?: boolean;
  line?: number;
  sig?: CodeToken[];
  summary?: string;
  doc?: string;
  remarks?: string;
  throws?: string[];
  examples?: string[];
  see?: string[];
  deprecated?: string;
  params?: ParamRow[];
  returns?: ReturnsBlock;
  members?: MemberRow[];
  /** The inferred type of a constant declared without an annotation. */
  type?: CodeToken[];
  defaultExport?: boolean;
  sourceUrl?: string;
}

export interface PagerLink {
  label: string;
  href: string;
  summary?: string;
}

/** Everything one module page shows. */
export interface ModuleData {
  id: string;
  name: string;
  path: string;
  /** Every export is an interface, a type alias or an enum. */
  dataShapes?: boolean;
  crumbs: string[];
  folderHref: string;
  sourceUrl: string;
  description?: string;
  remarks?: string;
  examples?: string[];
  seeAlso?: string[];
  explainedIn: { source: 'header' | 'stage'; docs: ExplainedDoc[] };
  dependsOn?: DocRef[];
  usedBy?: DocRef[];
  entries?: Entry[];
  prev?: PagerLink;
  next?: PagerLink;
}

/** One row of an "At a glance" table. */
export interface GlanceRow {
  anchor: string;
  name: string;
  kind: EntryKind;
  summary?: string;
  visibility: Visibility;
  /** Present when the row is shown away from its module page. */
  href?: string;
}

/** One module on a folder overview. */
export interface OverviewRow {
  id: string;
  name: string;
  path: string;
  href: string;
  summary?: string;
  counts: Partial<Record<EntryGroup, number>>;
  glance?: GlanceRow[];
}

export interface FolderData {
  title: string;
  crumbs: string[];
  prefix: string;
  explainedIn: { label: string; section?: string; href: string };
  rows: OverviewRow[];
}

/** One row of the A–Z symbol index. */
export interface IndexRow {
  name: string;
  kind: EntryKind;
  module: string;
  href: string;
}
