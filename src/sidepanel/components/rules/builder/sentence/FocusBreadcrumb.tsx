/**
 * @module sidepanel/components/rules/builder/sentence/FocusBreadcrumb
 * @description The way back out of a focused group: "Whole condition › all of › any of". It
 * lists the whole condition, then each enclosing group by its mode, each a link back to that
 * level.
 *
 * @remarks
 * - The group in view is plain text, marked as the current location. It is the focus target
 *   when a view opens.
 */
import React from 'react';
import { TextLink } from '../../../shared';
import { findGroup } from '../../../../../shared/rules/builder/sentence/editKit';
import type { Sentence, SentenceGroup } from '../../../../../shared/rules/builder/sentence/types';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import { MODE_WORDS } from './sentenceCopy';
import { FOLD_TEXT } from './sentenceLabels';
import { pathKey } from './treePaths';

/** Props for {@link FocusBreadcrumb}. */
interface FocusBreadcrumbProps {
  /** The sentence. */
  sentence: Sentence;
  /** The group in view. */
  focused: NodePath;
  /** Show a group (or, with `null`, the whole condition). */
  onOpen: (path: NodePath | null) => void;
}

/** The groups from the one below the root down to `path`, outermost first. */
function trail(sentence: Sentence, path: NodePath): SentenceGroup[] {
  const groups: SentenceGroup[] = [];
  let placed = findGroup(sentence, path);
  while (placed?.parent) {
    groups.unshift(placed.item);
    placed = findGroup(sentence, placed.parent.path);
  }
  return groups;
}

const Separator: React.FC = () => (
  <span aria-hidden="true" className="text-neutral-400">
    ›
  </span>
);

/**
 * The focused view's breadcrumb.
 *
 * @param props - See {@link FocusBreadcrumbProps}.
 */
const FocusBreadcrumb: React.FC<FocusBreadcrumbProps> = ({ sentence, focused, onOpen }) => {
  const groups = trail(sentence, focused);
  const current = groups[groups.length - 1];
  return (
    <nav aria-label={FOLD_TEXT.path}>
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
        <li className="flex items-center gap-1">
          <TextLink size="sm" onClick={() => onOpen(null)}>
            {FOLD_TEXT.whole}
          </TextLink>
          <Separator />
        </li>
        {groups.slice(0, -1).map((group) => (
          <li key={pathKey(group.path)} className="flex items-center gap-1">
            <TextLink size="sm" onClick={() => onOpen(group.path)}>
              {MODE_WORDS[group.mode]}
            </TextLink>
            <Separator />
          </li>
        ))}
        {current && (
          <li
            aria-current="location"
            tabIndex={-1}
            className="rounded-sm font-semibold text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {MODE_WORDS[current.mode]}
          </li>
        )}
      </ol>
    </nav>
  );
};

export default FocusBreadcrumb;
