/// <reference types="vite/client" />

/**
 * The guide's build flag. `vite/client`'s own `ImportMetaEnv` carries an
 * index signature typed `any`, so reading the variable without this
 * declaration would be a new `any` (`docs/development.md`).
 *
 * Both Vite configs `define` it, so the losing branch folds away at build time
 * rather than being evaluated at runtime. Unset (Storybook, Vitest) is the safe
 * default; see `src/guide/host.ts`.
 */
interface ImportMetaEnv {
  readonly VITE_GUIDE_HOST?: 'extension' | 'web';
}
