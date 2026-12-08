# Side panel rules

Scope: everything under `src/sidepanel/`. These add to the root file's rules.

## Page shape

- The header describes the entity, and the body does not repeat it. A detail page passes a `descriptor` to `PageHeader`, built by a pure per-entity builder (`groupIdentity`, `userIdentity`), never a second identity card.
- The panel top's path line names what you are browsing (published by the active tab's `PageHeader`). Its Okta context pill describes the live Okta tab. The two never converge. The Menu mark is the door to the sections. (`docs/page-shell.md`)
- A sticky band publishes its measured height: `--header-h` from `PageHeader`, `--strip-h` from the docked `ActionBar`. Read the variable; never hard-code a sticky offset. The panel top is not sticky, sits outside the scroller, and publishes nothing.

## Verbs and action bars

- A detail page wraps the shared `ActionBar` in an `<Entity>ActionBar` component (`UserActionBar` is the reference), even for one action.
- A reversible or read-only verb goes on the row. A verb that changes entity state with no symmetric undo goes behind **More**, with a confirm `Modal` stating the consequence in plain language. (`docs/action-bars.md`)
- A verb with no wired handler is omitted, not shipped `disabled`. Declare no `ActionDescriptor` without a handler.

## Components

- List rows use the shared `ListRow` (`density`, `state`, `as`); row interiors follow the typography contract in `docs/component-primitives.md`.
- Dialogs use the shared `Modal`, which carries `role="dialog"`, `aria-modal`, the focus trap, focus restore and Escape-to-close. (`docs/ux-guidelines.md`)
- Visual status vocabulary is `danger`, not `error`, in tone, variant and badge props. An operation's result may still be called `error`.
- Motion uses the tokens (`--dur-*`, `--ease-*`), never a raw `ms` or `cubic-bezier()`. (`docs/motion.md`)

## State

- Tabs stay mounted. Gate every fetch, poll and shared listener on `isActive`. (`docs/state-management.md`)
- Every cache key literal lives in `src/sidepanel/cache/keys.ts`.
