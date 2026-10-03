/**
 * @module sidepanel/hooks/useCreateFeedingRule
 * @description The Group Detail rung's create-a-feeding-rule state machine.
 *
 * Owns the draft (name + match expression), the confirm step, and the single
 * `POST /api/v1/groups/rules` in {@link module:hooks/useOktaApi/ruleWrites}.
 *
 * A rule grants memberships as it matches and deleting it does not take them
 * back, so the verb sits behind a confirm `Modal`. Okta creates a rule
 * `INACTIVE`, which is why the success step hands the reader the new rule in the
 * Rules tab. The drafted expression is parsed by `parseRuleExpression`, which
 * implements a documented subset of Okta EL — a parse failure is reported as a
 * notice and never blocks the write. Nothing here predicts how many users the
 * rule will place: this rung holds no inventory to evaluate against.
 *
 * The write layer drops the org-wide rules snapshot itself; a successful create
 * additionally calls `onCreated`, wired to
 * {@link module:sidepanel/hooks/useGroupSource.useGroupSource}'s `refreshRules`,
 * which reloads rules only and leaves the member walk standing (`I-032`).
 *
 * The draft is tenant data: only outcomes and the created rule id are logged.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOktaApi } from './useOktaApi';
import { parseRuleExpression } from '../../shared/ruleEvaluator';
import { unevaluableReasonText } from '../../shared/rules/unevaluableReasonText';
import { MAX_RULE_NAME_LENGTH } from '../../shared/rules/ruleTargets';
import { createLogger } from '../../shared/utils/logger';
import type { GroupSummary } from '../../shared/types';

const log = createLogger('useCreateFeedingRule');

/** Okta's discriminator for a group rule's condition expression. */
const OKTA_EXPRESSION_TYPE = 'urn:okta:expression:1.0';

/** Okta's rule `type` for a group rule. */
const OKTA_GROUP_RULE_TYPE = 'group_rule';

/** Options for {@link useCreateFeedingRule}. */
export interface UseCreateFeedingRuleOptions {
  /** Tab whose scheduler runs the create. The verb is disabled without one. */
  targetTabId: number | null;
  /** The group the new rule assigns users into — the rule's one target. */
  group: GroupSummary;
  /**
   * Called once the create has landed, so the caller can reload the open pane.
   * **Read at call time, not at confirm time**, so a caller can withdraw it: a
   * hidden rung passes `undefined` and the resolved create issues no follow-up
   * read.
   */
  onCreated?: (() => void) | undefined;
}

/** Return shape of {@link useCreateFeedingRule}. */
export interface UseCreateFeedingRuleReturn {
  /** Whether the confirm modal is open. */
  isOpen: boolean;
  /**
   * Open the modal on a fresh draft, its expression prefilled when one is given.
   * The name is never prefilled: it is the reader's to choose.
   */
  open: (draftExpression?: string) => void;
  /** Close the modal and discard the draft (Cancel, Escape, overlay, header close). */
  close: () => void;
  /** Controlled rule-name draft. */
  name: string;
  /** Called with the new rule name on each keystroke. */
  setName: (value: string) => void;
  /**
   * Why the drafted name is not acceptable, or `null`. Only ever length;
   * emptiness disables the confirm silently.
   */
  nameError: string | null;
  /** Controlled match-expression draft. */
  expression: string;
  /** Called with the new expression on each keystroke. */
  setExpression: (value: string) => void;
  /**
   * A non-blocking notice about the drafted expression: this panel parses a
   * documented subset of Okta EL, so "we could not read that" is reported and
   * never enforced. `null` when it parsed, or while the field is empty.
   */
  expressionNotice: string | null;
  /** Whether the confirm button may fire (a name, an expression, a tab, nothing in flight). */
  canSubmit: boolean;
  /** True while the create request is in flight. */
  isCreating: boolean;
  /** Message from a failed create, or `null`. */
  error: string | null;
  /** The created rule's name once the write landed, or `null`. Drives the success step. */
  createdRuleName: string | null;
  /** The created rule's id once the write landed, or `null` — the deep link's argument. */
  createdRuleId: string | null;
  /** Run the create (the modal's confirm button). */
  confirm: () => Promise<void>;
}

/**
 * Drive the Group Detail rung's *Create feeding rule* verb: the draft, its
 * checks, the confirmed `POST`, and the created rule.
 *
 * @example
 * ```tsx
 * const createRule = useCreateFeedingRule({ targetTabId, group });
 * <GroupActionBar onCreateFeedingRule={createRule.open} … />
 * <CreateFeedingRuleModal {...createRule} groupName={group.name} />
 * ```
 */
export function useCreateFeedingRule({
  targetTabId,
  group,
  onCreated,
}: UseCreateFeedingRuleOptions): UseCreateFeedingRuleReturn {
  const { createGroupRule } = useOktaApi({ targetTabId });

  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRuleName, setCreatedRuleName] = useState<string | null>(null);
  const [createdRuleId, setCreatedRuleId] = useState<string | null>(null);

  // In a ref so `confirm` keeps its identity and reads the current callback,
  // not the one captured when the button was pressed.
  const onCreatedRef = useRef(onCreated);
  useEffect(() => {
    onCreatedRef.current = onCreated;
  }, [onCreated]);

  const trimmedName = name.trim();
  const trimmedExpression = expression.trim();

  const nameError =
    trimmedName.length > MAX_RULE_NAME_LENGTH
      ? `Okta allows ${MAX_RULE_NAME_LENGTH} characters; this is ${trimmedName.length}.`
      : null;

  // Parsed on each keystroke, which is free: `parseRuleExpression` goes through
  // the evaluator's own bounded parse memo rather than re-parsing.
  const expressionNotice = useMemo(() => {
    if (!trimmedExpression) return null;
    const parsed = parseRuleExpression(trimmedExpression);
    if (parsed.ok) return null;
    return `${unevaluableReasonText(parsed.reasonCode)} Okta is the authority on its own expression language — this panel reads a subset of it, so the rule may still be valid.`;
  }, [trimmedExpression]);

  const canSubmit =
    targetTabId !== null &&
    trimmedName.length > 0 &&
    nameError === null &&
    trimmedExpression.length > 0 &&
    !isCreating &&
    createdRuleName === null;

  const reset = useCallback(() => {
    setName('');
    setExpression('');
    setError(null);
    setIsCreating(false);
    setCreatedRuleName(null);
    setCreatedRuleId(null);
  }, []);

  const open = useCallback(
    (draftExpression?: string) => {
      reset();
      // A string only: wired straight to an onClick, this would receive the event.
      if (typeof draftExpression === 'string') setExpression(draftExpression);
      setIsOpen(true);
    },
    [reset],
  );

  const close = useCallback(() => {
    setIsOpen(false);
    reset();
  }, [reset]);

  const confirm = useCallback(async () => {
    if (!canSubmit) return;
    setIsCreating(true);
    setError(null);

    try {
      const created = await createGroupRule({
        type: OKTA_GROUP_RULE_TYPE,
        name: trimmedName,
        conditions: { expression: { value: trimmedExpression, type: OKTA_EXPRESSION_TYPE } },
        actions: { assignUserToGroups: { groupIds: [group.id] } },
      });

      if (!created.success || !created.rule) {
        setError(created.error || 'Failed to create the rule');
        return;
      }

      // The write layer dropped the org-wide rule snapshot; nothing to do here.
      log.info('Created group rule', { ruleId: created.rule.id, groupId: group.id });
      setCreatedRuleName(created.rule.name);
      setCreatedRuleId(created.rule.id);
      // The pane that prompted this verb is still showing the empty state that
      // asked for a rule. Let the caller reload it (`I-032`).
      onCreatedRef.current?.();
    } catch (err) {
      log.error('Failed to create group rule', err);
      setError(err instanceof Error ? err.message : 'Failed to create the rule');
    } finally {
      setIsCreating(false);
    }
  }, [canSubmit, createGroupRule, trimmedName, trimmedExpression, group.id]);

  return {
    isOpen,
    open,
    close,
    name,
    setName,
    nameError,
    expression,
    setExpression,
    expressionNotice,
    canSubmit,
    isCreating,
    error,
    createdRuleName,
    createdRuleId,
    confirm,
  };
}
