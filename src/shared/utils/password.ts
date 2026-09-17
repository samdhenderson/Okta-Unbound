/**
 * @module shared/utils/password
 * @description Generate a password an admin can hand over without inventing one.
 *
 * Break-glass is exactly the moment a person reaches for a password they can
 * remember, which is the one they should not use. This exists so the affordance
 * next to the field is "generate", not "think of something".
 *
 * Two properties matter and both are deliberate:
 *
 * - **`crypto.getRandomValues`, never `Math.random`.** The latter is seeded,
 *   predictable, and not a source of secrets. MV3 gives us Web Crypto in every
 *   context this runs in.
 * - **Rejection sampling, never modulo.** `byte % alphabet.length` biases toward
 *   the first `256 % length` characters. The bias is small and the reason to
 *   avoid it is that nobody auditing this later should have to work out whether
 *   it mattered.
 *
 * Nothing here logs, and the returned value is the caller's to hold briefly and
 * drop — see `hooks/useOktaApi/passwordOperations` for the handling rules.
 */

/**
 * Character classes, kept separate so one of each can be guaranteed.
 *
 * Deliberately excludes the characters a person misreads when reading a password
 * aloud or copying it off a screen — `O`/`0`, `l`/`1`/`I` — because that is the
 * situation this value is generated for.
 */
const CLASSES = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnopqrstuvwxyz',
  '23456789',
  '!@#$%^&*-_=+',
] as const;

/** Every class joined, for the positions that are not class-pinned. */
const ALPHABET = CLASSES.join('');

/** Shortest value this will produce: one character per class, plus room to spare. */
export const MIN_GENERATED_LENGTH = 12;

/** What the generate affordance produces when nobody says otherwise. */
export const DEFAULT_GENERATED_LENGTH = 20;

/**
 * Draw one character from `alphabet` uniformly.
 *
 * @param alphabet - The characters to choose between.
 * @returns One character, with no modulo bias.
 */
function pick(alphabet: string): string {
  // The largest multiple of `alphabet.length` that fits in a byte. Bytes at or
  // above it are redrawn rather than folded, which is what would bias the result.
  const ceiling = Math.floor(256 / alphabet.length) * alphabet.length;
  const buffer = new Uint8Array(1);

  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < ceiling) return alphabet[buffer[0] % alphabet.length];
  }
}

/**
 * Generate a password containing at least one character from each class.
 *
 * @param length - How many characters. Clamped up to {@link MIN_GENERATED_LENGTH}.
 * @returns The generated value. Never logged, never stored by this module.
 * @remarks An org's password policy is still the authority — a generated value
 * can be refused, and Okta's rejection message names the rule it broke.
 * @example
 * ```ts
 * const value = generatePassword();       // 20 characters, all four classes
 * ```
 */
export function generatePassword(length: number = DEFAULT_GENERATED_LENGTH): string {
  const size = Math.max(length, MIN_GENERATED_LENGTH);

  // One guaranteed character per class, then fill, then shuffle — otherwise the
  // class-pinned characters always sit in the same four positions.
  const chars = CLASSES.map((klass) => pick(klass));
  while (chars.length < size) chars.push(pick(ALPHABET));

  // Fisher-Yates, drawing each swap index the same unbiased way.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const ceiling = Math.floor(256 / (i + 1)) * (i + 1);
    const buffer = new Uint8Array(1);
    do {
      crypto.getRandomValues(buffer);
    } while (buffer[0] >= ceiling);
    const j = buffer[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}
