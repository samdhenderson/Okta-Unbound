/**
 * @module
 * Tests for the docs-site link helpers the generator and the MDX wrappers share.
 * Rules: docs/docs-site.md.
 */
import { describe, expect, it } from 'vitest';
import {
  classifyLink,
  dropTitle,
  findLinks,
  headingAnchors,
  joinCodeSpans,
  resolveRepoPath,
  rewriteDocLinks,
  slugify,
  stripFences,
} from '../../.storybook/lib/doc-links.mjs';

const site = {
  pages: {
    'docs/testing.md': 'documentation-testing',
    'docs/y.md': 'documentation-y',
    'docs/README.md': 'documentation-readme',
  },
  sections: { 'docs/README.md#glossary': 'documentation-glossary' },
  dead: { 'docs/x.md': ['./gone.md'] } as Record<string, string[]>,
  repo: 'https://github.com/example/repo',
  branch: 'main',
};

describe('resolveRepoPath', () => {
  it('resolves a sibling against the directory of the source file', () => {
    expect(resolveRepoPath('docs/a.md', './b.md')).toBe('docs/b.md');
    expect(resolveRepoPath('docs/a.md', 'b.md')).toBe('docs/b.md');
  });

  it('climbs with ..', () => {
    expect(resolveRepoPath('docs/a.md', '../src/x.ts')).toBe('src/x.ts');
    expect(resolveRepoPath('docs/adr/0001.md', '../x.md')).toBe('docs/x.md');
  });

  it('resolves a leading slash from the repo root', () => {
    expect(resolveRepoPath('docs/a.md', '/src/x.ts')).toBe('src/x.ts');
  });

  it('resolves from the root for a root-level source file', () => {
    expect(resolveRepoPath('README.md', 'docs/x.md')).toBe('docs/x.md');
  });

  it('stays at the root when .. climbs past it', () => {
    expect(resolveRepoPath('docs/a.md', '../../x.md')).toBe('x.md');
  });

  it('drops empty and . segments', () => {
    expect(resolveRepoPath('docs/a.md', './sub//./x.md')).toBe('docs/sub/x.md');
  });
});

describe('slugify', () => {
  it('lowercases, drops punctuation and turns spaces into hyphens', () => {
    expect(slugify('Hello, World!')).toBe('hello-world');
    expect(slugify("What's new?")).toBe('whats-new');
  });

  it('trims the ends', () => {
    expect(slugify('  Padded  ')).toBe('padded');
  });

  it('turns every space into a hyphen, so a double space gives a double hyphen', () => {
    expect(slugify('A  B')).toBe('a--b');
  });

  it('keeps hyphens, underscores, digits and non-ASCII letters', () => {
    expect(slugify('Snake_case-ok 2')).toBe('snake_case-ok-2');
    expect(slugify('Café')).toBe('café');
  });
});

describe('headingAnchors', () => {
  it('collects one anchor per heading of any level', () => {
    expect(headingAnchors('# One\n\ntext\n\n## Two words\n\n###### Six')).toEqual(
      new Set(['one', 'two-words', 'six']),
    );
  });

  it('numbers duplicates the way GitHub does', () => {
    expect(headingAnchors('# A\n## A\n### A')).toEqual(new Set(['a', 'a-1', 'a-2']));
  });

  it('reads a heading as its rendered text: link targets, code ticks and emphasis are dropped', () => {
    expect(headingAnchors('## The `foo` [bar](./x.md) *baz*')).toEqual(
      new Set(['the-foo-bar-baz']),
    );
  });

  it('ignores closing hashes', () => {
    expect(headingAnchors('## Title ##')).toEqual(new Set(['title']));
  });

  it('ignores a heading-looking line inside a fence', () => {
    expect(headingAnchors('# Real\n```\n# Not a heading\n```\n')).toEqual(new Set(['real']));
  });

  it('does not read a hash with no space after it as a heading', () => {
    expect(headingAnchors('#hashtag\ntext')).toEqual(new Set());
  });
});

describe('stripFences', () => {
  it('blanks the fence lines and what they enclose, keeping every offset', () => {
    const md = 'a\n```\nb\n```\nc';
    const out = stripFences(md);
    expect(out).toBe('a\n   \n \n   \nc');
    expect(out).toHaveLength(md.length);
  });

  it('handles tilde and indented fences', () => {
    expect(stripFences('x\n  ~~~\ny\n  ~~~\nz')).toBe('x\n     \n \n     \nz');
  });

  it('leaves a document with no fence untouched', () => {
    expect(stripFences('one\ntwo')).toBe('one\ntwo');
  });

  it('blanks to the end of the document when a fence never closes', () => {
    expect(stripFences('a\n```\nb\nc')).toBe('a\n   \n \n ');
  });
});

describe('classifyLink', () => {
  it('calls a scheme-qualified target external', () => {
    expect(classifyLink('docs/x.md', 'https://example.com/a', site)).toEqual({ kind: 'external' });
    expect(classifyLink('docs/x.md', 'mailto:user@example.com', site)).toEqual({
      kind: 'external',
    });
  });

  it('calls a bare #fragment a hash link', () => {
    expect(classifyLink('docs/x.md', '#setup', site)).toEqual({ kind: 'hash', hash: 'setup' });
  });

  it('maps a doc in the site to its page id, keeping the fragment', () => {
    expect(classifyLink('docs/x.md', './y.md', site)).toEqual({
      kind: 'page',
      path: 'docs/y.md',
      hash: '',
      id: 'documentation-y',
    });
    expect(classifyLink('docs/x.md', './y.md#a', site)).toEqual({
      kind: 'page',
      path: 'docs/y.md',
      hash: 'a',
      id: 'documentation-y',
    });
  });

  it('maps a section target to its own page and drops the fragment', () => {
    expect(classifyLink('docs/testing.md', './README.md#glossary', site)).toEqual({
      kind: 'page',
      path: 'docs/README.md',
      hash: '',
      id: 'documentation-glossary',
    });
  });

  it('falls back to the doc page when the fragment is not a section', () => {
    expect(classifyLink('docs/testing.md', './README.md#other', site)).toEqual({
      kind: 'page',
      path: 'docs/README.md',
      hash: 'other',
      id: 'documentation-readme',
    });
  });

  it('calls a path that is not a site page a repo file', () => {
    expect(classifyLink('docs/x.md', '../src/a.ts', site)).toEqual({
      kind: 'repo',
      path: 'src/a.ts',
      hash: '',
    });
    expect(classifyLink('docs/x.md', '../src/a.ts#L10', site)).toEqual({
      kind: 'repo',
      path: 'src/a.ts',
      hash: 'L10',
    });
    expect(classifyLink('docs/x.md', './unlisted.md', site)).toEqual({
      kind: 'repo',
      path: 'docs/unlisted.md',
      hash: '',
    });
  });
});

describe('findLinks', () => {
  it('returns each inline link with its label, target and span', () => {
    const md = 'See [a](./x.md) and [b](https://example.com).';
    const links = findLinks(md);
    expect(links.map((l) => [l.label, l.target])).toEqual([
      ['a', './x.md'],
      ['b', 'https://example.com'],
    ]);
    for (const l of links) {
      expect(md.slice(l.index, l.index + l.length)).toBe(`[${l.label}](${l.target})`);
    }
  });

  it('ignores links inside inline code', () => {
    expect(findLinks('`[a](./x.md)` and [b](./y.md)').map((l) => l.target)).toEqual(['./y.md']);
  });

  it('ignores links inside a fenced block', () => {
    expect(findLinks('```\n[a](./x.md)\n```\n[b](./y.md)').map((l) => l.target)).toEqual([
      './y.md',
    ]);
  });

  it('keeps an escaped bracket in the label', () => {
    expect(findLinks('[a\\]b](./x.md)').map((l) => l.label)).toEqual(['a\\]b']);
  });

  it('reads the label from the original text, not the masked text', () => {
    expect(findLinks('[`code` label](./x.md)').map((l) => l.label)).toEqual(['`code` label']);
  });

  it('does not match a target holding a space', () => {
    expect(findLinks('[a](x y)')).toEqual([]);
  });

  it('returns nothing for text with no link', () => {
    expect(findLinks('plain text')).toEqual([]);
  });
});

describe('rewriteDocLinks', () => {
  const rewrite = (md: string, from = 'docs/x.md') => rewriteDocLinks(md, from, site);

  it('turns a link to another doc into a Storybook docs URL', () => {
    expect(rewrite('[t](./y.md)')).toBe('[t](?path=/docs/documentation-y--docs)');
  });

  it('keeps the fragment on a doc link', () => {
    expect(rewrite('[t](./y.md#a)')).toBe('[t](?path=/docs/documentation-y--docs#a)');
  });

  it('sends a section link to its own page with no fragment', () => {
    expect(rewrite('[g](./README.md#glossary)')).toBe(
      '[g](?path=/docs/documentation-glossary--docs)',
    );
  });

  it('turns a repo path into a link to the repository on the branch', () => {
    expect(rewrite('[s](../src/a.ts)')).toBe(
      '[s](https://github.com/example/repo/blob/main/src/a.ts)',
    );
    expect(rewrite('[s](../src/a.ts#L3)')).toBe(
      '[s](https://github.com/example/repo/blob/main/src/a.ts#L3)',
    );
  });

  it('replaces a dead link with its label', () => {
    expect(rewrite('see [gone](./gone.md) now')).toBe('see gone now');
  });

  it('treats a link as dead only in the doc that lists it', () => {
    expect(rewrite('see [gone](./gone.md) now', 'docs/z.md')).toBe(
      'see [gone](https://github.com/example/repo/blob/main/docs/gone.md) now',
    );
  });

  it('leaves external and #hash links alone', () => {
    const md = '[e](https://example.com/a) [h](#here) [m](mailto:user@example.com)';
    expect(rewrite(md)).toBe(md);
  });

  it('leaves links inside code spans and fences alone', () => {
    const md = '`[a](./y.md)`\n\n```\n[b](./y.md)\n```\n';
    expect(rewrite(md)).toBe(md);
  });

  it('rewrites several links and keeps the text between them', () => {
    expect(rewrite('A [p](./y.md) B [q](../src/a.ts) C [r](https://example.com) D')).toBe(
      'A [p](?path=/docs/documentation-y--docs) B [q](https://github.com/example/repo/blob/main/src/a.ts) C [r](https://example.com) D',
    );
  });

  it('returns a document with no links unchanged', () => {
    expect(rewrite('# Title\n\nJust prose.\n')).toBe('# Title\n\nJust prose.\n');
  });
});

describe('dropTitle', () => {
  it('removes the leading title and the blank lines after it', () => {
    expect(dropTitle('# Title\n\nBody\n')).toBe('Body\n');
  });

  it('removes a title that follows leading blank lines', () => {
    expect(dropTitle('\n\n# Title\nBody')).toBe('Body');
  });

  it('keeps a leading ## heading', () => {
    expect(dropTitle('## Sub\nBody')).toBe('## Sub\nBody');
  });

  it('keeps a # heading that is not first', () => {
    expect(dropTitle('Intro\n\n# Title\nBody')).toBe('Intro\n\n# Title\nBody');
  });

  it('removes only the first title', () => {
    expect(dropTitle('# One\n\n# Two\nBody')).toBe('# Two\nBody');
  });
});

describe('joinCodeSpans', () => {
  it('joins a code span that wraps across a line break', () => {
    expect(joinCodeSpans('a `foo\nbar` b')).toBe('a `foo bar` b');
  });

  it('drops the indentation of the continuation line', () => {
    expect(joinCodeSpans('a `foo\n   bar` b')).toBe('a `foo bar` b');
    expect(joinCodeSpans('a `foo\n\tbar` b')).toBe('a `foo bar` b');
  });

  it('joins a span wrapped over several lines', () => {
    expect(joinCodeSpans('`a\nb\nc`')).toBe('`a b c`');
  });

  it('joins a double-backtick span', () => {
    expect(joinCodeSpans('a ``foo\nbar`` b')).toBe('a ``foo bar`` b');
  });

  it('leaves line breaks outside a span alone', () => {
    expect(joinCodeSpans('one\ntwo `x` three\nfour')).toBe('one\ntwo `x` three\nfour');
  });

  it('leaves a fenced block alone, backticks inside it included', () => {
    const md = '```\na ` b\nc\n```\nafter';
    expect(joinCodeSpans(md)).toBe(md);
  });

  it('closes an unmatched backtick at a blank line, so the next paragraph is not joined', () => {
    const md = 'a `b\n\nc d\ne';
    expect(joinCodeSpans(md)).toBe(md);
  });

  it('still joins a later span after an unmatched backtick was closed by a blank line', () => {
    expect(joinCodeSpans('a `b\n\nc `d\ne` f')).toBe('a `b\n\nc `d e` f');
  });
});
