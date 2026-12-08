/**
 * Check the docked action strip against the page it docks on, in a real browser.
 *
 *   npm run check:dock                 # 360px and 600px, every page below
 *   npm run check:dock -- --width=420  # one width
 *   npm run check:dock -- --headed     # watch it walk
 *
 * Neither test suite can see this. jsdom has no layout, and the story runner
 * compiles no Tailwind, so `.dock-band`, its scroll timeline and the gutter tokens
 * do not exist there (`docs/component-explorer.md`). This walks the whole panel —
 * the `Components/Demo/Scenes` stage, real CSS, real scroller — in system Chrome with a classic scrollbar, as
 * Chrome's side panel has.
 *
 * On each page with a sticky strip it scrolls until the strip has docked and
 * asserts, against what is on screen:
 *
 * - **Nothing scrolls sideways** — the document and the app's scroller each have
 *   `scrollWidth <= clientWidth`, at rest and docked. A strip once shipped a
 *   travel that overshot the panel edge and every page grew a sideways scroll
 *   onto empty space.
 * - **The docked verbs line up with the page** — the leftmost leading control
 *   and the rightmost trailing one sit on `PageHeader`'s content edges, which
 *   are the column's edges where the list rows sit (`docs/action-bars.md`, The band).
 * - **…and with the panel top** — the rightmost docked control ends where the
 *   Menu button does. A native scrollbar on the scroll root narrows the scroller
 *   and breaks this, which is why the root draws its own (`docs/page-shell.md`).
 * - **Reduced motion moves nothing** — one page re-checked with
 *   `prefers-reduced-motion: reduce`: the verbs stay at their resting place.
 *
 * Exit 0 clean, 1 a violation, 2 a page could not be reached or never docked —
 * "nothing found" and "could not look" are different answers.
 *
 * @module
 */
import { chromium } from 'playwright';
import { connect, shutdownFor } from './lib/storybook-server.mjs';

const argv = process.argv.slice(2);
const opt = (name) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const WIDTHS = opt('width') ? [Number(opt('width'))] : [360, 600];
const HEADED = argv.includes('--headed');
/** Sub-pixel rounding between two boxes laid out from the same tokens. */
const EPS = 1;
const ROOT = '[data-testid="app-scroll-root"]';
const STAGE = 'components-demo-scenes--group-drilldown';

/**
 * Everything measured in one page evaluation. Runs in the browser, so it is
 * self-contained.
 */
function measure() {
  const root = document.querySelector('[data-testid="app-scroll-root"]');
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    if (getComputedStyle(el).visibility === 'hidden') return false;
    return !el.closest('[inert], [aria-hidden="true"], .disclose');
  };
  /** A control's visible box: an input's is its bordered wrapper. */
  const boxOf = (el, band) => {
    if (el.tagName !== 'INPUT') return el.getBoundingClientRect();
    for (let p = el; p && p !== band; p = p.parentElement) {
      if (parseFloat(getComputedStyle(p).borderLeftWidth) > 0) return p.getBoundingClientRect();
    }
    return el.getBoundingClientRect();
  };
  const band = [...document.querySelectorAll('.dock-sentinel + .dock-band')].find(
    (b) => b.getBoundingClientRect().width > 0,
  );
  const out = {
    doc: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth],
    scroller: root ? [root.scrollWidth, root.clientWidth] : null,
  };
  if (!band) return out;
  const chrome = document
    .getAnimations()
    .find((a) => a.effect?.target === band && a.effect?.pseudoElement === '::before');
  out.progress = chrome ? chrome.effect.getComputedTiming().progress : null;
  const controls = (selector) =>
    [...band.querySelectorAll(selector)].filter(shown).map((el) => ({ el, r: boxOf(el, band) }));
  const leading = controls(
    '.dock-row > :not(.dock-trail) :is(button, input), .dock-row > button:not(.dock-trail), .dock-reach :is(button, input)',
  );
  const trailing = controls(
    '.dock-trail :is(button, input), .dock-row-end :is(button, input), .dock-reach :is(button, input)',
  );
  const bandRect = band.getBoundingClientRect();
  out.band = [bandRect.left, bandRect.right];
  // Below the scroller's top edge while pinned; above it once a trapped strip scrolls away.
  out.onScreen = bandRect.bottom > (root?.getBoundingClientRect().top ?? 0);
  out.lead = leading.length ? Math.min(...leading.map(({ r }) => r.left)) : null;
  out.trail = trailing.length ? Math.max(...trailing.map(({ r }) => r.right)) : null;
  out.menu = document.querySelector('button[aria-label="Menu"]')?.getBoundingClientRect().right;
  const scope = band.closest('[data-header-scope]') ?? document;
  const header = [...scope.querySelectorAll('.intro-reveal')].find(shown);
  if (header) {
    const r = header.getBoundingClientRect();
    const cs = getComputedStyle(header);
    out.header = [r.left + parseFloat(cs.paddingLeft), r.right - parseFloat(cs.paddingRight)];
  }
  return out;
}

/** Open the stage's menu and go to a section. */
async function goTo(page, label) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page
    .getByRole('menu', { name: 'Go to' })
    .getByRole('menuitem', { name: label, exact: true })
    .click();
  await page.waitForTimeout(1500);
}

async function back(page) {
  const control = page.getByRole('button', { name: /^Back/ }).first();
  if (await control.isVisible().catch(() => false)) {
    await control.click();
    await page.waitForTimeout(1200);
  }
}

async function toTop(page) {
  await page.evaluate((s) => document.querySelector(s)?.scrollTo(0, 0), ROOT);
  await page.waitForTimeout(400);
}

/** The pages with a sticky strip the demo org can show, each reached from the last. */
const PAGES = [
  ['Groups list', async () => {}],
  [
    'Group detail',
    async (page) => {
      const row = page.locator('[title="Open the detail view for Engineering - All"]');
      await row.scrollIntoViewIfNeeded();
      await row.click();
      await page.waitForTimeout(2500);
    },
  ],
  [
    'Selection',
    async (page) => {
      await back(page);
      await toTop(page);
      await page.getByRole('button', { name: 'Select all shown' }).first().click();
      await page.waitForTimeout(600);
      await goTo(page, 'Selection');
    },
  ],
  [
    'Users list',
    async (page) => {
      await goTo(page, 'Users');
      await page.getByPlaceholder('Search users').filter({ visible: true }).first().fill('Priya');
      await page.waitForTimeout(2500);
    },
  ],
  [
    'User detail',
    async (page) => {
      await toTop(page);
      await page.getByText('Priya Achterberg', { exact: true }).first().click({ force: true });
      await page.waitForTimeout(2500);
    },
  ],
  ['Apps list', (page) => goTo(page, 'Apps')],
  ['Rules list', (page) => goTo(page, 'Rules')],
  [
    'Rule detail',
    async (page) => {
      await page.getByRole('button', { name: 'Open rule', exact: true }).first().click();
      await page.waitForTimeout(2500);
    },
  ],
];

const violations = [];
const blind = [];
const near = (a, b) => a !== null && b !== undefined && Math.abs(a - b) <= EPS;

function judge(where, rest, docked) {
  for (const [state, m] of [
    ['at rest', rest],
    ['docked', docked],
  ]) {
    if (m.doc[0] > m.doc[1])
      violations.push(`${where} ${state}: the page scrolls sideways (${m.doc[0]} > ${m.doc[1]})`);
    if (m.scroller && m.scroller[0] > m.scroller[1]) {
      violations.push(
        `${where} ${state}: the scroller scrolls sideways (${m.scroller[0]} > ${m.scroller[1]})`,
      );
    }
  }
  if (docked.progress !== 1) {
    blind.push(`${where}: the strip never docked (progress ${docked.progress})`);
    return;
  }
  // A strip wrapped in a box its list is not in reaches full merge and then scrolls
  // away with the wrapper: the timeline finished, the strip never pinned.
  if (!docked.onScreen) {
    violations.push(`${where} docked: the strip scrolled away instead of pinning under the header`);
    return;
  }
  // Read at rest: pinned, the header folds the region whose padding is measured.
  const header = rest.header;
  if (!header) {
    blind.push(`${where}: no header edge to compare against`);
    return;
  }
  if (docked.lead !== null && !near(docked.lead, header[0])) {
    violations.push(
      `${where} docked: first verb at ${docked.lead}, the header's edge at ${header[0]}`,
    );
  }
  if (docked.trail !== null && !near(docked.trail, header[1])) {
    violations.push(
      `${where} docked: last control ends at ${docked.trail}, the header's edge at ${header[1]}`,
    );
  }
  if (docked.trail !== null && !near(docked.trail, docked.menu)) {
    violations.push(
      `${where} docked: last control ends at ${docked.trail}, the Menu button at ${docked.menu}`,
    );
  }
}

async function dock(page) {
  await page.mouse.move(150, 400);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(600);
}

/**
 * Load the stage with a classic scrollbar styled onto the app's scroller, as
 * Chrome's side panel has. The root hides its native scrollbar
 * (`scrollbar-width: none`, which overrides this), so the scroller must keep its
 * full width anyway; were it ever to show one, the Menu check above fails.
 */
async function open(page) {
  page.setDefaultTimeout(10_000);
  await page.goto(`${url}/iframe.html?id=${STAGE}&viewMode=story`, { waitUntil: 'networkidle' });
  await page.locator(ROOT).waitFor();
  await page.addStyleTag({
    content: `${ROOT}::-webkit-scrollbar { width: 15px } ${ROOT}::-webkit-scrollbar-thumb { background: gray }`,
  });
  await page.waitForTimeout(3000);
}

const { url, child } = await connect();
const stop = shutdownFor(child);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: !HEADED,
  ignoreDefaultArgs: ['--hide-scrollbars'],
});

try {
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 740 } });
    await open(page);
    for (const [name, reach] of PAGES) {
      const where = `${width}px ${name}`;
      try {
        await reach(page);
        await toTop(page);
        const rest = await page.evaluate(measure);
        if (rest.progress === undefined) {
          blind.push(`${where}: no sticky strip on screen`);
          continue;
        }
        await dock(page);
        judge(where, rest, await page.evaluate(measure));
        console.log(`checked ${where}`);
      } catch (error) {
        blind.push(`${where}: could not reach the page (${String(error.message).split('\n')[0]})`);
      }
    }
    await page.close();
  }

  // Reduced motion clears the merge, so the verbs must not travel either.
  const still = await browser.newPage({
    viewport: { width: WIDTHS[0], height: 740 },
    reducedMotion: 'reduce',
  });
  await open(still);
  const resting = await still.evaluate(measure);
  await dock(still);
  const m = await still.evaluate(measure);
  if (resting.lead == null || m.lead == null) {
    blind.push('reduced motion: no sticky strip on screen');
  } else if (!near(m.lead, resting.lead)) {
    violations.push(`reduced motion: the first verb moved from ${resting.lead} to ${m.lead}`);
  } else {
    console.log(`checked ${WIDTHS[0]}px reduced motion`);
  }
} finally {
  await browser.close();
  stop();
}

for (const line of blind) console.error(`could not check — ${line}`);
for (const line of violations) console.error(`violation — ${line}`);
if (violations.length) process.exit(1);
if (blind.length) process.exit(2);
console.log('the docked strip lines up and nothing scrolls sideways');
