/**
 * @module sidepanel/components/rules/builder/useAdminTargetCheck
 * @description The builder's admin-group preflight read, and what it last found.
 *
 * @remarks
 * - {@link AdminTargetCheckState.check} is what the save and create verbs call at preflight
 *   (`selection/verbs/ruleAdminTargets`). It reads the admin roles of the given groups in one
 *   tracked operation (`runOperation`, through the scheduler), with the same request the group
 *   detail uses (`hooks/groupAdminRoles`).
 * - Nothing reads on a pick.
 * - The findings are kept here, so the envelope section can state them beside the targets. The
 *   save gate can withhold Save until the group is removed or the next press reads again.
 */
import { useCallback, useState } from 'react';
import type { useOktaApi } from '../../../hooks/useOktaApi';
import { readGroupAdminRoles } from '../../../hooks/groupAdminRoles';
import { PaginatedFetchError } from '../../../../shared/utils/oktaPagination';
import type {
  AdminTargetCheck,
  AdminTargetReport,
  CheckAdminTargets,
} from '../../../selection/verbs/ruleAdminTargets';

/** The operation's name, which is also each request's reason. */
const OPERATION = 'Check target groups for admin roles';

/** What {@link useAdminTargetCheck} returns. */
export interface AdminTargetCheckState {
  /** Every group read so far, by id. A later read of a group replaces its entry. */
  report: AdminTargetReport;
  /** Read the given groups' admin roles. Absent with no Okta client. */
  check?: CheckAdminTargets;
}

/** A failed read's check: a 403 is the session's refusal; anything else a failure. */
function notChecked(error: unknown): AdminTargetCheck {
  const forbidden = error instanceof PaginatedFetchError && error.status === 403;
  return { kind: 'not-checked', reason: forbidden ? 'forbidden' : 'failed' };
}

/**
 * Hold the admin-group preflight.
 *
 * @param api - The rung's one Okta client; absent when nothing can be written.
 */
export function useAdminTargetCheck(
  api: Pick<ReturnType<typeof useOktaApi>, 'runOperation' | 'makeApiRequest'> | undefined,
): AdminTargetCheckState {
  const [report, setReport] = useState<AdminTargetReport>(() => new Map());

  const check = useCallback<CheckAdminTargets>(
    async (groupIds) => {
      const found = new Map<string, AdminTargetCheck>();
      if (!api) return found;
      const outcome = await api.runOperation(OPERATION, [...groupIds], (groupId) =>
        readGroupAdminRoles(api.makeApiRequest, groupId, OPERATION),
      );
      groupIds.forEach((groupId, index) => {
        const result = outcome?.results?.[index];
        if (result?.status === 'fulfilled' && result.value) {
          const roles = result.value.map((role) => role.label);
          found.set(groupId, roles.length > 0 ? { kind: 'admin', roles } : { kind: 'clear' });
        } else {
          found.set(groupId, notChecked(result?.error));
        }
      });
      setReport((prev) => new Map([...prev, ...found]));
      return found;
    },
    [api],
  );

  return { report, ...(api ? { check } : {}) };
}
