/**
 * @module guide/host
 * @description Which build of the guide this is, and the only module that asks.
 *
 * The same source ships twice: as the extension page, and as a static site at
 * `/guide/` on the docs site (`vite.guide.config.ts`). One fact differs between
 * them, and it is stated here: the hosted copy is read by people who may not
 * have the extension, so it offers them a way to get it. Everything else is
 * identical by rule (`docs/guide.md`, "The hosted guide").
 *
 * Unset means `extension`, which is the safe default in both directions: the
 * install link has to be switched on, never off, so a build that forgets the
 * flag ships the copy that claims less. `host.test.ts` pins that.
 *
 * Both Vite configs `define` the value, so this is a compile-time constant, not
 * a runtime lookup. It is not a way to keep the link out of the extension
 * bundle: the component is still there, it is simply never rendered.
 */

/** Where this copy of the guide is being read. */
export type GuideHost = 'extension' | 'web';

/** The build this bundle is. Folded to a constant by both Vite configs. */
export const GUIDE_HOST: GuideHost =
  import.meta.env.VITE_GUIDE_HOST === 'web' ? 'web' : 'extension';

/** True only in the static site build. */
export const IS_HOSTED_GUIDE: boolean = GUIDE_HOST === 'web';
