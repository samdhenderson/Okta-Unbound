/** Types for `doc-links.mjs`. */

export interface DocSite {
  pages: Record<string, string>;
  sections: Record<string, string>;
  dead: Record<string, string[]>;
  repo: string;
  branch: string;
}

export type LinkClass =
  | { kind: 'external' }
  | { kind: 'hash'; hash: string }
  | { kind: 'page'; path: string; hash: string; id: string }
  | { kind: 'repo'; path: string; hash: string };

export interface FoundLink {
  label: string;
  target: string;
  index: number;
  length: number;
}

export function resolveRepoPath(fromSrc: string, target: string): string;
export function slugify(heading: string): string;
export function headingAnchors(markdown: string): Set<string>;
export function stripFences(markdown: string): string;
export function classifyLink(
  fromSrc: string,
  target: string,
  site: Pick<DocSite, 'pages' | 'sections'>,
): LinkClass;
export function findLinks(markdown: string): FoundLink[];
export function rewriteDocLinks(
  markdown: string,
  fromSrc: string,
  site: Pick<DocSite, 'pages' | 'sections' | 'dead' | 'repo' | 'branch'>,
): string;
export function dropTitle(markdown: string): string;
export function joinCodeSpans(markdown: string): string;
