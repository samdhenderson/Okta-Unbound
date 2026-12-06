/** Types for `readme-tables.mjs`. */

export const TABLES_START: string;
export const TABLES_END: string;

export interface ReadmeManifest {
  groups: { id: string; title: string }[];
  docs: { src: string; group: string; summary: string }[];
  adr: { dir: string; readme?: { group: string; summary: string } };
}

export function renderReadmeTables(manifest: ReadmeManifest): string;
export function currentReadmeTables(readme: string): string | null;
export function spliceReadmeTables(readme: string, tables: string): string;
