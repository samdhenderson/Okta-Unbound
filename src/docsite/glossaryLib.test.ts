/**
 * @module
 * Tests for the glossary parser, policy check and term matcher the docs-site
 * generator and `DocMarkdown` share. Rules: docs/docs-site.md.
 */
import { describe, expect, it } from 'vitest';
import {
  checkPolicy,
  compileMatcher,
  markableSections,
  parseGlossary,
  scanTerms,
  termsToMark,
} from '../../.storybook/lib/glossary.mjs';

const SRC = 'docs/README.md';

const parse = (...lines: string[]) => parseGlossary(lines.join('\n'), SRC);
const entry = (line: string) => parse('### Words', line).entries[0];

describe('parseGlossary', () => {
  it('reads the intro, the categories and the entries', () => {
    const out = parse(
      '## Glossary',
      '',
      'Intro one.',
      'Intro two.',
      '',
      '### Words',
      '',
      '- **scheduler**: Queues the calls.',
      '',
      '### Things',
      '',
      '- **panel top**: The strip above the scroller.',
    );
    expect(out.errors).toEqual([]);
    expect(out.intro).toBe('Intro one. Intro two.');
    expect(out.categories).toEqual(['Words', 'Things']);
    expect(out.entries).toEqual([
      {
        id: 'scheduler',
        label: 'scheduler',
        terms: ['scheduler'],
        category: 'Words',
        definition: 'Queues the calls.',
        owners: [],
      },
      {
        id: 'panel-top',
        label: 'panel top',
        terms: ['panel top'],
        category: 'Things',
        definition: 'The strip above the scroller.',
        owners: [],
      },
    ]);
  });

  describe('terms', () => {
    it('reads a comma-separated alias as another term of the same entry', () => {
      expect(entry('- **advisory, blocking**: Warns or stops.')).toMatchObject({
        id: 'advisory',
        label: 'advisory, blocking',
        terms: ['advisory', 'blocking'],
      });
    });

    it('does not read a trailing article as an alias, and keeps the label as written', () => {
      expect(entry('- **boundary, the**: The edge.')).toMatchObject({
        id: 'boundary',
        label: 'boundary, the',
        terms: ['boundary'],
      });
      expect(entry('- **plan, a**: x.').terms).toEqual(['plan']);
      expect(entry('- **plan, An**: x.').terms).toEqual(['plan']);
    });

    it('uses the slug of the first term as the id', () => {
      expect(entry('- **Panel Top, strip**: x.').id).toBe('panel-top');
    });

    it('reports an empty term and adds no entry', () => {
      const out = parse('### Words', '- **a, **: Defined.');
      expect(out.errors).toHaveLength(1);
      expect(out.errors[0]).toMatch(/line 2: an empty term in "a, "/);
      expect(out.entries).toEqual([]);
    });
  });

  describe('owners', () => {
    it('strips a closing owner from the definition and resolves it to a repo path', () => {
      const e = entry('- **panel**: The shell. ([page-shell.md](./page-shell.md))');
      expect(e.definition).toBe('The shell.');
      expect(e.owners).toEqual(['docs/page-shell.md']);
    });

    it('resolves a nested owner', () => {
      expect(entry('- **adr**: A record. ([README](./adr/README.md))').owners).toEqual([
        'docs/adr/README.md',
      ]);
    });

    it('keeps two owners in order and removes both from the definition', () => {
      const e = entry('- **x**: Text. ([b.md](./b.md)) ([a.md](./a.md))');
      expect(e.owners).toEqual(['docs/b.md', 'docs/a.md']);
      expect(e.definition).toBe('Text.');
    });

    it('lists an owner once and drops its fragment', () => {
      const e = entry('- **x**: Text. ([a.md](./a.md#one)) ([a.md](./a.md#two))');
      expect(e.owners).toEqual(['docs/a.md']);
    });

    it('gives no owners to an entry that cites none', () => {
      expect(entry('- **x**: Plain definition.').owners).toEqual([]);
    });
  });

  describe('errors', () => {
    it('rejects a line under a category that is not in the entry shape', () => {
      const out = parse('### Words', '', '- **x** no colon');
      expect(out.errors).toHaveLength(1);
      expect(out.errors[0]).toMatch(/^docs\/README\.md glossary, line 3: not an entry/);
      expect(out.entries).toEqual([]);
    });

    it('rejects an entry before the first category', () => {
      const out = parse('- **x**: Early.', '### Words');
      expect(out.errors).toHaveLength(1);
      expect(out.errors[0]).toMatch(/line 1: an entry before the first ### category/);
      expect(out.entries).toEqual([]);
    });

    it('rejects a term defined twice, ignoring case', () => {
      const out = parse('### Words', '- **Foo**: One.', '- **foo**: Two.');
      expect(out.errors).toHaveLength(1);
      expect(out.errors[0]).toMatch(/line 3: "foo" is already defined/);
    });

    it('rejects a term that repeats an alias of another entry', () => {
      const out = parse('### Words', '- **a, b**: One.', '- **c, B**: Two.');
      expect(out.errors).toHaveLength(1);
      expect(out.errors[0]).toMatch(/line 3: "B" is already defined/);
    });

    it('rejects a link in the definition that is not the closing owner', () => {
      const out = parse('### Words', '- **x**: See [y](./y.md) for more.');
      expect(out.errors).toHaveLength(1);
      expect(out.errors[0]).toMatch(/line 2: a link that is not a closing/);
    });

    it('rejects an entry whose definition is only an owner', () => {
      const out = parse('### Words', '- **x**: ([a.md](./a.md))');
      expect(out.errors).toHaveLength(1);
      expect(out.errors[0]).toMatch(/line 2: "x" has no definition/);
    });

    it('reports nothing for a sound section', () => {
      expect(parse('### Words', '- **x**: Fine. ([a.md](./a.md))').errors).toEqual([]);
    });
  });
});

describe('checkPolicy', () => {
  const entries = [
    { id: 'scheduler', terms: ['scheduler'] },
    { id: 'advisory', terms: ['advisory', 'blocking'] },
    { id: 'tab', terms: ['tab'] },
  ];

  it('accepts a sound policy', () => {
    expect(
      checkPolicy(entries, {
        skip: {
          everywhere: ['scheduler'],
          onPage: { 'documentation-x': ['blocking'] },
          inPhrase: ['tab strip'],
        },
        forms: { advisory: ['advisories'] },
        matchCase: ['tab'],
      }),
    ).toEqual([]);
  });

  it('accepts an empty policy', () => {
    expect(checkPolicy(entries, {})).toEqual([]);
  });

  it('compares terms ignoring case', () => {
    expect(checkPolicy(entries, { skip: { everywhere: ['SCHEDULER'] } })).toEqual([]);
  });

  it('names a skip.everywhere term that is not in the glossary', () => {
    expect(checkPolicy(entries, { skip: { everywhere: ['nope'] } })).toEqual([
      'glossary.skip.everywhere: "nope" is not a glossary term',
    ]);
  });

  it('names a skip.onPage term that is not in the glossary, with its page', () => {
    expect(checkPolicy(entries, { skip: { onPage: { 'documentation-x': ['nope'] } } })).toEqual([
      'glossary.skip.onPage["documentation-x"]: "nope" is not a glossary term',
    ]);
  });

  it('names a forms key that is not in the glossary', () => {
    expect(checkPolicy(entries, { forms: { nope: ['nopes'] } })).toEqual([
      'glossary.forms: "nope" is not a glossary term',
    ]);
  });

  it('names a matchCase term that is not in the glossary', () => {
    expect(checkPolicy(entries, { matchCase: ['nope'] })).toEqual([
      'glossary.matchCase: "nope" is not a glossary term',
    ]);
  });

  it('names an inPhrase phrase that contains no term', () => {
    expect(checkPolicy(entries, { skip: { inPhrase: ['no terms here'] } })).toEqual([
      'glossary.skip.inPhrase: "no terms here" contains no glossary term',
    ]);
  });

  it('counts a form of a term as a term inside a phrase', () => {
    expect(
      checkPolicy(entries, {
        forms: { scheduler: ['schedulers'] },
        skip: { inPhrase: ['schedulers queue'] },
      }),
    ).toEqual([]);
  });

  it('reports every problem, not just the first', () => {
    expect(checkPolicy(entries, { skip: { everywhere: ['a'] }, matchCase: ['b'] })).toHaveLength(2);
  });
});

describe('compileMatcher and scanTerms', () => {
  const entries = [
    { id: 'panel-top', terms: ['panel top'] },
    { id: 'aria', terms: ['ARIA'] },
    { id: 'blocking', terms: ['blocking'] },
    { id: 'scheduler', terms: ['scheduler'] },
  ];
  const texts = (text: string, policy = {}, page: string | null = null, list = entries) =>
    scanTerms(text, compileMatcher(list, policy, page)).map((h) => h.text);

  it('matches a whole word, ignoring case, and reports its id and span', () => {
    expect(scanTerms('The Scheduler runs', compileMatcher(entries, {}, null))).toEqual([
      { id: 'scheduler', start: 4, end: 13, text: 'Scheduler', glossed: false },
    ]);
  });

  it('finds every occurrence in order', () => {
    const hits = scanTerms('aria then scheduler then ARIA', compileMatcher(entries, {}, null));
    expect(hits.map((h) => [h.id, h.text])).toEqual([
      ['aria', 'aria'],
      ['scheduler', 'scheduler'],
      ['aria', 'ARIA'],
    ]);
  });

  it('matches a multi-word term across spaces and newlines', () => {
    expect(texts('the panel top is')).toEqual(['panel top']);
    expect(texts('the panel\n  top is')).toEqual(['panel\n  top']);
  });

  it('prefers the longest match', () => {
    const list = [
      { id: 'panel', terms: ['panel'] },
      { id: 'panel-top', terms: ['panel top'] },
    ];
    const hits = scanTerms('the panel top', compileMatcher(list, {}, null));
    expect(hits.map((h) => h.id)).toEqual(['panel-top']);
    expect(scanTerms('the panel', compileMatcher(list, {}, null)).map((h) => h.id)).toEqual([
      'panel',
    ]);
  });

  it('does not match inside a longer word or after a hyphen, underscore or letter', () => {
    expect(texts('aria-label')).toEqual([]);
    expect(texts('non-blocking')).toEqual([]);
    expect(texts('blocking-mode')).toEqual([]);
    expect(texts('schedulers')).toEqual([]);
    expect(texts('xscheduler')).toEqual([]);
    expect(texts('aria_label')).toEqual([]);
  });

  it('does not match a term that starts a file name or a path segment', () => {
    expect(texts('scheduler.md')).toEqual([]);
    expect(texts('scheduler/x')).toEqual([]);
    expect(texts('scheduler/ x')).toEqual(['scheduler']);
    expect(texts('scheduler@host')).toEqual([]);
  });

  it('matches a term followed by punctuation or an apostrophe', () => {
    expect(texts("the scheduler's queue")).toEqual(['scheduler']);
    expect(texts('ask the scheduler.')).toEqual(['scheduler']);
    expect(texts('(scheduler)')).toEqual(['scheduler']);
    expect(texts('scheduler, then')).toEqual(['scheduler']);
  });

  it('finds nothing when the glossary has no terms', () => {
    expect(texts('scheduler', {}, null, [])).toEqual([]);
  });

  describe('forms', () => {
    it('adds variants that map to the same entry', () => {
      const matcher = compileMatcher(
        entries,
        { forms: { scheduler: ['schedulers', 'scheduling'] } },
        null,
      );
      const hits = scanTerms('scheduler, schedulers and scheduling', matcher);
      expect(hits.map((h) => [h.id, h.text])).toEqual([
        ['scheduler', 'scheduler'],
        ['scheduler', 'schedulers'],
        ['scheduler', 'scheduling'],
      ]);
    });

    it('matches a form key ignoring case', () => {
      expect(texts('schedulers', { forms: { Scheduler: ['schedulers'] } })).toEqual(['schedulers']);
    });
  });

  describe('matchCase', () => {
    it('matches the term only as written', () => {
      const policy = { matchCase: ['ARIA'] };
      expect(texts('ARIA', policy)).toEqual(['ARIA']);
      expect(texts('aria', policy)).toEqual([]);
      expect(texts('Aria', policy)).toEqual([]);
    });

    it('still matches other terms in any case', () => {
      expect(texts('Scheduler', { matchCase: ['ARIA'] })).toEqual(['Scheduler']);
    });

    it('compares a multi-word term with its whitespace collapsed', () => {
      const list = [{ id: 'panel-top', terms: ['Panel Top'] }];
      const policy = { matchCase: ['Panel Top'] };
      expect(texts('Panel\nTop', policy, null, list)).toEqual(['Panel\nTop']);
      expect(texts('panel top', policy, null, list)).toEqual([]);
    });
  });

  describe('skips', () => {
    it('drops a term listed in skip.everywhere, ignoring case', () => {
      expect(texts('scheduler and aria', { skip: { everywhere: ['Scheduler'] } })).toEqual([
        'aria',
      ]);
    });

    it('drops a term listed in skip.onPage only on that page', () => {
      const policy = { skip: { onPage: { 'documentation-x': ['scheduler'] } } };
      expect(texts('scheduler', policy, 'documentation-x')).toEqual([]);
      expect(texts('scheduler', policy, 'documentation-y')).toEqual(['scheduler']);
      expect(texts('scheduler', policy, null)).toEqual(['scheduler']);
    });

    it('blocks a term inside an inPhrase phrase but not elsewhere in the same text', () => {
      const list = [{ id: 'tab', terms: ['tab'] }];
      const matcher = compileMatcher(list, { skip: { inPhrase: ['tab strip'] } }, null);
      const hits = scanTerms('The tab strip and a tab.', matcher);
      expect(hits).toEqual([{ id: 'tab', start: 20, end: 23, text: 'tab', glossed: false }]);
    });

    it('matches an inPhrase phrase across a line break', () => {
      const list = [{ id: 'tab', terms: ['tab'] }];
      const matcher = compileMatcher(list, { skip: { inPhrase: ['tab strip'] } }, null);
      expect(scanTerms('the tab\nstrip', matcher)).toEqual([]);
    });

    it('does not block a term when the phrase words are not adjacent', () => {
      const list = [{ id: 'tab', terms: ['tab'] }];
      const matcher = compileMatcher(list, { skip: { inPhrase: ['tab strip'] } }, null);
      expect(scanTerms('a tab on the strip', matcher)).toHaveLength(1);
    });
  });

  describe('owners', () => {
    const owned = [
      { id: 'scheduler', terms: ['scheduler'], owners: [{ id: 'documentation-scheduler' }] },
      { id: 'aria', terms: ['aria'], owners: [] },
    ];

    it('leaves an entry out on a page that owns it', () => {
      expect(texts('scheduler aria', {}, 'documentation-scheduler', owned)).toEqual(['aria']);
    });

    it('keeps the entry on every other page', () => {
      expect(texts('scheduler aria', {}, 'documentation-other', owned)).toEqual([
        'scheduler',
        'aria',
      ]);
    });

    it('keeps the entry when no page is given', () => {
      expect(texts('scheduler aria', {}, null, owned)).toEqual(['scheduler', 'aria']);
    });
  });
});

describe('termsToMark', () => {
  const entries = [
    { id: 'scheduler', terms: ['scheduler'] },
    { id: 'aria', terms: ['aria'] },
  ];

  it('returns only the first occurrence of each entry', () => {
    const matcher = compileMatcher(entries, {}, null);
    const marks = termsToMark('scheduler, aria, scheduler, aria', matcher, new Set());
    expect(marks.map((m) => [m.id, m.start])).toEqual([
      ['scheduler', 0],
      ['aria', 11],
    ]);
  });

  it('adds what it marks to seen, so a second run marks nothing', () => {
    const matcher = compileMatcher(entries, {}, null);
    const seen = new Set<string>();
    termsToMark('scheduler aria', matcher, seen);
    expect(seen).toEqual(new Set(['scheduler', 'aria']));
    expect(termsToMark('scheduler aria', matcher, seen)).toEqual([]);
  });

  it('flags a term the prose glosses in a parenthesis', () => {
    const matcher = compileMatcher(entries, {}, null);
    const hits = scanTerms('the scheduler (the request queue) and aria', matcher);
    expect(hits.map((h) => [h.id, h.glossed])).toEqual([
      ['scheduler', true],
      ['aria', false],
    ]);
  });

  it('uses up a glossed first occurrence without marking it or a later one', () => {
    const matcher = compileMatcher(entries, {}, null);
    const seen = new Set<string>();
    const marks = termsToMark(
      'the scheduler (the request queue); the scheduler again',
      matcher,
      seen,
    );
    expect(marks).toEqual([]);
    expect(seen.has('scheduler')).toBe(true);
  });

  it('skips an id already in seen', () => {
    const matcher = compileMatcher(entries, {}, null);
    const marks = termsToMark('scheduler aria', matcher, new Set(['aria']));
    expect(marks.map((m) => m.id)).toEqual(['scheduler']);
  });

  it('counts a form of a term as the same entry', () => {
    const matcher = compileMatcher(entries, { forms: { scheduler: ['schedulers'] } }, null);
    const marks = termsToMark('schedulers then scheduler', matcher, new Set());
    expect(marks.map((m) => m.text)).toEqual(['schedulers']);
  });
});

describe('markableSections', () => {
  const matcher = compileMatcher(
    [
      { id: 'scheduler', terms: ['scheduler'] },
      { id: 'panel-top', terms: ['panel top'] },
    ],
    {},
    null,
  );
  /** The matched texts across every section of `md`. */
  const found = (md: string) =>
    markableSections(md).flatMap((s) => scanTerms(s.text, matcher).map((h) => h.text));
  const control = '\n\nscheduler';

  describe('sections', () => {
    it('cuts at each ## heading and keeps its text; the first section has no heading', () => {
      const sections = markableSections('intro\n\n## First\n\nbody\n\n### Sub\n\n## Second\nmore');
      expect(sections.map((s) => s.heading)).toEqual(['', 'First', 'Second']);
      expect(sections[0].text).toContain('intro');
      expect(sections[1].text).toContain('body');
      expect(sections[2].text).toContain('more');
    });

    it('does not cut at ### or at a ## inside a fence', () => {
      const sections = markableSections('## One\n### Not a cut\n```\n## Not a cut\n```\ntext');
      expect(sections.map((s) => s.heading)).toEqual(['', 'One']);
    });

    it('puts the heading text in heading, not in the section text', () => {
      const sections = markableSections('## scheduler  \nbody');
      expect(sections[1].heading).toBe('scheduler');
      expect(scanTerms(sections[1].text, matcher)).toEqual([]);
    });

    it('returns one empty-heading section for a document with no ##', () => {
      expect(markableSections('just text').map((s) => s.heading)).toEqual(['']);
    });
  });

  describe('prose', () => {
    it('leaves plain prose and bold prose matchable', () => {
      expect(found('a scheduler here')).toEqual(['scheduler']);
      expect(found('a **scheduler** here')).toEqual(['scheduler']);
    });

    it('leaves table body cells matchable', () => {
      expect(
        found('| Name | Note |\n| --- | --- |\n| scheduler | x |\n| aria | scheduler |'),
      ).toEqual(['scheduler', 'scheduler']);
    });

    it('keeps the offsets of the source text', () => {
      const md = 'Hello `code` and scheduler';
      const [hit] = scanTerms(markableSections(md)[0].text, matcher);
      expect(hit.start).toBe(md.indexOf('scheduler'));
    });
  });

  describe('masked', () => {
    it.each([
      ['a fenced block', '```\nscheduler\n```'],
      ['a tilde fence', '~~~\nscheduler\n~~~'],
      ['inline code', 'a `scheduler` b'],
      ['a double-backtick span', 'a ``scheduler`` b'],
      ['an h1 heading', '# scheduler'],
      ['an h3 heading', '### scheduler'],
      ['link text', 'see [scheduler](https://example.com) now'],
      ['a relative link target', 'see [x](./scheduler) now'],
      ['an image alt', '![scheduler](a.png)'],
      ['a reference link label', 'see [scheduler][ref] now'],
      ['a table header row', '| scheduler | x |\n| --- | --- |'],
      ['an HTML attribute', '<span title="scheduler">x</span>'],
      ['an HTML anchor and its text', '<a href="https://example.com">scheduler</a>'],
      ['an HTML comment', '<!-- scheduler -->'],
      ['a bare URL', 'https://example.com/scheduler'],
      ['an import line', 'import scheduler from "x";'],
    ])('blanks %s so no term matches inside it', (_name, md) => {
      expect(found(`${md}${control}`)).toEqual(['scheduler']);
    });

    it('does not match a term that straddles a blanked span', () => {
      expect(found('panel `x` top')).toEqual([]);
    });
  });
});
