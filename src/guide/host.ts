/**
 * @module guide/host
 * @description Which build of the guide this is, and the only module that asks.
 *
 * @remarks
 * - The same source ships twice: as the extension page, and as a static site at `/guide/` on
 *   the docs site (`vite.guide.config.ts`). The one difference is that the hosted copy offers
 *   readers who may not have the extension a way to get it.
 * - Unset means `extension`. The install link has to be switched on, never off, so a build
 *   that forgets the flag ships the copy that claims less. `host.test.ts` pins that.
 * - Both Vite configs `define` the value, so it is a compile-time constant, not a runtime
 *   lookup. The install link component is still in the extension bundle; it is never
 *   rendered.
 *
 * @see docs/guide.md
 */

/** Where this copy of the guide is being read. */
export type GuideHost = 'extension' | 'web';

/** The build this bundle is. Folded to a constant by both Vite configs. */
export const GUIDE_HOST: GuideHost =
  import.meta.env.VITE_GUIDE_HOST === 'web' ? 'web' : 'extension';

/** True only in the static site build. */
export const IS_HOSTED_GUIDE: boolean = GUIDE_HOST === 'web';
