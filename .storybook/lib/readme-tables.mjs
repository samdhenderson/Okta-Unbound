/**
 * The per-group doc tables in `docs/README.md`, rendered from the manifest and
 * spliced between marker comments. Pure: no Node or DOM imports.
 * Rules: docs/docs-site.md.
 */

export const TABLES_START =
  '<!-- doc-tables:start. Generated from docs/site.manifest.json: edit the manifest, then run `node .storybook/scripts/gen-doc-pages.mjs --write-readme`. -->';
export const TABLES_END = '<!-- doc-tables:end -->';

const HEADER = ['Doc', 'Read it when you are…'];

/** A table in the shape Prettier writes: every column padded to its widest cell. */
function table(rows) {
  const all = [HEADER, ...rows];
  const widths = HEADER.map((_, col) => Math.max(...all.map((r) => [...r[col]].length)));
  const line = (cells) =>
    `| ${cells.map((cell, col) => cell + ' '.repeat(widths[col] - [...cell].length)).join(' | ')} |`;
  return [
    line(HEADER),
    `| ${widths.map((w) => '-'.repeat(w)).join(' | ')} |`,
    ...rows.map(line),
  ].join('\n');
}

/** A row's link: a `docs/` file is a sibling of the README, a root file is one level up. */
function rowLink(src) {
  const file = src.split('/').pop();
  return `[${file}](${src.startsWith('docs/') ? `./${file}` : `../${file}`})`;
}

/** One `## group` heading and table for each manifest group, in sidebar order. */
export function renderReadmeTables(manifest) {
  const extra = manifest.adr.readme;
  return manifest.groups
    .map((group) => {
      const rows = manifest.docs
        .filter((doc) => doc.group === group.id)
        .map((doc) => [rowLink(doc.src), doc.summary]);
      if (extra?.group === group.id) {
        rows.push([
          `[adr/](./${manifest.adr.dir.replace(/^docs\//, '')}/README.md)`,
          extra.summary,
        ]);
      }
      return `## ${group.title}\n\n${table(rows)}`;
    })
    .join('\n\n');
}

/** The text between the markers, or `null` when the README has no markers. */
export function currentReadmeTables(readme) {
  const start = readme.indexOf(TABLES_START);
  const end = readme.indexOf(TABLES_END);
  if (start === -1 || end === -1 || end < start) return null;
  return readme.slice(start + TABLES_START.length, end).trim();
}

/** `readme` with the text between the markers replaced by `tables`. */
export function spliceReadmeTables(readme, tables) {
  if (currentReadmeTables(readme) === null) throw new Error('docs/README.md has no table markers');
  const start = readme.indexOf(TABLES_START) + TABLES_START.length;
  const end = readme.indexOf(TABLES_END);
  return `${readme.slice(0, start)}\n\n${tables}\n\n${readme.slice(end)}`;
}
