/**
 * The docs site's one Storybook theme, light only, drawn from the Odyssey tokens.
 * Used by `manager.ts` (the chrome) and `preview.tsx` (`parameters.docs.theme`).
 * See docs/docs-site.md, "Theme and brand".
 * @module
 */
import { create } from 'storybook/theming';

/** `main.ts` reads these from tailwind.css and writes them into each document's head. */
declare global {
  interface Window {
    __SITE_TOKENS__?: Record<string, string>;
  }
}

const tokens = window.__SITE_TOKENS__;
if (!tokens) throw new Error('window.__SITE_TOKENS__ is missing: main.ts managerHead/previewHead');

const t = (name: string): string => {
  const value = tokens[name];
  if (!value) throw new Error(`site token ${name} is missing from main.ts`);
  return value;
};

/** The theme declares no white token; `white` is the CSS keyword. */
const WHITE = 'white';

export default create({
  base: 'light',

  // Blue marks only what is selected or active: the sidebar's current item,
  // focus rings, links. Everything else is neutral.
  colorPrimary: t('color-primary'),
  colorSecondary: t('color-primary'),

  // White sidebar and bars; the docs pages sit on the canvas grey (docs.css).
  appBg: WHITE,
  appContentBg: WHITE,
  appPreviewBg: WHITE,
  appHoverBg: t('color-neutral-50'),
  appBorderColor: t('color-neutral-200'),
  appBorderRadius: 6, // `rounded-md`

  fontBase: t('font-primary'),
  fontCode: t('font-mono'),

  textColor: t('color-neutral-900'),
  textInverseColor: WHITE,
  textMutedColor: t('color-neutral-600'),

  barBg: WHITE,
  barTextColor: t('color-neutral-600'),
  barHoverColor: t('color-neutral-900'),
  barSelectedColor: t('color-primary-text'),

  buttonBg: WHITE,
  buttonBorder: t('color-neutral-300'),
  booleanBg: t('color-neutral-200'),
  booleanSelectedBg: WHITE,

  inputBg: WHITE,
  inputBorder: t('color-neutral-300'),
  inputTextColor: t('color-neutral-900'),
  inputBorderRadius: 6,

  brandTitle: 'Unbound for Okta',
  brandUrl: './',
  brandImage: './brand/unbound-lockup.png',
  brandTarget: '_self',
});
