/** Types for `glossary.mjs`. */

export interface ParsedEntry {
  id: string;
  label: string;
  terms: string[];
  category: string;
  definition: string;
  owners: string[];
}

interface MatchEntry {
  id: string;
  terms: string[];
  owners?: { id: string }[] | string[];
}

interface Policy {
  skip?: { everywhere?: string[]; onPage?: Record<string, string[]>; inPhrase?: string[] };
  forms?: Record<string, string[]>;
  matchCase?: string[];
}

export interface Matcher {
  lookup: Map<string, { id: string; exact: string | null }>;
  terms: RegExp | null;
  phrases: RegExp | null;
}

export interface TermHit {
  id: string;
  start: number;
  end: number;
  text: string;
  /** A parenthesis follows: the prose defines the term in place. */
  glossed: boolean;
}

export function parseGlossary(
  section: string,
  fromSrc: string,
): { intro: string; categories: string[]; entries: ParsedEntry[]; errors: string[] };
export function checkPolicy(entries: MatchEntry[], policy: Policy): string[];
export function compileMatcher(entries: MatchEntry[], policy: Policy, page: string | null): Matcher;
export function scanTerms(text: string, matcher: Matcher): TermHit[];
export function termsToMark(text: string, matcher: Matcher, seen: Set<string>): TermHit[];
export function markableSections(markdown: string): { heading: string; text: string }[];
