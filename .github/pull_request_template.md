Closes #

A PR without an issue says why in one line instead.

The PR title becomes the commit subject on `main`, so it must be `type(scope): description`.

## What changed and why

## How it was verified

- [ ] `npm run type-check`
- [ ] `npm run lint`
- [ ] `npm run test:run`
- [ ] `npm run test:storybook` (if UI changed)

## Home's feature list

Which task row on Home changed, or why none does. This is a house rule; see
[docs/home-feature-list.md](../docs/home-feature-list.md).

## Tests removed

None, or: which tests, and what stays covered. See
[docs/testing.md](../docs/testing.md).

## Security surface

Does this touch messaging, the manifest, storage, exports or logging?

- [ ] No
- [ ] Yes, and this is what changed:
