/**
 * @module docsite/glossaryFilter
 * @description The glossary narrowed by a typed query, grouped by category for the page.
 * @see docs/docs-site.md
 */
import type { Glossary, GlossaryEntry } from './glossary';

/** A category with the entries that survive the query. */
export interface GlossaryCategoryView {
  title: string;
  slug: string;
  entries: GlossaryEntry[];
}

/** What the page draws for a query. */
export interface GlossaryView {
  /** Categories with at least one entry to show, in the glossary's order. */
  categories: GlossaryCategoryView[];
  shown: number;
  total: number;
}

const normalise = (text: string): string => text.trim().replace(/\s+/g, ' ').toLowerCase();

/** A definition as the reader sees it: the backtick and bold marks are not text. */
const plainDefinition = (definition: string): string => definition.replace(/[`*]/g, '');

const matchesWord = (entry: GlossaryEntry, query: string): boolean =>
  [entry.label, ...entry.terms].some((word) => word.toLowerCase().includes(query));

const matchesDefinition = (entry: GlossaryEntry, query: string): boolean =>
  plainDefinition(entry.definition).toLowerCase().includes(query);

/**
 * Keeps the entries whose label, terms or definition contain the query, ignoring case. Within a
 * category an entry that matches by word comes before one that matches only by definition; an
 * empty query keeps everything in the glossary's order.
 */
export const filterGlossary = (glossary: Glossary, query: string): GlossaryView => {
  const needle = normalise(query);
  const total = glossary.entries.length;

  const categories = glossary.categories
    .map(({ title, slug }) => {
      const inCategory = glossary.entries.filter((entry) => entry.category === title);
      if (needle === '') return { title, slug, entries: inCategory };
      const byWord = inCategory.filter((entry) => matchesWord(entry, needle));
      const byDefinition = inCategory.filter(
        (entry) => !byWord.includes(entry) && matchesDefinition(entry, needle),
      );
      return { title, slug, entries: [...byWord, ...byDefinition] };
    })
    .filter((category) => category.entries.length > 0);

  const shown = categories.reduce((sum, category) => sum + category.entries.length, 0);
  return { categories, shown, total };
};
