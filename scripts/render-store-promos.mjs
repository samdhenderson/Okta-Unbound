/**
 * Render the Chrome Web Store promo tiles and the README promo image.
 *
 * Each image is the bare Unbound mark beside the lockup from the mark handoff:
 * "Unbound" in semibold neutral-900 with "for Okta" under it at half the size
 * in neutral-600. The mark is primary on white or canvas, the one colourway
 * of the handoff's three that sits on a light surface. Okta's own logo and
 * wordmark never appear.
 *
 * Output (file names are fixed: the store upload flow expects them):
 *   assets/webstore/okta-unbound-small-promo.png   440x280, white
 *   assets/webstore/okta-unbound-large-promo.png   920x680, canvas
 *   assets/images/promo.png                        1536x1024, white
 *
 * Colours and the font are read from the Odyssey tokens in
 * `src/sidepanel/tailwind.css`, and Inter is embedded from the app's own font
 * file, so nothing here carries a raw value or depends on an installed font.
 * The mark is `assets/brand/unbound-mark.svg`, unchanged. The copy is the reel
 * title card's claim and privacy facts, the product owner's own wording.
 *
 * Usage: `npm run promos` (Playwright's Chromium, already a devDependency).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const css = readFileSync(resolve(ROOT, 'src/sidepanel/tailwind.css'), 'utf8');
/** One token's value from tailwind.css; a missing token is a hard failure. */
const token = (name) => {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`token --${name} not found in tailwind.css`);
  return m[1].trim();
};
const INK = token('color-neutral-900');
const DIM = token('color-neutral-600');
const RULE = token('color-neutral-200');
const CANVAS = token('color-canvas');
const SANS = token('font-primary');
/** The theme declares no white token; `white` is the CSS keyword. */
const WHITE = 'white';

const MARK = readFileSync(resolve(ROOT, 'assets/brand/unbound-mark.svg'));
const FONT = readFileSync(resolve(ROOT, 'src/sidepanel/fonts/inter-latin-wght-normal.woff2'));

const CLAIM = 'Group and user administration right inside your active session.';
const FACTS = 'No external servers. Your data never leaves the browser tab.';

/**
 * One promo as a page. `mark` is the mark's edge in px and `word` the size of
 * "Unbound"; "for Okta" is always half of it. `claim` and `facts` are optional
 * lines under the lockup, sized in px.
 */
function page({ width, height, bg, mark, word, gap, claim, facts }) {
  const claimHtml = claim
    ? `<p class="claim" style="font-size:${claim.size}px;margin-top:${claim.gap}px">${CLAIM}</p>`
    : '';
  const factsHtml = facts
    ? `<hr style="width:${facts.rule}px;margin-top:${facts.gap}px"><p class="facts" style="font-size:${facts.size}px">${FACTS}</p>`
    : '';
  return `<html><head><style>
  @font-face { font-family: 'Inter'; font-weight: 100 900;
    src: url(data:font/woff2;base64,${FONT.toString('base64')}) format('woff2-variations'); }
  html, body { margin: 0; }
  body { width: ${width}px; height: ${height}px; background: ${bg}; font-family: ${SANS};
    display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .lockup { display: flex; align-items: center; gap: ${gap}px; }
  .lockup img { display: block; width: ${mark}px; height: ${mark}px; }
  .word { display: flex; flex-direction: column; }
  .unbound { font-size: ${word}px; font-weight: 600; color: ${INK}; line-height: 1;
    letter-spacing: -0.02em; }
  .for { font-size: ${word / 2}px; font-weight: 400; color: ${DIM}; line-height: 1.2;
    margin-top: ${Math.round(word * 0.08)}px; }
  .claim { margin-bottom: 0; color: ${INK}; font-weight: 400; text-align: center;
    max-width: ${Math.round(width * 0.8)}px; line-height: 1.35; text-wrap: balance; }
  hr { border: 0; border-top: 1px solid ${RULE}; margin-bottom: 0; }
  .facts { color: ${DIM}; text-align: center; line-height: 1.4; margin-bottom: 0; }
</style></head><body>
  <div class="lockup">
    <img alt="" src="data:image/svg+xml;base64,${MARK.toString('base64')}">
    <div class="word"><span class="unbound">Unbound</span><span class="for">for Okta</span></div>
  </div>
  ${claimHtml}${factsHtml}
</body></html>`;
}

const PROMOS = [
  {
    out: 'assets/webstore/okta-unbound-small-promo.png',
    width: 440,
    height: 280,
    bg: WHITE,
    mark: 104,
    word: 52,
    gap: 20,
  },
  {
    out: 'assets/webstore/okta-unbound-large-promo.png',
    width: 920,
    height: 680,
    bg: CANVAS,
    mark: 176,
    word: 92,
    gap: 32,
    claim: { size: 28, gap: 56 },
  },
  {
    out: 'assets/images/promo.png',
    width: 1536,
    height: 1024,
    bg: WHITE,
    mark: 260,
    word: 136,
    gap: 48,
    claim: { size: 40, gap: 80 },
    facts: { size: 28, gap: 48, rule: 160 },
  },
];

const browser = await chromium.launch();
const tab = await browser.newPage({ deviceScaleFactor: 1 });
for (const promo of PROMOS) {
  await tab.setViewportSize({ width: promo.width, height: promo.height });
  await tab.setContent(page(promo));
  await tab.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode()));
  });
  const png = await tab.screenshot({
    clip: { x: 0, y: 0, width: promo.width, height: promo.height },
  });
  writeFileSync(resolve(ROOT, promo.out), png);
  process.stdout.write(`Wrote ${promo.out} (${promo.width}x${promo.height})\n`);
}
await browser.close();
