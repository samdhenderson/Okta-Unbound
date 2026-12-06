/**
 * @module docsite/DocMarkdown
 * @description A docs page's markdown, rendered by Storybook's `Markdown` block with the glossary's
 * terms marked in its prose: once per `h2` section, never in code, headings, links or table headers.
 * @see docs/docs-site.md
 */
import React, { useMemo } from 'react';
import { Markdown } from '@storybook/addon-docs/blocks';
import { compileMatcher, termsToMark } from '../../.storybook/lib/glossary.mjs';
import type { Glossary, GlossaryEntry } from './glossary';
import Term from './Term';

type MarkdownOptions = NonNullable<React.ComponentProps<typeof Markdown>['options']>;
type RenderRule = NonNullable<MarkdownOptions['renderRule']>;
type RuleNode = Parameters<RenderRule>[1];
type RuleState = Parameters<RenderRule>[3];

/** Props for {@link DocMarkdown}. */
export interface DocMarkdownProps {
  /** The page's site id: an entry is not marked on a page it cites. */
  page: string;
  glossary: Glossary;
  /** The page's markdown. */
  children: string;
}

/**
 * markdown-to-jsx's `RuleType` values. The bundle Storybook ships does not export
 * the enum, so the node types are named here.
 */
const RULE = {
  heading: '9',
  headingSetext: '10',
  htmlBlock: '11',
  image: '14',
  link: '15',
  refLink: '24',
  table: '25',
  text: '27',
} as const;

/** Nodes whose text is never marked. */
const UNMARKED: ReadonlySet<string> = new Set([
  RULE.heading,
  RULE.headingSetext,
  RULE.image,
  RULE.link,
  RULE.refLink,
]);
const UNMARKED_HTML = new Set([
  'a',
  'code',
  'kbd',
  'pre',
  'samp',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);

/** What one compile has seen. Keyed by its state object, which each compile makes afresh. */
interface Pass {
  seen: Set<string>;
  /** Depth inside unmarked nodes. */
  off: number;
  /** Text nodes of table header cells. */
  header: WeakSet<object>;
}

type Node = RuleNode & {
  type: string;
  text?: string;
  level?: number;
  tag?: string;
  children?: Node[];
  items?: Node[][];
  header?: Node[][];
  cells?: Node[][][];
};

/**
 * Join neighbouring text nodes. The parser cuts plain text at `-`, `:`, `_` and line
 * breaks, which would split "fan-out" or a term that wraps a line.
 */
function joinText(nodes: Node[] | undefined): void {
  if (!nodes) return;
  for (let i = nodes.length - 1; i > 0; i--) {
    const [prev, next] = [nodes[i - 1], nodes[i]];
    if (prev.type === RULE.text && next.type === RULE.text) {
      prev.text = (prev.text ?? '') + (next.text ?? '');
      nodes.splice(i, 1);
    }
  }
}

/** Every node under `nodes`, so a table header's text can be told apart. */
function collect(nodes: Node[] | undefined, into: WeakSet<object>): void {
  for (const node of nodes ?? []) {
    into.add(node);
    collect(node.children, into);
  }
}

function joinAll(node: Node): void {
  joinText(node.children);
  node.items?.forEach(joinText);
  node.header?.forEach(joinText);
  node.cells?.forEach((row) => row.forEach(joinText));
}

/** One text node's words, with each matched term wrapped in a `Term`. */
function markText(
  text: string,
  marks: { id: string; start: number; end: number; text: string }[],
  entries: Map<string, GlossaryEntry>,
  key: React.Key,
): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const mark of marks) {
    const entry = entries.get(mark.id);
    if (!entry) continue;
    if (mark.start > at) parts.push(text.slice(at, mark.start));
    parts.push(
      <Term key={mark.start} entry={entry}>
        {mark.text}
      </Term>,
    );
    at = mark.end;
  }
  parts.push(text.slice(at));
  return <React.Fragment key={key}>{parts}</React.Fragment>;
}

/** Render a doc's markdown with its glossary terms marked. */
const DocMarkdown: React.FC<DocMarkdownProps> = ({ page, glossary, children }) => {
  const options = useMemo<MarkdownOptions>(() => {
    const matcher = compileMatcher(glossary.entries, glossary.policy, page);
    const entries = new Map(glossary.entries.map((entry) => [entry.id, entry]));
    const passes = new WeakMap<RuleState, Pass>();

    const renderRule: RenderRule = (next, ruleNode, _renderChildren, state) => {
      const node = ruleNode as Node;
      let pass = passes.get(state);
      if (!pass) {
        pass = { seen: new Set(), off: 0, header: new WeakSet() };
        passes.set(state, pass);
      }

      if (node.type === RULE.text) {
        if (pass.off > 0 || pass.header.has(node) || !node.text) return next();
        const marks = termsToMark(node.text, matcher, pass.seen);
        return marks.length > 0 ? markText(node.text, marks, entries, state.key ?? 0) : next();
      }

      joinAll(node);
      if (node.type === RULE.table) {
        node.header?.forEach((cell) => collect(cell, pass.header));
        // A table too wide for the page scrolls inside this box (`.storybook/docs.css`).
        return (
          <div key={state.key} className="doc-table-scroll">
            {next()}
          </div>
        );
      }
      if (node.type === RULE.heading && (node.level ?? 1) <= 2) pass.seen = new Set();
      const off =
        UNMARKED.has(node.type) ||
        (node.type === RULE.htmlBlock && UNMARKED_HTML.has((node.tag ?? '').toLowerCase()));
      if (!off) return next();
      pass.off++;
      try {
        return next();
      } finally {
        pass.off--;
      }
    };
    return { renderRule };
  }, [glossary, page]);

  return <Markdown options={options}>{children}</Markdown>;
};

export default DocMarkdown;
