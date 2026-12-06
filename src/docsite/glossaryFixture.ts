/**
 * @module docsite/glossaryFixture
 * @description A trimmed glossary for the docsite stories and tests.
 * @see docs/docs-site.md
 */
import type { Glossary, GlossaryEntry } from './glossary';

const pageShell = { id: 'documentation-page-shell', title: 'Page shell' };
const scheduler = { id: 'documentation-scheduler', title: 'The request pipeline' };
const primitives = { id: 'documentation-component-primitives', title: 'Component primitives' };
const ruleExpression = { id: 'documentation-rule-expression', title: 'Rule expression' };
const chromeRecord = {
  id: 'documentation-adrs-0005-session-chrome',
  title: '0005 `ContextBar` carries session chrome, and that is a closed list of two',
};

export const bandEntry: GlossaryEntry = {
  id: 'band',
  label: 'band',
  terms: ['band'],
  category: 'Parts of the screen',
  definition:
    'A bar that stays pinned while the page scrolls under it: the page header, the action strip, the activity bar, the export footer.',
  owners: [pageShell],
  usedOn: [scheduler, primitives, chromeRecord],
};

export const surfaceEntry: GlossaryEntry = {
  id: 'surface',
  label: 'surface',
  terms: ['surface'],
  category: 'Parts of the screen',
  definition:
    'Three uses. A place something appears on screen ("every surface: row, header, filter pill"). A painted layer, such as the gray canvas or a white card. A place Okta accepts an expression, such as a group rule\'s condition.',
  owners: [primitives, ruleExpression],
  usedOn: [scheduler, pageShell],
};

export const bucketEntry: GlossaryEntry = {
  id: 'bucket',
  label: 'bucket',
  terms: ['bucket'],
  category: 'Words this project uses in its own way',
  definition:
    "How the scheduler groups requests for rate limits: `/api/v1/` plus the path's first segment.",
  owners: [scheduler],
  usedOn: [pageShell],
};

export const tierEntry: GlossaryEntry = {
  id: 'tier',
  label: 'tier',
  terms: ['tier'],
  category: 'Words this project uses in its own way',
  definition:
    'Two uses. In an action strip, the region behind **More**, for verbs with no undo and scoped exports. In `product.md`, the three kinds of feature value: Explain, Unbind and Table stakes.',
  owners: [{ id: 'documentation-action-bars', title: 'Action bars' }],
  usedOn: [],
};

export const mv3Entry: GlossaryEntry = {
  id: 'mv3',
  label: 'MV3',
  terms: ['MV3'],
  category: 'Design system, extension and tooling terms',
  definition: "Manifest Version 3, the version of Chrome's extension rules this extension targets.",
  owners: [],
  usedOn: [scheduler],
};

export const advisoryEntry: GlossaryEntry = {
  id: 'advisory',
  label: 'advisory, blocking',
  terms: ['advisory', 'blocking'],
  category: 'Design system, extension and tooling terms',
  definition:
    'A blocking check fails CI and stops a merge. An advisory one (`continue-on-error`) reports and stops nothing: `knip` and `knip:production`.',
  owners: [{ id: 'documentation-development', title: 'Development' }],
  usedOn: [
    scheduler,
    pageShell,
    primitives,
    ruleExpression,
    chromeRecord,
    { id: 'documentation-testing', title: 'Testing' },
    { id: 'documentation-security', title: 'Security assessment' },
  ],
};

export const systemLogEntry: GlossaryEntry = {
  id: 'system-log',
  label: 'System Log',
  terms: ['System Log'],
  category: 'Okta terms',
  definition:
    "Okta's record of events, which answers what happened and when. Okta keeps 90 days of it. It is not the panel's own History.",
  owners: [{ id: 'documentation-activity', title: 'Activity' }],
  usedOn: [scheduler],
};

export const fanOutEntry: GlossaryEntry = {
  id: 'fan-out',
  label: 'fan-out',
  terms: ['fan-out'],
  category: 'General engineering and accessibility terms',
  definition: 'One action that becomes many requests, such as one call per user in a group.',
  owners: [scheduler],
  usedOn: [pageShell, primitives],
};

const categories = [
  'Parts of the screen',
  'Words this project uses in its own way',
  'Design system, extension and tooling terms',
  'Okta terms',
  'General engineering and accessibility terms',
];

export const glossaryFixture: Glossary = {
  id: 'documentation-glossary',
  title: 'Glossary',
  intro:
    'Words the docs use in a way a newcomer would not guess. Where a word also has an everyday or conflicting meaning, the entry says so.',
  categories: categories.map((title) => ({
    title,
    slug: title
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, '')
      .replace(/ /g, '-'),
  })),
  entries: [
    bandEntry,
    surfaceEntry,
    bucketEntry,
    tierEntry,
    mv3Entry,
    advisoryEntry,
    systemLogEntry,
    fanOutEntry,
  ],
  policy: { forms: { band: ['bands'] }, skip: { inPhrase: ['intro strip'] } },
};
