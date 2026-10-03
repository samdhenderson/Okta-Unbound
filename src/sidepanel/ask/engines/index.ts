/**
 * @module sidepanel/ask/engines
 * @description The verbs this build can actually run, and their engines.
 *
 * A verb with no engine here is **omitted** from the card — never shown as a
 * pill that does nothing — and so is any follow-up chip or history row that
 * would land on it. Each verb joins this map in the change that ships it.
 */
import { VERB_ORDER, type VerbId } from '../grammar';
import { runAccess } from './access';
import { runBuild } from './build';
import { runCompare } from './compare';
import { runCompose } from './compose';
import { runFind } from './find';
import type { AskEngine } from './types';

/** Every verb with a wired engine. */
export const ASK_ENGINES: Readonly<Partial<Record<VerbId, AskEngine>>> = {
  compare: runCompare,
  access: runAccess,
  compose: runCompose,
  find: runFind,
  build: runBuild,
};

/** The runnable verbs, in strip order. */
export const RUNNABLE_VERBS: readonly VerbId[] = VERB_ORDER.filter((verb) => verb in ASK_ENGINES);

/** Whether a verb can be run in this build. */
export const isRunnable = (verb: VerbId): boolean => verb in ASK_ENGINES;
