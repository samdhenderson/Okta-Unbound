/**
 * @module sidepanel/components/home/pinned/pinIdentity
 * @description The Pinned card's description of one pin, as the same
 * {@link EntityIdentityDescriptor} the detail headers use — so a pin's facts
 * read exactly as they do on the entity's own page.
 *
 * Pure: a pin plus what its one read established (`entityFacts/entityFacts`). Before a
 * read has arrived, the card describes the pin from what the working set
 * stored — its name and id — and nothing more. A fact the read did not report
 * is omitted, never shown as zero or "none".
 */
import type { EntityFacts } from '../../../entityFacts/entityFacts';
import type { WorkingSetRef } from '../../../../shared/storage/workingSetStore';
import { formatDateShort, getRelativeTime } from '../../../../shared/utils/dateFormat';
import type { BadgeVariant } from '../../shared/Badge';
import type {
  EntityIdentityDescriptor,
  IdentityFact,
  IdentityRow,
} from '../../shared/identityDescriptor';
import { userStatusVariant } from '../../shared/status';
import { groupTypeMark } from '../../groups/groupIdentity';

/** What each kind is called, singular. */
export const KIND_NOUN: Readonly<Record<WorkingSetRef['kind'], string>> = {
  group: 'group',
  user: 'user',
  app: 'app',
  rule: 'rule',
};

/** Status variants for the kinds with no shared mapping. */
const APP_STATUS: Readonly<Record<string, BadgeVariant>> = {
  ACTIVE: 'success',
  INACTIVE: 'neutral',
};
const RULE_STATUS: Readonly<Record<string, BadgeVariant>> = {
  ACTIVE: 'success',
  INACTIVE: 'neutral',
  INVALID: 'danger',
};

/** A status fact; `danger` is lifted to the badge by {@link pinIdentity}. */
const status = (variant: BadgeVariant, text: string): IdentityFact => ({
  kind: 'status',
  variant,
  text,
});

const count = (value: number, singular: string, title?: string): IdentityFact => ({
  kind: 'metric',
  icon: singular === 'member' ? 'users' : 'link',
  value: value.toLocaleString(),
  label: value === 1 ? singular : `${singular}s`,
  title,
});

/** A past moment, relative when recent enough to read that way. */
const when = (iso: string): string => getRelativeTime(iso) ?? formatDateShort(iso);

/** The kind-specific rows: identity first, then counts and moments. */
function factRows(facts: EntityFacts): { lead: IdentityFact | null; rest: IdentityRow[] } {
  switch (facts.kind) {
    case 'group': {
      const mark = facts.type ? groupTypeMark(facts.type) : null;
      return {
        lead: mark ? status(mark.variant, mark.text) : null,
        rest: [
          facts.memberCount === null ? [] : [count(facts.memberCount, 'member')],
          facts.membershipChanged
            ? [{ kind: 'text', icon: 'clock', text: `Membership ${when(facts.membershipChanged)}` }]
            : [],
        ],
      };
    }
    case 'user': {
      const { lastSignIn } = facts;
      return {
        // The raw Okta status is the label, as on the user's own page.
        lead: status(userStatusVariant(facts.status), facts.status),
        rest: [
          [{ kind: 'text', text: facts.department ? facts.department : 'No department set' }],
          lastSignIn === null
            ? []
            : [
                {
                  kind: 'text',
                  icon: 'clock',
                  text:
                    lastSignIn.kind === 'never'
                      ? 'Never signed in'
                      : `Signed in ${when(lastSignIn.at)}`,
                },
              ],
        ],
      };
    }
    case 'app':
      return {
        lead: facts.status ? status(APP_STATUS[facts.status] ?? 'neutral', facts.status) : null,
        rest: [facts.signOnMode ? [{ kind: 'text', text: facts.signOnMode }] : []],
      };
    case 'rule':
      return {
        lead: status(RULE_STATUS[facts.status] ?? 'neutral', facts.status),
        rest: [
          facts.targetGroupCount === null
            ? []
            : [count(facts.targetGroupCount, 'target group', 'Groups this rule adds users to')],
        ],
      };
  }
}

/**
 * Describe one pin.
 *
 * @param pin - The pin as the working set stored it.
 * @param facts - What its read established, or `null` before one has arrived.
 * @returns The descriptor: the live name once read, the stored one before.
 */
export function pinIdentity(
  pin: WorkingSetRef,
  facts: EntityFacts | null,
): EntityIdentityDescriptor {
  const id: IdentityFact = {
    kind: 'id',
    value: pin.id,
    copyLabel: `Copy ${KIND_NOUN[pin.kind]} id`,
  };
  if (!facts) return { key: pin.id, name: pin.name, rows: [[id]] };

  const { lead, rest } = factRows(facts);
  const alarming = lead?.kind === 'status' && lead.variant === 'danger' ? lead : null;
  return {
    key: pin.id,
    name: facts.name ?? pin.name,
    badge: alarming ? { text: alarming.text, variant: 'danger' } : undefined,
    rows: [[...(lead && !alarming ? [lead] : []), id], ...rest],
  };
}
