/**
 * @module sidepanel/components/policies/CustomExpressionDraft
 * @description Drafts a changed app sign-in custom expression, to copy.
 *
 * @remarks
 * - The sentence editor (`surface="appSignIn"`) and the text field edit one local copy of the
 *   expression. **Copy expression** puts the text on the clipboard.
 * - Nothing here writes to Okta. A sign-in rule decides who reaches an app, and a write needs
 *   its own ADR and review (`docs/features-plan.md`, item L).
 * - The admin pastes the draft into the rule in the Admin Console.
 *
 * @see docs/features-plan.md
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { createDoc } from '../../../shared/rules/builder/document';
import type { Span } from '../../../shared/rules/ruleParser';
import { Button, CopyButton, Textarea } from '../shared';
import { oieContextAttributeOptions } from '../rules/builder/sentence/attributeChoices';
import SentenceEditor from '../rules/builder/sentence/SentenceEditor';
import { useRuleConditionFacts } from '../rules/builder/useRuleConditionFacts';
import type { CustomExpressionSurface } from './customExpressionLines';
import type { CustomExpressionSchema } from './customExpressionTypes';

/** Props for {@link CustomExpressionDraft}. */
export interface CustomExpressionDraftProps {
  /** The rule's expression as Okta holds it. **Untrusted.** */
  initial: string;
  /** The profile schema, as the Policies tab reads it. */
  schema: CustomExpressionSchema;
  /** The policy's surface: app sign-in, or account management. */
  surface?: CustomExpressionSurface;
}

/** The draft editor: sentences and text over one local copy, and Copy. */
const CustomExpressionDraft: React.FC<CustomExpressionDraftProps> = ({
  initial,
  schema,
  surface = 'appSignIn',
}) => {
  const [source, setSource] = useState(initial);
  const doc = useMemo(() => createDoc(source), [source]);
  const facts = useRuleConditionFacts();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const attributes = useMemo(
    () => ({
      user: schema.userAttributes,
      ...oieContextAttributeOptions(facts, surface === 'accountManagement'),
    }),
    [schema.userAttributes, facts, surface],
  );

  const editAsText = useCallback((span: Span) => {
    const field = textRef.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(span[0], span[1]);
  }, []);

  return (
    <div className="space-y-(--sp-card)" data-testid="custom-expression-draft">
      <SentenceEditor
        doc={doc}
        surface={surface}
        schema={schema.types}
        attributes={attributes}
        onPatch={setSource}
        onEditAsText={editAsText}
      />
      <Textarea
        label="Expression text"
        value={source}
        onChange={setSource}
        mono
        rows={3}
        spellCheck={false}
        textareaRef={textRef}
      />
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton getText={() => source} label="Copy expression" copiedLabel="Copied" />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setSource(initial)}
          disabled={source === initial}
        >
          Reset to the rule’s expression
        </Button>
      </div>
      <p className="text-xs text-neutral-600">
        Copying changes nothing in Okta. Paste the expression into the rule’s custom expression in
        the Admin Console.
      </p>
    </div>
  );
};

export default CustomExpressionDraft;
