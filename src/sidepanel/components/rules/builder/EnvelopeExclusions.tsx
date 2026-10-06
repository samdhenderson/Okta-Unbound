/**
 * @module sidepanel/components/rules/builder/EnvelopeExclusions
 * @description The envelope's **Except** field: how many users the rule excludes
 * (`conditions.people.users.exclude` on the rule as Okta holds it), a **Review**
 * toggle that lists them, and a warning once the count nears Okta's per-rule limit.
 *
 * Read-only: exclusions are edited in Okta, not here. A user is named only from data
 * the panel already holds (the user open in the Okta tab); every other row is its id,
 * which still opens the user. A list that was not loaded says so — it never reads as
 * "no one".
 */
import React, { useId, useState } from 'react';
import { Button, EntityLink, Eyebrow } from '../../shared';
import Icon from '../../shared/Icon';
import { GROUP_RULE_DIALECT } from '../../../../shared/rules/dialect/groupRule';
import { pluralize } from '../../../../shared/utils/plural';

/** Okta's limit on excluded users per rule. */
const LIMIT = GROUP_RULE_DIALECT.limits.exclusionsPerRule;

/** From this many excluded users on, the field warns that the limit is near. */
export const EXCLUSIONS_WARN_AT = 90;

/** Why the excluded users are absent: the one clause the envelope's joined line reuses. */
export const EXCLUSIONS_NOT_LOADED_TEXT = 'this view did not read the rule’s excluded users';

/** Props for {@link EnvelopeExclusions}. */
export interface EnvelopeExclusionsProps {
  /** The excluded user ids; `[]` for none; `null` when they were not loaded. */
  userIds: readonly string[] | null;
  /** Names a user id from data already held, or `undefined`. */
  resolveUserName?: (userId: string) => string | undefined;
}

/**
 * The **Except** field.
 *
 * @param props - See {@link EnvelopeExclusionsProps}.
 */
const EnvelopeExclusions: React.FC<EnvelopeExclusionsProps> = ({ userIds, resolveUserName }) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const count = userIds?.length ?? 0;

  return (
    <div className="space-y-(--sp-inline)">
      <Eyebrow as="h3">Except</Eyebrow>
      {userIds === null ? (
        <p className="text-sm text-neutral-600">{`Not loaded: ${EXCLUSIONS_NOT_LOADED_TEXT}.`}</p>
      ) : count === 0 ? (
        <p className="text-sm text-neutral-700">No one is excluded.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-neutral-900">{pluralize(count, 'excluded user')}</p>
            <Button
              variant="link"
              size="sm"
              onClick={() => setOpen((was) => !was)}
              expanded={open}
              controls={open ? listId : undefined}
            >
              {open ? 'Hide' : 'Review'}
            </Button>
          </div>
          {count >= EXCLUSIONS_WARN_AT && (
            <p className="flex items-start gap-2 text-sm text-neutral-900">
              <Icon type="alert" size="sm" className="mt-0.5 shrink-0 text-warning" />
              {`${count} of the ${LIMIT} excluded users Okta allows on one rule.`}
            </p>
          )}
          {open && (
            <ul id={listId} className="space-y-1" aria-label="Excluded users">
              {userIds.map((userId) => (
                <li key={userId}>
                  <EntityLink
                    type="user"
                    id={userId}
                    name={resolveUserName?.(userId)}
                    unresolvedReason="This rule excludes this user id. No name for it is held in this view."
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="text-xs text-neutral-600">Exclusions are edited in Okta.</p>
    </div>
  );
};

export default EnvelopeExclusions;
