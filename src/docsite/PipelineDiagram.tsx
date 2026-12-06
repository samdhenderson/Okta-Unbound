/**
 * @module docsite/PipelineDiagram
 * @description The request path as four linked stages: side panel, background scheduler, content
 * script, Okta. Each stage links to the doc that owns it, and to its Internals page when given.
 * @see docs/architecture.md
 */
import React from 'react';
import Icon from '../sidepanel/components/shared/Icon';
import InlineCode from './InlineCode';
import SiteLink from './SiteLink';

/** Internals page ids, without the `--docs` suffix, one per stage that has one. */
export interface PipelineInternals {
  sidePanel?: string;
  background?: string;
  content?: string;
}

/** Props for {@link PipelineDiagram}. */
export interface PipelineDiagramProps {
  internals?: PipelineInternals;
}

interface Stage {
  name: string;
  caption: string;
  doc?: string;
  internals?: keyof PipelineInternals;
}

const STAGES: Stage[] = [
  {
    name: 'Side panel',
    caption: 'The React app. Every Okta call starts here, in `useOktaApi`.',
    doc: 'documentation-architecture',
    internals: 'sidePanel',
  },
  {
    name: 'Background scheduler',
    caption:
      '`ApiScheduler` is the one queue every call passes through: rate limit, retry, backoff.',
    doc: 'documentation-scheduler',
    internals: 'background',
  },
  {
    name: 'Content script',
    caption:
      'Injected on Okta pages. The only place with the signed-in session, and the only place that calls Okta.',
    doc: 'documentation-security',
    internals: 'content',
  },
  { name: 'Okta', caption: 'Your org’s Okta API.' },
];

const DESCRIPTION =
  'The request path: the side panel sends a call to the background scheduler, which passes it to the content script in the Okta tab, which calls Okta.';

/** The arrow between two stages: down when they stack, right when they sit in a row. */
const Connector: React.FC = () => (
  <span
    aria-hidden="true"
    className="absolute inset-x-0 top-full flex h-6 items-center justify-center text-neutral-500 @2xl:inset-x-auto @2xl:inset-y-0 @2xl:top-0 @2xl:left-full @2xl:h-auto @2xl:w-6"
  >
    <Icon type="chevron-right" size="sm" className="rotate-90 @2xl:rotate-0" />
  </span>
);

/** The side panel to Okta path, drawn as a row of linked stages. */
const PipelineDiagram: React.FC<PipelineDiagramProps> = ({ internals = {} }) => (
  <figure className="sb-unstyled @container m-0 font-sans">
    <ol className="m-0 grid max-w-none list-none grid-cols-1 gap-6 p-0 @2xl:grid-cols-4">
      {STAGES.map((stage, index) => {
        const internalsId = stage.internals ? internals[stage.internals] : undefined;
        return (
          <li
            key={stage.name}
            className="relative m-0 flex flex-col gap-2 rounded-lg border border-neutral-200 bg-white p-4"
          >
            <span className="text-base font-semibold text-neutral-900">
              {stage.doc ? (
                <SiteLink
                  id={stage.doc}
                  variant="bare"
                  className="hover:text-primary-text hover:underline"
                >
                  {stage.name}
                </SiteLink>
              ) : (
                stage.name
              )}
            </span>
            <span className="text-sm leading-relaxed text-neutral-600">
              <InlineCode text={stage.caption} />
            </span>
            {internalsId ? (
              <SiteLink id={internalsId} className="mt-auto pt-1 text-xs font-medium">
                Internals
              </SiteLink>
            ) : null}
            {index < STAGES.length - 1 ? <Connector /> : null}
          </li>
        );
      })}
    </ol>
    <figcaption className="sr-only">{DESCRIPTION}</figcaption>
  </figure>
);

export default PipelineDiagram;
