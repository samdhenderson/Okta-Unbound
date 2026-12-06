import { render as rtlRender } from '@testing-library/react';
import type React from 'react';
import { ThemeProvider, convert, themes } from 'storybook/theming';
import { describe, expect, it } from 'vitest';
import DocMarkdown from './DocMarkdown';
import type { Glossary } from './glossary';
import { bucketEntry, fanOutEntry, glossaryFixture } from './glossaryFixture';

/** Storybook's markdown overrides (headings, code) read its theme. */
const render = (ui: React.ReactElement) =>
  rtlRender(<ThemeProvider theme={convert(themes.light)}>{ui}</ThemeProvider>);

const glossary: Glossary = {
  ...glossaryFixture,
  entries: [bucketEntry, fanOutEntry],
  policy: { forms: { bucket: ['buckets'] } },
};

/** The text of every marked term, in document order. */
const marked = (markdown: string, page = 'documentation-page-shell'): string[] => {
  const { container } = render(
    <DocMarkdown page={page} glossary={glossary}>
      {markdown}
    </DocMarkdown>,
  );
  return [...container.querySelectorAll('[data-term]')].map((node) => node.textContent ?? '');
};

describe('DocMarkdown', () => {
  it('marks a term once per h2 section', () => {
    const md = 'A bucket and a bucket.\n\n## Next\n\nAnother bucket, and buckets.\n';
    expect(marked(md)).toEqual(['bucket', 'bucket']);
  });

  it('does not reset at an h3', () => {
    expect(marked('A bucket.\n\n### Sub\n\nA bucket.\n')).toEqual(['bucket']);
  });

  it('marks nothing in code, headings or link text', () => {
    const md = [
      '## The bucket',
      '',
      'Code `bucket`, a [bucket](https://example.com) link.',
      '',
      '```',
      'bucket',
      '```',
      '',
    ].join('\n');
    expect(marked(md)).toEqual([]);
  });

  it('marks a table body cell but not its header', () => {
    const md = '| bucket |\n| --- |\n| a bucket |\n';
    const { container } = render(
      <DocMarkdown page="documentation-page-shell" glossary={glossary}>
        {md}
      </DocMarkdown>,
    );
    expect(container.querySelector('th [data-term]')).toBeNull();
    expect(container.querySelector('td [data-term]')?.textContent).toBe('bucket');
  });

  it('matches a hyphenated term and one that wraps a line', () => {
    expect(marked('One fan-out per user.\n')).toEqual(['fan-out']);
    expect(marked('Each\nbucket\nwaits.\n')).toEqual(['bucket']);
  });

  it('does not mark a term on a page its entry cites', () => {
    expect(marked('A bucket.\n', bucketEntry.owners[0].id)).toEqual([]);
  });

  it('leaves the text around a term in place', () => {
    const { container } = render(
      <DocMarkdown page="documentation-page-shell" glossary={glossary}>
        {'Each request waits in its bucket until then.\n'}
      </DocMarkdown>,
    );
    container.querySelectorAll('[hidden]').forEach((node) => node.remove());
    expect(container.textContent).toContain('Each request waits in its bucket until then.');
  });
});
