/**
 * @module sidepanel/components/rules/builder/sentence/sentenceContext
 * @description What every part of the sentence editor reads: the editing state and its verbs,
 * the surface, the attributes the pickers list, the group search and names, the drag, the lint
 * findings anchored to rows, and the focused view.
 *
 * @remarks
 * - Groups render rows and rows render groups, so the editor root supplies the renderer for a
 *   group standing as a row ({@link SentenceContextValue.renderGroup}). The modules never
 *   import each other in a cycle, and each is testable under a provider.
 *
 * @see docs/rule-builder.md
 */
import { createContext, useContext, type ReactNode } from 'react';
import type { GroupNameResolver } from '../../../shared';
import type { Finding } from '../../../../../shared/rules/builder/lint';
import type { OfferContext } from '../../../../../shared/rules/builder/sentence/availability';
import type { Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import type { SentenceGroup } from '../../../../../shared/rules/builder/sentence/types';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import type { GroupHit } from '../../RuleTargetPicker';
import type { AttributeChoice } from './attributeChoices';
import type { AnchoredFindings } from './lintAnchors';
import type { SentenceActions } from './sentenceActions';
import type { SentenceDrag } from './useSentenceDrag';
import type { SentenceEditing } from './useSentenceEditing';

/** The lint, as the rows show it. */
export interface RowLint {
  /** Findings by row, and the rest. */
  readonly anchored: AnchoredFindings;
  /** Whether the findings are for the current text; fixes wait until they are. */
  readonly current: boolean;
  /** Apply a finding's fix. */
  readonly onFix: (finding: Finding) => void;
  /** Names a group id a finding mentions. */
  readonly resolveGroupName?: GroupNameResolver;
}

/** What the editor's parts share. */
export interface SentenceContextValue {
  readonly editing: SentenceEditing;
  readonly actions: SentenceActions;
  /** The surface and facts, for what is offered. */
  readonly offer: OfferContext;
  /** The attributes the pickers list. */
  readonly choices: readonly AttributeChoice[];
  /** Names a group id; `undefined` means no name is loaded for it here. */
  readonly resolveGroupName: GroupNameResolver;
  /** The org's group search. Omitted, no group is added by picking. */
  readonly searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** Record a group's name as the search returned it. */
  readonly rememberGroup: (id: string, name: string) => void;
  readonly drag: SentenceDrag;
  readonly lint?: RowLint;
  /** The group the focused view shows, or `undefined` for the whole sentence. */
  readonly top?: NodePath;
  /** Open a folded group as the focused view. */
  readonly openGroup: (path: NodePath) => void;
  /**
   * Render a group standing as a row, at its depth (the root's rows are at
   * 1); one past the indent limit renders folded.
   */
  readonly renderGroup: (
    placed: Placed & { readonly item: SentenceGroup },
    depth: number,
  ) => ReactNode;
  /** `id` of the paragraph explaining the rows' keyboard contract. */
  readonly helpId: string;
}

/** The editor's context. `null` outside an editor. */
export const SentenceContext = createContext<SentenceContextValue | null>(null);

/**
 * The editor's shared wiring.
 *
 * @returns The context value.
 * @throws When used outside a `SentenceEditor`.
 */
export function useSentence(): SentenceContextValue {
  const value = useContext(SentenceContext);
  if (!value) throw new Error('useSentence must be used inside a SentenceEditor');
  return value;
}
