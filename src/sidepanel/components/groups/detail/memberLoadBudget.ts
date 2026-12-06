/**
 * @module sidepanel/components/groups/detail/memberLoadBudget
 * @description How large a group's roster may be and still load on its own when the group's
 * page opens. It has its own module so a surface that sends a reader there (Home's task rows)
 * can state the same threshold the page applies.
 */
import { OKTA_PAGE_SIZE } from '../../../../shared/utils/oktaPagination';

/**
 * The auto-load/manual-gate boundary for the Members roster: 5 pages of the
 * group-members walk. A group at or under this auto-populates on open; a larger
 * one keeps the explicit Load members button, since its walk exceeds the 1–5
 * request budget the rest of the page loads within.
 */
export const AUTO_LOAD_MEMBER_CAP = OKTA_PAGE_SIZE * 5;
