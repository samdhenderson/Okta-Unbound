/**
 * @module sidepanel/components/qualification/RulePickerModal
 * @description Pick one rule from an inventory the rung already holds.
 *
 * @remarks
 * - A local name filter over the loaded list, with zero requests.
 * - The filter query is the modal's own state, and the only state this view has. It is
 *   discarded with the modal.
 */
import { useMemo, useState } from 'react';
import { Badge, Input, ListRow, Modal } from '../shared';
import type { MembershipRule } from '../../../shared/types';
import { ruleStatusBadge } from '../../../shared/ruleUtils';

/** Props for {@link RulePickerModal}. */
export interface RulePickerModalProps<T extends MembershipRule = MembershipRule> {
  isOpen: boolean;
  onClose: () => void;
  /** The loaded inventory. Untrusted names. */
  rules: readonly T[];
  /** Called with the picked rule; the caller closes the modal. */
  onPick: (rule: T) => void;
  /** Dialog title. Defaults to "Check a rule". */
  title?: string;
}

/** A modal that picks one rule from the loaded inventory. */
function RulePickerModal<T extends MembershipRule>({
  isOpen,
  onClose,
  rules,
  onPick,
  title = 'Check a rule',
}: RulePickerModalProps<T>) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      needle === '' ? rules : rules.filter((rule) => rule.name.toLowerCase().includes(needle)),
    [rules, needle],
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="md">
      <div className="space-y-3">
        <Input
          type="search"
          value={query}
          onChange={setQuery}
          placeholder="Filter rules by name"
          ariaLabel="Filter rules by name"
          hint={`${rules.length} ${rules.length === 1 ? 'rule' : 'rules'} loaded. No request is made.`}
        />
        {shown.length === 0 ? (
          <p className="text-sm text-neutral-600">No rule name contains “{query.trim()}”.</p>
        ) : (
          <ul className="max-h-80 space-y-1 overflow-y-auto" aria-label="Rules">
            {shown.map((rule) => (
              <li key={rule.id}>
                <ListRow as="button" density="row" onClick={() => onPick(rule)}>
                  <span className="flex w-full items-center justify-between gap-2">
                    <span
                      className="min-w-0 flex-1 line-clamp-2 break-words text-left text-sm text-neutral-900"
                      title={rule.name}
                    >
                      {rule.name}
                    </span>
                    {rule.status !== 'ACTIVE' && (
                      <Badge variant="warning">{ruleStatusBadge(rule.status).text}</Badge>
                    )}
                  </span>
                </ListRow>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

export default RulePickerModal;
