/**
 * @module shared/rules/builder/patch
 * @description Text patches, the only way the rule builder changes a rule's source. Every edit
 * (a block edit, a lint fix, an envelope change) becomes a set of {@link TextPatch}es applied
 * to the source text.
 *
 * @remarks
 * - Bytes no patch covers never change.
 * - A patch set is applied as one edit against the original offsets, whatever order the
 *   patches arrive in. They are ordered by position, checked to be in range and pairwise
 *   disjoint, then applied right-to-left so no earlier offset moves.
 * - An overlapping or out-of-range set is refused with a typed reason. It is never clipped,
 *   reordered into meaning, or silently dropped.
 */

/** Replace `source.slice(start, end)` with `text`. `start === end` inserts. */
export type TextPatch = {
  /** First offset replaced (UTF-16 code units into the source). */
  readonly start: number;
  /** Offset just past the last character replaced; `>= start`. */
  readonly end: number;
  /** The replacement text. */
  readonly text: string;
};

/** Why a patch set was refused. A non-sensitive constant, safe to branch on. */
export type PatchRefusal = 'out-of-range' | 'overlap';

/** Outcome of {@link applyPatches}. Discriminated on `ok`. */
export type PatchResult =
  | { readonly ok: true; readonly text: string }
  | {
      readonly ok: false;
      readonly reason: PatchRefusal;
      /**
       * Indexes into the caller's patch array: the one patch out of range, or
       * the two patches that overlap (in source order).
       */
      readonly patches: readonly number[];
    };

/** Whether a patch's offsets are integers inside `[0, length]` with `start <= end`. */
function inRange(patch: TextPatch, length: number): boolean {
  return (
    Number.isInteger(patch.start) &&
    Number.isInteger(patch.end) &&
    patch.start >= 0 &&
    patch.start <= patch.end &&
    patch.end <= length
  );
}

/**
 * Whether two patches, `a` ordered at or before `b`, touch the same text.
 *
 * Ranges that merely abut (`[0,2)` then `[2,4)`) are disjoint. Two insertions
 * at one offset are an overlap: which text comes first would be a guess. An
 * insertion at a replacement's start is disjoint and lands before it.
 */
function overlaps(a: TextPatch, b: TextPatch): boolean {
  if (a.end > b.start) return true;
  return a.start === a.end && b.start === b.end && a.start === b.start;
}

/**
 * Apply a set of patches to a source text, as one edit.
 *
 * Offsets are all against `source` as given, whatever order the patches
 * arrive in. An empty set returns the source byte-for-byte.
 *
 * @param source - The text being edited.
 * @param patches - Disjoint replacements against `source`'s offsets.
 * @returns The edited text, or why the set was refused.
 */
export function applyPatches(source: string, patches: readonly TextPatch[]): PatchResult {
  for (let i = 0; i < patches.length; i++) {
    if (!inRange(patches[i], source.length)) {
      return { ok: false, reason: 'out-of-range', patches: [i] };
    }
  }
  const order = patches
    .map((_, index) => index)
    .sort((a, b) => patches[a].start - patches[b].start || patches[a].end - patches[b].end);
  for (let k = 1; k < order.length; k++) {
    if (overlaps(patches[order[k - 1]], patches[order[k]])) {
      return { ok: false, reason: 'overlap', patches: [order[k - 1], order[k]] };
    }
  }
  let text = source;
  for (let k = order.length - 1; k >= 0; k--) {
    const { start, end, text: replacement } = patches[order[k]];
    text = text.slice(0, start) + replacement + text.slice(end);
  }
  return { ok: true, text };
}
