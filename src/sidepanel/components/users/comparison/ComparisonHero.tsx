/**
 * @module sidepanel/components/users/comparison/ComparisonHero
 * @description Compact header naming both users, with their overall Jaccard match as a standard
 * overlap bar.
 *
 * @remarks
 * - The percentage uses the same full-width `h-2 rounded-full` track every other proportion in
 *   the extension does, not a split screen: at side-panel width two `1fr` columns cannot hold an
 *   avatar, a label, a name and an email.
 * - The bar is `aria-hidden` because it duplicates the percentage rendered as text above it, so
 *   nothing is conveyed by width or colour alone.
 * - Display names and emails are untrusted Okta data: escaped React text, truncated rather than
 *   overflowing, full value on `title`, never logged.
 */
import React from 'react';
import { initialsOf, hueFromId } from '../../../../shared/utils/userDisplay';
import { similarityColor } from './comparisonAnalytics';
import { StableWidth } from '../../shared';
import type { OktaUser } from '../../../../shared/types';

/** Props for {@link ComparisonHero}. */
interface ComparisonHeroProps {
  /** The context user (left side). */
  contextUser: OktaUser;
  /** The compared user (right side). */
  comparedUser: OktaUser;
  /** Display name for the context user. */
  contextName: string;
  /** Display name for the compared user. */
  comparedName: string;
  /** Overall similarity as a whole percent (0–100), shown as the bar's fill. */
  similarity: number;
  /**
   * What the percentage covers when that is less than everything: `"groups
   * only"` while the app half could not be read. Appended to the `Match` label so
   * the qualifier travels with the number; omitted, the label reads `Match`.
   */
  scopeNote?: string;
  /** When true, renders placeholder glyphs instead of the match percentage. */
  isLoading: boolean;
}

/**
 * Comparison header: both users on one line, then the overall match as a labelled
 * percentage over a standard overlap bar.
 */
const ComparisonHero: React.FC<ComparisonHeroProps> = ({
  contextUser,
  comparedUser,
  contextName,
  comparedName,
  similarity,
  scopeNote,
  isLoading,
}) => (
  <div className="overflow-hidden rounded-md border border-neutral-200 bg-gradient-to-br from-white via-white to-primary-light/40 p-(--sp-card)">
    <div className="flex items-center gap-2">
      <UserSide user={contextUser} name={contextName} label="Context" />
      <span className="shrink-0 text-sm text-neutral-400" aria-hidden>
        ⇄
      </span>
      <UserSide user={comparedUser} name={comparedName} label="Compared" align="right" />
    </div>

    <div className="mt-3 flex items-baseline justify-between gap-2">
      <span className="min-w-0 truncate text-xs font-semibold text-neutral-500 uppercase tracking-wide">
        {isLoading ? '· ·' : scopeNote ? `Match · ${scopeNote}` : 'Match'}
      </span>
      {/*
        The percentage must not decide how much width the label beside it gets. It
        reserves its widest state (`100%`) so the loading placeholder occupies the
        same box, is `shrink-0` so it never gives, and is `tabular-nums` so `11%`
        and `88%` are the same width.
      */}
      <StableWidth reserve="100%" align="end" className="shrink-0">
        <span
          className="font-mono text-sm leading-none font-bold tabular-nums"
          style={{ color: similarityColor(similarity) }}
        >
          {isLoading ? '··' : `${similarity}%`}
        </span>
      </StableWidth>
    </div>

    {/* Same track recipe as the Overview tab's proportion bars. Hidden from the
        accessibility tree: the percentage above is the accessible answer. */}
    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-neutral-100" aria-hidden>
      {!isLoading && (
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.max(0, Math.min(100, similarity))}%`,
            backgroundColor: similarityColor(similarity),
          }}
        />
      )}
    </div>
  </div>
);

/**
 * One user: a per-user gradient avatar (hue derived from the user id) plus the
 * side's label and display name. Mirrored when `align` is `right`. The email
 * rides on the name's `title` rather than taking a line that would truncate to
 * nothing. The `hsl()` gradient is the dynamic-colour raw-style exception.
 */
const UserSide: React.FC<{
  user: OktaUser;
  name: string;
  label: string;
  align?: 'left' | 'right';
}> = ({ user, name, label, align = 'left' }) => {
  const hue = hueFromId(user.id);
  const initials = initialsOf(user);
  const isRight = align === 'right';
  const contact = user.profile.email || user.profile.login;

  return (
    <div
      className={`flex min-w-0 flex-1 items-center gap-2 ${isRight ? 'flex-row-reverse text-right' : 'text-left'}`}
    >
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white shadow-sm"
        style={{
          background: `linear-gradient(135deg, hsl(${hue} 70% 52%), hsl(${(hue + 40) % 360} 65% 38%))`,
          fontFamily: 'var(--font-heading)',
        }}
      >
        {initials}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wide">
          {label}
        </div>
        <div
          className="truncate text-xs font-semibold text-neutral-900"
          title={`${name} · ${contact}`}
        >
          {name}
        </div>
      </div>
    </div>
  );
};

export default ComparisonHero;
