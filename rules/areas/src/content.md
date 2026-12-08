# Content script rules

Scope: everything under `src/content/`, the only code that calls Okta. These add to the root file's rules.

- Okta requests reach this script only through the background scheduler. Never add a path that bypasses it. (`docs/scheduler.md`)
- Read the XSRF token from the page DOM at fetch time, per request. Never store, message or log it.
- Keep every guard on an incoming request: same-origin, a single leading `/`, the path-normalisation check (`src/shared/utils/apiPath.ts`: a path must parse to itself, so a same-origin `..` cannot reach the admin console), and the HTTP-method allow-list. There is deliberately no path allow-list. (`docs/security.md`)
- Raw hex is allowed here, because this script draws on Okta's page where the design tokens don't exist.
- A new message action validates its sender and its structure the same way the existing ones do.
