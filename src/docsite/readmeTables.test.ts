/**
 * @module
 * Tests for the README doc tables the generator renders from the manifest.
 * Rules: docs/docs-site.md.
 */
import { describe, expect, it } from 'vitest';
import {
  TABLES_END,
  TABLES_START,
  currentReadmeTables,
  renderReadmeTables,
  spliceReadmeTables,
} from '../../.storybook/lib/readme-tables.mjs';

const manifest = {
  groups: [
    { id: 'a', title: 'Alpha' },
    { id: 'b', title: 'Beta' },
  ],
  docs: [
    { src: 'docs/one.md', group: 'a', summary: 'Doing one' },
    { src: 'SECURITY.md', group: 'a', summary: 'Reporting' },
    { src: 'docs/three-long-name.md', group: 'b', summary: 'Doing three' },
  ],
  adr: { dir: 'docs/adr', readme: { group: 'b', summary: 'Writing a decision' } },
};

describe('renderReadmeTables', () => {
  it('writes a heading and an aligned table per group, root files linked one level up', () => {
    expect(renderReadmeTables(manifest)).toBe(
      [
        '## Alpha',
        '',
        '| Doc                           | Read it when you are… |',
        '| ----------------------------- | --------------------- |',
        '| [one.md](./one.md)            | Doing one             |',
        '| [SECURITY.md](../SECURITY.md) | Reporting             |',
        '',
        '## Beta',
        '',
        '| Doc                                        | Read it when you are… |',
        '| ------------------------------------------ | --------------------- |',
        '| [three-long-name.md](./three-long-name.md) | Doing three           |',
        '| [adr/](./adr/README.md)                    | Writing a decision    |',
      ].join('\n'),
    );
  });

  it('puts the records row in its group only', () => {
    const out = renderReadmeTables({ ...manifest, adr: { dir: 'docs/adr' } });
    expect(out).not.toContain('adr/');
  });
});

describe('spliceReadmeTables', () => {
  const readme = `Intro\n\n${TABLES_START}\n\nold\n\n${TABLES_END}\n\n## Glossary\n`;

  it('replaces what sits between the markers and leaves the rest', () => {
    const next = spliceReadmeTables(readme, 'new');
    expect(currentReadmeTables(next)).toBe('new');
    expect(next.startsWith('Intro')).toBe(true);
    expect(next.endsWith('## Glossary\n')).toBe(true);
  });

  it('reports a README without markers', () => {
    expect(currentReadmeTables('# Docs')).toBeNull();
    expect(() => spliceReadmeTables('# Docs', 'x')).toThrow();
  });
});
