# User guide rules

Scope: everything under `src/guide/`. These add to the root file's rules.

- The guide scrolls natively: no scroll snapping or scroll-jacking. Motion follows the reader's scroll and uses the motion tokens (`--dur-*`, `--ease-*`), never a raw `ms` or `cubic-bezier()`. (`docs/guide.md`, `docs/motion.md`)
