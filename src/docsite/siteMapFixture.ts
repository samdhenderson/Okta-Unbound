/**
 * @module docsite/siteMapFixture
 * @description A trimmed site map for the docsite stories and tests.
 * @see docs/docs-site.md
 */
import type { SiteMap } from './siteMap';

export const siteMapFixture: SiteMap = {
  start: 'start-here',
  glossary: 'documentation-glossary',
  groups: [
    {
      id: 'product-and-system',
      title: 'Product and system',
      summary: 'What the extension is for and how its parts talk to each other.',
      pages: [
        {
          id: 'documentation-architecture',
          title: 'Architecture',
          summary: 'Understanding the message-passing pipeline, contexts, or `useOktaApi/`',
          src: 'docs/architecture.md',
        },
        {
          id: 'documentation-scheduler',
          title: 'The request pipeline',
          summary: 'Touching rate limits, concurrency, the plan ledger, or 401 handling',
          src: 'docs/scheduler.md',
        },
        {
          id: 'documentation-state-management',
          title: 'State management',
          summary: 'Deciding hook vs context vs local state, or splitting a component',
          src: 'docs/state-management.md',
        },
      ],
    },
    {
      id: 'security',
      title: 'Security',
      summary: 'The trust model, the controls, the risks that remain, and the policies.',
      pages: [
        {
          id: 'documentation-security',
          title: 'Security assessment',
          summary: 'Reviewing the trust model, threat model, or the boundary controls',
          src: 'docs/security.md',
        },
        {
          id: 'documentation-privacy-policy',
          title: 'Privacy policy',
          summary: 'Checking what data the extension reads, stores, and never sends',
          src: 'PRIVACY.md',
        },
      ],
    },
    {
      id: 'decisions',
      title: 'Decisions',
      summary: 'Records of decisions whose reasoning has to outlive the rule.',
      pages: [
        {
          id: 'documentation-adrs-index',
          title: 'About these records',
          summary: 'Records of decisions whose reasoning has to outlive the rule.',
          src: 'docs/adr/README.md',
        },
        {
          id: 'decisions-0002',
          title: 'Evaluate tenant regexes with a linear-time matcher',
          summary:
            'Evaluate tenant-authored group-name regexes with a linear-time matcher, never `RegExp`',
          src: 'docs/adr/0002.md',
          status: 'Accepted',
        },
        {
          id: 'decisions-0004',
          title: 'An absent profile attribute is `null`',
          summary:
            'An absent profile attribute is `null`, because that is the only way Okta reports "no value"',
          src: 'docs/adr/0004.md',
          status: 'Accepted',
        },
        {
          id: 'decisions-0016',
          title: 'The sentence lens is the cross-surface editing model',
          summary: 'The rule editor is a lens over the expression tree, not a second model',
          src: 'docs/adr/0016.md',
          status: 'Proposed',
        },
      ],
    },
  ],
};
