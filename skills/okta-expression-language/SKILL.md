---
name: okta-expression-language
description: >-
  Write, review, debug or explain Okta Expression Language on any surface that
  runs it: group rule conditions, profile mappings, username formats, SAML and
  OIDC claims, authorization server claims, and Identity Engine policy
  expressions. Covers the Classic vs Identity Engine dialects, the function
  catalog with per-surface availability, null, empty and case semantics, and the
  contradictions in Okta's own docs. Use whenever an Okta expression is involved,
  even unnamed: a group rule matching too many people, mapping an attribute from
  an HR source, a groups or role claim, a custom policy expression, functions like
  isMemberOfGroupName or String.substringBefore, or this repo's rule evaluator
  (src/shared/ruleEvaluator.ts). Not for which API endpoint to call or group rule
  lifecycle via the API (use okta-api).
metadata:
  version: "1.0.0"
---

# Okta Expression Language

## Scope and stance

Okta EL is one name for two dialects spread over a dozen surfaces, each binding
different context objects and allowing different functions. Most wrong expressions
are not syntax errors — they are a correct expression on the wrong surface, in the
wrong dialect, or relying on behaviour Okta never documented.

This skill answers from Okta's own documentation and cites it. Where the docs are
silent or contradict themselves, it says so and names the test that settles the
question. That follows the house rule in `docs/claims.md`: **assert or withhold —
never hedge.** "This probably works" is not an acceptable answer; "Okta's reference
doesn't document this; Token Preview on client X will show it" is.

Evidence tags used throughout the references:

| Tag | Means |
| --- | --- |
| `[docs]` | Stated by developer.okta.com or help.okta.com (source in the file's Sources list) |
| `[spec]` | Stated by Okta's management OpenAPI spec |
| `[kb]` | Stated by a support.okta.com article — official, paraphrased |
| `[undocumented]` | Searched; no official statement either way. Test before asserting |
| `[verified: src/…]` | Checked against this repo's code |

Research date for every reference: **2026-10-05**.

## Standing rules

1. **Name the surface before writing anything.** The surface fixes the dialect, the
   bindings, the allowed functions, and the return type. Ask if it is ambiguous —
   "a groups claim" could be any of three configurations.
2. **Never put Classic syntax on an OIE surface, or the reverse.** App sign-in policy
   rules and the new app claims take OIE EL (`user.profile.x`, `.toLowerCase()`,
   `&&`). Group rules, mappings, legacy app claims, and authorization-server claims
   take Classic EL (`user.x`, `String.toLowerCase(x)`, `AND`) — **even in an
   Identity Engine org**.
3. **Only use functions the reference lists for that surface.** An undocumented
   function is unavailable until a test in the org shows otherwise. Check
   `references/functions.md` §1.
4. **Reference groups by id when access depends on it.** Name functions match every
   group source and change meaning when a group is renamed.
5. **Guard null and empty separately.** Never-populated is `null`; cleared is `""`.
6. **Parenthesise every mix of AND and OR.** Okta documents no operator precedence,
   and Okta's own examples disagree on it.
7. **Normalise case explicitly** unless the surface documents its case behaviour.
8. **Every expression ships with its verification step** — the preview tool for
   that surface (table below). An expression the user hasn't previewed isn't done.

## The decision procedure

Run this for every expression you write, review, or explain:

1. **Surface** — which field will hold it? (table below)
2. **Dialect** — Classic or OIE, from the surface.
3. **Bindings** — which context objects are in scope there (`user`, `appuser`,
   `idpuser`, `app`, `access`, `security`, `device`, …). Anything else is an error
   or a silent null.
4. **Functions** — allowed on this surface? (`functions.md` §1)
5. **Return type** — Boolean for rules, policy conditions, and ternary conditions; a
   String for IdP routing; the target attribute's type for mappings; a value or
   array for claims.
6. **Edge cases** — null vs `""`, case, multi-source group names, arrays, the
   100-group limit, stale values (mappings and manager functions don't re-fire on
   every change).
7. **Undocumented dependencies** — does the answer lean on anything tagged
   `[undocumented]` or a documented contradiction? Say so, and name the test.
8. **Verify** — give the exact preview step.

## Surfaces at a glance

| Surface | Field | Dialect | Key bindings | Returns | Verify with |
| --- | --- | --- | --- | --- | --- |
| Group rule | `conditions.expression.value` | Classic | `user.*`, `getInternalProperty`, `isMemberOf*` | Boolean | Rule **Preview** (pick a user) |
| Profile mapping App → Okta | Profile Editor / `/api/v1/mappings` | Classic | `appuser` / `appUser`, `source`, `<app>.*` | target attr type | Mapping **Preview** |
| Profile mapping Okta → App | same | Classic | `user`, `source`, `<app>.*` | target attr type | Mapping **Preview** |
| App username format | Sign On / `credentials.userNameTemplate` | Classic, `${…}` template | `source.*` | String | Assign a test user |
| IdP username transform | IdP settings / `policy.subject.userNameTemplate` | Classic | `idpuser.*` only | String | Test with `appuser`, then swap |
| SAML attribute statement (legacy) | `settings.signOn.attributeStatements` | Classic | `user`, `appuser`, `org`, `session.amr` | value(s) | Test sign-in, inspect assertion |
| SAML group statement (legacy) | same, `type: GROUP` | filter, not EL | group names | — | Test sign-in |
| OIDC groups claim, org AS | App → Sign On → Groups claim | Classic | `Groups.*`, `getFilteredGroups`, `user.getGroups` | array | Real token, Authorization Code |
| Custom AS claim | `/api/v1/authorizationServers/{id}/claims` | Classic | `user`, `appuser`, `app.id/clientId/profile`, `access.scope` | value / array | **Token Preview** |
| New app claims (federated) | `/api/v1/apps/{id}/federated-claims` | **OIE** | `user.profile`, `user.getGroups`, `device.profile`, `appuser.entitlements`, `session` | value / array | Test sign-in |
| App sign-in policy rule | `conditions.elCondition.condition` | **OIE** | `user`, `security`, `device`, `session` | Boolean | Test sign-in; System Log `policy.evaluate_sign_on` |
| Account management policy rule | same | **OIE** | `accessRequest`, `device` | Boolean | Test enroll / recover |
| IdP routing rule | `matchCriteria[].providerExpression` | **OIE** | `login.identifier` (EA) | **String** | Test sign-in |

Policies with **no** EL field: global session, authenticator enrollment, profile
enrollment, device assurance, authorization-server access policy rules.

## What a good answer contains

When **writing** an expression, deliver:

1. The expression, ready to paste.
2. Where it goes — surface, UI path or API field — and its dialect.
3. The attributes it assumes exist, with types (`user.costCenter`, string).
4. The verification step for that surface.
5. The traps that apply (over-matching names, null vs empty, staleness, limits),
   plus any `[undocumented]` behaviour it relies on, with the source.

When **reading or debugging** one: say what it means in plain language, who it
matches that the author probably didn't intend (cross-source names, `STARTS_WITH`
defaults, case, null users), and whether it's even valid on its surface.

## Routing

Read only the matching row(s).

| If the task is… | Read |
| --- | --- |
| Syntax, operators, literals, null / empty / case rules, Classic vs OIE | `references/syntax-and-semantics.md` |
| Whether a function exists, its signature, or where it's allowed | `references/functions.md` |
| Writing, reviewing, or debugging a group rule condition | `references/group-rules.md` |
| A rule over-matching, under-matching, or `INVALID` | `references/group-rules.md` |
| Rule lifecycle, blast radius, `removeUsers`, the Group Rules API | the `okta-api` skill → `references/groups-and-rules.md` |
| Attribute mapping in any direction, username formats, IdP username transforms | `references/profile-mappings.md` |
| AD or Workday attribute expressions, manager lookups | `references/profile-mappings.md` |
| SAML attribute or group statements, OIDC groups claim, custom AS claims, federated claims | `references/claims-and-tokens.md` |
| A claim missing from a token, or a token request failing | `references/claims-and-tokens.md` §9 |
| App sign-in policy custom expressions, device / risk / behaviour conditions | `references/identity-engine-policies.md` |
| Account management policy, IdP routing, password blocked words, OIG expressions | `references/identity-engine-policies.md` |
| A multi-surface build (mapping → rule, groups → role claim, tiered policy) | **`recipes.md` first**, then the files it cites |
| Changing `src/shared/ruleEvaluator.ts`, `safeRegex`, or rule explanation surfaces | `references/unbound-evaluator.md` |
| A topic this skill doesn't carry | `references/doc-sources.md`, then fetch the URL |

## Keeping this skill true

- Every fact carries its tag. A claim that loses its source becomes
  `[undocumented]`; it never becomes an unqualified statement.
- When Okta changes a page, re-fetch from the raw GitHub markdown (see
  `references/doc-sources.md` → Fetching notes) and update the research date above.
- Check every repo path this skill cites. `npm run lint:cited-paths` reads only
  tracked docs, never this skill, so run, from a checkout of the `agents` branch:

  ```
  node checks/run.mjs --main <path to a main checkout>   # on the agents branch
  ```

## Additional resources

- `recipes.md` — ten end-to-end builds across surfaces, each with expressions in
  order, a verification step, and traps.
- `references/syntax-and-semantics.md` — the two dialects, bindings per surface,
  literals, operators, null / type / case rules, what the docs don't say.
- `references/functions.md` — the complete Classic catalog, a per-surface
  availability matrix, and Classic → OIE equivalents.
- `references/group-rules.md` — rule conditions: limits, allowed grammar, membership
  tests, the mapping workaround, evaluation timing, design rules.
- `references/profile-mappings.md` — mapping directions and bindings, push modes,
  types and enums, sourcing, username formats, AD / Workday / IdP specifics.
- `references/claims-and-tokens.md` — the three claim surfaces, groups functions,
  limits, failure behaviour, debugging order.
- `references/identity-engine-policies.md` — OIE grammar and contexts, every policy
  that takes EL, and those that don't.
- `references/unbound-evaluator.md` — what this repo's evaluator computes and
  refuses, its ADRs, and how it differs from Okta's docs.
- `references/doc-sources.md` — topic → official URL, plus how to fetch Okta's docs
  reliably.
