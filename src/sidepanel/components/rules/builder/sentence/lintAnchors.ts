/**
 * @module sidepanel/components/rules/builder/sentence/lintAnchors
 * @description Which row each lint finding belongs under.
 *
 * @remarks
 * - A finding whose span falls inside a row's text is shown under that row: the innermost
 *   row that holds it. One about the whole rule, or whose span no row holds, stays in the
 *   list below the editor.
 * - Findings point into the text they were linted from, so that text is read afresh here.
 *   A row is matched to the current reading by its path. While the lint trails the text by
 *   its debounce, the fix waits (`RuleLint.current`).
 */
import { createDoc } from '../../../../../shared/rules/builder/document';
import type { Finding } from '../../../../../shared/rules/builder/lint';
import { allPlaced } from '../../../../../shared/rules/builder/sentence/editKit';
import { projectSentence } from '../../../../../shared/rules/builder/sentence/project';
import { projectTree } from '../../../../../shared/rules/builder/tree/project';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { AttributeTypeLookup } from '../../../../../shared/rules/builder/tree/types';
import type { Surface } from '../../../../../shared/rules/dialect/catalog';
import { pathKey } from './treePaths';

/** Findings split by where they show. */
export interface AnchoredFindings {
  /** Findings under a row, by the row's {@link pathKey}. */
  readonly byRow: ReadonlyMap<string, readonly Finding[]>;
  /** Findings no row holds, for the list below the editor. */
  readonly unanchored: readonly Finding[];
}

/** No findings anywhere. */
export const NO_FINDINGS: AnchoredFindings = { byRow: new Map(), unanchored: [] };

/**
 * Split findings between the rows that hold them and the list.
 *
 * @param findings - The lint's findings.
 * @param lintedSource - The text they were linted from. **Untrusted.**
 * @param surface - The surface.
 * @param schema - The schema's types, as the editor reads with.
 * @returns The split.
 */
export function anchorFindings(
  findings: readonly Finding[],
  lintedSource: string,
  surface: Surface,
  schema?: AttributeTypeLookup,
): AnchoredFindings {
  if (findings.length === 0) return NO_FINDINGS;
  const tree = projectTree(createDoc(lintedSource), surface, schema);
  const sentence = projectSentence(tree, lintedSource, surface);
  const rows = allPlaced(sentence).flatMap(({ item, parent }) => {
    if (!parent || item.kind === 'group') return [];
    const node = nodeAt(tree, item.path);
    return node ? [{ path: item.path, span: node.span }] : [];
  });
  const byRow = new Map<string, Finding[]>();
  const unanchored: Finding[] = [];
  for (const finding of findings) {
    const { span } = finding;
    const holders = span
      ? rows.filter((row) => row.span[0] <= span[0] && span[1] <= row.span[1])
      : [];
    if (holders.length === 0) {
      unanchored.push(finding);
      continue;
    }
    const innermost = holders.reduce((a, b) =>
      b.span[1] - b.span[0] < a.span[1] - a.span[0] ? b : a,
    );
    const key = pathKey(innermost.path);
    byRow.set(key, [...(byRow.get(key) ?? []), finding]);
  }
  return { byRow, unanchored };
}
