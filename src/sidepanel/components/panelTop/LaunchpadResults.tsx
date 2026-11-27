/**
 * @module sidepanel/components/panelTop/LaunchpadResults
 * @description The launchpad in search mode: eyebrowed result groups, the one
 * line saying where the search stands, and the keyboard hint.
 *
 * The highlight is an index into the groups flattened in render order — the
 * same order `flattenGroups` produces — so each row's place is its running
 * offset, computed here rather than carried on the row.
 */
import React, { useId } from 'react';
import ReadFailureAlert from '../shared/ReadFailureAlert';
import type { ReadFailure } from '../../../shared/readFailure';
import { Button, Eyebrow, LoadingSpinner } from '../shared';
import { LaunchpadCommandRow, LaunchpadEntityRow } from './LaunchpadRow';
import type { SearchSourceNote } from '../../hooks/useEntitySearchSources';
import type {
  LaunchpadEntity,
  LaunchpadEntityKey,
  LaunchpadGroupCount,
  LaunchpadResultGroup,
  LaunchpadSearchStatus,
  LaunchpadVerb,
} from './launchpadModel';

/** Props for {@link LaunchpadResults}. */
export interface LaunchpadResultsProps {
  /** The query as typed, quoted back in the empty state. */
  query: string;
  /** Result groups in render order, empty groups already omitted. */
  groups: ReadonlyArray<LaunchpadResultGroup>;
  /** Index of the highlighted row across all groups, already clamped. */
  highlightIndex: number;
  /** Where search stands. */
  status: LaunchpadSearchStatus;
  /** What failed, when `status` is `error`. */
  error?: string | null;
  /** Why it failed — the reason line, and whether Retry is offered. */
  failure?: ReadFailure | null;
  /** Run the failed search again. */
  onRetry?: () => void;
  /**
   * Sources that were refused or failed, each named in one quiet line under the
   * results. Omitted or empty, no line shows; a source that answered has no note.
   */
  sourceNotes?: ReadonlyArray<SearchSourceNote>;
  /** Shortest name query the org search acts on. */
  minChars: number;
  /** Open an entity row. */
  onOpenEntity: (entity: LaunchpadEntity) => void;
  /** Run a command row. */
  onRunCommand: (command: LaunchpadVerb) => void;
  /** Search the Admin Console for the query. Omitted, the offer is not shown. */
  onSearchOkta?: (query: string) => void;
  /** The entity the panel shows, for "Open now". */
  currentEntityKey?: LaunchpadEntityKey | null;
  /** The live Okta tab's entity, for "On Okta tab". */
  oktaEntityKey?: LaunchpadEntityKey | null;
  /** Wrap a handler so choosing it also closes the menu. */
  pick: (run: () => void) => () => void;
}

/** The eyebrow's right edge. Never a bare number for a page that may be partial. */
function countText(count: LaunchpadGroupCount): string | null {
  switch (count.kind) {
    case 'none':
      return null;
    case 'all':
      return String(count.n);
    case 'first':
      return `First ${count.n}`;
  }
}

/** One eyebrowed group of rows. */
const ResultGroup: React.FC<{
  group: LaunchpadResultGroup;
  offset: number;
  props: LaunchpadResultsProps;
}> = ({ group, offset, props }) => {
  const id = useId();
  const count = countText(group.count);
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between px-1.5">
        <Eyebrow as="div" id={id}>
          {group.label}
        </Eyebrow>
        {count && <span className="text-xs text-neutral-600">{count}</span>}
      </div>
      <div className="space-y-3">
        {group.items.map((item, i) => {
          const highlighted = offset + i === props.highlightIndex;
          if (item.type === 'command') {
            return (
              <LaunchpadCommandRow
                key={`command:${item.command.id}`}
                command={item.command}
                highlighted={highlighted}
                onRun={props.pick(() => props.onRunCommand(item.command))}
              />
            );
          }
          return (
            <LaunchpadEntityRow
              key={`${item.entity.kind}:${item.entity.id}`}
              entity={item.entity}
              highlighted={highlighted}
              currentEntityKey={props.currentEntityKey}
              oktaEntityKey={props.oktaEntityKey}
              onOpen={props.pick(() => props.onOpenEntity(item.entity))}
            />
          );
        })}
      </div>
    </div>
  );
};

/** The source's name as the line leads with it, by source. */
const SOURCE_LABEL: Record<SearchSourceNote['source'], string> = { policy: 'Policies' };

/** What the source's outcome says, by outcome. */
const OUTCOME_TEXT: Record<SearchSourceNote['outcome'], string> = {
  forbidden: 'not readable with your role',
  failed: 'could not be read',
};

/** One quiet line per source that contributed no rows, beneath the results. */
const SourceNotes: React.FC<{ notes: ReadonlyArray<SearchSourceNote> }> = ({ notes }) => {
  if (notes.length === 0) return null;
  return (
    <div role="group" aria-label="Sources not searched" className="flex flex-col gap-1">
      {notes.map((note) => (
        <div key={note.source} className="px-1.5 text-xs text-neutral-600">
          {SOURCE_LABEL[note.source]}: {OUTCOME_TEXT[note.outcome]}
        </div>
      ))}
    </div>
  );
};

/** What the status line says, or `null` when the rows speak for themselves. */
function statusContent(props: LaunchpadResultsProps): React.ReactNode {
  const { status, groups, query, minChars, error, failure, onRetry, onSearchOkta, pick } = props;
  if (status === 'error' && error) {
    // A missing tab or an ended session renders nothing here: the connection
    // banner under the panel top says it once.
    return (
      <ReadFailureAlert
        subject={error}
        failure={failure ?? { code: 'unreported' }}
        onRetry={onRetry}
      />
    );
  }
  if (status === 'below-floor') {
    return (
      <div className="px-1.5 text-xs text-neutral-600">
        Type {minChars} characters to search the org.
      </div>
    );
  }
  if (status === 'id-ready') {
    return <div className="px-1.5 text-xs text-neutral-600">Press Enter to look up this id.</div>;
  }
  if (status === 'searching' && groups.length === 0) {
    return (
      <div className="flex items-center gap-(--sp-inline) px-1.5 text-xs text-neutral-600">
        <LoadingSpinner size="sm" />
        Searching the org
      </div>
    );
  }
  if (status === 'settled' && groups.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2.5 px-1.5 py-3.5">
        <div className="text-sm text-neutral-700">
          Nothing in the panel&apos;s index matches “{query.trim()}”.
        </div>
        {onSearchOkta && (
          <Button
            variant="secondary"
            size="sm"
            icon="external-link"
            role="menuitem"
            tabIndex={-1}
            onClick={pick(() => onSearchOkta(query.trim()))}
          >
            Search Okta directly
          </Button>
        )}
      </div>
    );
  }
  return null;
}

/**
 * The line under the groups saying where the search stands, if anything. A
 * group, because a menu may own only groups and items, and the banner and the
 * spinner carry roles of their own.
 */
const StatusLine: React.FC<{ props: LaunchpadResultsProps }> = ({ props }) => {
  const content = statusContent(props);
  if (content === null) return null;
  return (
    <div role="group" aria-label="Search status">
      {content}
    </div>
  );
};

/** The launchpad's search view. */
const LaunchpadResults: React.FC<LaunchpadResultsProps> = (props) => {
  // Each group's first row's place in the flattened list.
  const offsets = props.groups.reduce<number[]>(
    (acc, _group, i) => [...acc, i === 0 ? 0 : acc[i - 1] + props.groups[i - 1].items.length],
    [],
  );
  return (
    <div className="-ml-1.5 flex flex-col gap-2.5">
      {props.groups.map((group, i) => (
        <ResultGroup key={group.id} group={group} offset={offsets[i]} props={props} />
      ))}
      <StatusLine props={props} />
      <SourceNotes notes={props.sourceNotes ?? []} />
      <div className="px-1.5 text-xs text-neutral-600">
        ↑ ↓ to move · Enter to open · Esc to close
      </div>
    </div>
  );
};

export default LaunchpadResults;
