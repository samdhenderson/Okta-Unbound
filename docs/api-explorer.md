# API Explorer

**Status: flagged off.** `FEATURE_FLAGS.explorer` (a code switch that turns a feature on or off) in `src/sidepanel/featureFlags.ts` is `false`,
so the section has no tab, no ⌘K entry and no persisted-tab restore, and its SAML pane sits
behind a second flag, `samlTracer`, also `false`. The code is in the tree and tested.

The Explorer is a section reached from the launchpad (the full-width menu the Menu button or ⌘K opens), in its spine, the vertical column of sections. It sends one
same-origin Okta `GET` and shows the response three ways (Shape, Redacted, Raw). This doc covers
two things the code does not make obvious: **the catalog the path field suggests from**, and
**how a `{hole}` in a path gets filled**. A hole is a `{name}` placeholder in an API path template, such as `{groupId}`.
Unfamiliar word? See the [glossary](./README.md#glossary).

Everything it sends goes through the ordinary path: `useOktaApi.makeApiRequest`, the scheduler
(the background's rate limiter), and the guards in the content script (the code Chrome injects into the Okta page). The Explorer adds no message action and no transport of its own.

## The catalog

`src/sidepanel/apiCatalog/` is data about the Okta API. It has no React, no request code and no
component imports.

| File              | Holds                                                             |
| ----------------- | ----------------------------------------------------------------- |
| `types.ts`        | `CatalogEndpoint`, `CatalogParam`, `ParamScope`                   |
| `groups.ts`       | The browse headings, as a closed ordered set                      |
| `endpoints/*.ts`  | One file per Okta family, default-exporting its endpoints         |
| `params/*.ts`     | The parameter library, each entry scoped to the endpoints it fits |
| `registry.ts`     | Assembles both by `import.meta.glob`, sorted deterministically    |
| `resolve.ts`      | `resolveParams(endpointId)`, the only place scope is worked out   |
| `pathTemplate.ts` | Holes, hole kinds, and matching a typed path to a template        |
| `suggest.ts`      | The pure suggester: `(value, caret, candidates) => Suggestion`    |

Adding an endpoint is adding a row to a file, and adding a family is adding a file. Duplicate
ids throw at module load.

- **Scope lives on the parameter, not on the endpoint.** `limit` and `after` apply to every
  collection, so they are written once. Per-endpoint corrections ride on the endpoint as
  `paramOverrides`: `limit` is 200 generally, **1000** on a group's members, and **100 with a
  1000 maximum** on the System Log.
- **No risk or provenance field.** A stored `source: 'undocumented'` invites a badge, and the
  app cannot stand behind that badge for an arbitrary org. Where an entry came from is in the
  owning file's module JSDoc.
- **The references are the source.** Every file names the part of Okta's public API
  reference it was transcribed from, and a change to that reference updates the matching catalog
  file in the same commit. Nothing parses the reference at build time: the catalog is plain data
  in the bundle.

## The field

`explorer/PathCombobox` renders it and `apiCatalog/suggest` decides what it says. The parsing is
pure, so a caret (the text cursor) in the middle of a parameter name or a query string the reader moved back into
is a function call in a test. The caret and the first `?` pick the region:

| Caret                                     | Mode          | Offers                                             |
| ----------------------------------------- | ------------- | -------------------------------------------------- |
| At or before the `?`                      | `path`        | Endpoints, under their browse headings             |
| In a segment that a template calls a hole | `hole`        | Ids for that hole (see below)                      |
| After the `?`, before a segment's `=`     | `param-name`  | That endpoint's parameters                         |
| After that `=`                            | `param-value` | Enum values, or the endpoint's default and maximum |

A path still being completed is a path, not a hole. `/api/v1/groups/rules` matches the
`{groupId}` template as surely as an id does, so the tie is broken by asking whether any catalog
path still starts with what has been typed. A literal `{token}` is exempt.

**The field uses combobox ARIA, not roving focus.** A combobox is a text field with a suggestion list, ARIA is the set of accessibility attributes screen readers read, and roving focus would move keyboard focus from row to row. Accepting a row edits the text and the
reader keeps typing, and the suggester's whole input is `selectionStart`, so focus never leaves
the field. The active row is pointed at with `aria-activedescendant`, options are
non-interactive `<li>`, and headings are `<li role="presentation">` inside the listbox so the
rows stay one flat array. `docs/components.md` records the rule.

## Filling a hole

`useHoleCandidates` (`src/sidepanel/hooks/useHoleCandidates.ts`) answers "which ids could go
here" from the cheapest source that has one:

1. **The tab you have open.** Zero requests. `App` detects it and passes it to the Explorer as
   `tabEntity`.
2. **The org snapshot** (the background's saved copy of the org). Zero requests. Groups, rules and apps only.
3. **A name search.** One request, debounced (sent after typing pauses), past two characters. Users are not indexed, so a
   user hole always costs a call.

The selection basket (what you have ticked) is not a source: it gathers entities to act on together, and the Explorer
is one request against one id.

An empty list means nothing was found. It never claims the org has no such group, because a
snapshot collection whose walk (its read through every page) never finished matches only what it has
([claims.md](./claims.md)).

## Validating what goes in a path

`oktaIdKind()` (`shared/utils/oktaId.ts`) affirms that a value is a recognised Okta id. It is
the wrong gate here (a gate is a check that decides whether something may happen), because `me`, a login and a policy id are legitimate path values it does
not claim. The gate is `shared/utils/apiPath.ts`, which asks about harm:

- `isSafePathSegment(value)` refuses anything that could end the segment and start something
  else (`/ ? # % \`), whitespace, control characters, `.` and `..`, the empty string, and
  anything over 256 characters.
- `substitutePathHoles(template, values)` fills every hole, `encodeURIComponent`s each accepted
  value, and returns a reason code (`unfilled` or `unsafe`) naming the token that refused. An
  unfilled hole is an error, because a path with a hole silently removed addresses a different
  resource.
- `isNormalizedPath(endpoint)` requires the path to survive a parse unchanged. It runs in the
  **content script**, in front of every Okta call the extension makes, because the fetched URL
  is built by concatenation and `/api/v1/../admin/users` is same-origin. Only the path is
  normalised, since `search` and `filter` expressions carry spaces and quotes. See
  `docs/security.md` § 5.

## The SAML pane

The pane decodes a `SAMLResponse` and says what it claims. It reports and does not diagnose: a
signature is present or absent, never valid, because verifying one needs the IdP's (identity provider's) certificate,
and a fact the assertion omits renders as absent ([claims.md](./claims.md)). Refusals are
reason codes (`not-base64`, `not-saml`, and others) with the copy held in the component.

A decoded assertion (the statement the identity provider makes about the user) is a bearer credential (whoever holds it can use it) inside its validity window and PII throughout. It
lives in component state only: not `chrome.storage`, not IndexedDB, not the logger, not the
audit trail. Clearing the field drops it, and so does leaving the tab.

**Paste** is the ordinary route: the base64 field copied out of the network tab. Decoding is
pure and local (`sidepanel/saml/decodeSaml.ts`), with a real XML parser and bounded input, and
every value goes through React's escaping.

**Fetch by app** picks an app from the org snapshot and follows its sign-on link, in two
requests of two kinds (`useOktaApi/samlOperations.ts`):

1. `GET /api/v1/apps/{appId}` through `makeApiRequest` finds `_links.appLinks[].href`.
2. That link goes through the `extractSamlResponse` content-script action.

The second is a page load, and `makeApiRequest` parses a body only when the content type is
JSON, while a sign-on link answers with an HTML form. So `content/samlRequest.ts` fetches the
page and returns only the base64 token; the HTML never crosses the message boundary. It passes
the same same-origin and normalisation guards as every other fetch there. It stays off the
scheduler because the scheduler manages Okta's `/api/v1` rate-limit buckets, and this is
user-initiated, one at a time, never looped or batched.

Only a path is ever messaged. `ssoPathFrom()` strips Okta's absolute URL to `pathname + search`
and refuses any link that is not an absolute `http(s)` URL on the org's own origin, because
`_links` is an Okta response and every Okta response is untrusted.

**Fetching signs in to the app.** Following the link signs in to that app as whoever holds the
session: Okta mints a real assertion and records an app sign-on in the System Log. The UI says
so above the picker, before the control that causes it, and a second press is refused while one
is in flight.
