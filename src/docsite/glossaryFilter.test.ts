import { describe, it, expect } from 'vitest';
import { filterGlossary } from './glossaryFilter';
import { bandEntry, glossaryFixture, surfaceEntry } from './glossaryFixture';

const ids = (query: string): string[] =>
  filterGlossary(glossaryFixture, query).categories.flatMap((category) =>
    category.entries.map((entry) => entry.id),
  );

describe('filterGlossary', () => {
  it('keeps every entry for an empty or blank query', () => {
    expect(filterGlossary(glossaryFixture, '').shown).toBe(glossaryFixture.entries.length);
    expect(filterGlossary(glossaryFixture, '   ').shown).toBe(glossaryFixture.entries.length);
  });

  it('matches a term, ignoring case', () => {
    expect(ids('SYSTEM log')).toEqual(['system-log']);
  });

  it('matches any of an entry’s terms', () => {
    expect(ids('blocking')).toContain('advisory');
  });

  it('matches the definition text without its backtick and bold marks', () => {
    expect(ids('continue-on-error')).toEqual(['advisory']);
    expect(ids('behind more')).toEqual(['tier']);
  });

  it('lists a word match before a definition-only match in the same category', () => {
    const glossary = {
      ...glossaryFixture,
      entries: [
        { ...bandEntry, definition: 'Pinned under the surface of the page.' },
        { ...surfaceEntry, category: bandEntry.category },
      ],
    };
    const [category] = filterGlossary(glossary, 'surface').categories;
    expect(category.entries.map((entry) => entry.id)).toEqual(['surface', 'band']);
  });

  it('drops a category with nothing to show', () => {
    const view = filterGlossary(glossaryFixture, 'mv3');
    expect(view.categories.map((category) => category.title)).toEqual([
      'Design system, extension and tooling terms',
    ]);
    expect(view.shown).toBe(1);
    expect(view.total).toBe(glossaryFixture.entries.length);
  });

  it('returns no categories when nothing matches', () => {
    expect(filterGlossary(glossaryFixture, 'zzqx')).toMatchObject({ categories: [], shown: 0 });
  });
});
