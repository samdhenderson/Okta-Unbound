# 0030 — Activity names who acted from evidence fields, in a fixed order

Status: Proposed — 2026-12-03

## Context

The System Log names an `actor`, but the actor is often not who an admin would
say made the change:

- **Okta Workflows** acts as the user who authorized the Okta connection. With
  only the actor to go on, the event reads as that person acting by hand.
- **Group rules** act as `SystemPrincipal`. The rule's id is in
  `debugContext.debugData.triggeredByGroupRuleId`, a debug field that Okta does
  not promise to keep.
- An **API token** acts as the user who owns the token. The token's id is in
  `transaction.detail.requestApiTokenId`.
- **This panel's own writes** act as the signed-in admin. They are recognisable
  only by request id.

`displayMessage` sometimes hints at these cases, but it is copy written for a
human. House rules forbid a correctness decision that reads such a string.

## Decision

An event's actor class is decided by the first rule that matches, in this order:
Unbound (a request id recorded this session), Workflows
(`client.userAgent.rawUserAgent === "Azuqua"`, which is Okta Support's documented
signal for the Okta connector), API token, group rule (a `SystemPrincipal` with a
valid rule id), Okta (any other `SystemPrincipal`), self, person, unclassified.

Each class carries the reason code that proves it. The chip states that proof in
its tooltip. A rule with no evidence falls through to the next rule and is not
guessed.

The order goes from the most specific evidence to the least. A Workflows flow
that uses an API token is reported as Workflows, because that is the question an
admin asks. A rule-driven add without a rule id is reported as Okta, never as a
person.

## Consequences

- If Okta drops `triggeredByGroupRuleId`, rule-driven events read as "Okta". That
  is less helpful, but still true.
- The Workflows rule depends on a user-agent string. It is verified against one
  real Workflows event (redacted) before the User and Group features leave
  _Needs refinement_ in `docs/features.md`.
- Request ids are recorded only for writes, and only in memory. A write made in
  an earlier session reads as the admin, a person.
