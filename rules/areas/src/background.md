# Background rules

Scope: everything under `src/background/`, home of the `ApiScheduler`. These add to the root file's rules.

- The message listener rejects foreign senders and a tab-originated `scheduleApiRequest`. A new message action validates its sender and its structure the same way. (`docs/security.md`)
- Never add `externally_connectable` or `onMessageExternal` without an ADR.
- Rate limits, concurrency, the plan ledger and 401 handling follow `docs/scheduler.md`. A fan-out sized by data runs through `coreApi.runOperation`.
