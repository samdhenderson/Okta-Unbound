/**
 * @module sidepanel/components/rules/builder/sentence/sentenceTestKit
 * @description Helpers for the sentence editor's unit tests: read text as a
 * sentence on a surface, and stand in for the editor's verbs.
 */
import { vi } from 'vitest';
import { createDoc } from '../../../../../shared/rules/builder/document';
import { projectSentence } from '../../../../../shared/rules/builder/sentence/project';
import type { Sentence } from '../../../../../shared/rules/builder/sentence/types';
import { projectTree } from '../../../../../shared/rules/builder/tree/project';
import type { Surface } from '../../../../../shared/rules/dialect/catalog';
import type { SentenceActions } from './sentenceActions';

/** The sentence `source` reads as. */
export function sentenceOf(source: string, surface: Surface = 'groupRule'): Sentence {
  const tree = projectTree(createDoc(source), surface);
  return projectSentence(tree, source, surface);
}

/** Verbs that do nothing but record how they were called. */
export function fakeActions(): SentenceActions {
  return new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => (target[key] ??= vi.fn()),
  }) as unknown as SentenceActions;
}
