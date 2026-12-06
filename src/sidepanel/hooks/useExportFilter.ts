/**
 * @module sidepanel/hooks/useExportFilter
 * @description The Export tab's filter state: builder rows, hand-typed text, or a `q` value.
 *
 * @remarks
 * - The shape is chosen by the descriptor's `filter.kind`. `search` and `filter` hold a
 *   {@link FilterDraft} compiled live by {@link compileDraft}. `q` holds a single starts-with
 *   value. `none` holds nothing.
 * - Once Advanced is edited by hand, `search` and `filter` hold the raw text instead
 *   (`mode: 'raw'`). The rows are set aside, not discarded, so "Use the conditions again"
 *   restores them.
 * - {@link UseExportFilter.expression} is exactly what is sent. A saved preset stores that
 *   text, and {@link UseExportFilter.load} parses it back into rows.
 * - Text the parser cannot represent opens in raw mode with its typed {@link ParseRefusal},
 *   never altered and never dropped.
 * - A day count is fixed to a date when the expression compiles. The compile instant is taken
 *   when the draft changes, so the date shown is the date sent.
 */
import { useCallback, useMemo, useState } from 'react';
import type { FilterField, FilterSupport } from '../export/types';
import {
  EMPTY_DRAFT,
  compileDraft,
  type DraftIssue,
  type FilterCondition,
  type FilterDraft,
  type FilterJoin,
} from '../export/filter/compile';
import { parseExpression, type ParseRefusal } from '../export/filter/parse';
import { builderOperatorsFor } from '../export/filter/operators';

/** `builder` while the rows drive the expression, `raw` once it was typed by hand. */
export type FilterMode = 'builder' | 'raw';

/** Everything {@link useExportFilter} returns. */
export interface UseExportFilter {
  /** The attributes on offer: declared, then custom. */
  fields: readonly FilterField[];
  /** The rows and their join. */
  draft: FilterDraft;
  /** The builder's compiled expression (builder mode). */
  compiled: string;
  /** The rows that cannot compile. Empty in raw and `q` mode. */
  issues: DraftIssue[];
  /** `builder` or `raw`. */
  mode: FilterMode;
  /** The hand-typed expression. */
  rawText: string;
  /** Why the last loaded preset opened in raw mode, or `null`. */
  refusal: ParseRefusal | null;
  /** The `q` value. */
  qText: string;
  /** Exactly what is sent as the filter parameter. Empty means no filter. */
  expression: string;
  /** Whether the expression was typed by hand (raw mode with text). */
  handTyped: boolean;
  /** The first row that cannot compile, with its attribute label. */
  firstIssue: { label: string; issue: DraftIssue['issue'] } | null;

  addCondition: () => void;
  updateCondition: (id: string, patch: Partial<Omit<FilterCondition, 'id'>>) => void;
  removeCondition: (id: string) => void;
  setJoin: (join: FilterJoin) => void;
  /** Edit the expression by hand; enters raw mode. */
  setRawText: (text: string) => void;
  /** Leave raw mode and let the rows drive the expression again. */
  restoreConditions: () => void;
  setQText: (text: string) => void;
  /** Load stored expression text (a preset), as rows when it parses. */
  load: (text: string) => 'rows' | 'advanced';
  /** Clear everything, for a new export. */
  reset: () => void;
}

/** Options for {@link useExportFilter}. */
export interface UseExportFilterOptions {
  /** The active descriptor's filter support, or `null` with none selected. */
  filter: FilterSupport | null;
  /** Custom attributes to offer after the declared fields. */
  customFields?: readonly FilterField[];
}

const NO_FIELDS: readonly FilterField[] = [];

/**
 * Own the Export tab's filter.
 *
 * @param options - See {@link UseExportFilterOptions}.
 */
export function useExportFilter({
  filter,
  customFields = NO_FIELDS,
}: UseExportFilterOptions): UseExportFilter {
  const [draft, setDraft] = useState<FilterDraft>(EMPTY_DRAFT);
  const [compiledAt, setCompiledAt] = useState(() => new Date());
  const [mode, setMode] = useState<FilterMode>('builder');
  const [rawText, setRawTextState] = useState('');
  const [refusal, setRefusal] = useState<ParseRefusal | null>(null);
  const [qText, setQText] = useState('');
  const [nextId, setNextId] = useState(1);

  const declared =
    filter && filter.kind !== 'none' && filter.kind !== 'q' ? filter.fields : NO_FIELDS;
  const fields = useMemo(() => [...declared, ...customFields], [declared, customFields]);

  const edit = useCallback((next: (prev: FilterDraft) => FilterDraft) => {
    setDraft(next);
    setCompiledAt(new Date());
  }, []);

  const { expression: compiled, issues } = useMemo(
    () => compileDraft(fields, draft, compiledAt),
    [fields, draft, compiledAt],
  );

  const addCondition = useCallback(() => {
    const field = fields[0];
    if (!field) return;
    const op = builderOperatorsFor(field)[0] ?? 'eq';
    const id = `n${nextId}`;
    setNextId((n) => n + 1);
    edit((prev) => ({
      ...prev,
      conditions: [
        ...prev.conditions,
        { id, path: field.path, op, value: field.values?.[0]?.value ?? '' },
      ],
    }));
  }, [fields, nextId, edit]);

  const updateCondition = useCallback(
    (id: string, patch: Partial<Omit<FilterCondition, 'id'>>) =>
      edit((prev) => ({
        ...prev,
        conditions: prev.conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      })),
    [edit],
  );

  const removeCondition = useCallback(
    (id: string) =>
      edit((prev) => ({ ...prev, conditions: prev.conditions.filter((c) => c.id !== id) })),
    [edit],
  );

  const setJoin = useCallback((join: FilterJoin) => edit((prev) => ({ ...prev, join })), [edit]);

  const setRawText = useCallback((text: string) => {
    setRawTextState(text);
    setMode('raw');
  }, []);

  const restoreConditions = useCallback(() => {
    setMode('builder');
    setRawTextState('');
    setRefusal(null);
    setCompiledAt(new Date());
  }, []);

  const load = useCallback(
    (text: string): 'rows' | 'advanced' => {
      if (filter?.kind === 'q') {
        setQText(text);
        return 'rows';
      }
      const parsed = parseExpression(text, fields);
      if (parsed.kind === 'rows') {
        setDraft(parsed.draft);
        setCompiledAt(new Date());
        setMode('builder');
        setRawTextState('');
        setRefusal(null);
        return 'rows';
      }
      setDraft(EMPTY_DRAFT);
      setMode('raw');
      setRawTextState(text);
      setRefusal(parsed.reason);
      return 'advanced';
    },
    [filter, fields],
  );

  const reset = useCallback(() => {
    setDraft(EMPTY_DRAFT);
    setMode('builder');
    setRawTextState('');
    setRefusal(null);
    setQText('');
  }, []);

  const kind = filter?.kind ?? 'none';
  let expression = '';
  if (kind === 'q') expression = qText.trim();
  else if (kind === 'search' || kind === 'filter') {
    expression = mode === 'raw' ? rawText.trim() : compiled;
  }

  const builderIssues = kind !== 'q' && kind !== 'none' && mode === 'builder' ? issues : [];
  const first = builderIssues[0];
  const firstCondition = first
    ? draft.conditions.find((c) => c.id === first.conditionId)
    : undefined;
  const firstIssue = first
    ? {
        label: fields.find((f) => f.path === firstCondition?.path)?.label ?? 'a condition',
        issue: first.issue,
      }
    : null;

  return {
    fields,
    draft,
    compiled,
    issues: builderIssues,
    mode,
    rawText,
    refusal,
    qText,
    expression,
    handTyped: mode === 'raw' && expression !== '',
    firstIssue,
    addCondition,
    updateCondition,
    removeCondition,
    setJoin,
    setRawText,
    restoreConditions,
    setQText,
    load,
    reset,
  };
}
