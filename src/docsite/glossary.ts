/**
 * @module docsite/glossary
 * @description The shape of `.storybook/generated/glossary.json`, which the generator builds from
 * the Glossary section of `docs/README.md` and the manifest's matching policy.
 * @see docs/docs-site.md
 */

/** A docs page, by site id and sidebar title. */
export interface GlossaryPageRef {
  id: string;
  title: string;
}

/** One glossary entry. */
export interface GlossaryEntry {
  /** The anchor on the Glossary page, from the first term. */
  id: string;
  /** The entry's bold lead as written, e.g. "advisory, blocking". */
  label: string;
  /** Every word the entry defines; the first names it. */
  terms: string[];
  category: string;
  /** Markdown with backtick code and bold only; the owner links are in `owners`. */
  definition: string;
  /** The pages the entry cites, in order. A term is not marked on these. */
  owners: GlossaryPageRef[];
  /** The other pages where the term is marked. */
  usedOn: GlossaryPageRef[];
}

/** Where terms are not marked, and the other forms they are matched in. */
export interface GlossaryPolicy {
  skip?: {
    /** Terms never marked. */
    everywhere?: string[];
    /** Terms not marked on a page, by page id. */
    onPage?: Record<string, string[]>;
    /** Phrases whose glossary term is not marked, e.g. "tab strip". */
    inPhrase?: string[];
  };
  /** Plurals and inflections, by term: `{ "rung": ["rungs"] }`. */
  forms?: Record<string, string[]>;
  /** Terms matched only in the case the glossary writes them. */
  matchCase?: string[];
}

/** The generator's glossary. */
export interface Glossary {
  /** The Glossary page's site id. */
  id: string;
  title: string;
  /** The section's opening paragraph. */
  intro: string;
  categories: { title: string; slug: string }[];
  entries: GlossaryEntry[];
  policy: GlossaryPolicy;
}
