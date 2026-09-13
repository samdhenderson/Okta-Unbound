/**
 * @module shared/utils/oktaId
 * @description Classifies an Okta entity id by its prefix, for surfaces that
 * resolve a pasted id rather than searching for a name.
 *
 * Deciding what kind of thing an id refers to happens locally, with no request,
 * so a pasted id goes straight to its entity instead of running a name search
 * that cannot match it. Mapping a kind to a *destination tab* is side-panel
 * knowledge and lives in `sidepanel/components/home/jumpDestinations.ts`;
 * `src/shared/` must not import `src/sidepanel/`.
 *
 * **Policies and authorization servers are not recognised.** Okta issues policy
 * ids under several prefixes and `OktaAdminTarget` has no `policy` member, so
 * there is nowhere correct to send the reader. An unrecognised candidate is
 * `null`, never a guess: the caller searches by name instead, which costs one
 * request and is always safe.
 */

/** The entity kinds this app can identify from an id prefix alone. */
export type OktaIdKind = 'group' | 'user' | 'app' | 'rule';

/**
 * Prefix → entity kind, for the kinds this app can actually navigate to.
 *
 * Every prefix is three characters, which {@link OKTA_ID_BODY_LENGTH} depends
 * on. A literal map rather than derived from
 * {@link module:shared/utils/redact}'s table: that one exists to *hide* ids and
 * covers kinds this app cannot browse, while this one exists to *reach* them
 * and covers `0pr` group rules, which redaction does not. `oktaId.test.ts` pins
 * the overlap so the two cannot drift apart silently.
 */
const ID_PREFIX_KINDS: ReadonlyMap<string, OktaIdKind> = new Map([
  ['00g', 'group' as const],
  ['00u', 'user' as const],
  ['0oa', 'app' as const],
  ['0pr', 'rule' as const],
]);

/** Length of every prefix in {@link ID_PREFIX_KINDS}. */
const OKTA_ID_PREFIX_LENGTH = 3;

/**
 * Characters following the prefix in a generated Okta id: seventeen, for a
 * total length of twenty, matching {@link module:shared/utils/redact}'s
 * `KNOWN_ID_RE`.
 */
const OKTA_ID_BODY_LENGTH = 17;

/** A well-formed id: a known prefix followed by exactly 17 alphanumerics. */
const OKTA_ID_RE = new RegExp(
  `^(${[...ID_PREFIX_KINDS.keys()].join('|')})[A-Za-z0-9]{${OKTA_ID_BODY_LENGTH}}$`,
);

/**
 * Classify a candidate string as an Okta entity id.
 *
 * Surrounding whitespace is trimmed, since ids usually arrive pasted. Nothing
 * else is normalised: Okta ids are case-sensitive, so lowercasing one produces
 * a plausible id that does not exist.
 *
 * @returns The entity kind, or `null` when the input is not a well-formed id of
 * a kind this app can reach. `null` is the signal to search by name instead.
 *
 * @example
 * ```ts
 * oktaIdKind('00gFAKE0000000000001');   // 'group'
 * oktaIdKind('  0prFAKE0000000000001'); // 'rule'   (pasted with whitespace)
 * oktaIdKind('00pFAKE0000000000001');   // null     (policy — no destination)
 * oktaIdKind('00gTOOSHORT');            // null     (right prefix, wrong shape)
 * oktaIdKind('ada@example.com');        // null     (search this instead)
 * ```
 */
export function oktaIdKind(candidate: string): OktaIdKind | null {
  const trimmed = candidate.trim();
  if (!OKTA_ID_RE.test(trimmed)) return null;
  return ID_PREFIX_KINDS.get(trimmed.slice(0, OKTA_ID_PREFIX_LENGTH)) ?? null;
}
